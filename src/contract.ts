export const workflowTypes = [
  'pdf_to_markdown',
  'pdf_to_epub',
  'pdf_to_translated_pdf',
  'pdf_extract_pcex',
  'pcex_translate',
  'pcex_render',
  'pcex_patch_pdf',
  'epub_translate'
] as const
export type WorkflowType = typeof workflowTypes[number]

export const ocrBackends = [
  'deepseek-ocr-local',
  'deepseek-ocr2-local',
  'unlimited-ocr-local',
  'deepseek-ocr-official',
  'deepseek-ocr-vendor',
  'deepseek-ocr2-vendor',
  'unlimited-ocr-vendor',
  'minicpm-ocr-vendor'
] as const
export type OCRBackendType = typeof ocrBackends[number]

export type RenderMode = 'source' | 'replace' | 'bilingual' | 'bilingual_text';
export type SubmitKind = 'replace' | 'append_text' | 'append_block';

export interface TranslationJobRequest {
  fileId: string;
  workflow: WorkflowType;
  ocrBackend: OCRBackendType;
  ocrSize: string;                    // e.g. "gundam"
  dpi?: number;
  pageIndexes?: number[];             // 1-based page numbers
  targetLanguage?: string;            // e.g. "zh", "en", "ja"
  renderMode: RenderMode;
  submitKind: SubmitKind;
  labelLanguage: 'zh' | 'en';
  window: number;                     // Context window paragraphs (default 1-4)
  withAnchored: boolean;              // Translate table/figure labels
  withFurniture: boolean;             // Translate headers/footers
  includesCover: boolean;
  extractBookMetadata: boolean;
  footnotesMode: 'off' | 'algorithm' | 'refined';
  renderInlineFormulas: boolean;
  ignorePdfFillErrors: boolean;
  savePcex: boolean;
  translationId?: string;
}

export interface PageGeometry {
  pageIndex: number;                  // 1-based
  width: number;
  height: number;
  renderDpi: number;
}

export interface SourceRegion {
  page: PageGeometry;
  sourceOrderInPage: number;
  bbox: [number, number, number, number]; // [left, top, right, bottom] in OCR pixels
}

export interface StreamedParagraph {
  id: string;
  channel: 'body' | 'footnote';
  text: string;                       // Translated or source Markdown
  original: string | null;            // Original Markdown (when translating)
  regions: SourceRegion[];
}

export interface DocumentMetadataView {
  title?: string;
  authors: Array<{ name: string; role?: string }>;
  language?: string;
  description?: string;
}

export interface OCRTokensMetering {
  inputTokens: number;
  outputTokens: number;
}

export interface TranslationJobStatus {
  jobId: string;
  workflow: WorkflowType;
  status: 'queued' | 'preflight' | 'extracting' | 'translating' | 'rendering' | 'completed' | 'failed' | 'cancelled';
  progressPercent: number;
  processedWords: number;
  totalWords: number | null;
  metering: OCRTokensMetering;
  artifacts: {
    markdownUrl?: string;
    epubUrl?: string;
    pdfUrl?: string;
    pcexUrl?: string;
  };
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TranslatorSettings {
  adapterMode: 'demo' | 'live';
  localUpstream: {
    bridgeBaseUrl: string;          // Placeholder: "http://127.0.0.1:8787"
    modelsCachePath: string;        // "" — Local OCR model cache directory
    localOnly: boolean;             // false
    cudaDevices: string;            // "" — e.g. "0"
    popplerPath: string;            // "" — Optional custom Poppler bin path
  };
  openaiCompatible: {
    baseUrl: string;                // "" — Translation / TOC / Metadata LLM Base URL
    apiKey: string;                 // ""
    model: string;                  // ""
    tokenEncoding: string;          // "o200k_base"
    concurrency: number;            // 4
  };
  ocrProvider: {
    backend: OCRBackendType;        // "deepseek-ocr-vendor"
    baseUrl: string;                // "" — Remote OCR vendor URL
    apiKey: string;                 // "" — DeepSeek Official/Vendor or MiniCPM API Key
    model: string;                  // "" — e.g. "deepseek-ocr"
    accessKey: string;              // "" — Unlimited OCR AK
    secretKey: string;              // "" — Unlimited OCR SK
    concurrency: number;            // 4
  };
  baiduTts: {
    appId: string;                  // "" — Optional read-aloud audio summary slot
    apiKey: string;                 // ""
    secretKey: string;              // ""
  };
  byteDanceVideo: {
    endpoint: string;               // "" — Optional paper-to-video explainer handoff slot
    apiKey: string;                 // ""
  };
}
