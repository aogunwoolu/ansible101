/* eslint-disable react/prop-types */
/**
 * The ansible-core 2.19 upgrade check, as a section of the Checks view: what
 * 2.19 stops on, and what it does differently, with the file and line and a fix.
 */
import React, { useState } from 'react'
import { MapPin } from 'lucide-react'

function Finding({ f, onJump }) {
  const breaks = f.severity === 'breaks'
  return (
    <li className="border-t border-line px-4 py-3 first:border-t-0">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={`inline-flex h-[22px] items-center rounded-sm border-2 px-1.5 text-xs font-bold leading-none ${breaks ? 'border-failedfill bg-failedfill text-white' : 'border-dashed border-line2 text-ink2'}`}>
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

/** One line saying what the 2.19 check found. */
export function upgradeSummary({ findings, unparsed = [] }) {
  const breaks = findings.filter((f) => f.severity === 'breaks').length
  const checks = findings.length - breaks
  if (!findings.length && unparsed.length) return `2.19: ${unparsed.length} file${unparsed.length === 1 ? '' : 's'} not checked, the YAML doesn’t parse`
  if (!findings.length) return 'Nothing here stops ansible-core 2.19'
  return `${breaks ? `${breaks} thing${breaks === 1 ? '' : 's'} stop${breaks === 1 ? 's' : ''} 2.19` : 'Nothing stops 2.19'}${checks ? `, ${checks} to check` : ''}`
}

/** result: what checkUpgrade() returned. */
export default function UpgradeSection({ result, onJump }) {
  const { findings, scanned, unparsed = [] } = result
  const [onlyBreaks, setOnlyBreaks] = useState(false)
  const breaks = findings.filter((f) => f.severity === 'breaks')
  const checks = findings.filter((f) => f.severity === 'check')
  const shown = onlyBreaks ? breaks : findings
  const conditionIssues = findings.some((f) => f.rule === 'non-boolean' || f.rule === 'maybe-non-boolean')

  return (
    <section aria-labelledby="upgrade-heading">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-y border-line bg-panel2 px-4 py-2">
        <h3 id="upgrade-heading" className="text-sm font-bold">Upgrading to ansible-core 2.19</h3>
        <p className="text-xs text-ink3">{findings.length || !unparsed.length ? `${upgradeSummary(result)}. ` : ''}{scanned} YAML file{scanned === 1 ? '' : 's'} checked for what changes from 2.19 on (also 2.20 to 2.22).</p>
        {breaks.length > 0 && checks.length > 0 && (
          <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-ink2">
            <input type="checkbox" checked={onlyBreaks} onChange={(e) => setOnlyBreaks(e.target.checked)} />
            Only what stops 2.19
          </label>
        )}
      </div>
      {unparsed.length > 0 && (
        <p className="border-b border-line px-4 py-3 text-sm text-ink">
          <b>Not checked, because the YAML doesn&apos;t parse:</b>{' '}
          {unparsed.map((u, i) => <React.Fragment key={u.file}>{i ? ', ' : ''}<button type="button" onClick={() => onJump?.(u.file, u.line)} className="font-mono text-xs text-signalink underline underline-offset-2">{u.file}:{u.line}</button></React.Fragment>)}
        </p>
      )}
      {shown.length > 0 && <ul aria-label="2.19 findings">{shown.map((f, i) => <Finding key={`${f.file}:${f.line}:${f.rule}:${i}`} f={f} onJump={onJump} />)}</ul>}
      <div className="border-t border-line px-4 py-3 text-xs leading-relaxed text-ink2">
        {conditionIssues && (
          <p className="mb-2 max-w-[46em]">While you fix conditions, <code className="font-mono">ANSIBLE_ALLOW_BROKEN_CONDITIONALS=true</code> (or <code className="font-mono">allow_broken_conditionals = True</code> under <code className="font-mono">[defaults]</code> in ansible.cfg) turns that error back into a warning. Treat it as temporary.</p>
        )}
        <p className="mb-2 max-w-[46em]">Each rule is checked against real runs of ansible-core 2.18 and 2.19. This reads your YAML without running it, so it can&apos;t see values passed with -e (always strings), gathered facts or registered results it doesn&apos;t recognise; where a condition depends on those, it says to check it.</p>
        <p><a href="/guides/ansible-core-2-19-upgrade" className="text-signalink underline underline-offset-2 hover:decoration-2">What changed in 2.19, with the error messages</a></p>
      </div>
    </section>
  )
}
