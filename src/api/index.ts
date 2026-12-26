import type { DocumentMetadataView, StreamedParagraph, TranslationJobRequest, TranslationJobStatus } from '../contract'
import type { Format } from '../model'

export const DEFAULT_BRIDGE = 'http://127.0.0.1:8787'
export interface Health {
  status: 'ok'
  upstream: 'mock' | 'proxy'
  queue: {queued: number; running: number; concurrency: number; total: number}
}
export interface Preset {id: string; name: string; config: Partial<Omit<TranslationJobRequest, 'fileId'>>}
type Upload = {fileId:string; pageCount?:number; pages?:unknown[]; pagePreviewUrls?:string[]}
export type Events = {
  status:(s:TranslationJobStatus)=>void
  paragraph:(p:StreamedParagraph)=>void
  metadata:(m:DocumentMetadataView)=>void
  log?:(entry:{message:string})=>void
  error:()=>void
}
export function bridge(address = '') {
  const root = address.trim().replace(/\/+$/, '') || DEFAULT_BRIDGE
  const base = /\/api(?:\/v1)?$/.test(root) ? root : root + '/api'
  const id = encodeURIComponent
  async function request<R>(path:string, init?:RequestInit):Promise<R> {
    const res=await fetch(base+path,init)
    if (!res.ok) throw Error(String(res.status))
    return res.status===204 ? undefined as R : res.json()
  }
  const json=(body:unknown)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const jobs=(job:string)=>`/jobs/${id(job)}`
  return {
    async health() {
      const result = await request<Health>('/health', {signal: AbortSignal.timeout(3500)})
      if (result.status !== 'ok') throw Error('Bridge unavailable')
      return result
    },
    upload(file:File){const data=new FormData();data.append('file',file);return request<Upload>('/files/upload',{method:'POST',body:data})},
    page:(file:string,n:number)=>`${base}/files/${id(file)}/pages/${n}`,
    start:(req:TranslationJobRequest)=>request<TranslationJobStatus>('/jobs',json(req)),
    batch:(requests:TranslationJobRequest[])=>request<{batchId:string; jobIds:string[]; jobs:TranslationJobStatus[]}>('/batch',json(requests)),
    jobs:()=>request<TranslationJobStatus[]>('/jobs'),
    status:(job:string)=>request<TranslationJobStatus>(jobs(job)),
    cancel:(job:string)=>request<TranslationJobStatus>(jobs(job)+'/cancel',{method:'POST'}),
    download:(job:string,format:Format)=>base+jobs(job)+'/download/'+(format==='markdown'?'md':format),
    presets:()=>request<Preset[]>('/presets'),
    savePreset:(preset:Omit<Preset,'id'>)=>request<Preset>('/presets',json(preset)),
    removePreset:(key:string)=>request<void>('/presets/'+id(key),{method:'DELETE'}),
    listen(job:string,events:Events){
      const source = new EventSource(base+jobs(job)+'/events')
      function on<V>(name:string,fn:(data:V)=>void){
        source.addEventListener(name,e=>{
          try { fn(JSON.parse((e as MessageEvent).data)) }
          catch {source.close();events.error()}
        })
      }
      on('progress',events.status); on('paragraph',events.paragraph); on('metadata',events.metadata)
      if (events.log) on('log',events.log)
      const finish = (status:TranslationJobStatus)=>{source.close();events.status(status)}
      on('completed', finish); on('cancelled', finish)
      source.onerror=e=>{
        // A named server error carries status JSON; a transport error has no data.
        if (e instanceof MessageEvent) {
          try { finish(JSON.parse(e.data)); return } catch { /* recover via status */ }
        }
        source.close();events.error()
      }
      return ()=>source.close()
    }
  }
}
