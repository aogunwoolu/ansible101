/* eslint-disable react/prop-types */
/**
 * A dynamic inventory (aws_ec2.yml and other plugin configs) in plain words:
 * what it asks the cloud for, the groups it makes and which plays use them,
 * with stand-in hosts to see those groups, or real `ansible-inventory --list`
 * output to use instead. Nothing contacts the cloud; no credentials involved.
 */
import React, { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Cloud, TriangleAlert, Check } from 'lucide-react'
import { pluginDetails, keyedGroupPatterns, groupOrigin, exampleHosts, safeGroupName } from '../lib/dynamicInventory'
import { dumpYaml } from '../lib/yamlSchema'
import { useInventoryImport, ExportCommand, ImportButton, ImportHint, ImportSummary } from './InventoryImport'

const BUILTIN_PATTERNS = new Set(['all', 'localhost', '127.0.0.1', 'ungrouped'])

/** Group names a play's hosts: pattern mentions (minus all, localhost, and ! & : operators). */
function patternGroups(hosts) {
  const pat = Array.isArray(hosts) ? hosts.join(':') : String(hosts ?? 'all')
  if (/\{\{/.test(pat)) return []
  return pat.split(/[:,]/).map((p) => p.trim().replace(/^[!&]/, '')).filter((p) => p && !BUILTIN_PATTERNS.has(p) && !/[*~[]/.test(p))
}

export default function DynamicInventoryPanel({ path, cfg, plays = [], standInText = '', onStandInChange, onUseList, standInActive, groups = {}, simErrors = [] }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState('standin')
  // Real output comes in the same way as on the Inventory tab: paste, drop or Import.
  const [pending, setPending] = useState(null)
  const imp = useInventoryImport(setPending)
  const details = useMemo(() => pluginDetails(cfg), [cfg])
  const patterns = useMemo(() => keyedGroupPatterns(cfg), [cfg])
  const used = useMemo(() => {
    const out = new Map()
    for (const p of plays) for (const g of patternGroups(p?.hosts)) if (!out.has(g)) out.set(g, { play: p?.name ?? String(p?.hosts), origin: groupOrigin(cfg, g) })
    return [...out]
  }, [plays, cfg])
  const base = path.split('/').pop().replace(/\.ya?ml$/i, '')
  const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : ''
  const listFile = `${base}.list.json`
  const importPath = (format) => `${dir}${base}.list.${format === 'ini' ? 'ini' : format === 'yaml' ? 'yml' : 'json'}`
  const hostGroups = useMemo(() => {
    const out = {}
    for (const [g, hs] of Object.entries(groups)) if (g !== 'all') for (const h of hs) (out[h] ??= []).push(g)
    return out
  }, [groups])

  // A play group is a problem if the inventory can't make it, or none of the stand-in hosts land in it.
  const problems = used.filter(([g, u]) => !u.origin || (standInActive && !groups[g]?.length)).length
  const made = [
    ...(cfg.info.group ? [{ name: cfg.info.group, how: 'every host it finds' }] : []),
    ...patterns.map((p) => ({ name: `${safeGroupName(p.pattern.slice(0, p.pattern.indexOf('<')))}<${p.key}>`, how: <>one per value of <code className="font-mono">{p.key}</code>{p.parent ? <>, inside <code className="font-mono">{safeGroupName(p.parent)}</code></> : null}{p.defaultValue ? <>; empty: <code className="font-mono">{p.defaultValue}</code></> : null}</> })),
    ...Object.entries(cfg.groups).map(([g, cond]) => ({ name: safeGroupName(g), how: <>when <code className="font-mono">{String(cond)}</code></> })),
  ]
  const hostCount = Object.keys(hostGroups).length
  const placeholders = groups.all?.length ?? 1

  return (
    <section className="text-xs text-ink" aria-label="Dynamic inventory">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        {open ? <ChevronDown size={13} className="shrink-0" /> : <ChevronRight size={13} className="shrink-0" />}
        <Cloud size={13} className="shrink-0" />
        <span className="font-bold">{cfg.short}{cfg.info.cloud ? ` (${cfg.info.cloud})` : ''}</span>
        {/* Until stand-in hosts are added, the host picker has one made-up host, "(placeholder)": same words here. */}
        <span className="truncate text-ink2" title={standInActive ? undefined : 'The real hosts are only known when it runs. Open this to add stand-in hosts.'}>{standInActive ? `${hostCount} stand-in host${hostCount === 1 ? '' : 's'}` : `${placeholders} placeholder host${placeholders === 1 ? '' : 's'}`}</span>
        {problems > 0 && <span className="inline-flex shrink-0 items-center gap-1 text-ink"><TriangleAlert size={12} className="text-changed" />{problems} play group{problems === 1 ? '' : 's'} to check</span>}
      </button>
      {open && (
        <div className="mt-2 grid max-h-[46vh] gap-4 overflow-y-auto border-t border-line pt-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="space-y-3">
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
              {details.map(([k, v]) => <React.Fragment key={k}><dt className="text-ink3">{k}</dt><dd className="min-w-0 break-words">{v}</dd></React.Fragment>)}
            </dl>
            {made.length > 0 && (
              <div>
                <h4 className="mb-1 font-bold" title="Group names keep only letters, digits and underscores: web-1 becomes web_1.">Groups it makes</h4>
                <ul className="space-y-0.5">
                  {made.map((m) => <li key={m.name}><code className="font-mono">{m.name}</code> <span className="text-ink2">{m.how}</span></li>)}
                </ul>
              </div>
            )}
            {used.length > 0 && (
              <div>
                <h4 className="mb-1 font-bold">Your plays target</h4>
                <ul className="space-y-0.5">
                  {used.map(([g, u]) => {
                    const empty = u.origin && standInActive && !groups[g]?.length
                    return (
                      <li key={g} className="flex items-start gap-1.5">
                        {u.origin && !empty ? <Check size={12} className="mt-0.5 shrink-0 text-ok" /> : <TriangleAlert size={12} className="mt-0.5 shrink-0 text-changed" />}
                        <span><code className="font-mono">{g}</code> <span className="text-ink2">{!u.origin ? 'isn’t a group this inventory makes' : empty ? `has none of the stand-in hosts: give one ${u.origin.replace(/^hosts whose /, '')}` : u.origin}</span></span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div role="tablist" aria-label="Hosts" className="mb-2 inline-flex rounded-sm border border-line p-0.5">
              {[['standin', 'Stand-in hosts'], ['real', 'Real output']].map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                  className={`rounded-sm px-2.5 py-1 ${tab === k ? 'bg-ink font-bold text-panel' : 'text-ink2 hover:text-ink'}`}>{label}</button>
              ))}
            </div>
            {tab === 'standin' ? (
              <div>
                <p className="mb-1.5 text-ink2">Made-up hosts and what the cloud would say about them, as YAML. Kept in this browser; not for real secrets.</p>
                <textarea
                  value={standInText}
                  onChange={(e) => onStandInChange?.(e.target.value)}
                  spellCheck={false}
                  rows={Math.min(12, Math.max(5, standInText.split('\n').length + 1))}
                  aria-label="Stand-in hosts (YAML)"
                  placeholder={'web-1:\n  tags:\n    role: web'}
                  className="w-full rounded-sm border border-line bg-panel px-2 py-1.5 font-mono text-xs text-ink outline-none focus:border-line2"
                />
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {!standInText && <button type="button" onClick={() => onStandInChange?.(dumpYaml(exampleHosts(cfg, used.map(([g]) => g))))} className="inline-flex h-8 items-center rounded-sm bg-sign px-3 font-bold text-signink hover:bg-sign2">Start from an example</button>}
                  {standInText && <button type="button" onClick={() => onStandInChange?.('')} className="rounded-sm px-2 py-0.5 text-ink2 hover:text-ink">Clear</button>}
                  {simErrors.length > 0 && <span className="text-changed">{simErrors[0]}</span>}
                </div>
                {standInActive && (
                  <ul className="mt-2 space-y-0.5">
                    {Object.entries(hostGroups).map(([h, gs]) => <li key={h}><code className="font-mono">{h}</code><span className="text-ink2"> is in </span>{gs.sort().map((g, i) => <React.Fragment key={g}>{i ? ', ' : ''}<code className="font-mono">{g}</code></React.Fragment>)}</li>)}
                  </ul>
                )}
              </div>
            ) : (
              <div {...imp.dropProps} onPaste={imp.onPaste} className={`rounded-sm ${imp.isDragging ? 'bg-signalsoft' : ''}`}>
                <div className="flex flex-col gap-1.5">
                  <ExportCommand command={`ansible-inventory -i ${path} --list > ${listFile}`} />
                  <div className="flex items-start gap-2"><div className="flex-1"><ImportHint imp={imp} where="here" /></div><ImportButton imp={imp} /></div>
                </div>
                {/* Nothing is lost by using it (it's a new file, and the picker switches back), so no dialog. */}
                {pending && (
                  <ImportSummary
                    parsed={pending.groups}
                    format={pending.format}
                    question={`Add it to the project as ${importPath(pending.format)} and use it as the inventory?`}
                    actions={[{ label: 'Use it', primary: true, onClick: () => { onUseList?.(importPath(pending.format), pending.text); setPending(null) } }]}
                    onCancel={() => setPending(null)}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
