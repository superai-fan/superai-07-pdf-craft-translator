import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { once } from 'node:events'
import { pipeline } from 'node:stream/promises'
import { JobQueue } from './queue.js'
import { HttpError, batchSchema, formats, presetSchema, requestSchema, type Format, type Preset } from './schema.js'
import { UpstreamAdapter } from './upstreamAdapter.js'

interface Options { upstreamBaseUrl?: string; concurrency?: number; stepMs?: number; port?: number }

function send(res: ServerResponse, code: number, data?: unknown) {
  res.writeHead(code, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'})
  res.end(JSON.stringify(data))
}
async function body(req: IncomingMessage, limit: number) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new HttpError(413, 'Request too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
async function json(req: IncomingMessage): Promise<unknown> {
  const bytes = await body(req, 256 * 1024)
  try { return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)) }
  catch { throw new HttpError(400, 'Invalid JSON') }
}
async function upload(req: IncomingMessage) {
  const bytes = await body(req, 64 * 1024 * 1024)
  const form = await new Response(new Uint8Array(bytes), {headers: {'Content-Type': req.headers['content-type'] ?? ''}})
    .formData().catch(() => { throw new HttpError(400, 'Expected multipart form') })
  const file = form.get('file')
  if (!(file instanceof File) || !file.size) throw new HttpError(400, 'Missing file')
  const header = await file.slice(0, 5).text()
  if (!(/\.pdf$/i.test(file.name) && header === '%PDF-' || /\.epub$/i.test(file.name) && header.startsWith('PK') || /\.pcex$/i.test(file.name))) {
    throw new HttpError(415, 'Expected PDF, EPUB or .pcex')
  }
  return file
}
async function relay(res: ServerResponse, response: Response, format?: Format) {
  const type = response.headers.get('content-type') ?? 'application/octet-stream'
  if (!response.body || (!format && !type.startsWith('image/'))) {
    await response.body?.cancel()
    throw new HttpError(502, 'Invalid upstream response')
  }
  res.setHeader('Content-Type', type)
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
  if (format) res.setHeader('Content-Disposition', `attachment; filename="papercraft.${format}"`)
  await pipeline(response.body, res)
}

export function createBridge(options: Options = {}) {
  const adapter = new UpstreamAdapter(options.upstreamBaseUrl ?? process.env.UPSTREAM_BASE_URL ?? '', options.stepMs)
  const queue = new JobQueue(adapter, options.concurrency ?? 1)
  const presets = new Map<string, Preset>()

  async function route(req: IncomingMessage, res: ServerResponse) {
    const {method, headers} = req
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (headers.origin) {
      if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(headers.origin)) throw new HttpError(403, 'Origin not allowed')
      res.setHeader('Access-Control-Allow-Origin', headers.origin)
      res.setHeader('Vary', 'Origin')
    }
    if (method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Last-Event-ID')
      return send(res, 204)
    }
    const path = (req.url ?? '').split('?')[0].replace(/^\/api\/v1\//, '/api/')
    if (path === '/api/health' && method === 'GET') {
      return send(res, 200, {status: 'ok', upstream: adapter.mode, queue: queue.metrics()})
    }
    if (path === '/api/presets') {
      if (method === 'GET') return send(res, 200, [...presets.values()])
      if (method === 'POST') {
        const input = presetSchema.safeParse(await json(req))
        if (!input.success) throw new HttpError(400, 'Invalid preset')
        const preset = {id: randomUUID(), ...input.data}
        presets.set(preset.id, preset)
        return send(res, 201, preset)
      }
    }
    const preset = path.match(/^\/api\/presets\/([^/]+)$/)
    if (preset && method === 'DELETE') {
      if (!presets.delete(preset[1])) throw new HttpError(404, 'Preset not found')
      return send(res, 204)
    }
    if (path === '/api/files/upload' && method === 'POST') {
      const result = await adapter.upload(await upload(req))
      const pagePreviewUrls = Array.from({length: Math.min(result.pageCount, 10000)}, (_, i) => `/api/files/${result.fileId}/pages/${i + 1}`)
      return send(res, 201, {...result, pagePreviewUrls})
    }
    const page = path.match(/^\/api\/files\/([\w-][\w.-]*)\/pages\/([1-9]\d*)$/)
    if (page && method === 'GET' && Number.isSafeInteger(+page[2])) return relay(res, await adapter.page(page[1], +page[2]))
    if (path === '/api/jobs') {
      if (method === 'GET') return send(res, 200, queue.list())
      if (method === 'POST') {
        const input = requestSchema.safeParse(await json(req))
        if (!input.success) throw new HttpError(400, 'Invalid translation request')
        return send(res, 202, queue.enqueueBatch([input.data])[0])
      }
    }
    if (path === '/api/batch' && method === 'POST') {
      const input = batchSchema.safeParse(await json(req))
      if (!input.success) {
        const issue = input.error.issues[0]
        const status = issue?.code === 'too_big' && issue.path.length === 0 ? 413 : 400
        throw new HttpError(status, status === 413 ? 'Batch too large' : 'Invalid translation batch')
      }
      const jobs = queue.enqueueBatch(input.data)
      return send(res, 201, {batchId: randomUUID(), jobIds: jobs.map(job => job.jobId), jobs})
    }
    const match = path.match(/^\/api\/jobs\/([^/]+)(?:\/(cancel|events|download\/(md|pdf|epub|pcex)))?$/)
    if (match) {
      const [, id, action, format] = match
      const job = queue.get(id)
      if (!action && method === 'GET') return send(res, 200, job.state)
      if (action === 'cancel' && method === 'POST') return send(res, 200, job.cancel())
      if (action === 'events' && method === 'GET') return job.stream(res, Number(req.headers['last-event-id']) || 0)
      if (format && method === 'GET') {
        const ext = format as Format
        if (!job.state.artifacts[formats[ext]]) throw new HttpError(404, 'Artifact not found')
        return relay(res, await adapter.download(job.task, ext), ext)
      }
    }
    throw new HttpError(404, 'Not found')
  }
  const server = createServer((req, res) => {
    route(req, res).catch(error => {
      if (res.headersSent) return res.destroy()
      if (error instanceof HttpError) return send(res, error.status, {error: error.message})
      send(res, 502, {error: 'Bridge request failed'})
    })
  })
  return Object.assign(server, {shutdown: () => { queue.shutdown(); server.close() }})
}

export async function startBridge(options: Options = {}) {
  const server = createBridge(options)
  server.listen(options.port ?? 8787, '127.0.0.1')
  await once(server, 'listening')
  return server
}
