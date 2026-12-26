import { randomUUID } from 'node:crypto'
import type { ServerResponse } from 'node:http'
import type { TranslationJobRequest, TranslationJobStatus as Status } from '../../src/contract.js'
import { formats, HttpError, MAX_BATCH_SIZE } from './schema.js'
import { UpstreamAdapter, type Execution } from './upstreamAdapter.js'

const timestamp = () => new Date().toISOString()

export class Job {
  readonly id = randomUUID()
  readonly task: Execution
  private readonly controller = new AbortController()
  private readonly clients = new Set<ServerResponse>()
  private readonly history: string[] = []
  private sequence = 0
  state: Status

  constructor(request: TranslationJobRequest) {
    const now = timestamp()
    this.state = {jobId: this.id, workflow: request.workflow, status: 'queued', progressPercent: 0,
      processedWords: 0, totalWords: null, metering: {inputTokens: 0, outputTokens: 0}, artifacts: {}, createdAt: now, updatedAt: now}
    this.task = {
      request, signal: this.controller.signal,
      progress: ({status, progressPercent, processedWords, totalWords, metering}) => {
        // Publish completion only once the local download routes are ready.
        if (this.done || status === 'queued') return
        const stage = status === 'completed' ? this.state.status : status
        this.update({status: stage, progressPercent: Math.min(progressPercent, 99), processedWords, totalWords, metering})
      },
      metadata: value => this.emit('metadata', value),
      paragraph: value => this.emit('paragraph', value)
    }
    this.update({status: 'queued'})
  }

  get done() { return ['completed', 'failed', 'cancelled'].includes(this.state.status) }

  private emit(name: string, value: unknown) {
    const frame = `id: ${++this.sequence}\nevent: ${name}\ndata: ${JSON.stringify(value)}\n\n`
    this.history.push(frame)
    if (this.history.length > 1024) this.history.shift()
    for (const client of this.clients) {
      if (!client.write(frame)) client.destroy() // bound buffering; EventSource can resume by id
    }
  }

  private update(patch: Partial<Status>) {
    if (this.done) return
    const previous = this.state.status
    this.state = {...this.state, ...patch, updatedAt: timestamp()}
    const {status} = this.state
    if (previous !== status || !this.sequence) this.emit('log', {message: status})
    this.emit(!this.done ? 'progress' : status === 'failed' ? 'error' : status, this.state)
    if (this.done) for (const client of this.clients) client.end()
  }

  stream(res: ServerResponse, lastId: number) {
    res.writeHead(200, {'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive', 'X-Accel-Buffering': 'no'})
    res.flushHeaders()
    const offset = Math.max(0, lastId - (this.sequence - this.history.length))
    for (const frame of this.history.slice(offset)) res.write(frame)
    if (this.done) return res.end()
    this.clients.add(res)
    const timer = setInterval(() => res.write(': keep-alive\n\n'), 15000)
    res.once('close', () => { clearInterval(timer); this.clients.delete(res) })
  }

  cancel() {
    if (!this.done) {
      this.update({status: 'cancelled'})
      this.controller.abort()
    }
    return this.state
  }

  async run(adapter: UpstreamAdapter) {
    this.update({status: 'preflight'})
    try {
      const available = await adapter.run(this.task)
      const artifacts: Status['artifacts'] = {}
      for (const [format, key] of Object.entries(formats)) {
        if (available[key]) artifacts[key] = `/api/jobs/${this.id}/download/${format}`
      }
      this.update({status: 'completed', progressPercent: 100, artifacts})
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') this.cancel()
      else this.update({status: 'failed', errorMessage: 'Document processing failed'})
    }
  }
}

export class JobQueue {
  private readonly jobs = new Map<string, Job>()
  private running = 0

  constructor(private readonly adapter: UpstreamAdapter, private readonly concurrency: number) {
    if (!Number.isSafeInteger(concurrency) || concurrency < 1) throw new Error('Invalid concurrency')
  }

  list() { return Array.from(this.jobs.values(), j => j.state) }
  metrics() {
    return {queued: this.list().filter(s => s.status === 'queued').length, running: this.running,
      concurrency: this.concurrency, total: this.jobs.size}
  }
  get(id: string) {
    const job = this.jobs.get(id)
    if (!job) throw new HttpError(404, 'Job not found')
    return job
  }
  enqueueBatch(requests: TranslationJobRequest[]) {
    // Check capacity before evicting history or starting any part of the batch.
    const evict = Math.max(0, this.jobs.size + requests.length - MAX_BATCH_SIZE)
    const finished = Array.from(this.jobs.values()).filter(job => job.done)
    if (finished.length < evict) throw new HttpError(429, 'Queue full')
    for (const job of finished.slice(0, evict)) this.jobs.delete(job.id)
    const jobs = requests.map(request => new Job(request))
    for (const job of jobs) this.jobs.set(job.id, job)
    queueMicrotask(() => this.drain())
    return jobs.map(job => job.state)
  }
  private drain() {
    for (const job of this.jobs.values()) {
      if (this.running >= this.concurrency) break
      if (job.state.status !== 'queued') continue
      this.running++
      void job.run(this.adapter).finally(() => { this.running--; this.drain() })
    }
  }
  shutdown() { for (const job of this.jobs.values()) job.cancel() }
}
