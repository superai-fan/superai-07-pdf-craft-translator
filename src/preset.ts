import { ocrBackends, workflowTypes, type TranslationJobRequest } from './contract.js'

export type PresetConfig = Partial<Omit<TranslationJobRequest, 'fileId'>>
export type PresetData = { version: 1; name: string; config: PresetConfig }

const text = (v: unknown) => typeof v === 'string' && !!v.trim() && v.length <= 256
const bool = (v: unknown) => typeof v === 'boolean'
const oneOf = (values: readonly string[]) => (v: unknown) => typeof v === 'string' && values.includes(v)
const integer = (min: number, max: number) => (v: unknown) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max

// File imports and the HTTP preset store accept the same partial pipeline, never settings or file IDs.
const validators: Record<keyof PresetConfig, (value: unknown) => boolean> = {
  workflow: oneOf(workflowTypes), ocrBackend: oneOf(ocrBackends), ocrSize: text,
  dpi: integer(72, 600), window: integer(1, 12), targetLanguage: text, translationId: text,
  pageIndexes: v => Array.isArray(v) && v.length > 0 && v.every(integer(1, Number.MAX_SAFE_INTEGER)),
  renderMode: oneOf(['source', 'replace', 'bilingual', 'bilingual_text']),
  submitKind: oneOf(['replace', 'append_text', 'append_block']), labelLanguage: oneOf(['zh', 'en']),
  footnotesMode: oneOf(['off', 'algorithm', 'refined']),
  withAnchored: bool, withFurniture: bool, includesCover: bool, extractBookMetadata: bool,
  renderInlineFormulas: bool, ignorePdfFillErrors: bool, savePcex: bool,
}

export function isPresetConfig(value: unknown): value is PresetConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const entries = Object.entries(value)
  return entries.length > 0 && entries.every(([key, v]) =>
    Object.hasOwn(validators, key) && validators[key as keyof PresetConfig](v))
}

export function parsePreset(value: unknown): PresetData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid preset')
  const data = value as Record<string, unknown>
  if (Object.keys(data).length !== 3 || data.version !== 1 || !text(data.name) || !isPresetConfig(data.config)) {
    throw Error('Invalid preset')
  }
  return {version: 1, name: String(data.name).trim(), config: data.config}
}
