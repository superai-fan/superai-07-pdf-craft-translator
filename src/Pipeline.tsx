import { useRef, useState } from 'react'
import { ChevronDown, ChevronRight, CloudUpload, FileText, FolderOpen, Layers3, ListTree, Play, SlidersHorizontal, Square, X } from 'lucide-react'
import type {TranslationJobRequest as Request} from './contract'
import {backends, type Doc, type T} from './model'
import {outline} from './demo'

interface Props {
  t:T; files:Doc[]; doc?:Doc; select:(doc:Doc)=>void; remove:(file:Doc)=>void; upload:(files:File[])=>void; batchCount:number; runningFiles:Doc[]
  config:Request; change:(v:Partial<Request>)=>void; range:string; setRange:(s:string)=>void
  page:number; jump:(p:number)=>void; busy:boolean; pending:boolean; run:()=>void; cancel:()=>void; demo:boolean; openBatch:()=>void
}
export function Pipeline({t,files,doc,select,remove,upload,config:r,change,range,setRange,page,jump,busy,pending,run,cancel,demo,batchCount,runningFiles,openBatch}:Props){
  const input=useRef<HTMLInputElement>(null)
  const [drag,setDrag]=useState(false)
  const [advanced,setAdvanced]=useState(false)
  const [expanded,setExpanded]=useState(false)
  const locked=busy||pending
  const field=(name:keyof Request,label:string,options:Record<string,string>)=><label>{label}<select value={String(r[name])} onChange={e=>change({[name]:typeof r[name]==='number'?Number(e.target.value):e.target.value})}>
    {!Object.hasOwn(options,String(r[name]))&&<option value={String(r[name])}>{String(r[name])}</option>}
    {Object.entries(options).map(([k,v])=><option value={k} key={k}>{v}</option>)}
  </select></label>
  const toggle=(key:keyof Request,label:string)=><label className="switch-row">{label}<input type="checkbox" checked={!!r[key]} onChange={e=>change({[key]:e.target.checked})}/></label>
  const archive=r.workflow.startsWith('pcex')
  return <aside className="pipeline">
    <div className="left-scroll">
      <section>
        <h2><FolderOpen/>{t('文档队列','Documents')}<span className="counter">{files.length}</span></h2>
        <input ref={input} hidden multiple type="file" accept=".pdf,.pcex,.epub" onChange={e=>{upload(Array.from(e.target.files??[]));e.target.value=''}}/>
        <button className={'drop '+(drag?'drag':'')} disabled={locked} onClick={()=>input.current?.click()} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);if(!locked)upload(Array.from(e.dataTransfer.files))}}>
          <CloudUpload size={20}/><span>{t('点击或拖拽文件至此','Click or drop a file here')}</span><small>PDF · EPUB · PCEX</small>
        </button>
        {batchCount>0&&<button className="batch-open secondary" onClick={openBatch} disabled={locked}><Layers3 size={15}/>{t('批量提交','Batch submit')} ({batchCount})</button>}
        {files.map(f=><div key={f.fileId} className={'file-row '+(f===doc?'chosen':'')}>
          <button onClick={()=>select(f)} disabled={locked} title={f.name}><FileText size={19}/><span className="min-w-0 text-left"><b className="truncate block">{f.name}</b><small>{f.pages} {t('页','pages')} · {f.size}</small></span></button>
          <button className="icon" disabled={locked||runningFiles.includes(f)} aria-label={t('移除','Remove')+' '+f.name} onClick={()=>remove(f)}><X size={14}/></button>
        </div>)}
        {doc&&<><button className="fold" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{archive?<Layers3/>:<ListTree/>}{archive?t('归档图层','Archive layers'):t('文档大纲','Document outline')}{expanded?<ChevronDown/>:<ChevronRight/>}</button>
          {expanded&&<div className="outline">
            {archive&&<label>{t('翻译图层 ID','Translation layer ID')}<input disabled={locked} value={r.translationId??''} onChange={e=>change({translationId:e.target.value||undefined})} placeholder={demo?'zh-v1':t('自动','Automatic')}/></label>}
            {demo?outline.map((o,i)=><button className={page===i+1?'text-lime':''} key={o.en} onClick={()=>jump(i+1)}>{t(o.zh,o.en)}</button>):<input aria-label={t('页码','Page')} type="number" min={1} max={doc.pages} value={page} onChange={e=>jump(+e.target.value)}/>}
          </div>}</>}
      </section>
      <section>
        <h2><SlidersHorizontal/>{t('工作流配置','Pipeline settings')}</h2>
        <fieldset className="form-stack" disabled={locked}>
          {r.workflow.startsWith('pdf_')&&field('ocrBackend',t('OCR 引擎','OCR backend'),backends(t))}
          {r.workflow!=='pdf_extract_pcex'&&<>
            {field('targetLanguage',t('目标语言','Target language'),{zh:t('简体中文','Simplified Chinese'),en:t('英语','English'),...(!demo?{ja:t('日语','Japanese'),de:t('德语','German'),fr:t('法语','French')}:{} as Record<string,string>)})}
            {field('renderMode',t('译文模式','Render mode'),{source:t('仅原文','Source only'),replace:t('仅译文','Translation only'),bilingual:t('双语对照','Bilingual'),bilingual_text:t('双语纯文本','Bilingual text')})}
          </>}
          <div className="grid grid-cols-2 gap-3">
            <label>{t('页码范围','Page range')}<input value={range} placeholder={t('全部页','All pages')} onChange={e=>setRange(e.target.value)}/></label>
            {field('dpi',t('分辨率','Resolution'),{150:'150 DPI',200:'200 DPI',300:'300 DPI',400:'400 DPI',600:'600 DPI'})}
          </div>
          <div className="toggles">
            <label className="switch-row">{t('识别脚注','Footnotes')}<input type="checkbox" checked={r.footnotesMode!=='off'} onChange={e=>change({footnotesMode:e.target.checked?'algorithm':'off'})}/></label>
            {toggle('renderInlineFormulas',t('渲染公式','Render formulas'))}
          </div>
          <button className="fold advanced" aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}>{t('高级选项','Advanced options')}{advanced?<ChevronDown/>:<ChevronRight/>}</button>
          {advanced&&<>
            {field('footnotesMode',t('脚注模式','Footnote mode'),{off:t('关闭','Off'),algorithm:t('算法','Algorithm'),refined:t('JEV + 大模型优化','JEV + LLM refinement')})}
            {field('ocrSize',t('OCR 尺寸','OCR size'),{tiny:'tiny',small:'small',base:'base',large:'large',gundam:'gundam'})}
            {field('submitKind',t('译文写入方式','Submit kind'),{replace:t('替换','Replace'),append_text:t('追加文本','Append text'),append_block:t('追加段落','Append block')})}
            <label>{t('上下文窗口','Context window')}<input type="number" min={1} max={12} value={r.window} onChange={e=>change({window:Math.min(12,Math.max(1,Math.round(+e.target.value)))})}/></label>
            {toggle('extractBookMetadata',t('目录与元数据分析','TOC & metadata'))}{toggle('includesCover',t('包含封面','Include cover'))}{toggle('withAnchored',t('翻译图表标签','Translate captions'))}{toggle('withFurniture',t('翻译页眉页脚','Translate page furniture'))}{toggle('ignorePdfFillErrors',t('忽略 PDF 填充错误','Ignore PDF fill errors'))}{toggle('savePcex',t('保存 .pcex 归档','Save .pcex'))}
          </>}
        </fieldset>
      </section>
    </div>
    <div className="run-bar"><button className={busy?'secondary':'primary'} onClick={busy?cancel:run} disabled={pending||(!doc&&demo)}>{busy?<Square size={16}/>:<Play size={16} fill="currentColor"/>}{busy?t('停止任务','Stop job'):t('开始运行','Run job')}</button></div>
  </aside>
}
