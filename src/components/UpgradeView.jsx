/* eslint-disable react/prop-types */
/**
 * The ansible-core 2.19 upgrade check for the open project: what 2.19 stops
 * on, and what it does differently, with the file and line and a fix.
 */
import React, { useMemo, useState } from 'react'
import { CircleArrowUp, CircleCheck, MapPin } from 'lucide-react'
import { checkUpgrade } from '../lib/upgradeCheck'
import { Pictogram } from './ui'

function Finding({ f, onJump }) {
  const breaks = f.severity === 'breaks'
  return (
    <li className="border-t border-line px-4 py-3 first:border-t-0">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={`inline-flex h-[22px] items-center rounded-sm border-2 px-1.5 text-[11px] font-bold leading-none ${breaks ? 'border-failed bg-failed text-white' : 'border-dashed border-line2 text-ink2'}`}>
          {breaks ? 'Breaks in 2.19' : 'Check'}
        </span>
        <span className="text-sm font-bold text-ink">{f.title}</span>
        <button type="button" onClick={() => onJump?.(f.file, f.line)} title="Show in the editor"
          className="-my-1 ml-auto inline-flex min-w-0 items-center gap-1 py-1 font-mono text-xs text-signalink underline decoration-1 underline-offset-2 hover:decoration-2">
          <MapPin size={11} className="shrink-0" />
          <span className="truncate">{f.file}{f.line ? `:${f.line}` : ''}</span>
        </button>
      </div>
      <pre className="mb-1.5 overflow-x-auto rounded-sm border border-line bg-panel2 px-2.5 py-1.5 font-mono text-xs text-ink"><span className="text-ink3">{f.key}: </span>{f.expr}</pre>
      <p className="mb-1.5 max-w-[46em] text-sm leading-relaxed text-ink2">{f.message}</p>
      {f.fix && (
        <div className="flex items-start gap-2 text-xs">
          <span className="mt-1.5 shrink-0 font-bold text-ink2">Fix</span>
          <pre className="min-w-0 flex-1 overflow-x-auto rounded-sm border border-line bg-panel px-2.5 py-1.5 font-mono text-xs text-ink">{f.fix}</pre>
        </div>
      )}
    </li>
  )
}

export default function UpgradeView({ files, onJump }) {
  const { findings, scanned } = useMemo(() => checkUpgrade(files), [files])
  const [onlyBreaks, setOnlyBreaks] = useState(false)
  const breaks = findings.filter((f) => f.severity === 'breaks')
  const checks = findings.filter((f) => f.severity === 'check')
  const shown = onlyBreaks ? breaks : findings
  const conditionIssues = findings.some((f) => f.rule === 'non-boolean' || f.rule === 'maybe-non-boolean')

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-panel">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <Pictogram icon={breaks.length ? CircleArrowUp : CircleCheck} size={32} />
        <div className="min-w-0">
          <h2 className="text-sm font-bold">
            {findings.length === 0 ? 'Nothing here stops ansible-core 2.19'
              : `${breaks.length ? `${breaks.length} thing${breaks.length === 1 ? '' : 's'} stop${breaks.length === 1 ? 's' : ''} 2.19` : 'Nothing stops 2.19'}${checks.length ? `, ${checks.length} to check` : ''}`}
          </h2>
          <p className="text-xs text-ink3">Checked {scanned} YAML file{scanned === 1 ? '' : 's'} for what changes from ansible-core 2.19 on (also 2.20 to 2.22).</p>
        </div>
        {breaks.length > 0 && checks.length > 0 && (
          <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-ink2">
            <input type="checkbox" checked={onlyBreaks} onChange={(e) => setOnlyBreaks(e.target.checked)} />
            Only what stops 2.19
          </label>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {shown.length > 0 && <ul aria-label="Findings">{shown.map((f, i) => <Finding key={`${f.file}:${f.line}:${f.rule}:${i}`} f={f} onJump={onJump} />)}</ul>}

        <div className="border-t border-line bg-panel2 px-4 py-3 text-xs leading-relaxed text-ink2">
          {conditionIssues && (
            <p className="mb-2 max-w-[46em]">While you fix conditions, <code className="font-mono">ANSIBLE_ALLOW_BROKEN_CONDITIONALS=true</code> (or <code className="font-mono">allow_broken_conditionals = True</code> under <code className="font-mono">[defaults]</code> in ansible.cfg) turns that error back into a warning. Treat it as temporary.</p>
          )}
          <p className="mb-2 max-w-[46em]">Each rule is checked against real runs of ansible-core 2.18 and 2.19. This reads your YAML without running it, so it can&apos;t see values passed with -e (always strings), gathered facts or registered results it doesn&apos;t recognise; where a condition depends on those, it says to check it.</p>
          <p><a href="/guides/ansible-core-2-19-upgrade" className="text-signalink underline underline-offset-2 hover:decoration-2">What changed in 2.19, with the error messages</a></p>
        </div>
      </div>
    </div>
  )
}
