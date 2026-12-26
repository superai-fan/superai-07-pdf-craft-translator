import { Check, CircleAlert, Play, RotateCcw, Trash2, X } from 'lucide-react'
import { Modal } from './Settings'
import { formats, extension, type Format, type BatchItem, type T } from './model'

export function Batch({ items, close, submit, retry, clearCompleted, submitting, offline, download, t }: {
  submitting: boolean
  offline: boolean
  download: (jobId: string, format: Format) => string
  items: BatchItem[]
  close: () => void
  submit: () => void
  retry: (fileId: string) => void
  clearCompleted: () => void
  t: T
}) {
  const errors = {
    submission: t('提交失败，请检查本地服务和队列容量。', 'Submission failed. Check the bridge and queue capacity.'),
    processing: t('处理失败或已取消。', 'Processing failed or was cancelled.'),
    missing: t('本地服务已不再保留此任务。', 'The bridge no longer has this job.'),
    range: t('页码范围超出此文档。', 'Invalid page range for this document.'),
  }
  const queued = items.filter(item => item.status === 'queued').length
  const failed = items.filter(item => item.status === 'failed').length
  const completed = items.filter(item => item.status === 'completed').length
  return <Modal title={t('批量提交', 'Batch submission')} close={close} t={t}>
    <div className="modal-scroll batch-modal">
      <div className="batch-summary"><span>{items.length} {t('个文档', 'documents')}</span><span className="text-lime">{completed} {t('已完成', 'completed')}</span><span>{queued} {t('待提交', 'queued')}</span>{failed > 0 && <span className="error">{failed} {t('失败', 'failed')}</span>}</div>
      {offline && <p role="alert" className="notice error">{t('无法获取进度，正在重连…', 'Progress unavailable. Reconnecting…')}</p>}
      {!items.length && <p className="muted">{t('请先添加文档。', 'Add documents first.')}</p>}
      <div className="batch-list" aria-live="polite">{items.map(item => <div className="batch-item" key={item.doc.fileId}>
        <div className="batch-file"><strong className="truncate">{item.doc.name}</strong><small>{item.doc.pages} {t('页', 'pages')} · {item.attempts} {t('次尝试', 'attempts')}</small></div>
        <span className={`batch-status ${item.status}`}>{item.status === 'completed' ? <Check size={14} /> : item.status === 'failed' ? <CircleAlert size={14} /> : null}{item.status === 'queued' ? t('待提交', 'Queued') : item.status === 'running' ? t('运行中', 'Running') : item.status === 'completed' ? t('已完成', 'Completed') : t('失败', 'Failed')}</span>
        {item.status === 'failed' && <button className="icon" disabled={submitting} aria-label={t('重试', 'Retry') + ' ' + item.doc.name} onClick={() => retry(item.doc.fileId)}><RotateCcw size={15} /></button>}
        {item.job && item.status === 'completed' && <div className="flex gap-2 text-cyan">{formats.map(format =>
          item.job!.artifacts?.[`${format}Url`] && <a key={format} href={download(item.job!.jobId, format)} download>.{extension(format)}</a>
        )}</div>}
        {item.error && <small className="batch-error">{errors[item.error]}</small>}
      </div>)}</div>
    </div>
    <div className="modal-actions batch-actions">
      <button className="secondary" disabled={!completed} onClick={clearCompleted}><Trash2 size={16} />{t('清除已完成', 'Clear completed')}</button>
      <button className="secondary" onClick={close}><X size={16} />{t('关闭', 'Close')}</button>
      <button className="primary" disabled={!queued || submitting} onClick={() => submit()}><Play size={16} fill="currentColor" />{t('提交队列', 'Submit queue')} ({queued})</button>
    </div>
  </Modal>
}
