/* eslint-disable react/prop-types */
/**
 * Importing an inventory, the same way everywhere: the ansible-inventory
 * command to copy, then paste it, drop a file or click Import (JSON, INI and
 * YAML), and a dialog that says what was found before anything changes. Used
 * by the Inventory tab and by the dynamic inventory panel in Variables.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, Copy, FileInput, Upload } from 'lucide-react'
import { parseInventoryText } from '../lib/parseInventory'

const isTextField = (el) => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'file'].includes(el.type)) || el.isContentEditable)

/** Paste, drop and file-picker handling around one parse step. onParsed gets { groups, hostvars, format, text }. */
export function useInventoryImport(onParsed) {
  const [error, setError] = useState(null)
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef(null)

  const tryImport = useCallback((text) => {
    setError(null)
    const r = parseInventoryText(text)
    if (r.error || !r.groups) { setError(r.error || 'Could not parse inventory.'); return }
    onParsed({ groups: r.groups, hostvars: r.hostvars ?? {}, format: r.format, text })
  }, [onParsed])

  const readFile = useCallback((file) => {
    const reader = new FileReader()
    reader.onload = (ev) => tryImport(ev.target.result)
    reader.readAsText(file)
  }, [tryImport])

  const onFileChange = useCallback((e) => {
    const file = e.target.files?.[0]
    if (file) readFile(file)
    e.target.value = ''
  }, [readFile])

  // Drops stop here, so a surrounding drop zone (adding files to the project) doesn't take them too.
  const dropProps = {
    onDragOver: (e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true) },
    onDragLeave: () => setIsDragging(false),
    onDrop: (e) => {
      e.preventDefault()
      e.stopPropagation()
      setIsDragging(false)
      const file = e.dataTransfer.files?.[0]
      if (file) readFile(file)
      else { const text = e.dataTransfer.getData('text/plain'); if (text) tryImport(text) }
    },
  }

  // Paste anywhere around it, except into a text box, which keeps its own paste.
  const onPaste = useCallback((e) => {
    if (isTextField(e.target)) return
    const text = e.clipboardData?.getData('text/plain')
    if (text && text.trim()) { e.preventDefault(); tryImport(text) }
  }, [tryImport])

  return { error, setError, isDragging, fileInputRef, onFileChange, dropProps, onPaste, openPicker: () => fileInputRef.current?.click() }
}

const smallBtn = 'flex items-center gap-1 px-2 py-0.5 rounded border border-line text-xs text-ink3 hover:text-ink hover:border-ink transition-all min-h-[36px] sm:min-h-7'

/** "Export from Ansible:" with the command and a Copy button. */
export function ExportCommand({ command, label = 'Export from Ansible:' }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return undefined
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])
  return (
    <div className="flex items-center gap-2">
      <span className="text-ink3 text-xs shrink-0">{label}</span>
      <code className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap bg-panel2 border border-line rounded px-2 py-0.5 text-xs font-mono text-ink select-all">{command}</code>
      <button
        type="button"
        onClick={() => { navigator.clipboard?.writeText(command); setCopied(true) }}
        title="Copy command"
        className={`flex items-center gap-1 px-2 py-0.5 rounded border text-xs transition-all min-h-[36px] sm:min-h-7 ${copied ? 'border-ok text-white bg-ok' : 'border-line text-ink3 hover:text-ink hover:border-ink'}`}
      >
        {copied ? <Check size={10} /> : <Copy size={10} />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

/** The Import button and its hidden file picker. */
export function ImportButton({ imp, tour }) {
  return (
    <>
      <button type="button" data-tour={tour} onClick={imp.openPicker} title="Upload inventory file" className={smallBtn}>
        <Upload size={10} />
        Import
      </button>
      <input ref={imp.fileInputRef} type="file" accept=".json,.ini,.cfg,.yml,.yaml,.inv,*" className="hidden" onChange={imp.onFileChange} />
    </>
  )
}

/** "Then paste it here..." and any import error. */
export function ImportHint({ imp, where = 'this panel' }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <span className="text-ink3 text-xs flex flex-wrap items-center gap-1.5">
        Then paste it here, drop the file on {where}, or click Import. JSON, INI and YAML all work.
      </span>
      {imp.error && (
        <span className="flex items-center gap-1 text-failed text-xs sm:ml-auto">
          <AlertTriangle size={10} />{imp.error}
        </span>
      )}
    </div>
  )
}

/** "Detected JSON inventory with 3 groups and 1 unique host." */
function Detected({ parsed, format }) {
  const groupCount = Object.keys(parsed).length
  const hostCount = new Set(Object.values(parsed).flat()).size
  return (
    <>
      Detected <span className="font-bold">{String(format).toUpperCase()}</span> inventory with{' '}
      <span className="text-signalink">{groupCount} group{groupCount !== 1 ? 's' : ''}</span> and{' '}
      <span className="text-signalink">{hostCount} unique host{hostCount !== 1 ? 's' : ''}</span>.
    </>
  )
}

const actionClass = (primary) => `rounded-sm border-2 font-bold text-xs transition-all ${primary ? 'border-signal bg-signal text-onsignal hover:bg-signalhover' : 'border-ink bg-panel text-ink hover:bg-panel2'}`

/**
 * What was found and what to do with it, in place: for when nothing is at
 * risk, so there's nothing to stop and confirm (the dynamic inventory panel).
 */
export function ImportSummary({ parsed, format, question, actions, onCancel }) {
  // Bring it into view where it appeared, with the first action ready for Enter.
  const ref = useRef(null)
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }); ref.current?.querySelector('button')?.focus({ preventScroll: true }) }, [parsed])
  return (
    <div ref={ref} role="status" className="mt-2 flex flex-col gap-2 rounded-sm border border-line bg-panel px-3 py-2 text-xs">
      <p className="text-ink2 leading-relaxed"><Detected parsed={parsed} format={format} /> {question}</p>
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => <button key={a.label} type="button" onClick={a.onClick} className={`px-3 py-1 ${actionClass(a.primary)}`}>{a.label}</button>)}
        <button type="button" onClick={onCancel} className="px-3 py-1 rounded border border-line text-ink3 hover:text-ink2 transition-all">Cancel</button>
      </div>
    </div>
  )
}

/**
 * The same, as a dialog: for when the choice can lose work (Replace on the
 * Inventory tab). actions: [{ label, onClick, primary }].
 */
export function ImportModal({ parsed, format, question, actions, onCancel }) {
  const boxRef = useRef(null)
  useEffect(() => {
    boxRef.current?.querySelector('button')?.focus()
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel() } }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onCancel])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sign/50 ">
      <div ref={boxRef} role="dialog" aria-modal="true" aria-label="Import inventory"
        className="rounded-sm border border-line bg-panel2 shadow-[0_12px_28px_-10px_rgb(0_0_0/0.4)] p-6 w-[calc(100%-2rem)] max-w-[380px] flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <FileInput size={16} className="text-ink2" />
          <span className="text-ink font-bold">Import inventory</span>
        </div>
        <p className="text-ink2 text-xs leading-relaxed"><Detected parsed={parsed} format={format} /></p>
        <p className="text-ink2 text-xs">{question}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          {actions.map((a) => (
            <button key={a.label} type="button" onClick={a.onClick}
              className={`flex-1 py-2 ${actionClass(a.primary)}`}>
              {a.label}
            </button>
          ))}
          <button type="button" onClick={onCancel} className="px-3 py-2 rounded border border-line text-ink3 text-xs hover:text-ink2 transition-all">Cancel</button>
        </div>
      </div>
    </div>
  )
}
