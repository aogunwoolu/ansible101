/* eslint-disable react/prop-types */
import React, { useMemo } from 'react'
import { RefreshCw, Bell, AlertTriangle, Info, ExternalLink } from 'lucide-react'
import { getModuleArgs, getTaskLabel, getLoopSource } from '../lib/parseYamlToFlow'
import { generateExplanation } from '../lib/humanSpeak'
import { renderJinja2, displayValue } from '../lib/jinja2Engine'

function Field({ label, children }) {
  return (
    <div>
      <div className="text-slate-500 text-[11px] mb-1">{label}</div>
      {children}
    </div>
  )
}

function ArgRow({ name, value, facts }) {
  const shown = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)
  const templated = typeof value === 'string' && /\{\{|\{%/.test(value)
  const rendered = templated ? renderJinja2(value, facts) : null
  return (
    <div className="grid grid-cols-[minmax(90px,auto)_1fr] gap-3 py-1.5 border-b border-slate-800 last:border-0 text-xs">
      <span className="text-slate-400">{name}</span>
      <div className="min-w-0">
        <span className="text-slate-100 break-all">{shown}</span>
        {rendered && (
          <div className={`mt-0.5 break-all ${rendered.error ? 'text-red-300' : 'text-emerald-300'}`}>
            = {rendered.error ? rendered.error : rendered.result || '(empty)'}
          </div>
        )}
      </div>
    </div>
  )
}

export default function QuickCard({ task, facts }) {
  const { module, args } = useMemo(() => getModuleArgs(task), [task])
  const { text, warning, docUrl } = useMemo(() => generateExplanation(task), [task])
  const loop = getLoopSource(task)

  const argEntries = useMemo(() => {
    if (args === undefined || args === null) return []
    if (typeof args === 'object' && !Array.isArray(args)) return Object.entries(args)
    return [[typeof args === 'string' ? 'free-form' : 'value', args]]
  }, [args])

  return (
    <div className="h-full overflow-y-auto bg-slate-950">
      <div className="max-w-2xl p-4 space-y-4">
        <div>
          <div className="text-white text-sm font-semibold break-words">{getTaskLabel(task)}</div>
          {module && (
            <div className="mt-1.5 flex items-center gap-2 text-xs">
              <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-cyan-300">{module}</span>
              {docUrl && (
                <a href={docUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-slate-500 hover:text-cyan-300">
                  <ExternalLink size={11} /> docs
                </a>
              )}
            </div>
          )}
        </div>

        <p className="text-slate-200 text-sm leading-relaxed">{text}</p>

        {warning && (
          <div className="rounded-md border border-amber-700 bg-amber-950 p-3 flex items-start gap-2">
            <AlertTriangle size={14} className="text-amber-400 mt-0.5 shrink-0" />
            <p className="text-amber-200 text-xs leading-relaxed">{warning}</p>
          </div>
        )}

        {argEntries.length > 0 && (
          <Field label="Arguments (with templates rendered against your mock facts)">
            <div className="rounded-md border border-slate-700 bg-slate-900 px-3">
              {argEntries.map(([k, v]) => <ArgRow key={k} name={k} value={v} facts={facts} />)}
            </div>
          </Field>
        )}

        {task.when !== undefined && (
          <Field label="Runs only if">
            <code className="block rounded-md border border-amber-800 bg-amber-950/60 p-2 text-amber-200 text-xs break-all">
              {[].concat(task.when).join(' and ')}
            </code>
          </Field>
        )}

        {loop && (
          <Field label={`Repeats for each item (${loop.key})`}>
            <div className="rounded-md border border-violet-800 bg-violet-950/60 p-2 flex items-start gap-2">
              <RefreshCw size={12} className="text-violet-400 mt-0.5 shrink-0" />
              <code className="text-violet-200 text-xs break-all">{typeof loop.value === 'string' ? loop.value : displayValue(loop.value)}</code>
            </div>
          </Field>
        )}

        {task.notify && (
          <Field label="Notifies these handlers when it changes something">
            <div className="rounded-md border border-amber-700 bg-amber-950/60 p-2 flex items-center gap-2">
              <Bell size={12} className="text-amber-400" />
              <code className="text-amber-200 text-xs">{[].concat(task.notify).join(', ')}</code>
            </div>
          </Field>
        )}

        {task.register && (
          <div className="flex items-center gap-2 text-slate-400 text-xs">
            <Info size={12} />
            Saves its result as <code className="text-cyan-300">{task.register}</code>
          </div>
        )}
      </div>
    </div>
  )
}
