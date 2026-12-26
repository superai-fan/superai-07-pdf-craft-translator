import { useEffect, useRef, useState } from 'react'
import { Download, FileUp, Save } from 'lucide-react'
import { Modal } from './Settings'
import type { TranslationJobRequest } from './contract'
import { pageRange, type T } from './model'
import { parsePreset, type PresetConfig } from './preset'

export function Presets({ request, range, pages, close, apply, t }: {
  request: TranslationJobRequest; range: string; pages?: number
  close: () => void; apply: (config: PresetConfig) => void; t: T
}) {
  const reader = useRef<FileReader | null>(null)
  useEffect(() => () => reader.current?.abort(), [])
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(t('我的预设', 'My preset'))
  const [error, setError] = useState('')
  const {fileId: _fileId, ...config} = request
  let validRange = true
  try { config.pageIndexes = pageRange(range, pages ?? 0) }
  catch { validRange = false; delete config.pageIndexes }
  const download = () => {
    if (!validRange) return setError(t('请先修正页码范围。', 'Correct the page range before exporting.'))
    const payload = {version: 1, name: name.trim() || t('我的预设', 'My preset'), config}
    // Drop unset optional values, then check the exact JSON that will be imported.
    const json = JSON.stringify(payload, null, 2)
    try { parsePreset(JSON.parse(json)) }
    catch { return setError(t('预设字段无效。', 'Invalid preset fields.')) }
    setError('')
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `${payload.name.replace(/[^\w\u4e00-\u9fff-]+/g, '-').replace(/^-|-$/g, '') || 'preset'}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  const importPreset = (file: File) => {
    reader.current?.abort()
    setError('')
    const fileReader = reader.current = new FileReader()
    fileReader.onload = () => {
      try {
        const preset = parsePreset(JSON.parse(String(fileReader.result)))
        if (pages && preset.config.pageIndexes?.some(n => n > pages)) {
          return setError(t('预设页码超出当前文档范围。', 'Preset pages exceed the document length.'))
        }
        apply(preset.config)
        setError('')
        close()
      } catch {
        setError(t('预设 JSON 无效或不包含可识别的配置。', 'Invalid preset JSON or no recognized settings found.'))
      }
    }
    fileReader.onerror = () => setError(t('无法读取预设文件。', 'Could not read the preset file.'))
    fileReader.readAsText(file)
  }
  return <Modal title={t('JSON 预设', 'JSON presets')} close={close} t={t}>
    <div className="modal-scroll preset-modal">
      <p className="muted">{t('导出当前工作流配置，或导入一个 JSON 预设。文件只在本地处理。', 'Export the current pipeline configuration or import a JSON preset. Files are processed locally.')}</p>
      <label>{t('预设名称', 'Preset name')}<input maxLength={256} value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="preset-actions">
        <button className="primary" onClick={download}><Download size={16} />{t('导出 JSON', 'Export JSON')}</button>
        <button className="secondary" onClick={() => input.current?.click()}><FileUp size={16} />{t('导入 JSON', 'Import JSON')}</button>
        <input ref={input} hidden aria-label={t('预设文件', 'Preset file')} type="file" accept="application/json,.json" onChange={e => { const file = e.target.files?.[0]; if (file) importPreset(file); e.target.value = '' }} />
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      <details className="preset-preview"><summary>{t('预设包含的字段', 'Fields included')}</summary><pre>{JSON.stringify(config, null, 2)}</pre></details>
    </div>
    <div className="modal-actions"><button className="secondary" onClick={close}><Save size={16} />{t('完成', 'Done')}</button></div>
  </Modal>
}
