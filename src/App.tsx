import {useEffect, useMemo, useRef, useState} from 'react'
import { Braces, Cable, Check, ChevronDown, CircleAlert, FileText, Github, HelpCircle, Settings as Cog, Workflow, X } from 'lucide-react'
import {bridge} from './api'
import {demoItems,metadata,simulate} from './demo'
import {defaults,fileFlow,initial,pageRange,sample,title,workflows,type Doc,type Format,type T} from './model'
import type {DocumentMetadataView,StreamedParagraph,TranslationJobRequest as Request,TranslationJobStatus as Status,TranslatorSettings,WorkflowType} from './contract'
import {Pipeline} from './Pipeline'
import {Progress,type RecordItem} from './Progress'
import {Reader} from './Reader'
import {Settings} from './Settings'
import {Export} from './Export'
import {Presets} from './Presets'
import {Batch} from './Batch'
import {CommandPalette, Shortcuts, type PaletteAction} from './QuickShortcuts'
import {useBatch} from './useBatch'

function Mark(){return <svg className="brand-mark" width="36" height="36" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true"><path d="M12 2H35L29 10H6L12 2Z M5 12H28L22 20H0L5 12Z"/><path d="M13 16H36L30 24H7L13 16ZM7 26H30L24 34H1L7 26Z"/></svg>}
const isRunning=(j?:Status)=>!!j&&!['completed','cancelled','failed'].includes(j.status)
export default function App(){
  const [english,setEnglish]=useState(false)
  const t:T=(zh,en)=>english?en:zh
  const [settings,setSettings]=useState(defaults), [editing,edit]=useState(false)
  const [doc,setDoc]=useState<Doc|undefined>(sample)
  const [request,setRequest]=useState(initial), [range,setRange]=useState(''), [page,setPage]=useState(1)
  const [job,setJob]=useState<Status|undefined>(()=>simulate(initial,100)),[history,setHistory]=useState<RecordItem[]>([])
  const [paragraphs,setParagraphs]=useState<StreamedParagraph[]>(()=>demoItems(initial))
  const [meta,setMeta]=useState<DocumentMetadataView|undefined>(metadata)
  const [waiting,setPending]=useState(false), [exporting,preview]=useState<Format>()
  const [overlay,setOverlay]=useState<'palette'|'shortcuts'|'presets'|'batch'|null>(null)
  const [notice,notify]=useState<'range'|'bridge'|'format'|'saved'|'demo'|'file'|'online'|'fallback'|'mismatch'|null>(null)
  const stop=useRef<()=>void>(()=>{})
  const nextDemoId=useRef(0)
  const [simulated,setSimulated]=useState(false)
  const demo=settings.adapterMode==='demo', busy=isRunning(job)
  const url=settings.localUpstream.bridgeBaseUrl.trim()
  const api=useMemo(()=>bridge(url),[url])
  const batch=useBatch(api,demo,request,range)
  const {files}=batch
  const pending=waiting||batch.submitting
  const notices={range:t('页码范围无效，请输入有效页码，如 1-3。','Invalid page range. Try 1-3.'),bridge:t('无法完成请求，请检查本地服务。','Request failed. Check the local bridge.'),format:t('仅支持 PDF、EPUB 或 .pcex 文件。','Choose a PDF, EPUB or .pcex file.'),saved:t('设置已保存','Settings saved'),demo:t('演示模式仅使用文件名，预览内容来自示例论文。','Demo uses the filename only and previews the sample paper.'),file:t('请先添加文档。','Add a document first.'),online:t('已连接本地服务','Local bridge connected'),fallback:t('无法连接本地服务，已切换至离线演示。','Bridge unavailable. Using offline Demo.'),mismatch:t('请添加与工作流匹配的文件。','Add a file matching the selected workflow.')}
  useEffect(()=>{document.title=title(t);document.documentElement.lang=english?'en':'zh-CN'},[english])
  useEffect(()=>()=>stop.current(),[])
  useEffect(()=>{if(notice){const timer=setTimeout(()=>notify(null),4400);return()=>clearTimeout(timer)}},[notice])
  useEffect(()=>{
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.isComposing||event.repeat||editing||exporting||overlay)return
      const target=event.target as HTMLElement
      const typing=target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT'||target.isContentEditable
      if(typing||event.altKey)return
      if(!busy&&!pending&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setOverlay('palette')}
      else if(event.key==='?'){event.preventDefault();setOverlay('shortcuts')}
    }
    window.addEventListener('keydown',onKeyDown)
    return()=>window.removeEventListener('keydown',onKeyDown)
  },[editing,exporting,overlay,busy,pending])
  function toggleLanguage(){
    setEnglish(!english)
    setRequest(prev=>({...prev,labelLanguage:english?'zh':'en'}))
  }
  function reset(next?:Doc,live=!demo){
    setDoc(next);setRange('');setPage(1);notify(null)
    const config={...request,fileId:next?.fileId??'',workflow:fileFlow(next?.name??''),pageIndexes:undefined,translationId:undefined,targetLanguage:live?request.targetLanguage:'zh'}
    setRequest(config);setJob(undefined);setMeta(next&&!live?metadata:undefined);setParagraphs(next&&!live?demoItems(config):[])
  }
  function switchMode(live:boolean){
    stop.current();setSettings(prev=>({...prev,adapterMode:live?'live':'demo'}))
    batch.reset(live);setHistory([]);reset(live?undefined:sample,live)
  }
  async function connect(address:string){
    setPending(true)
    try{
      const health=await bridge(address).health()
      setSimulated(health.upstream==='mock');switchMode(true);notify('online')
    }catch{
      if(!demo)switchMode(false)
      notify('fallback')
    }finally{setPending(false)}
  }
  function mode(live:boolean){
    if(live===!demo)return
    if(live)void connect(url);else switchMode(false)
  }
  function save(next:TranslatorSettings){
    setSettings(next);edit(false);notify('saved')
    if(!demo&&url!==next.localUpstream.bridgeBaseUrl.trim()){
      void connect(next.localUpstream.bridgeBaseUrl.trim())
    }
    if(settings.ocrProvider.backend!==next.ocrProvider.backend)setRequest(prev=>({...prev,ocrBackend:next.ocrProvider.backend}))
  }
  function change(patch:Partial<Request>){
    const next={...request,...patch}
    setRequest(next)
    if(demo&&doc){
      setParagraphs(demoItems(next));setMeta(metadata)
      if(!busy&&job?.status!=='completed')setJob(undefined)
    }else if(!busy)setJob(undefined)
  }
  async function upload(selected:File[]){
    setPending(true)
    try{
      for(const file of selected){
        if(!/\.(pdf|epub|pcex)$/i.test(file.name)){notify('format');continue}
        try{
          const data=demo?null:await api.upload(file)
          const next={fileId:data?.fileId??`sample-${++nextDemoId.current}`,name:file.name,pages:data?.pageCount||data?.pages?.length||data?.pagePreviewUrls?.length||(demo?sample.pages:1),size:`${(file.size/1048576).toFixed(2)} MB`}
          batch.add(next);reset(next);if(demo)notify('demo')
        }catch{notify('bridge')}
      }
    }finally{setPending(false)}
  }
  function remove(file:Doc){batch.remove(file);if(doc===file)reset(files.find(f=>f!==file))}
  function streamDemo(req:Request){
    const all=demoItems(req)
    let n=0
    setJob(simulate(req,0))
    const timer=window.setInterval(()=>{
      n++
      if(n===100)window.clearInterval(timer)
      setJob(simulate(req,n))
      if(n===26)setMeta(metadata)
      if(n>=32){const end=Math.min(all.length,Math.ceil((n-31)*all.length/59));setParagraphs(all.slice(0,end))}
    },120)
    stop.current=()=>window.clearInterval(timer)
  }
  async function streamLive(req:Request){
    setPending(true)
    try {
      const start=await api.start(req);setJob(start)
      if(!isRunning(start))return
      const fail=()=>{setJob(prev=>prev&&({...prev,status:'failed'}));notify('bridge')}
      stop.current=api.listen(start.jobId,{
        status:s=>{
          setJob(prev=>({...prev,...s}))
          if(s.status&&!isRunning(s))stop.current()
        },
        paragraph:p=>setParagraphs(prev=>[...prev.filter(a=>a.id!==p.id),p]),metadata:setMeta,
        error:()=>{api.status(start.jobId).then(s=>{if(isRunning(s))fail();else setJob(s)}).catch(fail)}
      })
    }catch{setJob(undefined);notify('bridge')}finally{setPending(false)}
  }
  function run(){
    if(!doc)return notify('file')
    if(!demo&&request.workflow.split('_')[0]!==fileFlow(doc.name).split('_')[0])return notify('mismatch')
    let pages:number[]|undefined
    try{pages=pageRange(range,doc.pages)}catch{return notify('range')}
    stop.current();notify(null)
    if(job)setHistory([{name:doc.name,job},...history].slice(0,10))
    const req={...request,pageIndexes:pages}
    setRequest(req);setPage(pages?.[0]??1);setParagraphs([]);setMeta(undefined)
    if(demo)streamDemo(req);else void streamLive(req)
  }
  async function cancel(){
    if(!job)return
    setPending(true)
    try{const result=demo?{...job,status:'cancelled' as const}:await api.cancel(job.jobId);stop.current();setJob(result)}catch{notify('bridge')}finally{setPending(false)}
  }
  const paletteActions:PaletteAction[]=[
    {id:'run',label:t('开始运行','Run current document'),hint:'',run},
    {id:'batch',label:t('打开批量提交','Open batch submission'),hint:'',run:()=>setOverlay('batch')},
    {id:'preset',label:t('导入或导出 JSON 预设','Import or export JSON preset'),hint:'',run:()=>setOverlay('presets')},
    ...(!batch.tracking ? [{id:'settings',label:t('打开设置','Open settings'),hint:'',run:()=>edit(true)}] : []),
    {id:'language',label:t('切换到 English','Switch to 中文'),hint:'中文 / EN',run:toggleLanguage},
  ]
  return <div className="shell">
    <header>
      <h1><Mark/>{title(t)}</h1>
      <div className="document-name">{doc&&<><FileText size={16}/><span className="truncate">{doc.name}</span><small>{doc.pages} {t('页','pages')}</small></>}</div>
      <label className="workflow"><Workflow size={16}/><select aria-label={t('工作流','Workflow')} disabled={busy||pending} value={request.workflow} onChange={e=>change({workflow:e.target.value as WorkflowType})}>
        {Object.entries(workflows(t)).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select><ChevronDown size={14}/></label>
      <div className="top-actions">
        <div className="segments modes"><button disabled={busy||pending||batch.tracking} aria-pressed={demo} onClick={()=>mode(false)}><span className="dot"/>{t('演示','Demo')}</button><button disabled={busy||pending||batch.tracking} aria-pressed={!demo} onClick={()=>mode(true)}>{t('实时','Live')}</button></div>
        <button className="locale" aria-pressed={english} aria-label="中文 / EN" onClick={toggleLanguage}><span className={!english?'bright':''}>中文</span> / <span className={english?'bright':''}>EN</span></button>
        <button aria-haspopup="dialog" className="quick-button" disabled={busy||pending} onClick={()=>setOverlay('presets')} title={t('JSON 预设','JSON presets')} aria-label={t('JSON 预设','JSON presets')}><Braces size={18}/></button>
        <button aria-haspopup="dialog" className="quick-button" onClick={()=>setOverlay('shortcuts')} title={t('快捷键','Shortcuts')} aria-label={t('快捷键','Shortcuts')}><HelpCircle size={18}/></button>
        <button aria-haspopup="dialog" disabled={busy||pending||batch.tracking} className="settings-button" onClick={()=>edit(true)} title={t('设置','Settings')} aria-label={t('设置','Settings')}><Cog size={19}/></button>
      </div>
    </header>
    <div className="workbench" aria-busy={pending}>
      <Pipeline t={t} files={files} doc={doc} select={d=>{if(d!==doc)reset(d)}} remove={remove} upload={upload} config={request} change={change} range={range} setRange={setRange} page={page} jump={n=>setPage(Math.min(Math.max(1,n),doc?.pages??1))} busy={busy} pending={pending} run={run} cancel={cancel} demo={demo} runningFiles={batch.items.filter(item=>item.status==='running').map(item=>item.doc)} batchCount={batch.items.length} openBatch={()=>setOverlay('batch')}/>
      <Reader t={t} doc={doc} page={page} jump={setPage} config={request} paragraphs={paragraphs} meta={meta} image={demo||!doc?undefined:api.page(doc.fileId,page)} busy={busy}/>
      <Progress t={t} job={job} demo={demo} request={request} history={history} preview={preview}/>
    </div>
    <footer><span><Cable size={14}/>{demo?t('离线演示','Offline demo'):simulated?t('实时服务 · 模拟数据','Live · Simulator'):t('实时服务','Live adapter')}</span><span className="powered">{t('开源引擎','Powered by')}<a href="https://github.com/oomol-lab/pdf-craft" target="_blank" rel="noreferrer"><Github size={13}/>oomol-lab/pdf-craft (MIT)</a>© 2025 Tao Zeyu</span><span><Braces size={14}/> v1.0.0</span></footer>
    {overlay==='presets'&&<Presets t={t} request={request} range={range} pages={doc?.pages} close={()=>setOverlay(null)} apply={config=>{
      if(config.pageIndexes){setRange(config.pageIndexes.join(','));setPage(config.pageIndexes[0])}
      change(config)
    }}/>}
    {overlay==='batch'&&<Batch t={t} items={batch.items} close={()=>setOverlay(null)} submitting={batch.submitting} offline={batch.offline}
      submit={batch.submit} retry={batch.submit} clearCompleted={batch.clearCompleted} download={api.download}/>}
    {overlay==='shortcuts'&&<Shortcuts t={t} close={()=>setOverlay(null)}/>}
    {overlay==='palette'&&<CommandPalette t={t} actions={paletteActions} close={()=>setOverlay(null)}/>}
    {editing&&<Settings t={t} settings={settings} close={()=>edit(false)} save={save}/>}
    {exporting&&doc&&job&&<Export t={t} format={exporting} name={doc.name} liveUrl={demo?undefined:api.download(job.jobId,exporting)} close={()=>preview(undefined)} request={request} ps={paragraphs}/>}
    {notice&&!editing&&<div className="toast" role="status">{notice==='saved'||notice==='online'?<Check className="text-lime"/>:<CircleAlert className="text-cyan"/>}{notices[notice]}<button aria-label={t('关闭','Close')} onClick={()=>notify(null)}><X size={15}/></button></div>}
  </div>
}
