/* eslint-disable react/prop-types */
/**
 * Checks: what Ansible will stop on and what's probably a mistake in the open
 * project, and (when it's turned on) what ansible-core 2.19 changes. Each
 * finding has its file and line, a fix, and a link to the task in Run order.
 */
import React, { useState } from 'react'
import { CircleCheck, CircleX, ListOrdered, MapPin, TriangleAlert } from 'lucide-react'
import { Pictogram } from './ui'
import UpgradeSection, { upgradeSummary } from './UpgradeView'

function Warning({ f, onJump, onSelect }) {
  const error = f.severity === 'error'
  return (
    <li className="border-t border-line px-4 py-3 first:border-t-0">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {error ? (
          <span className="inline-flex h-[22px] items-center gap-1 rounded-sm border-2 border-failed bg-failed px-1.5 text-[11px] font-bold leading-none text-white">
            <CircleX size={12} strokeWidth={2.6} /> Will fail
          </span>
        ) : (
          <span className="inline-flex h-[22px] items-center gap-1 rounded-sm border-2 border-changed px-1.5 text-[11px] font-bold leading-none text-ink">
            <TriangleAlert size={12} strokeWidth={2.6} className="text-changed" /> Check
          </span>
        )}
        <span className="text-sm font-bold text-ink">{f.title}</span>
        <span className="ml-auto flex min-w-0 items-center gap-3">
          {f.key && onSelect && (
            <button type="button" onClick={() => onSelect(f.key)} title="Show this task in Run order"
              className="-my-1 inline-flex shrink-0 items-center gap-1 py-1 text-xs text-signalink underline decoration-1 underline-offset-2 hover:decoration-2">
              <ListOrdered size={11} /> Run order
            </button>
          )}
          <button type="button" onClick={() => onJump?.(f.file, f.line)} title="Show in the editor"
            className="-my-1 inline-flex min-w-0 items-center gap-1 py-1 font-mono text-xs text-signalink underline decoration-1 underline-offset-2 hover:decoration-2">
            <MapPin size={11} className="shrink-0" />
            <span className="truncate">{f.file}{f.line ? `:${f.line}` : ''}</span>
          </button>
        </span>
      </div>
      <p className="mb-1.5 max-w-[46em] text-sm leading-relaxed text-ink2">{f.message}</p>
      {f.fix && (
        <div className="flex items-start gap-2 text-xs">
          <span className="mt-1.5 shrink-0 font-bold text-ink2">Fix</span>
          <p className="min-w-0 flex-1 rounded-sm border border-line bg-panel px-2.5 py-1.5 font-mono text-xs leading-relaxed text-ink">{f.fix}</p>
        </div>
      )}
    </li>
  )
}

export function warningSummary({ findings }) {
  const errors = findings.filter((f) => f.severity === 'error').length
  const warnings = findings.length - errors
  if (!findings.length) return 'Nothing here looks wrong'
  return [errors && `${errors} will fail`, warnings && `${warnings} to check`].filter(Boolean).join(', ')
}

/**
 * warnings: computeWarnings() result or null when turned off.
 * upgrade: checkUpgrade() result or null when turned off.
 */
export default function ChecksView({ warnings, upgrade, onJump, onSelect }) {
  const [onlyErrors, setOnlyErrors] = useState(false)
  const findings = warnings?.findings ?? []
  const errors = findings.filter((f) => f.severity === 'error')
  const shown = onlyErrors ? errors : findings
  const anyBad = errors.length > 0 || (upgrade?.findings ?? []).some((f) => f.severity === 'breaks')
  const anything = findings.length > 0 || (upgrade?.findings.length ?? 0) > 0

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-panel">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <Pictogram icon={anyBad ? CircleX : anything ? TriangleAlert : CircleCheck} size={32} />
        <div className="min-w-0">
          <h2 className="text-sm font-bold">
            {[warnings && warningSummary(warnings), upgrade && upgradeSummary(upgrade)].filter(Boolean).join('. ')}
          </h2>
          <p className="text-xs text-ink3">
            {warnings
              ? `Read without running it, for ${warnings.hostsChecked === warnings.hostsTotal ? `${warnings.hostsTotal} host${warnings.hostsTotal === 1 ? '' : 's'}` : `the first ${warnings.hostsChecked} of ${warnings.hostsTotal} hosts`} in the inventory. Turn checks on or off in the ⋯ menu.`
              : 'Turn checks on or off in the ⋯ menu.'}
          </p>
        </div>
        {errors.length > 0 && errors.length < findings.length && (
          <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-ink2">
            <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} />
            Only what will fail
          </label>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {warnings && shown.length > 0 && (
          <ul aria-label="Warnings">{shown.map((f, i) => <Warning key={`${f.rule}:${f.file}:${f.line}:${i}`} f={f} onJump={onJump} onSelect={onSelect} />)}</ul>
        )}
        {warnings && (
          <p className="border-t border-line px-4 py-3 text-xs leading-relaxed text-ink2">
            <span className="max-w-[46em] inline-block">What will fail is checked against real runs of ansible-core 2.17 and 2.22. Values from -e, gathered facts and dynamic inventories aren&apos;t known here, so anything that depends on them is left alone; give them test values to include them.</span>
          </p>
        )}
        {upgrade && <UpgradeSection result={upgrade} onJump={onJump} />}
      </div>
    </div>
  )
}
