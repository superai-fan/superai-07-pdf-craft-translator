import { z } from 'zod'
import type { DocumentMetadataView, StreamedParagraph, TranslationJobRequest, TranslationJobStatus } from '../../src/contract.js'

import { ocrBackends, workflowTypes } from '../../src/contract.js'
import { isPresetConfig, type PresetConfig } from '../../src/preset.js'

const workflow = z.enum(workflowTypes)
const backend = z.enum(ocrBackends)
const identifier = z.string().trim().min(1).max(256)
const options = z.object({
  workflow, ocrBackend: backend, ocrSize: z.string().default('gundam'),
  dpi: z.int().min(72).max(600).optional(), pageIndexes: z.array(z.int().positive()).optional(),
  targetLanguage: z.string().optional(), renderMode: z.enum(['source','replace','bilingual','bilingual_text']).default('bilingual'),
  submitKind: z.enum(['replace','append_text','append_block']).default('append_block'),
  labelLanguage: z.enum(['zh','en']).default('zh'), window: z.int().min(1).max(12).default(2),
  withAnchored: z.boolean().default(true), withFurniture: z.boolean().default(false),
  includesCover: z.boolean().default(false), extractBookMetadata: z.boolean().default(true),
  footnotesMode: z.enum(['off','algorithm','refined']).default('algorithm'),
  renderInlineFormulas: z.boolean().default(true), ignorePdfFillErrors: z.boolean().default(true),
  savePcex: z.boolean().default(true), translationId: z.string().optional()
})
export const requestSchema = options.extend({fileId: identifier}) satisfies z.ZodType<TranslationJobRequest>
export const MAX_BATCH_SIZE = 100
export const batchSchema = z.array(requestSchema.strict()).min(1).max(MAX_BATCH_SIZE)
export const presetSchema = z.strictObject({name: identifier, config: z.custom<PresetConfig>(isPresetConfig)})
export type Preset = z.infer<typeof presetSchema> & {id: string}

const count = z.int().nonnegative()
export const statusSchema = z.object({
  jobId: identifier, workflow, status: z.enum(['queued','preflight','extracting','translating','rendering','completed','failed','cancelled']),
  progressPercent: z.number().min(0).max(100), processedWords: count, totalWords: count.nullable(),
  metering: z.object({inputTokens: count, outputTokens: count}),
  artifacts: z.object({markdownUrl: z.string().optional(), epubUrl: z.string().optional(),
    pdfUrl: z.string().optional(), pcexUrl: z.string().optional()}),
  errorMessage: z.string().optional(), createdAt: z.string(), updatedAt: z.string()
}) satisfies z.ZodType<TranslationJobStatus>
export const paragraphSchema = z.object({
  id: identifier, channel: z.enum(['body','footnote']), text: z.string(), original: z.string().nullable(),
  regions: z.array(z.object({
    page: z.object({pageIndex: z.int().positive(), width: z.number().positive(), height: z.number().positive(), renderDpi: z.number().positive()}),
    sourceOrderInPage: count, bbox: z.tuple([z.number(),z.number(),z.number(),z.number()])
  }))
}) satisfies z.ZodType<StreamedParagraph>
export const metadataSchema = z.object({
  title: z.string().optional(), authors: z.array(z.object({name: z.string(), role: z.string().optional()})),
  language: z.string().optional(), description: z.string().optional()
}) satisfies z.ZodType<DocumentMetadataView>
export const uploadSchema = z.object({fileId: identifier.refine(id => /^[\w-][\w.-]*$/.test(id)), pageCount: z.int().positive()})
export const formats = {md: 'markdownUrl', pdf: 'pdfUrl', epub: 'epubUrl', pcex: 'pcexUrl'} as const
export type Format = keyof typeof formats
export class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}
