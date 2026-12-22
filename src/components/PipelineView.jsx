/* eslint-disable react/prop-types */
import React, { useMemo } from 'react'
import { ArrowDown, AlertTriangle } from 'lucide-react'
import { parseJinja2Pipeline, evaluatePipeline } from '../lib/parseJinja2Pipeline'
import { filterReferenceUrl } from '../lib/referenceNames'
import { OMIT } from '../lib/jinja2Engine'

// Values are plain ink: green, orange and red mean ok, changed and failed
// everywhere else in the app, so they don't double as syntax colours here.
function Value({ val }) {
  if (val === OMIT) return <span className="text-ink2">omitted: the option isn&apos;t sent to the module</span>
  if (val === undefined) return <span className="font-mono text-ink3 italic">undefined</span>
  if (val === null) return <span className="font-mono text-ink3 italic">None</span>
  if (typeof val === 'string') return <span className="font-mono text-ink break-all">&quot;{val}&quot;</span>
  if (typeof val === 'boolean') return <span className="font-mono font-bold text-ink">{val ? 'True' : 'False'}</span>
  if (typeof val === 'number') return <span className="font-mono text-ink">{val}</span>
  let text
  try { text = JSON.stringify(val, null, 2) } catch { text = String(val) }
  return <pre className="text-ink text-xs whitespace-pre-wrap break-all max-h-48 overflow-y-auto">{text}</pre>
}

function typeLabel(val) {
  if (Array.isArray(val)) return `list of ${val.length}`
  if (val === undefined || val === OMIT) return 'no value'
  if (val === null) return 'None'
  if (typeof val === 'object') return `dict of ${Object.keys(val).length}`
  return typeof val === 'string' ? 'string' : typeof val
}

/** Undefined, where Ansible would stop: what to do about it. */
export function UndefinedNote({ name, onOpenFacts }) {
  return (
    <span className="text-ink">
      {name
        ? <><b>Undefined.</b> Nothing here sets <code className="font-mono">{name}</code>. Unless your project does, Ansible stops with “&apos;{name}&apos; is undefined”.</>
        : <><b>Undefined.</b> This reaches a key or item that isn&apos;t there, so Ansible stops.</>}{' '}
      {onOpenFacts && <button type="button" onClick={onOpenFacts} className="font-bold text-signalink underline underline-offset-2">Set it in Facts</button>}
      {onOpenFacts && ', or give it a fallback with '}<code className="font-mono">| default(&apos;…&apos;)</code>.
    </span>
  )
}

function Step({ step, last, onOpenFacts }) {
  const failed = Boolean(step.error) && !step.unsupported
  const attention = step.undefinedStop || step.unsupported
  const tone = failed ? 'border-failed bg-failed/10' : attention ? 'border-changed bg-changed/10' : step.notRun ? 'border-dashed border-line2 bg-panel2' : last ? 'border-signal bg-signalsoft' : 'border-line bg-panel2'
  const refUrl = step.type === 'filter' ? filterReferenceUrl(step.name) : null
  return (
    <div>
      <div className={`rounded-md border p-3 ${tone}`}>
        <div className="flex items-baseline gap-2 mb-1">
          <span className="text-ink text-xs font-semibold">{step.label}</span>
          <code className="text-ink2 text-xs break-all min-w-0">{step.token}</code>
          {refUrl && (
            <a
              href={refUrl}
              target="_blank"
              rel="noreferrer"
              className="-my-1 ml-auto shrink-0 py-1 text-xs text-signalink underline underline-offset-2 hover:decoration-2"
              title={`Examples of ${step.name}, run in real Ansible`}
            >
              Examples
            </a>
          )}
        </div>
        {step.type !== 'input' && step.desc && <p className="text-ink2 text-xs leading-relaxed mb-2">{step.desc}</p>}
        <div className={`-mx-3 -mb-3 border-t px-3 py-2 text-xs ${failed ? 'border-failed/40' : attention ? 'border-changed/40' : last && !step.notRun ? 'border-signal/40' : 'border-line'}`}>
          {step.notRun ? <span className="text-ink3">Not run: the step above has no value to pass on.</span> : step.undefinedStop ? <UndefinedNote name={step.undefinedName} onOpenFacts={onOpenFacts} /> : step.error ? (
            <span className="block break-words text-ink">
              {step.error}{' '}
              {step.helpUrl && <a href={step.helpUrl} target="_blank" rel="noreferrer" className="text-signalink underline underline-offset-2">More about this error</a>}
              {step.detail && <span className="mt-1 block text-ink2">The parser says: {step.detail}</span>}
            </span>
          ) : (
            <>
              <div className="text-ink3 text-xs mb-1">{last ? 'Result' : 'Value so far'} · {typeLabel(step.result)}</div>
              <Value val={step.result} />
            </>
          )}
        </div>
      </div>
      {!last && (
        <div className="flex justify-center py-1">
          <ArrowDown size={14} className="text-ink3" />
        </div>
      )}
    </div>
  )
}

export default function PipelineView({ expression, facts, onOpenFacts }) {
  const steps = useMemo(() => {
    if (!expression?.trim()) return []
    try { return evaluatePipeline(parseJinja2Pipeline(expression), facts || {}) } catch { return [] }
  }, [expression, facts])

  if (!expression?.trim()) {
    return (
      <div className="h-full flex items-center justify-center p-6">
        <div className="max-w-sm text-sm text-ink2 leading-relaxed">
          <p className="text-ink mb-2">Type a Jinja2 expression in the editor.</p>
          <p className="mb-2">Each filter becomes a step here, showing the value after it runs. For example:</p>
          <code className="block text-ink text-xs break-all">{'{{ groups["web_servers"] | map("upper") | sort | join(", ") }}'}</code>
          <p className="mt-3 text-xs text-ink3">Its variables come from Facts, under the editor.</p>
        </div>
      </div>
    )
  }

  if (steps.length === 0) {
    return <div className="p-4 text-ink2 text-sm">Couldn&apos;t split that expression into steps.</div>
  }

  const firstError = steps.find((s) => s.error || s.undefinedStop)

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="px-4 py-2.5 border-b border-line flex items-center gap-2 shrink-0">
        <span className="text-ink text-xs font-semibold">Step by step</span>
        <span className="ml-auto text-ink3 text-xs">{steps.length} step{steps.length === 1 ? '' : 's'}</span>
      </div>
      {firstError && steps.length > 1 && (
        <div role="status" className={`flex items-start gap-2 border-b px-4 py-2 text-xs text-ink ${firstError.undefinedStop || firstError.unsupported ? 'border-changed bg-changed/10' : 'border-failed bg-failed/10'}`}>
          <AlertTriangle size={13} className={`mt-0.5 shrink-0 ${firstError.undefinedStop || firstError.unsupported ? 'text-changed' : 'text-failed'}`} />
          <span>Stops at <b>{firstError.label}</b>.</span>
        </div>
      )}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="max-w-2xl">
          {steps.map((step, i) => <Step key={i} step={step} last={i === steps.length - 1} onOpenFacts={onOpenFacts} />)}
        </div>
      </div>
    </div>
  )
}
