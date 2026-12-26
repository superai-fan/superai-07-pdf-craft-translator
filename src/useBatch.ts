import { useEffect, useState } from 'react'
import type { bridge } from './api'
import type { TranslationJobRequest, TranslationJobStatus } from './contract'
import { simulate } from './demo'
import { fileFlow, pageRange, sample, type BatchItem, type Doc } from './model'

const queued = (doc: Doc): BatchItem => ({doc, status: 'queued', attempts: 0})

function updateStatus(item: BatchItem, job: TranslationJobStatus): BatchItem {
  const status = job.status === 'completed' ? 'completed' :
    job.status === 'failed' || job.status === 'cancelled' ? 'failed' : 'running'
  return {...item, status, job, error: status === 'failed' ? 'processing' : undefined}
}

export function useBatch(api: ReturnType<typeof bridge>, demo: boolean, request: TranslationJobRequest, range: string) {
  // Keep the library independent of queue visibility: clearing a row must not delete the document
  // or put it back into the queue when a different document is added.
  const [rows, setRows] = useState<BatchItem[]>(() => [queued(sample)])
  const [submitting, setSubmitting] = useState(false)
  const [offline, setOffline] = useState(false)
  const tracking = rows.some(row => row.status === 'running' && row.job)

  useEffect(() => {
    if (!tracking) return
    let stopped = false
    let timer: number
    async function refresh() {
      try {
        // One request per tick, rather than an EventSource connection for every queued job.
        const jobs = new Map((await api.jobs()).map(job => [job.jobId, job]))
        if (stopped) return
        setOffline(false)
        setRows(current => current.map(row => {
          if (row.status !== 'running' || !row.job) return row
          const job = jobs.get(row.job.jobId)
          return job ? updateStatus(row, job) : {...row, status: 'failed', error: 'missing'}
        }))
      } catch {
        if (!stopped) setOffline(true)
      }
      if (!stopped) timer = window.setTimeout(refresh, 1000)
    }
    void refresh()
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [api, tracking])

  async function submit(retryId?: string) {
    if (submitting) return
    const selected = rows.filter(row => retryId === undefined ? row.status === 'queued' :
      row.status === 'failed' && row.doc.fileId === retryId)
    if (!selected.length) return
    const updates = new Map<string, BatchItem>()
    const requests: TranslationJobRequest[] = []
    for (const {doc, attempts} of selected) {
      const row: BatchItem = {doc, attempts: attempts + 1, status: 'running'}
      updates.set(doc.fileId, row)
      const fallback = fileFlow(doc.name)
      const workflow = request.workflow.split('_')[0] === fallback.split('_')[0] ? request.workflow : fallback
      try {
        requests.push({...request, fileId: doc.fileId, workflow, pageIndexes: pageRange(range, doc.pages)})
      } catch {
        updates.set(doc.fileId, {...row, status: 'failed', error: 'range'})
      }
    }
    const started = rows.map(row => updates.get(row.doc.fileId) ?? row)
    setRows(started)
    if (!requests.length) return
    setSubmitting(true)
    try {
      const jobs = demo ? requests.map(req => simulate(req, 100)) : (await api.batch(requests)).jobs
      if (jobs.length !== requests.length || jobs.some(job => !job.jobId)) throw Error('Invalid batch response')
      requests.forEach(({fileId}, i) => updates.set(fileId, updateStatus(updates.get(fileId)!, jobs[i])))
    } catch {
      for (const {fileId} of requests) {
        updates.set(fileId, {...updates.get(fileId)!, status: 'failed', error: 'submission'})
      }
    } finally {
      setRows(current => current.map(row => updates.get(row.doc.fileId) ?? row))
      setSubmitting(false)
    }
  }

  return {
    files: rows.map(row => row.doc), items: rows.filter(row => !row.cleared), submitting, submit,
    offline: offline && tracking, tracking,
    reset: (live: boolean) => setRows(live ? [] : [queued(sample)]),
    add: (doc: Doc) => setRows(prev => [...prev.filter(row => row.doc.fileId !== doc.fileId), queued(doc)]),
    remove: (doc: Doc) => setRows(prev => prev.filter(row => row.doc !== doc)),
    clearCompleted: () => setRows(prev => prev.map(row => row.status === 'completed' ? {...row, cleared: true} : row)),
  }
}
