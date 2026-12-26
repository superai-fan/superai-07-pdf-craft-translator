import {Fragment, type KeyboardEvent, useEffect, useRef, useState, type CSSProperties} from 'react'
import { BookOpenText, Check, ChevronLeft, ChevronRight, Copy, FileText, Image as ImageIcon, Languages, Link2, Link2Off, Minus, PanelLeft, PanelRight, Plus, Scan, ScanLine, SplitSquareHorizontal, Sigma } from 'lucide-react'
import katex from 'katex'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import type {DocumentMetadataView,StreamedParagraph as Paragraph,SourceRegion,TranslationJobRequest} from './contract'
import {demoPage,markdown} from './demo'
import {Transformer} from './Transformer'
import type {Doc,T} from './model'

function activate(e:KeyboardEvent<HTMLDivElement>) {
  if(e.target===e.currentTarget && (e.key==='Enter'||e.key===' ')){
    e.preventDefault()
    e.currentTarget.click()
  }
}
function rect({page,bbox:[l,t,r,b]}:SourceRegion):CSSProperties {
  return {left:`${100*l/page.width}%`,top:`${100*t/page.height}%`,width:`${100*(r-l)/page.width}%`,height:`${100*(b-t)/page.height}%`}
}
function Formula({text}:{text:string}){
  const expression=text.replace(/^\$+|\$+$/g,'')
  return <span role="math" aria-label={expression} dangerouslySetInnerHTML={{__html:katex.renderToString(expression,{output:'html',throwOnError:false,strict:'ignore',trust:false})}}/>
}
function Content({text,math}:{text:string;math:boolean}){
  if(math&&text.startsWith('$$'))return <Formula text={text}/>
  return <Markdown remarkPlugins={[gfm]} skipHtml components={{img:()=>null,a:({children})=><span>{children}</span>,p:({children})=><p>{Array.isArray(children)?children:typeof children==='string'&&math?children.split(/(\$[^$]+\$)/g).map((s,i)=>i%2?<Formula key={i} text={s}/>:s):children}</p>}}>{text}</Markdown>
}
interface Props {
  t:T; doc?:Doc; page:number; jump:(n:number)=>void; image?:string; config:TranslationJobRequest; paragraphs:Paragraph[]; meta?:DocumentMetadataView; busy:boolean
}
export function Reader({t,doc,page,jump,image,config:r,paragraphs,meta,busy}:Props){
  const [view,setView]=useState<'split'|'source'|'translation'>('split')
  const [zoom,setZoom]=useState(100), [sync,setSync]=useState(true),[copied,setCopied]=useState(false)
  const [selected,select]=useState<string>(),[note,setNote]=useState(false)
  const panel=useRef<HTMLDivElement>(null)
  const current=paragraphs.filter(p=>p.regions.some(a=>a.page.pageIndex===page)||(!p.regions.length&&page===1))
  const source=image?current:demoPage(page,r)
  const id=selected??(image?current[0]?.id:`${page}-${page===1?'abstract':'body'}`)
  const region=source.find(p=>p.id===id)?.regions.find(a=>a.page.pageIndex===page)
  const foot=current.find(p=>p.channel==='footnote')
  const title=current.find(p=>p.id.endsWith('-title'))
  const original=r.renderMode==='source'||r.workflow==='pdf_extract_pcex'
  useEffect(()=>{select(undefined);setNote(false);panel.current?.querySelectorAll('.read-scroll').forEach(el=>{el.scrollTop=0})},[page,doc])
  function highlight(key:string,side:'source'|'translation'){
    select(key)
    if (!sync)return
    const targets=panel.current?.querySelectorAll<HTMLElement>(side==='source'?'.passage':'.region')
    const target=Array.from(targets??[]).find(el=>el.dataset.id===key)
    target?.scrollIntoView?.({behavior:'smooth',block:'nearest',inline:'nearest'})
  }
  async function copy(){
    const value=markdown(current,r)
    try {await navigator.clipboard.writeText(value)} catch {
      const textarea=document.createElement('textarea');textarea.value=value;document.body.appendChild(textarea);textarea.select()
      const ok=document.execCommand?.('copy');textarea.remove();if(!ok)return
    }
    setCopied(true);setTimeout(()=>setCopied(false),1600)
  }
  const syncLabel=sync?t('关闭双向定位','Unlink passages'):t('开启双向定位','Link passages')
  return <main className="reader" ref={panel}>
    <div className="reader-bar">
      <div className="segments views">{([
        ['split',SplitSquareHorizontal,t('双栏对照','Split view')],['source',PanelLeft,t('原文','Source')],['translation',PanelRight,t('译文','Translation')]
      ] as const).map(([key,Icon,label])=><button key={key} aria-pressed={view===key} onClick={()=>setView(key)}><Icon size={15}/>{label}</button>)}</div>
      {doc&&<div className="pager"><button aria-label={t('上一页','Previous page')} disabled={page<=1} onClick={()=>jump(page-1)}><ChevronLeft/></button><select aria-label={t('页码','Page number')} value={page} onChange={e=>jump(+e.target.value)}>{Array.from({length:doc.pages},(_,i)=><option key={i}>{i+1}</option>)}</select> / {doc.pages}<button aria-label={t('下一页','Next page')} disabled={page>=doc.pages} onClick={()=>jump(page+1)}><ChevronRight/></button></div>}
    </div>
    {!doc?<div className="empty"><BookOpenText size={38}/>{t('添加文档以开始阅读','Add a document to start reading')}</div>:
    <div className={'panes '+view}>
      {view!=='translation'&&<article className="source-pane" aria-label={t('原文预览','Source preview')}>
        <div className="pane-head"><FileText/>{t('原文预览','Source')}<small>{image?'PDF':'EN'}</small>
          <div className="zoom"><button disabled={zoom<=70} onClick={()=>setZoom(zoom-10)} aria-label={t('缩小','Zoom out')}><Minus/></button>{zoom}%<button disabled={zoom>=200} onClick={()=>setZoom(zoom+10)} aria-label={t('放大','Zoom in')}><Plus/></button><button title={t('适应宽度','Fit width')} onClick={()=>setZoom(100)}><Scan/></button></div>
        </div>
        <div className="read-scroll paper-back">
          <div className="paper-frame" style={{width:`${zoom}%`}}>
            <div className="paper" style={{aspectRatio:image?undefined:'1200 / 1884'}}>
              {image&&<img alt={doc.name} src={image} className="w-full"/>}
              {source.flatMap(p=>p.regions.filter(a=>a.page.pageIndex===page).map((a,i)=>{
                const kind=image?'live':p.id.split('-')[1]
                return <div key={p.id+i} data-id={p.id} tabIndex={0} role="button" aria-pressed={sync&&p.id===id} aria-label={t('原文定位','Source region')+' '+(a.sourceOrderInPage+1)} className={'region '+kind} style={rect(a)} onClick={()=>highlight(p.id,'source')} onKeyDown={activate}>
                  {!image&&<>{kind==='figure'&&<Transformer/>}<Content text={p.original??p.text} math/></>}
                </div>
              }))}
              {!image&&<div className="folio">{page}</div>}
            </div>
          </div>
        </div>
        <div className="pane-foot"><ScanLine size={15}/>{sync&&region?<span>{`[${region.bbox.join(', ')}] px`}</span>:t('选择段落定位','Select a passage')}</div>
      </article>}
      {view==='split'&&<button className={'sync '+(sync?'linked':'')} title={syncLabel} aria-label={syncLabel} aria-pressed={sync} onClick={()=>setSync(!sync)}>{sync?<Link2/>:<Link2Off/>}</button>}
      {view!=='source'&&<article className="translation-pane" aria-label={t('内容预览','Content preview')}>
        <div className="pane-head"><Languages/>{original?t('原文内容','Source text'):t('译文预览','Translation')}<small>{original?'EN':r.targetLanguage?.toUpperCase()}</small>
          <button className="ml-auto" disabled={!current.length} onClick={copy} aria-label={t('复制内容','Copy text')} title={t('复制内容','Copy text')}>{copied?<Check/>:<Copy/>}</button>
        </div>
        <div className="read-scroll translation-scroll">
          <div className="reading">
            {meta&&r.extractBookMetadata&&page===1&&<div className="meta">
              {meta.description&&<div className="journal">{meta.description}</div>}
              <button className="passage" disabled={!title} data-id={title?.id} onClick={()=>title&&highlight(title.id,'translation')}>{title?.text.replace(/^# /,'')??meta.title}</button>
              <button className="byline passage" data-id="1-authors" disabled={!!image} onClick={()=>highlight('1-authors','translation')}>{meta.authors.map(a=>a.name).join(', ')}</button>
            </div>}
            {current.filter(p=>!(page===1&&meta&&r.extractBookMetadata&&['1-title','1-authors'].includes(p.id))).map(p=>{
              const kind=p.id.split('-')[1],math=p.text.startsWith('$$'),fig=kind==='figure'
              const reference=foot&&(kind==='abstract'||kind==='more')
              return <Fragment key={p.id}><div role="button" tabIndex={0} data-id={p.id} aria-pressed={sync&&p.id===id} onClick={()=>highlight(p.id,'translation')} onKeyDown={activate} className={`passage ${fig?'fig-link':''} ${math?'formula':''} ${p.channel==='footnote'?'footnote':''}`}>
                {fig&&<ImageIcon size={16}/>}{math&&<span className="math-tag"><Sigma size={12}/> LaTeX</span>}
                {r.renderMode.startsWith('bilingual')&&p.original&&p.original!==p.text&&<div className="original"><Content text={p.original} math={r.renderInlineFormulas}/></div>}
                <Content text={p.text} math={r.renderInlineFormulas}/>
              </div>
              {reference&&<div className="note-control">
                <button className="ref" aria-expanded={note} onClick={()=>setNote(!note)}>[1] {t('脚注','Footnote')}</button>
                {note&&<div className="pop">{foot.text}</div>}
              </div>}
              </Fragment>
            })}
            {busy&&<div className="stream">{t('正在处理','Processing')}<span/></div>}
            {!busy&&!current.length&&<div className="muted">{t('本页暂无译文','No translation for this page')}</div>}
          </div>
        </div>
        <div className="pane-foot"><span className={'dot '+(busy?'pulse':'')}/>{busy?t('正在接收段落','Streaming'):t('段落对齐','Alignment')} · {current.length} {t('个段落','blocks')}<span className="ml-auto">Markdown</span></div>
      </article>}
    </div>}
  </main>
}
