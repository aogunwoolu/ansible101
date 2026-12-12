/* eslint-disable react/prop-types */
import React, { useMemo } from 'react'
import { ArrowDown, AlertTriangle } from 'lucide-react'
import { parseJinja2Pipeline, evaluatePipeline } from '../lib/parseJinja2Pipeline'

function Value({ val }) {
  if (val === undefined) return <span className="text-slate-500 italic">undefined</span>
  if (val === null) return <span className="text-slate-500 italic">None</span>
  if (typeof val === 'string') return <span className="text-green-300 break-all">&quot;{val}&quot;</span>
  if (typeof val === 'boolean') return <span className={val ? 'text-green-400' : 'text-red-400'}>{val ? 'True' : 'False'}</span>
  if (typeof val === 'number') return <span className="text-amber-300">{val}</span>
  let text
  try { text = JSON.stringify(val, null, 2) } catch { text = String(val) }
  return <pre className="text-cyan-200 text-[11px] whitespace-pre-wrap break-all max-h-48 overflow-y-auto">{text}</pre>
}

function typeLabel(val) {
  if (Array.isArray(val)) return `list of ${val.length}`
  if (val === null) return 'None'
  if (typeof val === 'object') return `dict of ${Object.keys(val).length}`
  return typeof val === 'string' ? 'string' : typeof val
}

function Step({ step, last }) {
  const failed = Boolean(step.error)
  return (
    <div>
      <div className={`rounded-md border p-3 ${failed ? 'border-red-700 bg-red-950/60' : last ? 'border-cyan-600 bg-cyan-950/40' : 'border-slate-700 bg-slate-900'}`}>
        <div className="flex items-baseline gap-2 mb-1">
          <span className="text-white text-xs font-semibold">{step.label}</span>
          <code className="text-amber-300 text-[11px] break-all min-w-0">{step.token}</code>
        </div>
        {step.type !== 'input' && <p className="text-slate-400 text-[11px] leading-relaxed mb-2">{step.desc}</p>}
        <div className="rounded bg-slate-950 border border-slate-800 p-2 text-xs">
          {failed ? (
            <span className="text-red-300 break-words">{step.error}</span>
          ) : (
            <>
              <div className="text-slate-500 text-[10px] mb-1">{last ? 'Result' : 'Value so far'} · {typeLabel(step.result)}</div>
              <Value val={step.result} />
            </>
          )}
        </div>
      </div>
      {!last && (
        <div className="flex justify-center py-1">
          <ArrowDown size={14} className="text-slate-600" />
        </div>
      )}
    </div>
  )
}

export default function PipelineView({ expression, facts }) {
  const steps = useMemo(() => {
    if (!expression?.trim()) return []
    try { return evaluatePipeline(parseJinja2Pipeline(expression), facts || {}) } catch { return [] }
  }, [expression, facts])

  if (!expression?.trim()) {
    return (
      <div className="h-full flex items-center justify-center p-6">
        <div className="max-w-sm text-sm text-slate-400 leading-relaxed">
          <p className="text-slate-200 mb-2">Type a Jinja2 expression on the left.</p>
          <p className="mb-2">Each filter becomes a step here, showing the value after it runs. For example:</p>
          <code className="block text-cyan-300 text-xs break-all">{'{{ groups["web_servers"] | map("upper") | sort | join(", ") }}'}</code>
          <p className="mt-3 text-xs text-slate-500">Variables come from Mock facts in the top bar.</p>
        </div>
      </div>
    )
  }

  if (steps.length === 0) {
    return <div className="p-4 text-slate-400 text-sm">Couldn&apos;t split that expression into steps.</div>
  }

  const firstError = steps.find((s) => s.error)

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="px-4 py-2.5 border-b border-slate-700 flex items-center gap-2 shrink-0">
        <span className="text-slate-200 text-xs font-semibold">Step by step</span>
        <span className="ml-auto text-slate-500 text-[11px]">{steps.length} step{steps.length === 1 ? '' : 's'}</span>
      </div>
      {firstError && (
        <div className="px-4 py-2 border-b border-red-900 bg-red-950/40 text-red-200 text-xs flex items-start gap-2">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          <span>Fails at <b>{firstError.label}</b>. Steps after that can&apos;t run.</span>
        </div>
      )}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="max-w-2xl">
          {steps.map((step, i) => <Step key={i} step={step} last={i === steps.length - 1} />)}
        </div>
      </div>
    </div>
  )
}
