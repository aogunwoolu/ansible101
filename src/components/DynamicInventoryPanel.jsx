/* eslint-disable react/prop-types */
/**
 * A dynamic inventory (aws_ec2.yml and other plugin configs) in plain words:
 * what it asks the cloud for, the groups it makes and which plays use them,
 * with stand-in hosts to see those groups, or real `ansible-inventory --list`
 * output to use instead. Nothing contacts the cloud; no credentials involved.
 */
import React, { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Cloud, TriangleAlert, Check } from 'lucide-react'
import { explainPlugin, keyedGroupPatterns, groupOrigin, exampleHosts, safeGroupName } from '../lib/dynamicInventory'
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
  const [open, setOpen] = useState(!standInActive)
  // Real output comes in the same way as on the Inventory tab: paste, drop or Import.
  const [pending, setPending] = useState(null)
  const imp = useInventoryImport(setPending)
  const sentences = useMemo(() => explainPlugin(cfg), [cfg])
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

  return (
    <section className="rounded-sm border border-line bg-panel2 text-xs text-ink" aria-label="Dynamic inventory">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left">
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <Cloud size={13} className="shrink-0" />
        <span className="font-bold">Dynamic inventory: {cfg.short}{cfg.info.cloud ? ` (${cfg.info.cloud})` : ''}</span>
        <span className="truncate text-ink3">
          {standInActive ? `using ${Object.keys(hostGroups).length} stand-in host${Object.keys(hostGroups).length === 1 ? '' : 's'}` : 'hosts are only known when Ansible runs'}
        </span>
      </button>
      {open && (
        <div className="max-h-[42vh] space-y-3 overflow-y-auto border-t border-line px-3 py-2.5">
          <ul className="max-w-[60em] list-disc space-y-0.5 pl-4 leading-relaxed text-ink2">
            {sentences.map((s) => <li key={s}>{s}</li>)}
          </ul>

          {(patterns.length > 0 || Object.keys(cfg.groups).length > 0) && (
            <div>
              <h4 className="mb-1 font-bold">Groups it makes</h4>
              <ul className="space-y-0.5 leading-relaxed">
                {patterns.map((p) => (
                  <li key={p.key + p.pattern}><code className="font-mono">{safeGroupName(p.pattern.replace(/<.*>/, 'X'))}</code><span className="text-ink2"> for each value of <code className="font-mono">{p.key}</code>{p.parent ? <>, inside <code className="font-mono">{safeGroupName(p.parent)}</code></> : null}{p.defaultValue ? <> (empty values: <code className="font-mono">{p.defaultValue}</code>)</> : null}</span></li>
                ))}
                {Object.entries(cfg.groups).map(([g, cond]) => (
                  <li key={g}><code className="font-mono">{safeGroupName(g)}</code><span className="text-ink2"> when <code className="font-mono">{String(cond)}</code></span></li>
                ))}
              </ul>
              <p className="mt-1 text-ink3">Names keep only letters, digits and underscores, so a value like <code className="font-mono">web-1</code> becomes <code className="font-mono">web_1</code>.</p>
            </div>
          )}

          {used.length > 0 && (
            <div>
              <h4 className="mb-1 font-bold">Groups the plays use</h4>
              <ul className="space-y-0.5 leading-relaxed">
                {used.map(([g, u]) => (
                  <li key={g} className="flex items-start gap-1.5">
                    {u.origin && !(standInActive && !groups[g]?.length) ? <Check size={12} className="mt-0.5 shrink-0 text-ok" /> : <TriangleAlert size={12} className="mt-0.5 shrink-0 text-changed" />}
                    <span><code className="font-mono">{g}</code>: {u.origin ?? <>not a group this inventory makes. Check the name against the groups above, or it comes from another inventory source.</>}{u.origin && standInActive && !groups[g]?.length ? <>. None of the stand-in hosts is in it: check the spelling, or add a host that would be.</> : null}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h4 className="mb-1 font-bold">Try it with stand-in hosts</h4>
            <p className="mb-1.5 max-w-[60em] leading-relaxed text-ink2">Made-up hosts and the details the cloud would give them, as YAML. The groups and variables above are worked out for them the way Ansible does, and Variables and Checks use them. They stay in this browser. Don&apos;t put real secrets here.</p>
            <textarea
              value={standInText}
              onChange={(e) => onStandInChange?.(e.target.value)}
              spellCheck={false}
              rows={Math.min(14, Math.max(5, standInText.split('\n').length + 1))}
              aria-label="Stand-in hosts (YAML)"
              placeholder={'web-1:\n  tags:\n    role: web'}
              className="w-full rounded-sm border border-line bg-panel px-2 py-1.5 font-mono text-xs text-ink outline-none focus:border-line2"
            />
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => onStandInChange?.(dumpYaml(exampleHosts(cfg)))} className="rounded-sm border border-line px-2 py-0.5 hover:border-line2">Start from an example</button>
              {standInText && <button type="button" onClick={() => onStandInChange?.('')} className="rounded-sm px-2 py-0.5 text-ink2 hover:text-ink">Clear</button>}
              {simErrors.length > 0 && <span className="text-changed">{simErrors[0]}</span>}
            </div>
            {standInActive && (
              <ul className="mt-1.5 space-y-0.5">
                {Object.entries(hostGroups).map(([h, gs]) => <li key={h}><code className="font-mono">{h}</code><span className="text-ink2"> is in </span>{gs.sort().map((g, i) => <React.Fragment key={g}>{i ? ', ' : ''}<code className="font-mono">{g}</code></React.Fragment>)}</li>)}
              </ul>
            )}
          </div>

          <div {...imp.dropProps} onPaste={imp.onPaste} className={`-mx-1 rounded-sm px-1 py-0.5 ${imp.isDragging ? 'bg-signalsoft' : ''}`}>
            <div className="mb-1 flex items-center gap-2">
              <h4 className="flex-1 font-bold">Or use what it really finds</h4>
              <ImportButton imp={imp} />
            </div>
            <p className="mb-1.5 leading-relaxed text-ink2">Run this where your cloud access is. The result becomes an inventory file in the project and is used instead of the stand-in hosts; nothing is uploaded.</p>
            <div className="flex flex-col gap-1.5">
              <ExportCommand command={`ansible-inventory -i ${path} --list > ${listFile}`} />
              <ImportHint imp={imp} where="this section" />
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
        </div>
      )}
    </section>
  )
}
