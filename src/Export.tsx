import { Download } from 'lucide-react'
import {Modal} from './Settings'
import {demoDownload,markdown} from './demo'
import {extension,type Format,type T} from './model'
import type {StreamedParagraph,TranslationJobRequest} from './contract'

export function Export({format,liveUrl,close,ps,request,name,t}:{format:Format;liveUrl?:string;close:()=>void;ps:StreamedParagraph[];request:TranslationJobRequest;name:string;t:T}){
  const label=t('导出预览','Export preview')+' · .'+extension(format)
  const archive=format==='pcex'
  const mock=!liveUrl&&format!=='markdown'
  return <Modal title={label} close={close} t={t}>
    <div className="modal-scroll">
      <strong>{name}</strong>
      {mock&&<p className="notice">{archive?t('演示模式导出 JSON 归档预览，非真实 .pcex 文件。','Demo exports a JSON manifest, not a real .pcex archive.'):t('演示模式提供 Markdown 内容预览。生成此格式需连接实时服务。','Demo provides a Markdown preview. Connect Live to generate this format.')}</p>}
      <pre>{archive?JSON.stringify({workflow:request.workflow,language:request.targetLanguage,chapters:new Set(ps.map(p=>p.regions[0]?.page.pageIndex)).size,paragraphs:ps.length,region:ps[0]?.regions[0]},null,2):markdown(ps,request)}</pre>
    </div>
    <div className="modal-actions">
      {liveUrl?<a className="primary" href={liveUrl} download><Download/>{t('下载','Download')} .{extension(format)}</a>:<button className="primary" onClick={()=>demoDownload(archive?'pcex':'markdown',name,ps,request)}><Download/>{t('下载','Download')} {archive?'JSON':'Markdown'}</button>}
    </div>
  </Modal>
}
