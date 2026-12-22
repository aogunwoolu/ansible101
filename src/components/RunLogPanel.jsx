/* eslint-disable react/prop-types */
import React, { useRef, useState } from 'react'
import { useDialogFocus } from '../lib/useDialogFocus'
import { X, FileText, AlertTriangle } from 'lucide-react'
import { Button, Pictogram, StatusChip } from './ui'

/**
 * Paste ansible-playbook or AWX output; the run list and graph then show
 * what actually happened per host instead of the static prediction.
 */
export default function RunLogPanel({ open, onClose, onLoad, onClear, log, match }) {
  const [text, setText] = useState('')
  const [error, setError] = useState(null)
  const ref = useRef(null)
  useDialogFocus(ref, open, { trap: false, initial: 'textarea' })
  if (!open) return null

  const load = (value) => {
    const v = value ?? text
    if (!v.trim()) { setError('Paste the output of an ansible-playbook run first.'); return }
    const res = onLoad(v)
    if (!res.tasks.length) setError("No TASK [...] lines found. Paste the full output of ansible-playbook, or an AWX job's stdout.")
    else { setError(null); setText(''); onClose() }
  }

  const readFile = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f) load(await f.text())
  }

  return (
    <div className="absolute inset-x-0 top-0 z-40 border-b-2 border-ink bg-panel shadow-[0_16px_32px_-12px_rgb(0_0_0/0.35)]" role="dialog" aria-label="Run log" ref={ref} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <div className="mx-auto flex max-w-5xl flex-col gap-3 p-4 md:flex-row">
        <div className="flex-1">
          <div className="mb-2 flex items-center gap-2">
            <Pictogram icon={FileText} size={24} />
            <h2 className="font-bold">Compare with a real run</h2>
          </div>
          <p className="mb-2 text-sm text-ink2">
            Paste the output of <code>ansible-playbook</code> (or an AWX job&apos;s stdout). Each task gets marked ok, changed,
            failed or skipped for every host, so you can see the path the run actually took. It stays in this browser.
          </p>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) load() }}
            rows={7}
            spellCheck={false}
            aria-label="Run log text"
            placeholder={'PLAY [Configure webserver] ****\nTASK [Install nginx] ****\nok: [web-01]\nchanged: [web-02]'}
            className="w-full rounded-sm border-2 border-line2 bg-panel p-2 font-mono text-xs outline-none placeholder:text-ink3 focus:border-signal"
          />
          {error && <p role="alert" className="mt-1 flex items-center gap-1.5 text-sm text-failed"><AlertTriangle size={14} /> {error}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={() => load()}>Mark the run</Button>
            <label className="inline-flex h-9 cursor-pointer items-center rounded-sm border-2 border-ink px-3 text-sm font-bold hover:bg-panel2">
              Open a log file
              <input type="file" accept=".log,.txt,text/plain" className="sr-only" onChange={readFile} />
            </label>
            {log && <Button variant="quiet" onClick={onClear}>Remove run log</Button>}
          </div>
        </div>

        {log && (
          <div className="w-full md:w-[340px]">
            <h3 className="mb-2 text-sm font-bold">Loaded: {log.tasks.length} task results, {log.hosts.length} host{log.hosts.length === 1 ? '' : 's'}</h3>
            {Object.keys(log.recap).length > 0 && (
              <table className="mb-3 w-full text-xs">
                <thead><tr className="text-left text-ink2"><th className="py-1">Host</th><th>ok</th><th>changed</th><th>failed</th><th>skipped</th></tr></thead>
                <tbody>
                  {Object.entries(log.recap).map(([h, c]) => (
                    <tr key={h} className="border-t border-line">
                      <td className="max-w-[120px] truncate py-1 font-bold">{h}</td>
                      <td>{c.ok ?? 0}</td>
                      <td className={c.changed ? 'font-bold text-changed' : ''}>{c.changed ?? 0}</td>
                      <td className={(c.failed || c.unreachable) ? 'font-bold text-failed' : ''}>{(c.failed ?? 0) + (c.unreachable ?? 0)}</td>
                      <td>{c.skipped ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {match?.unmatched.length > 0 && (
              <details className="mb-2 text-xs">
                <summary className="cursor-pointer font-bold text-changed">{match.unmatched.length} task{match.unmatched.length === 1 ? '' : 's'} in the log aren&apos;t in this YAML</summary>
                <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto">
                  {match.unmatched.map((t, i) => <li key={i}>{t.role ? `${t.role} : ` : ''}{t.name}</li>)}
                </ul>
              </details>
            )}
            {match?.notRun.length > 0 && (
              <p className="flex items-center gap-1.5 text-xs text-ink2"><StatusChip status="notrun" /> {match.notRun.length} task{match.notRun.length === 1 ? '' : 's'} in the YAML never appear in the log</p>
            )}
          </div>
        )}
        <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-sm hover:bg-panel2"><X size={18} /></button>
      </div>
    </div>
  )
}
