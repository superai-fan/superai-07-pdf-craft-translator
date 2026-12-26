import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Settings2, X } from 'lucide-react'
import type { TranslatorSettings } from './contract'
import { DEFAULT_BRIDGE } from './api'
import { backends, type T } from './model'

export function Modal({title,children,close,t}:{title:string;children:ReactNode;close:()=>void;t:T}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const previous=document.activeElement
    const el=ref.current!
    if (el.showModal) el.showModal(); else el.setAttribute('open','')
    return ()=>{
      el.close?.()
      if(previous instanceof HTMLElement)previous.focus({preventScroll:true})
    }
  },[])
  useEffect(()=>{
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&!event.isComposing){event.preventDefault();close()}
    }
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[close])
  return <dialog aria-modal="true" aria-label={title} ref={ref} onCancel={close} onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <div className="modal-inner"><div className="flex items-center justify-between modal-head"><h2>{title}</h2><button aria-label={t('关闭','Close')} onClick={close}><X size={19}/></button></div>{children}</div>
  </dialog>
}

type Group=Exclude<keyof TranslatorSettings,'adapterMode'>
export function Settings({settings,save,close,t}:{settings:TranslatorSettings;save:(v:TranslatorSettings)=>void;close:()=>void;t:T}){
  const [draft,set]=useState(settings)
  const labels:Record<string,string>={
    bridgeBaseUrl:t('本地上游 URL','Local Upstream URL'),modelsCachePath:t('模型缓存路径','Model cache path'),localOnly:t('仅使用本地模型','Local models only'),cudaDevices:t('CUDA 设备','CUDA devices'),popplerPath:t('Poppler 路径','Poppler path'),
    baseUrl:t('服务地址','Base URL'),apiKey:t('API 密钥','API Key'),model:t('模型','Model'),tokenEncoding:t('词元编码','Token encoding'),concurrency:t('并发数','Concurrency'),backend:t('OCR 引擎','OCR backend'),accessKey:t('访问密钥','Access Key'),secretKey:t('私密密钥','Secret Key'),appId:t('应用 ID','App ID'),endpoint:t('服务端点','Endpoint')
  }
  const groups:Record<Group,string>={localUpstream:t('本地服务','Local bridge'),openaiCompatible:t('OpenAI 兼容接口','OpenAI-compatible'),ocrProvider:t('OCR 服务','OCR provider'),baiduTts:t('百度语音合成','Baidu TTS'),byteDanceVideo:t('字节跳动视频','ByteDance Video')}
  return <Modal title={t('设置','Settings')} t={t} close={close}>
    <form onSubmit={e=>{e.preventDefault();save(draft)}} autoComplete="off">
      <div className="modal-scroll">
        <p className="muted flex items-center gap-2"><Settings2 size={16}/>{t('配置仅保留在当前会话中，演示模式不访问网络。','Settings stay in memory for this session. Demo runs offline.')}</p>
        {(Object.keys(groups) as Group[]).map(group=><fieldset key={group}><legend>{groups[group]}</legend>
          {Object.entries(draft[group]).map(([key,value])=>{
            const update=(v:string|boolean|number)=>set({...draft,[group]:{...draft[group],[key]:v}})
            const mask=/key$/i.test(key)
            return <label key={key}>{labels[key]}
              {key==='backend'?<select value={value} onChange={e=>update(e.target.value)}>{Object.entries(backends(t)).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>:
                typeof value==='boolean'?<input type="checkbox" checked={value} onChange={e=>update(e.target.checked)}/>:
                <input type={mask?'password':typeof value==='number'?'number':/url|endpoint/i.test(key)?'url':'text'} min={1} autoComplete={mask?'new-password':'off'} value={value} placeholder={key==='bridgeBaseUrl'?DEFAULT_BRIDGE:t('请输入','Enter ')+labels[key]} onChange={e=>update(typeof value==='number'?Number(e.target.value):e.target.value)}/>}
            </label>
          })}</fieldset>)}
      </div>
      <div className="modal-actions"><button className="secondary" type="button" onClick={close}>{t('取消','Cancel')}</button><button className="primary" type="submit"><Check size={16}/>{t('保存设置','Save settings')}</button></div>
    </form>
  </Modal>
}
