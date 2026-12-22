/* eslint-disable react/prop-types */
/**
 * Checks: what Ansible will stop on and what's probably a mistake in the open
 * project, and (when it's turned on) what ansible-core 2.19 changes. Each
 * finding has its file and line, a fix, and a link to the task in Run order.
 */
import React, { useState } from 'react'
import { Check, CircleCheck, CircleX, EyeOff, FileQuestion, ListOrdered, MapPin, Package, TriangleAlert } from 'lucide-react'
import { Pictogram } from './ui'
import UpgradeSection, { upgradeSummary } from './UpgradeView'

/** A finding's sentence, with file paths and the variable it's about set as code. */
function Prose({ text, needle }) {
  const name = /^\w*_\w*$/.test(needle ?? '') ? `|\\b${needle}\\b` : ''
  const parts = String(text).split(new RegExp(`((?:[\\w.-]+/)*[\\w.-]+\\.(?:ya?ml|json|j2|ini|cfg)\\b${name})`))
  return parts.map((p, i) => (i % 2 ? <code key={i} className="break-words font-mono text-[13px] text-ink">{p}</code> : p))
}

function Warning({ f, onJump, onSelect, onMute }) {
  const error = f.severity === 'error'
  return (
    <li className="border-t border-line px-4 py-3 first:border-t-0">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {error ? (
          <span className="inline-flex h-[22px] items-center gap-1 rounded-sm border-2 border-failedfill bg-failedfill px-1.5 text-xs font-bold leading-none text-white">
            <CircleX size={12} strokeWidth={2.6} /> Will fail
          </span>
        ) : (
          <span className="inline-flex h-[22px] items-center gap-1 rounded-sm border-2 border-changed px-1.5 text-xs font-bold leading-none text-ink">
            <TriangleAlert size={12} strokeWidth={2.6} className="text-changed" /> Check
          </span>
        )}
        <span className="text-sm font-bold text-ink">{f.title}</span>
        <span className="flex min-w-0 items-center gap-3">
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
      <p className="mb-1.5 max-w-[46em] text-sm leading-relaxed text-ink2"><Prose text={f.message} needle={f.needle} /></p>
      {f.fix && (
        <div className="flex items-start gap-2 text-xs">
          <p className="min-w-0 max-w-[46em] flex-1 text-sm leading-relaxed text-ink"><b>Fix:</b> <Prose text={f.fix} needle={f.needle} /></p>
        </div>
      )}
      {onMute && f.rule !== 'yaml-error' && (
        <button type="button" onClick={() => onMute(f.rule)} className="mt-2 inline-flex items-center gap-1 text-xs text-ink3 underline decoration-1 underline-offset-2 hover:text-ink">
          <EyeOff size={11} /> Don&apos;t show this kind of warning
        </button>
      )}
    </li>
  )
}

const PAUSE_WHY = {
  missing: 'some roles or files it uses aren’t loaded or can’t be read',
  'no-inventory': 'there’s no inventory',
  'no-vars': 'no group_vars, host_vars or role defaults are loaded',
  dynamic: 'a task loads variables from a file whose name depends on other variables',
  'dynamic-inventory': 'the hosts come from a dynamic inventory, which also sets variables of its own (tags, IP addresses and the like)',
  'missing-vars': 'a vars file it loads isn’t here (listed above)',
  'unseen-vars': 'a task loads a whole folder of vars, or a vars file you chose to ignore, so what it sets can’t be seen',
  vault: 'some variables are in files encrypted with ansible-vault',
  // These name what they're about (p.roles / p.files), set in code.
  'no-tasks': (roles) => <>{roles.length === 1 ? 'role' : 'roles'} <Names names={roles} /> {roles.length === 1 ? 'has' : 'have'} no tasks folder, so what {roles.length === 1 ? 'it reads' : 'they read'} can’t be seen</>,
  'missing-src': (files) => <>a template or copied file isn’t here (<Names names={files} />), so what it reads can’t be seen</>,
  templated: 'a task’s file name is built from other variables, so what that file reads can’t be seen',
}
const HOW_TO_RUN = {
  missing: 'Add or fix those files to run them.',
  'no-inventory': 'Add the inventory to run them.',
  'no-vars': 'Add group_vars or role defaults to run them.',
  dynamic: 'Give those variables test values in Inputs to run them.',
  'missing-vars': 'Add that file, or a copy with stand-in values, to run them.',
  'unseen-vars': 'Add those files to run them.',
  vault: 'Add a copy with stand-in values, or give those variables test values, to run them.',
  'no-tasks': 'Add the tasks folder, if there is one, to run them.',
  'missing-src': 'Add what’s missing to run them.',
  templated: 'Paused while that name depends on variables.',
}
function Names({ names }) {
  return names.map((n, i) => <React.Fragment key={n}>{i ? ', ' : ''}<code className="font-mono text-ink">{n}</code></React.Fragment>)
}

export function warningSummary({ findings, paused = [] }) {
  const errors = findings.filter((f) => f.severity === 'error').length
  const warnings = findings.length - errors
  if (!findings.length) return paused.length ? 'Nothing wrong in what’s loaded' : 'Nothing here looks wrong'
  return [errors && `${errors} will fail`, warnings && `${warnings} to check`].filter(Boolean).join(', ')
}

/** Which checks were skipped, grouped by why, as one or two plain sentences. */
function PausedNote({ paused, dynamicInventory, onOpenInputs }) {
  const byWhy = new Map()
  const namesByWhy = new Map()
  const aboutByWhy = new Map()
  for (const p of paused) {
    byWhy.set(p.why, [...(byWhy.get(p.why) ?? []), p.title])
    if (p.vars?.length) namesByWhy.set(p.why, [...new Set([...(namesByWhy.get(p.why) ?? []), ...p.vars])])
    const about = p.roles ?? p.files
    if (about?.length) aboutByWhy.set(p.why, [...new Set([...(aboutByWhy.get(p.why) ?? []), ...about])])
  }
  const reason = (why) => (typeof PAUSE_WHY[why] === 'function' ? PAUSE_WHY[why](aboutByWhy.get(why) ?? []) : PAUSE_WHY[why])
  return (
    <div className="space-y-1.5 border-t border-line px-4 py-3 text-xs leading-relaxed text-ink2">
      {[...byWhy].map(([why, titles]) => {
        const names = namesByWhy.get(why)
        return (
          <p key={why} className="max-w-[46em]">
            <span className="font-bold text-ink">{titles.length} check{titles.length === 1 ? ' is' : 's are'} paused</span> because {reason(why)}{names && <> (<Names names={names} />)</>}: {titles.map((t) => t.charAt(0).toLowerCase() + t.slice(1)).join('; ')}. {why === 'dynamic-inventory' ? (
              <>To run {titles.length === 1 ? 'it' : 'them'}, save what it finds with <code className="font-mono text-ink">ansible-inventory -i {dynamicInventory ?? 'aws_ec2.yml'} --list &gt; inventory.json</code>, add that file, and pick it as the inventory in Variables.</>
            ) : <>{titles.length === 1 ? HOW_TO_RUN[why].replace(/\bthem\b/, 'it') : HOW_TO_RUN[why]}</>}
            {/* Only where test values would help: 'dynamic' is also used when the cause isn't a variable, so it needs the names. */}
            {TEST_VALUES.has(why) && (why !== 'dynamic' || names) && onOpenInputs && (
              <> <button type="button" onClick={onOpenInputs} className="font-bold text-signalink underline decoration-1 underline-offset-2 hover:decoration-2">Open Inputs</button></>
            )}
          </p>
        )
      })}
    </div>
  )
}
// Reasons that test values in Inputs can get past.
const TEST_VALUES = new Set(['dynamic', 'vault'])

/** Files the project uses but doesn't have: listed once, calmly, not underlined. */
function MissingFiles({ missing, onJump, onSelect }) {
  return (
    <section aria-labelledby="missing-heading" className="border-t border-line px-4 py-3">
      <h3 id="missing-heading" className="mb-1 flex items-center gap-1.5 text-sm font-bold">
        <FileQuestion size={14} className="text-changed" /> {missing.length} file{missing.length === 1 ? '' : 's'} not loaded
      </h3>
      <p className="mb-2 max-w-[46em] text-xs text-ink2">Ansible stops where these are used if they don&apos;t exist when it runs. If you just didn&apos;t add them, that&apos;s fine: drop them in to check more, or ignore them in the file list.</p>
      <ul className="space-y-1">
        {missing.map((m) => (
          <li key={m.path} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
            <code className="font-mono text-ink">{m.path}</code>
            {m.requirement && <span className="text-ink2">from {m.requirement.file}{m.requirement.version ? `, ${m.requirement.version}` : ''}: install with <code className="font-mono">ansible-galaxy install -r {m.requirement.file}</code></span>}
            {m.file && (
              <button type="button" onClick={() => (m.key && onSelect ? onSelect(m.key) : onJump?.(m.file, m.line))}
                className="text-ink3 underline decoration-1 underline-offset-2 hover:text-ink">
                used in {m.file}{m.line ? `:${m.line}` : ''}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Roles and collections: what requirements.yml asks for, what the playbook
 * uses, and what's in the project, side by side.
 */
function Dependencies({ deps, onJump, onSelect }) {
  const { reqs, used, vendored, localRoles } = deps
  const roleNames = [...new Set([...reqs.roles.map((r) => r.name), ...[...used.roles].filter(([, u]) => !u.found).map(([n]) => n)])]
  const collNames = [...new Set([...reqs.collections.map((c) => c.name), ...used.collections.keys()])].sort()
  const listsCollections = reqs.collections.length > 0
  const rows = [
    ...roleNames.map((name) => {
      const r = reqs.roles.find((x) => x.name === name)
      const u = used.roles.get(name) ?? [...used.roles].find(([n]) => n.split('.').pop() === name.split('.').pop())?.[1]
      const inProject = u?.found || localRoles.has(name)
      const status = inProject ? 'In the project' : !r ? 'Not listed, and not in the project' : u ? 'Not included: install it' : 'Listed, not used by this playbook'
      return { kind: 'role', name, version: r?.version, src: r?.src && r.src !== name ? r.src : null, file: r?.file, line: r?.line, status, attention: !inProject && !r, use: u }
    }),
    ...collNames.map((name) => {
      const c = reqs.collections.find((x) => x.name === name)
      const u = used.collections.get(name)
      const status = vendored.has(name) ? 'In the project' : c ? (u ? `Used by ${u.what}` : 'Listed, not used by this playbook') : listsCollections ? `Not listed (used by ${u.what})` : `Used by ${u.what}; from the ansible package or installed separately`
      return { kind: 'collection', name, version: c?.version, file: c?.file, line: c?.line, status, attention: !c && listsCollections && !vendored.has(name), use: u }
    }),
  ]
  if (!rows.length) return null
  return (
    <section aria-labelledby="deps-heading" className="border-t border-line px-4 py-3">
      <h3 id="deps-heading" className="mb-1 flex items-center gap-1.5 text-sm font-bold"><Package size={14} /> Roles and collections</h3>
      <p className="mb-2 max-w-[46em] text-xs text-ink2">
        {reqs.files.length
          ? <>From {reqs.files.map((f, i) => <React.Fragment key={f}>{i ? ' and ' : ''}<button type="button" onClick={() => onJump?.(f, 1)} className="font-mono text-signalink underline underline-offset-2">{f}</button></React.Fragment>)}, compared with what this playbook uses. <code className="font-mono">ansible-galaxy install -r {reqs.files[0]}</code> installs them.</>
          : 'This playbook uses these, and there\'s no requirements.yml listing them.'}
      </p>
      <table className="w-full border-collapse text-xs">
        <thead><tr className="text-left text-ink3"><th className="py-1 pr-3 font-medium">Name</th><th className="py-1 pr-3 font-medium">Type</th><th className="py-1 pr-3 font-medium">Version</th><th className="py-1 font-medium">Status</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.kind}:${r.name}`} className="border-t border-line align-top">
              <td className="py-1.5 pr-3">
                {r.file ? <button type="button" onClick={() => onJump?.(r.file, r.line)} className="font-mono text-signalink underline underline-offset-2">{r.name}</button> : <span className="font-mono text-ink">{r.name}</span>}
                {r.src && <span className="block font-mono text-ink3">{r.src}</span>}
              </td>
              <td className="py-1.5 pr-3 text-ink2">{r.kind}</td>
              <td className="py-1.5 pr-3 font-mono text-ink2">{r.version ?? <span className="text-ink3">any</span>}</td>
              <td className="py-1.5 text-ink">
                <span className="inline-flex items-start gap-1">
                  {r.attention && <TriangleAlert size={12} className="mt-0.5 shrink-0 text-changed" />}
                  {r.use?.key && onSelect ? <button type="button" onClick={() => onSelect(r.use.key)} className="text-left underline decoration-1 underline-offset-2">{r.status}</button> : r.status}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
/**
 * warnings: computeWarnings() result (minus muted kinds) or null when turned off.
 * upgrade: checkUpgrade() result or null when turned off.
 * muted: rule ids the person hid; onMute(rule) hides one, onUnmuteAll shows them again.
 */
export default function ChecksView({ warnings, upgrade, dependencies = null, muted = [], onMute, onUnmuteAll, onJump, onSelect, onOpenInputs, checks = { warnings: true, upgrade: false }, onToggle }) {
  const [onlyErrors, setOnlyErrors] = useState(false)
  const findings = warnings?.findings ?? []
  const errors = findings.filter((f) => f.severity === 'error')
  const shown = onlyErrors ? errors : findings
  const paused = warnings?.paused ?? []
  const missing = warnings?.missing ?? []
  const anyBad = errors.length > 0 || (upgrade?.findings ?? []).some((f) => f.severity === 'breaks') || (upgrade?.unparsed?.length ?? 0) > 0
  const anything = findings.length > 0 || (upgrade?.findings.length ?? 0) > 0

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-panel">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <Pictogram icon={anyBad ? CircleX : anything ? TriangleAlert : CircleCheck} size={32} />
        {/* On a phone the switches drop to their own line instead of squeezing the answer. */}
        <div className="min-w-0 flex-1 basis-52">
          <h2 className="text-sm font-bold">
            {warnings || upgrade ? [warnings && warningSummary(warnings), upgrade && upgradeSummary(upgrade)].filter(Boolean).join('. ') : checks.warnings ? 'No playbook to check yet' : 'Checks are off'}
          </h2>
          {warnings && warnings.hostsTotal > 0 && !paused.some((p) => p.why === 'no-inventory' || p.why === 'dynamic-inventory') && (
            <p className="text-xs text-ink3">Read without running it, for {warnings.hostsChecked === warnings.hostsTotal ? `${warnings.hostsTotal} host${warnings.hostsTotal === 1 ? '' : 's'}` : `the first ${warnings.hostsChecked} of ${warnings.hostsTotal} hosts`}.</p>
          )}
        </div>
        {/* Which checks run, here where their results are. */}
        <div role="group" aria-label="Which checks run" className="flex shrink-0 items-center gap-1.5">
          {[['warnings', 'Warnings', 'What will fail, and likely mistakes. Also underlined in the editor.'], ['upgrade', '2.19 upgrade', 'What ansible-core 2.19 and later stop on or change']].map(([k, label, hint]) => (
            <button key={k} type="button" aria-pressed={Boolean(checks[k])} title={hint} onClick={() => onToggle?.(k)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-sm border-2 px-2 text-xs ${checks[k] ? 'border-ink font-bold text-ink' : 'border-line text-ink2 hover:border-line2 hover:text-ink'}`}>
              {checks[k] && <Check size={12} strokeWidth={3} />}{label}
            </button>
          ))}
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
          <ul aria-label="Warnings">{shown.map((f, i) => <Warning key={`${f.rule}:${f.file}:${f.line}:${i}`} f={f} onJump={onJump} onSelect={onSelect} onMute={onMute} />)}</ul>
        )}
        {warnings && missing.length > 0 && <MissingFiles missing={missing} onJump={onJump} onSelect={onSelect} />}
        {warnings && dependencies && <Dependencies deps={dependencies} onJump={onJump} onSelect={onSelect} />}
        {warnings && paused.length > 0 && <PausedNote paused={paused} dynamicInventory={warnings.dynamicInventory} onOpenInputs={onOpenInputs} />}
        {warnings && muted.length > 0 && (
          <p className="border-t border-line px-4 py-3 text-xs text-ink2">
            {muted.length} kind{muted.length === 1 ? '' : 's'} of warning hidden.{' '}
            <button type="button" onClick={onUnmuteAll} className="text-signalink underline decoration-1 underline-offset-2 hover:decoration-2">Show {muted.length === 1 ? 'it' : 'them'} again</button>
          </p>
        )}
        {upgrade && <UpgradeSection result={upgrade} onJump={onJump} />}
        {((warnings && !warnings.unread) || upgrade) && (
          <details className="border-t border-line px-4 py-3 text-xs leading-relaxed text-ink2">
            <summary className="w-fit cursor-pointer font-bold hover:text-ink">How this is checked</summary>
            {warnings && <p className="mt-2 max-w-[46em]">What will fail is confirmed against real runs of ansible-core 2.17 and 2.22. Anything that depends on -e, gathered facts or a dynamic inventory is left alone unless you give it a value in Inputs.</p>}
            {upgrade && <p className="mt-2 max-w-[46em]">Each 2.19 rule is checked against real runs of ansible-core 2.18 and 2.19. Values passed with -e (always strings), gathered facts and registered results it doesn&apos;t recognise can&apos;t be seen; where a condition depends on those, it says to check it.</p>}
          </details>
        )}
        {!checks.warnings && !upgrade && (
          <div className="px-4 py-10 text-center text-sm text-ink2">
            Turn on <b>Warnings</b> to see what Ansible will stop on and what&apos;s probably a mistake, or <b>2.19 upgrade</b> to see what changes in ansible-core 2.19.
          </div>
        )}
      </div>
    </div>
  )
}

