/* eslint-disable react/prop-types */
import React, { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

/**
 * The line that offers to undo what was just taken away. It goes by itself
 * after a while, but never while the pointer or the keyboard focus is on it.
 * undo: { text, code, action, run, long }: long for the ones that clear a lot.
 */
export default function UndoLine({ undo, onDone }) {
  const [held, setHeld] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (held) return undefined
    const t = setTimeout(onDone, undo.long ? 40000 : 15000)
    return () => clearTimeout(t)
  }, [undo, held, onDone])
  // Its buttons go with it: hand the focus to the view, not to nothing.
  const close = () => { onDone(); document.getElementById('main-view')?.focus({ preventScroll: true }) }
  return (
    <div
      ref={ref}
      role="status"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(ref.current?.contains(document.activeElement) ?? false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHeld(false) }}
      className="fixed bottom-4 left-4 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-sm border-2 border-ink bg-panel px-3 py-2 text-sm text-ink shadow-lg"
    >
      <span className="min-w-0 truncate">{undo.text}{undo.code && <> <code className="font-mono text-xs">{undo.code}</code></>}</span>
      <button type="button" onClick={() => { close(); undo.run() }} className="min-h-10 shrink-0 rounded-sm border-2 border-ink px-2.5 py-0.5 text-sm font-bold hover:bg-panel2 md:min-h-0">{undo.action}</button>
      <button type="button" onClick={close} aria-label="Dismiss" className="grid h-10 w-10 shrink-0 place-items-center rounded-sm text-ink3 hover:bg-panel2 hover:text-ink md:h-6 md:w-6"><X size={14} /></button>
    </div>
  )
}
