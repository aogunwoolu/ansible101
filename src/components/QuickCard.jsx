/* eslint-disable react/prop-types */
import React, { useMemo } from 'react'
import { RefreshCw, Bell, AlertTriangle, Info, ExternalLink } from 'lucide-react'
import { getModuleArgs, getTaskLabel, getLoopSource } from '../lib/runModel'
import { generateExplanation } from '../lib/humanSpeak'
import { Pictogram, StatusChip, moduleIcon } from './ui'
import { renderStrict, conditionValue, undefinedName, displayValue } from '../lib/jinja2Engine'
import { UndefinedNote } from './PipelineView'
import { annotate } from './TaskPanel'

function Field({ label, children }) {
  return (
    <div>
      <div className="text-ink3 text-xs mb-1">{label}</div>
      {children}
    </div>
  )
}

function ArgRow({ name, value, facts, loopVar = null, onOpenFacts }) {
  const shown = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)
  const templated = typeof value === 'string' && /\{\{|\{%/.test(value)
  const rendered = templated ? renderStrict(value, facts) : null
  const missing = rendered?.undef ? undefinedName((value.match(/\{\{([\s\S]*?)\}\}/g) ?? []).map((x) => x.slice(2, -2)).join(' + '), facts) : null
  return (
    <div className="grid grid-cols-[minmax(90px,auto)_1fr] gap-3 py-1.5 border-b border-line last:border-0 text-xs">
      <span className="font-mono text-ink2">{name}</span>
      <div className="min-w-0 font-mono">
        <span className="text-ink break-all">{shown}</span>
        {rendered?.undef ? (
          <p className="mt-0.5 font-sans leading-relaxed text-ink2">{loopVar && missing === loopVar ? 'Different for each item of the loop.' : <UndefinedNote name={missing} onOpenFacts={onOpenFacts} />}</p>
        ) : rendered && (
          <div className={`mt-0.5 break-all ${rendered.error ? 'text-failed' : 'text-ink'}`}>
            = {rendered.error ? rendered.error : rendered.result || '(empty)'}
          </div>
        )}
      </div>
    </div>
  )
}

export default function QuickCard({ task, facts, onOpenFacts }) {
  const { module, args } = useMemo(() => getModuleArgs(task), [task])
  const { text, warning, docUrl } = useMemo(() => generateExplanation(task), [task])
  const loop = getLoopSource(task)
  const loopVar = loop ? task.loop_control?.loop_var ?? 'item' : null

  const argEntries = useMemo(() => {
    if (args === undefined || args === null) return []
    if (typeof args === 'object' && !Array.isArray(args)) return Object.entries(args)
    return [[typeof args === 'string' ? 'free-form' : 'value', args]]
  }, [args])

  return (
    <div className="h-full overflow-y-auto bg-panel">
      {/* The same header as a task in the playbook's task panel. */}
      <div className="flex items-start gap-3 border-b border-line p-4">
        <Pictogram icon={moduleIcon(module)} size={36} />
        <div className="min-w-0">
          <h2 className="text-lg font-bold leading-snug break-words">{getTaskLabel(task)}</h2>
          {module && (
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink2">
              <span className="font-mono">{module}</span>
              {docUrl && (
                <a href={docUrl} target="_blank" rel="noopener noreferrer" className="-my-1 inline-flex items-center gap-1 py-1 underline underline-offset-2 hover:text-ink">
                  {module.split('.').pop()} module docs <ExternalLink size={11} />
                </a>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="max-w-2xl p-4 space-y-4">

        <p className="text-base leading-relaxed text-ink">{annotate(text, facts, null, loopVar, 'each item', 'not set here')}</p>

        {warning && (
          <div className="rounded-md border border-changed bg-changed/10 p-3 flex items-start gap-2">
            <AlertTriangle size={14} className="text-changed mt-0.5 shrink-0" />
            <p className="text-ink text-xs leading-relaxed">{warning}</p>
          </div>
        )}

        {argEntries.length > 0 && (
          <Field label="Arguments (templates worked out with your facts)">
            <div className="rounded-md border border-line bg-panel2 px-3">
              {argEntries.map(([k, v]) => <ArgRow key={k} name={k} value={v} facts={facts} loopVar={loopVar} onOpenFacts={onOpenFacts} />)}
            </div>
          </Field>
        )}

        {task.when !== undefined && (
          <Field label="Runs only if">
            <code className="block rounded-md border border-line2 bg-panel2 p-2 text-ink text-xs break-all">
              {[].concat(task.when).join(' and ')}
            </code>
            {(() => {
              const c = conditionValue(task.when, facts)
              return (
                <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink2">
                  {c.value !== null && <StatusChip status={c.value ? 'willrun' : 'willskip'} />}
                  {c.value === null
                    ? <span>{c.name ? <>Depends on <code className="font-mono text-ink">{c.name}</code>, which isn&apos;t set here.</> : 'Can’t be worked out here.'} {onOpenFacts && <button type="button" onClick={onOpenFacts} className="font-bold text-signalink underline underline-offset-2">Set it in Facts</button>}</span>
                    : `${c.value ? 'True' : 'False'} with your facts`}
                </p>
              )
            })()}
          </Field>
        )}

        {loop && (
          <Field label={`Repeats for each item (${loop.key})`}>
            <div className="rounded-md border border-line2 bg-panel2 p-2 flex items-start gap-2">
              <RefreshCw size={12} className="text-ink mt-0.5 shrink-0" />
              <code className="text-ink text-xs break-all">{typeof loop.value === 'string' ? loop.value : displayValue(loop.value)}</code>
            </div>
          </Field>
        )}

        {task.notify && (
          <Field label="Notifies these handlers when it changes something">
            <div className="rounded-md border border-line2 bg-panel2 p-2 flex items-center gap-2">
              <Bell size={12} className="text-ink shrink-0" />
              <code className="text-ink text-xs">{[].concat(task.notify).join(', ')}</code>
            </div>
          </Field>
        )}

        {task.register && (
          <div className="flex items-center gap-2 text-ink2 text-xs">
            <Info size={12} />
            Saves its result as <code className="text-ink">{task.register}</code>
          </div>
        )}
      </div>
    </div>
  )
}
