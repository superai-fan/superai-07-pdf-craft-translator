import type { OCRBackendType, TranslationJobRequest, TranslationJobStatus, TranslatorSettings, WorkflowType } from './contract'

export type T = (zh: string, en: string) => string
export const title = (t:T) => t('SuperAI 论文精译官','SuperAI PaperCraft Studio')
export const workflows = (t:T): Record<WorkflowType,string> => ({
  pdf_to_markdown:'PDF → Markdown', pdf_to_epub:'PDF → EPUB', pdf_to_translated_pdf:t('PDF → 保留版式 PDF','PDF → Translated PDF'),
  pdf_extract_pcex:'PDF → .pcex', pcex_translate:t('.pcex → 翻译','.pcex → Translate'), pcex_render:t('.pcex → 渲染','.pcex → Render'), pcex_patch_pdf:'.pcex → PDF', epub_translate:t('EPUB → 双语 EPUB','EPUB → Bilingual EPUB')
})
export const backends = (t:T): Record<OCRBackendType,string> => {
  const local=t('本地','Local'), vendor=t('云端','Vendor')
  return {
    'deepseek-ocr-local':`DeepSeek OCR · ${local}`, 'deepseek-ocr2-local':`DeepSeek OCR 2 · ${local}`, 'unlimited-ocr-local':`Unlimited OCR · ${local}`,
    'deepseek-ocr-official':`DeepSeek OCR · ${t('官方','Official')}`, 'deepseek-ocr-vendor':`DeepSeek OCR · ${vendor}`, 'deepseek-ocr2-vendor':`DeepSeek OCR 2 · ${vendor}`, 'unlimited-ocr-vendor':`Unlimited OCR · ${vendor}`, 'minicpm-ocr-vendor':`MiniCPM-OCR · ${vendor}`
  }
}
export const defaults: TranslatorSettings = {
  adapterMode:'demo', localUpstream:{bridgeBaseUrl:'',modelsCachePath:'',localOnly:false,cudaDevices:'',popplerPath:''},
  openaiCompatible:{baseUrl:'',apiKey:'',model:'',tokenEncoding:'o200k_base',concurrency:4},
  ocrProvider:{backend:'deepseek-ocr-vendor',baseUrl:'',apiKey:'',model:'',accessKey:'',secretKey:'',concurrency:4},
  baiduTts:{appId:'',apiKey:'',secretKey:''}, byteDanceVideo:{endpoint:'',apiKey:''}
}
export const initial: TranslationJobRequest = {
  fileId:'sample',workflow:'pdf_to_markdown',ocrBackend:defaults.ocrProvider.backend,ocrSize:'gundam',dpi:300,targetLanguage:'zh',renderMode:'replace',submitKind:'append_block',labelLanguage:'zh',window:2,withAnchored:true,withFurniture:false,includesCover:false,extractBookMetadata:true,footnotesMode:'algorithm',renderInlineFormulas:true,ignorePdfFillErrors:true,savePcex:true
}
export type Doc = {fileId:string; name:string; pages:number; size:string}
export type BatchStatus = 'queued' | 'running' | 'completed' | 'failed'
export type BatchItem = {
  doc:Doc; status:BatchStatus; attempts:number; cleared?:boolean; job?:TranslationJobStatus
  error?:'range'|'missing'|'submission'|'processing'
}
export const sample:Doc = { fileId:'sample', name:'Attention Is All You Need.pdf', pages:6, size:'2.4 MB' }
export function pageRange(value:string, count:number) {
  if (!value.trim()) return undefined
  const pages = new Set<number>()
  for (const part of value.split(/[,，]/)) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if (!match) throw Error('range')
    const start=Number(match[1]), end=Number(match[2] ?? start)
    if(start<1 || end<start || end>count) throw Error('range')
    for(let i=start;i<=end;i++) pages.add(i)
  }
  return [...pages].sort((a,b)=>a-b)
}
export const fileFlow = (name:string):WorkflowType => /\.epub$/i.test(name)?'epub_translate':/\.pcex$/i.test(name)?'pcex_render':'pdf_to_markdown'
export const formats = ['markdown','epub','pdf','pcex'] as const
export type Format = typeof formats[number]
export const extension = (f:Format) => f==='markdown'?'md':f
