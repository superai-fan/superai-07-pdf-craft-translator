import { once } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TranslationJobStatus as Status } from '../../src/contract.js'
import { startBridge } from '../src/server.js'

const servers: Awaited<ReturnType<typeof startBridge>>[] = []
async function listen(options: Parameters<typeof startBridge>[0] = {}) {
  const server = await startBridge({port: 0, stepMs: 15, upstreamBaseUrl: '', ...options})
  servers.push(server)
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw Error('Missing TCP address')
  return `http://127.0.0.1:${addr.port}/api`
}
afterEach(async () => {
  for (const server of servers.splice(0).reverse()) {
    const closed = once(server, 'close')
    server.shutdown()
    server.closeAllConnections()
    await closed
  }
})
const job = {fileId: 'document', workflow: 'pdf_to_markdown', ocrBackend: 'deepseek-ocr-local'}
function post(url: string, input?: unknown) {
  return fetch(url, {method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(input)})
}
async function enqueue(base: string, input = job): Promise<Status> {
  const res = await post(`${base}/jobs`, input)
  expect(res.status).toBe(202)
  return res.json()
}
async function upload(base: string) {
  const body = new FormData()
  body.append('file', new File(['%PDF-1.7\n'], 'paper.pdf', {type:'application/pdf'}))
  const res = await fetch(base + '/files/upload', {method: 'POST', body})
  expect(res.status).toBe(201)
  return res.json() as Promise<{fileId: string; pageCount: number; pagePreviewUrls: string[]}>
}
function frames(sse: string) {
  return sse.trim().split('\n\n').map(frame => {
    const [id, event, data] = frame.split('\n')
    return {id: Number(id.slice(4)), event: event.slice(7), data: JSON.parse(data.slice(6))}
  })
}

describe('PaperCraft HTTP bridge', () => {
  it('exposes both route prefixes, queue capacity, and loopback CORS', async () => {
    const base = await listen()
    const origin = 'http://localhost:5173'
    const res = await fetch(base + '/health', {headers: {origin}})
    expect(res.headers.get('access-control-allow-origin')).toBe(origin)
    const health = await res.json()
    expect(health).toEqual({status:'ok', upstream:'mock', queue:{running:0, queued:0, total:0, concurrency:1}})
    expect(await (await fetch(base + '/v1/health')).json()).toEqual(health)
    const preflight = await fetch(base + '/jobs', {method:'OPTIONS', headers:{origin:'http://127.0.0.1:5173'}})
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:5173')
    expect(preflight.headers.get('vary')).toBe('Origin')
    expect(preflight.headers.get('access-control-allow-methods')).toContain('DELETE')
    expect(preflight.headers.get('access-control-allow-headers')).toContain('Last-Event-ID')
    expect((await fetch(base + '/health', {headers:{origin:'https://example.org'}})).status).toBe(403)
  })

  it('rejects malformed JSON, invalid UTF-8 and non-object payloads without mutating state', async () => {
    const base = await listen()
    for (const path of ['/jobs', '/presets']) {
      const url = base + path
      for (const body of ['{"unfinished":', new Uint8Array([34, 255, 34])]) {
        const res = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json'}, body})
        expect(res.status).toBe(400)
        expect(await res.json()).toEqual({error:'Invalid JSON'})
      }
      for (const invalid of [null, [], {}]) expect((await post(url, invalid)).status).toBe(400)
      expect(await (await fetch(url)).json()).toEqual([])
    }
  })

  it('returns 404 for missing job resources, cancellation and preset deletion', async () => {
    const base = await listen()
    const url = base + '/jobs/missing'
    for (const suffix of ['', '/events', '/download/md']) expect((await fetch(url + suffix)).status).toBe(404)
    expect((await post(url + '/cancel')).status).toBe(404)
    expect((await fetch(base + '/presets/missing', {method:'DELETE'})).status).toBe(404)
  })

  it('releases a disconnected SSE subscriber and heartbeat before idempotent cancellation', async () => {
    const base = await listen({stepMs: 10000})
    const url = `${base}/jobs/${(await enqueue(base)).jobId}`
    const intervals = vi.spyOn(globalThis, 'setInterval')
    const clear = vi.spyOn(globalThis, 'clearInterval')
    try {
      const request = once(servers.at(-1)!, 'request')
      const stream = await fetch(url + '/events')
      const [, response] = await request
      const closed = once(response, 'close')
      const heartbeat = intervals.mock.calls.findIndex(([, ms]) => ms === 15000)
      expect(heartbeat).toBeGreaterThanOrEqual(0)
      await stream.body!.cancel()
      await closed
      expect(clear).toHaveBeenCalledWith(intervals.mock.results[heartbeat].value)
      const write = vi.spyOn(response, 'write')
      expect((await (await fetch(url)).json()).status).not.toBe('cancelled')
      const cancelled = await (await post(url + '/cancel')).json()
      expect(cancelled).toMatchObject({status:'cancelled', artifacts:{}})
      expect(await (await post(url + '/cancel')).json()).toEqual(cancelled)
      expect(write).not.toHaveBeenCalled()
      expect((await fetch(url + '/download/md')).status).toBe(404)
      const events = frames(await (await fetch(url + '/events')).text())
      expect(events.filter(e => e.event === 'cancelled')).toHaveLength(1)
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('creates, lists and deletes typed presets; rejects invalid options', async () => {
    const url = await listen() + '/presets'
    const preset = {name: 'Research', config: {targetLanguage:'zh', window:3}}
    const created = await post(url, preset)
    expect(created.status).toBe(201)
    const stored = await created.json()
    expect(stored).toEqual({...preset, id:expect.any(String)})
    expect(await (await fetch(url)).json()).toEqual([stored])
    for (const config of [{}, {window:0}, {dpi:300, fileId:'other'}, {withAnchored:1}]) {
      expect((await post(url, {...preset, config})).status).toBe(400)
    }
    expect((await fetch(`${url}/${stored.id}`, {method:'DELETE'})).status).toBe(204)
    expect(await (await fetch(url)).json()).toEqual([])
    expect((await fetch(`${url}/${stored.id}`, {method:'DELETE'})).status).toBe(404)
  })

  it('checks schema constraints, unknown ids and upload format before scheduling', async () => {
    const base = await listen()
    for (const patch of [{fileId:''}, {workflow:'unknown'}, {ocrBackend:null}, {dpi:601}, {pageIndexes:[0]}, {window:13}]) {
      expect((await post(base + '/jobs', {...job, ...patch})).status).toBe(400)
    }
    const body = new FormData()
    body.append('file', new File(['not a pdf'], 'paper.pdf'))
    expect((await fetch(base + '/files/upload', {method:'POST',body})).status).toBe(415)
    expect(await (await fetch(base + '/jobs')).json()).toEqual([])
  })

  it('accepts a bounded batch and returns one status per enqueued job', async () => {
    const base = await listen({stepMs: 1000})
    const batch = [job, {...job, fileId: 'second-document'}]
    const res = await post(base + '/batch', batch)
    expect(res.status).toBe(201)
    const body = await res.json() as {batchId: string; jobIds: string[]; jobs: Status[]}
    expect(body.jobIds).toEqual(body.jobs.map(item => item.jobId))
    expect(new Set(body.jobIds).size).toBe(2)
    for (const id of body.jobIds) {
      expect((await (await fetch(`${base}/jobs/${id}`)).json()).jobId).toBe(id)
    }
    expect(body.batchId).toEqual(expect.any(String))
    expect(body.jobs).toHaveLength(batch.length)
    expect(body.jobs.map(item => item.jobId)).toEqual(expect.arrayContaining([expect.any(String), expect.any(String)]))
    expect(body.jobs.map(item => item.workflow)).toEqual([job.workflow, job.workflow])
    expect(await (await fetch(base + '/jobs')).json()).toEqual(expect.arrayContaining(body.jobs.map(item => expect.objectContaining({jobId: item.jobId, workflow: item.workflow}))))

    const prefixed = await post(base + '/v1/batch', [job])
    expect(prefixed.status).toBe(201)
    expect((await prefixed.json()).jobs).toHaveLength(1)
  })

  it('rejects empty, malformed, invalid and oversized batches without enqueueing', async () => {
    const base = await listen()
    const url = base + '/batch'
    for (const input of [[], null, {}, [null], [job, {}], [{...job, extra:true}], [{...job, workflow: 'unknown'}], [{...job, dpi: 601}]]) {
      const res = await post(url, input)
      expect(res.status).toBe(400)
    }
    const malformed = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json'}, body:'{"jobs":'})
    expect(malformed.status).toBe(400)
    expect(await (await fetch(base + '/jobs')).json()).toEqual([])

    const oversized = await post(url, Array.from({length: 101}, (_, index) => ({...job, fileId: `document-${index}`})))
    expect(oversized.status).toBe(413)
    expect(await (await fetch(base + '/jobs')).json()).toEqual([])
  })

  it('rejects empty bodies and invalid UTF-8 in otherwise valid batches on both prefixes', async () => {
    const base = await listen()
    const bytes = new TextEncoder().encode(JSON.stringify([{...job, fileId:'~'}]))
    bytes[bytes.indexOf(0x7e)] = 0xff // A permissive decoder would accept a replacement character as an ID.
    for (const path of ['/batch', '/v1/batch']) {
      for (const body of ['', '   ', bytes]) {
        const response = await fetch(base + path, {method:'POST', headers:{'Content-Type':'application/json'}, body})
        expect(response.status).toBe(400)
        expect(await response.json()).toEqual({error:'Invalid JSON'})
      }
    }
    expect(await (await fetch(base + '/jobs')).json()).toEqual([])
  })

  it('rejects a batch atomically when the queue has insufficient capacity', async () => {
    const base = await listen({stepMs: 10000})
    const first = await enqueue(base)
    expect((await post(base + '/batch', Array(100).fill(job))).status).toBe(429)
    expect(await (await fetch(base + '/jobs')).json()).toEqual([expect.objectContaining({jobId:first.jobId})])
  })

  it('streams before completion, replays by id and only serves available artifacts', async () => {
    const base = await listen({stepMs: 70})
    const file = await upload(base)
    expect(file.pageCount).toBe(1)
    const image = await fetch(new URL(file.pagePreviewUrls[0], base))
    expect(image.headers.get('content-type')).toContain('image/')
    expect(await image.text()).toContain('simulated')
    expect((await fetch(`${base}/files/${file.fileId}/pages/2`)).status).toBe(404)
    const initial = await enqueue(base, {...job, fileId:file.fileId})
    expect(initial).toMatchObject({status:'queued',progressPercent:0,artifacts:{},workflow:job.workflow})
    const url = `${base}/jobs/${initial.jobId}`
    const res = await fetch(url + '/events')
    expect(res.headers.get('content-type')).toContain('text/event-stream')
    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let text = decoder.decode((await reader.read()).value, {stream:true})
    expect(text).toContain('event: log')
    expect((await (await fetch(url)).json()).status).not.toBe('completed')
    for (;;) {
      const {done, value} = await reader.read()
      if (done) break
      text += decoder.decode(value, {stream:true})
    }
    const events = frames(text)
    expect(events.map(e => e.event)).toEqual(expect.arrayContaining(['log','progress','metadata','paragraph','completed']))
    expect(events.find(e => e.event === 'paragraph')?.data.regions[0].page.pageIndex).toBe(1)
    const final = events.at(-1)!
    expect(final.event).toBe('completed')
    expect(final.data).toMatchObject({jobId:initial.jobId, status:'completed', progressPercent:100})
    expect(await (await fetch(url)).json()).toEqual(final.data)
    const replay = await fetch(url + '/events', {headers:{'Last-Event-ID':String(final.id - 1)}})
    expect(frames(await replay.text())).toEqual([final])
    expect(await (await post(url + '/cancel')).json()).toEqual(final.data)
    expect(await (await fetch(new URL(final.data.artifacts.markdownUrl, base))).text()).toContain('Simulator')
    expect((await fetch(url + '/download/pdf')).status).toBe(404)
  })

  it('cancels waiting and active tasks without starving the next FIFO job', async () => {
    const base = await listen({stepMs: 100})
    const first = await enqueue(base), second = await enqueue(base), third = await enqueue(base)
    expect((await (await fetch(base + '/health')).json()).queue).toMatchObject({running:1,queued:2})
    for (const item of [second, first]) {
      const url = `${base}/jobs/${item.jobId}`
      const stream = await fetch(url + '/events')
      expect((await (await post(url + '/cancel')).json()).status).toBe('cancelled')
      expect(frames(await stream.text()).at(-1)?.event).toBe('cancelled')
    }
    await (await fetch(`${base}/jobs/${third.jobId}/events`)).text()
    const list: Status[] = await (await fetch(base + '/jobs')).json()
    expect(list.map(j => j.status)).toEqual(['cancelled','cancelled','completed'])
  })

  it('proxies §3.3 uploads, previews, streamed content and downloads, preserving local ids', async () => {
    const upstream = await listen()
    const base = await listen({upstreamBaseUrl: new URL(upstream).origin})
    expect((await (await fetch(base + '/health')).json()).upstream).toBe('proxy')
    const file = await upload(base)
    expect((await fetch(new URL(file.pagePreviewUrls[0], base))).status).toBe(200)
    const local = await enqueue(base, {...job, fileId:file.fileId})
    const events = frames(await (await fetch(`${base}/jobs/${local.jobId}/events`)).text())
    const [remote] = await (await fetch(upstream + '/jobs')).json()
    expect(remote.jobId).not.toBe(local.jobId)
    expect(events.some(e => e.event === 'paragraph')).toBe(true)
    expect(events.at(-1)?.data).toMatchObject({jobId:local.jobId,status:'completed'})
    expect(await (await fetch(`${base}/jobs/${local.jobId}/download/md`)).text()).toContain('Simulator')
  })

  it('propagates cancellation to the executor and never simulates an upstream failure', async () => {
    const upstream = await listen({stepMs:1000})
    const base = await listen({upstreamBaseUrl:upstream})
    const local = await enqueue(base)
    await post(`${base}/jobs/${local.jobId}/cancel`)
    await vi.waitFor(async () => {
      const [remote] = await (await fetch(upstream + '/jobs')).json()
      expect(remote?.status).toBe('cancelled')
    })
    const bad = await listen({upstreamBaseUrl:upstream + '/missing'})
    const failed = await enqueue(bad)
    const events = frames(await (await fetch(`${bad}/jobs/${failed.jobId}/events`)).text())
    expect(events.at(-1)).toMatchObject({event:'error',data:{status:'failed',artifacts:{}}})
  })
})
