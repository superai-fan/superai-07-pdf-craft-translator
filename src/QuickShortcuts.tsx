import { useEffect, useRef, useState } from 'react'
import { Command, Keyboard, Search } from 'lucide-react'
import { Modal } from './Settings'
import type { T } from './model'

export type PaletteAction = { id: string; label: string; hint: string; run: () => void }

export function Shortcuts({ close, t }: { close: () => void; t: T }) {
  return <Modal title={t('快捷键', 'Quick shortcuts')} close={close} t={t}>
    <div className="modal-scroll shortcuts-modal">
      <div className="shortcut-row"><kbd>Ctrl</kbd><span>+</span><kbd>K</kbd><strong>{t('打开命令面板', 'Open command palette')}</strong></div>
      <div className="shortcut-row"><kbd>?</kbd><strong>{t('打开快捷键帮助', 'Open shortcut help')}</strong></div>
      <div className="shortcut-row"><kbd>↑</kbd><kbd>↓</kbd><kbd>Enter</kbd><strong>{t('选择并执行命令', 'Select and run a command')}</strong></div>
      <div className="shortcut-row"><kbd>Esc</kbd><strong>{t('关闭当前窗口', 'Close the current window')}</strong></div>
      <p className="muted">{t('快捷键会避开正在编辑的输入框。', 'Shortcuts stay out of the way while you edit a form field.')}</p>
    </div>
  </Modal>
}

export function CommandPalette({ actions, close, t }: { actions: PaletteAction[]; close: () => void; t: T }) {
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const matches = actions.filter(action => action.label.toLowerCase().includes(query.trim().toLowerCase()))
  const active = matches[index]
  const execute = (action: PaletteAction) => {
    close()
    action.run()
  }
  useEffect(() => { input.current?.focus() }, [])
  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !matches.length) return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        input.current?.focus()
        const delta = event.key === 'ArrowDown' ? 1 : -1
        setIndex(i => (i + delta + matches.length) % matches.length)
      } else if (event.key === 'Enter' && active && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault()
        execute(active)
      }
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  })
  const placeholder = t('搜索命令', 'Search commands')
  return <Modal title={t('命令面板', 'Command palette')} close={close} t={t}>
    <div className="modal-scroll palette-modal">
      <div className="palette-search"><Search size={16} />
        <input ref={input} role="combobox" aria-label={placeholder} placeholder={placeholder} value={query}
          aria-expanded="true" aria-controls="commands" aria-activedescendant={active && `command-${active.id}`}
          onChange={event => { setQuery(event.target.value); setIndex(0) }} />
        <kbd>Ctrl K</kbd>
      </div>
      <div className="palette-list" id="commands" role="listbox" aria-label={t('命令', 'Commands')}>
        {matches.map(action => <button id={`command-${action.id}`} key={action.id} role="option" tabIndex={-1}
          aria-selected={action === active} onClick={() => execute(action)}>
          <Command size={16} /><span>{action.label}</span><small>{action.hint}</small>
        </button>)}
      </div>
      {!matches.length && <p role="status">{t('没有匹配的命令', 'No matching commands')}</p>}
      <div className="palette-tip"><Keyboard size={14} />{t('↑ ↓ 选择 · Enter 执行 · Esc 关闭', '↑ ↓ Select · Enter Run · Esc Close')}</div>
    </div>
  </Modal>
}
