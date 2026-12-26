import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { createParser } from 'eventsource-parser'
import type { DocumentMetadataView, StreamedParagraph, TranslationJobRequest, TranslationJobStatus } from '../../src/contract.js'
import { HttpError, metadataSchema, paragraphSchema, statusSchema, uploadSchema, type Format } from './schema.js'

type Progress = Pick<TranslationJobStatus, 'status' | 'progressPercent' | 'processedWords' | 'totalWords' | 'metering'>
export interface Execution {
  request: TranslationJobRequest
  signal: AbortSignal
  progress: (update: Progress) => void
  paragraph: (value: StreamedParagraph) => void
  metadata: (value: DocumentMetadataView) => void
  remoteId?: string
  markdown?: string
}

const sample = 'PaperCraft simulated page. No document content was extracted.'
const preview = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1100"><rect width="100%" height="100%" fill="white"/><text x="50" y="120" font-size="21">${sample}</text></svg>`

// A deterministic fixture, never a substitute for a failed upstream job.
async function simulate(task: Execution, delay: number) {
  const {request, signal, progress} = task
  const pageIndex = request.pageIndexes?.[0] ?? 1
  const translate = request.renderMode !== 'source' && request.workflow !== 'pdf_extract_pcex'
  const text = translate && request.targetLanguage === 'zh' ? 'PaperCraft 模拟页面。未提取真实文档内容。' : sample
  const words = sample.split(' ').length
  const stages: Array<'preflight' | 'extracting' | 'translating' | 'rendering' | 'completed'> = ['preflight']
  if (request.workflow.startsWith('pdf_')) stages.push('extracting')
  if (translate) stages.push('translating')
  stages.push('rendering', 'completed')
  for (const status of stages) {
    await wait(delay, undefined, {signal})
    if (status === 'preflight' && request.extractBookMetadata) {
      task.metadata({title: 'PaperCraft · Simulator', authors: [], description: 'Offline sample / 离线样例'})
    }
    if (status === 'rendering') {
      task.paragraph({id: `sample-${pageIndex}`, channel: 'body', text, original: translate ? sample : null,
        regions: [{page: {pageIndex, width: 800, height: 1100, renderDpi: request.dpi ?? 96},
          sourceOrderInPage: 0, bbox: [50, 90, 750, 135]}]})
    }
    const progressPercent = {preflight: 3, extracting: 18, translating: 60, rendering: 94, completed: 100}[status]
    const metered = request.workflow.startsWith('pdf_') && status !== 'preflight'
    progress({status, progressPercent, processedWords: progressPercent >= 94 ? words : 0, totalWords: words,
      metering: {inputTokens: metered ? 320 : 0, outputTokens: metered ? 16 : 0}})
  }
  task.markdown = `# PaperCraft · Simulator\n\n${text}\n`
  return {markdownUrl: 'md'}
}

// pdf-craft itself is Python/CLI. The remote executor exposes the AsyncPDFCraft HTTP facade in §3.3.
export class UpstreamAdapter {
  readonly mode: 'mock' | 'proxy'
  private readonly base: string
  private readonly samples = new Set<string>()

  constructor(baseUrl: string, private readonly delay = 250) {
    const base = baseUrl.trim().replace(/\/+$/, '')
    this.mode = base ? 'proxy' : 'mock'
    this.base = base && !/\/api(?:\/v1)?$/.test(base) ? base + '/api/v1' : base
  }

  private async fetch(path: string, init: RequestInit = {}) {
    const response = await fetch(this.base + path, {signal: AbortSignal.timeout(30000), ...init, redirect: 'error'})
    if (!response.ok) {
      await response.body?.cancel()
      throw new HttpError([400,404,413,415,422].includes(response.status) ? response.status : 502, 'Upstream request failed')
    }
    return response
  }

  async upload(file: File) {
    if (this.mode === 'mock') {
      const fileId = randomUUID()
      this.samples.add(fileId)
      return {fileId, pageCount: 1}
    }
    const form = new FormData()
    form.append('file', file)
    const response = await this.fetch('/files/upload', {method: 'POST', body: form})
    return uploadSchema.parse(await response.json())
  }

  async page(fileId: string, page: number) {
    if (this.mode === 'proxy') return this.fetch(`/files/${fileId}/pages/${page}`)
    if (!this.samples.has(fileId) || page !== 1) throw new HttpError(404, 'Page not found')
    return new Response(preview, {headers: {'Content-Type': 'image/svg+xml'}})
  }

  async download(task: Execution, format: Format) {
    if (task.remoteId) return this.fetch(`/jobs/${encodeURIComponent(task.remoteId)}/download/${format}`)
    if (format !== 'md' || !task.markdown) throw new HttpError(404, 'Artifact not found')
    return new Response(task.markdown, {headers: {'Content-Type': 'text/markdown; charset=utf-8'}})
  }

  async run(task: Execution): Promise<TranslationJobStatus['artifacts']> {
    if (this.mode === 'mock') return simulate(task, this.delay)
    // Finish acquiring the id even if cancelled during POST, so the remote job can be stopped.
    const start = await this.fetch('/jobs', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(task.request)})
    const initial = statusSchema.parse(await start.json())
    if (initial.jobId === '.' || initial.jobId === '..') throw new Error('Invalid job id')
    task.remoteId = initial.jobId
    const path = `/jobs/${encodeURIComponent(initial.jobId)}`
    let final: TranslationJobStatus | undefined
    function update(status: TranslationJobStatus) {
      if (status.jobId !== initial.jobId || status.workflow !== task.request.workflow) throw new Error('Unexpected upstream job')
      if (['completed','failed','cancelled'].includes(status.status)) final = status
      else task.progress(status)
    }
    const parser = createParser({onEvent: ({event, data}) => {
      if (final) return
      switch (event) {
        case 'progress': case 'completed': case 'cancelled': update(statusSchema.parse(JSON.parse(data))); break
        case 'metadata': task.metadata(metadataSchema.parse(JSON.parse(data))); break
        case 'paragraph': task.paragraph(paragraphSchema.parse(JSON.parse(data))); break
        case 'error': throw new Error('Upstream failure')
      }
    }})
    try {
      task.signal.throwIfAborted()
      update(initial)
      if (!final) {
        const response = await this.fetch(path + '/events', {signal: task.signal, headers: {Accept: 'text/event-stream'}})
        if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) {
          await response.body?.cancel()
          throw new Error('Expected SSE')
        }
        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        try {
          while (!final) {
            const chunk = await reader.read()
            if (chunk.done) break
            parser.feed(decoder.decode(chunk.value, {stream: true}))
          }
        } finally { await reader.cancel().catch(() => {}) }
      }
      if (!final || final.status === 'failed') throw new Error('Incomplete upstream job')
      if (final.status === 'cancelled') throw new DOMException('Cancelled', 'AbortError')
      task.progress(final)
      return final.artifacts
    } finally {
      if (!final) {
        // Do not forward arbitrary upstream errors, credentials or artifact URLs to browsers.
        void this.fetch(path + '/cancel', {method: 'POST'}).then(r => r.body?.cancel()).catch(() => {})
      }
    }
  }
}
