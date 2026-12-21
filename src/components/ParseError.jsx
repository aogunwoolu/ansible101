/* eslint-disable react/prop-types */
import React from 'react'
import { AlertCircle, MapPin } from 'lucide-react'
import { explainYaml } from '../lib/explainErrors'

/** YAML that doesn't parse: the lines around it, what's probably wrong, and the way to it. titled = false under the band that already says so. */
export default function ParseError({ error, text = '', file = null, onShow = null, titled = true }) {
  const lines = String(text).split('\n')
  const { hint, url } = explainYaml(error.message, lines[error.line] ?? '')
  const from = Math.max(0, error.line - 2)
  return (
    <div className="flex h-full items-start justify-center overflow-y-auto p-4 md:p-8">
      <div role="alert" className="w-full max-w-xl rounded-sm border-2 border-failed bg-panel p-4">
        {titled && <h2 className="mb-2 flex items-center gap-2 text-lg font-bold"><AlertCircle size={18} className="shrink-0 text-failed" /> The YAML doesn&apos;t parse</h2>}
        {hint && <p className="text-sm leading-relaxed text-ink">{hint}</p>}
        <pre className="mt-3 overflow-x-auto rounded-sm border border-line bg-panel2 py-1.5 font-mono text-xs leading-relaxed" aria-label={`Lines ${from + 1} to ${error.line + 1}`}>
          {lines.slice(from, error.line + 1).map((l, i) => {
            const bad = from + i === error.line
            return (
              <div key={from + i} className={`px-2.5 ${bad ? 'bg-failed/10 font-bold text-ink' : 'text-ink2'}`}>
                <span className="mr-3 inline-block w-8 select-none text-right font-normal text-ink2">{from + i + 1}</span>{l || ' '}
              </div>
            )
          })}
        </pre>
        <p className="mt-2 text-xs text-ink2">{file ? <><code className="font-mono">{file}</code>, line</> : 'Line'} {error.line + 1}, column {error.column + 1}. The parser says: {error.message}.</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          {onShow && (
            <button type="button" onClick={onShow} className="inline-flex h-9 items-center gap-1.5 rounded-sm border-2 border-ink px-3 text-sm font-bold hover:bg-panel2">
              <MapPin size={14} /> Show line {error.line + 1}
            </button>
          )}
          {url && <a href={url} target="_blank" rel="noreferrer" className="text-sm text-signalink underline underline-offset-2">More about this error</a>}
        </div>
      </div>
    </div>
  )
}
