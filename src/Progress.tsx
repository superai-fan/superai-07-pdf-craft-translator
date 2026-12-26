import { useState } from 'react'
import {Activity, ArrowDownLeft, ArrowUpRight, BookOpen, Check, CheckCircle2, CircleDashed, Clock3, Download, FileCode2, FileText, History, Layers3, LoaderCircle, ShieldCheck, XCircle} from 'lucide-react'
import type {TranslationJobRequest,TranslationJobStatus as Status} from './contract'
import {formats, extension, workflows, type Format, type T} from './model'

export type RecordItem={name:string;job:Status}
interface Props {t:T; job?:Status; demo:boolean; request:TranslationJobRequest; history:RecordItem[]; preview:(format:Format)=>void}
const icons=[FileCode2,BookOpen,FileText,Layers3]
export function Progress({t,job,demo,request,history,preview}:Props){
  const [show,setShow]=useState(false)
  const p=job?.progressPercent??0
  const done=job?.status==='completed', failed=job?.status==='failed'||job?.status==='cancelled'
  const running=!!job&&!done&&!failed
  const stages=[t('文档预检','Preflight'),t('OCR 提取','OCR extraction'),t('目录与元数据','TOC & metadata'),t('全文翻译','Translation'),t('排版与渲染','Patch & render')]
  const step=done?5:p<6?0:p<24?1:p<32?2:p<91?3:4
  const elapsed=job?Math.max(0,(Date.parse(job.updatedAt)-Date.parse(job.createdAt))/1000):0
  const status=(s?:Status['status'])=>s==='completed'?t('已完成','Completed'):s==='cancelled'?t('已停止','Stopped'):s==='failed'?t('失败','Failed'):s?t('运行中','Running'):t('待运行','Ready')
  const labels=['Markdown','EPUB','PDF',t('提取归档','Archive')]
  return <aside className="progress-pane">
    <section>
      <h2><Activity/>{t('任务进度','Job progress')}<button className={'icon ml-auto '+(show?'text-lime':'')} title={t('任务记录','Job history')} aria-label={t('任务记录','Job history')} aria-expanded={show} onClick={()=>setShow(!show)}><History size={17}/></button></h2>
      {show&&<div className="history">{!history.length&&t('暂无历史任务','No past jobs')}{history.map(({name,job:j},i)=><div key={i}><b className="block truncate">{name}</b>{workflows(t)[j.workflow]} · {status(j.status)}</div>)}</div>}
      <div className="progress-label" aria-live="polite"><span className={failed?'error':job?'text-lime':''}>{done?<CheckCircle2/>:failed?<XCircle/>:running?<LoaderCircle className="animate-spin"/>:<CircleDashed/>}{status(job?.status)}</span><strong>{Math.round(p)}<small>%</small></strong></div>
      <progress title={`${p}%`} aria-label={t('任务进度','Job progress')} max="100" value={p}/>
      <div className="readout"><span>{job?.processedWords.toLocaleString('en')??0} / {job?.totalWords?.toLocaleString('en')??'—'} {t('词','words')}</span><span><Clock3 size={13}/>{isFinite(elapsed)?elapsed.toFixed(1):'—'}s</span></div>
      <ol>{stages.map((label,i)=>{
        const skip=(i===1&&!request.workflow.startsWith('pdf_'))||(i===2&&!request.extractBookMetadata)||(i===3&&(request.renderMode==='source'||request.workflow==='pdf_extract_pcex'))
        const past=step>i, active=i===step&&running
        return <li key={label} className={past?'past':active?'active':''}>
          <i>{past?<Check size={12} strokeWidth={3}/>:active?<LoaderCircle size={14} className="animate-spin"/>:i+1}</i>
          {label}<small>{skip?t('跳过','Skip'):past?(demo?['0.7s','2.2s','0.9s','7.1s','1.1s'][i]:t('完成','Done')):active?t('处理中','Active'):'—'}</small>
        </li>
      })}</ol>
    </section>
    <section className="meter">
      <h2><Layers3/>{t('OCR 用量','OCR usage')}<small className="ml-auto">{t('词元','Tokens')}</small></h2>
      <div className="meter-box">{[job?.metering.inputTokens,job?.metering.outputTokens].map((n,i)=><div key={i}>
        <span>{i?<ArrowUpRight/>:<ArrowDownLeft/>}{i?t('输出','Output'):t('输入','Input')}</span><strong>{(n??0).toLocaleString('en')}</strong>
      </div>)}</div>
      <div className="policy"><ShieldCheck size={15}/>{t('错误策略','Error policy')}<span className="ml-auto">{request.ignorePdfFillErrors?t('忽略填充错误','Skip fill errors'):t('遇错停止','Stop on error')}</span></div>
    </section>
    <section>
      <h2><Download/>{t('导出文件','Export files')}</h2>
      <div className="exports">{formats.map((format,i)=>{
        const Icon=icons[i]
        return <button key={format} aria-haspopup="dialog" disabled={!done||(demo ? format==='pcex'&&!request.savePcex&&request.workflow!=='pdf_extract_pcex' : !job?.artifacts[`${format}Url`])} onClick={()=>preview(format)}>
          <Icon size={19}/><span>{labels[i]}<small>.{extension(format)}</small></span><Download size={14}/>
        </button>
      })}</div>
    </section>
  </aside>
}
