/* eslint-disable react/prop-types */
/**
 * Keyboard shortcuts: the keys the app already handles, in one short list from the ⋯ menu.
 */
import React, { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { useDialogFocus } from '../lib/useDialogFocus'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '')
const mod = isMac ? '⌘' : 'Ctrl'

const KEYS = [
  [[`${mod}+V`], 'Open what you paste (outside the editor and text boxes)'],
  [['↓', '↑'], 'Next or previous task, on Run order and Graph (j and k too)'],
  [['→', '←'], 'Expand or collapse the group in the Run order list'],
  [['1', '2', '3', '4'], 'Run order, Graph, Variables, Checks'],
  [['/'], 'Find a task, or a variable on Variables (Down or Enter goes to it)'],
  [['h'], 'Change the host'],
  [['i'], 'Inputs'],
  [['n'], 'Next failed task, with a run log loaded'],
  [[`${mod}+B`], 'Show or hide the source'],
  [['Esc'], 'Close, or clear the selection'],
  [['?'], 'This list'],
]

export default function ShortcutsDialog({ open, onClose }) {
  const ref = useRef(null)
  useDialogFocus(ref, open)
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-sign/50 p-4 pt-16" onClick={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="shortcuts-title" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full max-w-[480px] flex-col rounded-sm border-2 border-ink bg-panel text-ink shadow-[0_12px_28px_-10px_rgb(0_0_0/0.4)]">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <h2 id="shortcuts-title" className="flex-1 font-bold">Keyboard shortcuts</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-sm text-ink2 hover:bg-panel2 hover:text-ink"><X size={16} /></button>
        </div>
        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2.5 overflow-y-auto px-4 py-3 text-sm">
          {KEYS.map(([keys, what]) => (
            <React.Fragment key={what}>
              <dt className="flex gap-1 whitespace-nowrap">
                {keys.map((k) => <kbd key={k} className="rounded-sm border border-line2 bg-panel2 px-1.5 font-mono text-xs text-ink">{k}</kbd>)}
              </dt>
              <dd className="text-ink2">{what}</dd>
            </React.Fragment>
          ))}
        </dl>
      </div>
    </div>
  )
}
