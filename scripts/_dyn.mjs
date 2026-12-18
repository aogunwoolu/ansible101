import fs from 'node:fs'
const f = 'src/components/DynamicInventoryPanel.jsx'
let t = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
const swap = (a, b) => { if (!t.includes(a)) console.log('MISSING:', a.slice(0, 80)); else t = t.replace(a, b) }
swap("import { explainPlugin, keyedGroupPatterns, groupOrigin, exampleHosts, safeGroupName } from '../lib/dynamicInventory'",
  "import { pluginDetails, keyedGroupPatterns, groupOrigin, exampleHosts, safeGroupName } from '../lib/dynamicInventory'")
swap("  const [open, setOpen] = useState(!standInActive)\n", "  const [open, setOpen] = useState(false)\n  const [tab, setTab] = useState('standin')\n")
swap("  const sentences = useMemo(() => explainPlugin(cfg), [cfg])\n", "  const details = useMemo(() => pluginDetails(cfg), [cfg])\n")
const i = t.indexOf('  return (\n    <section')
t = t.slice(0, i) + `  // A play group is a problem if the inventory can't make it, or none of the stand-in hosts land in it.
  const problems = used.filter(([g, u]) => !u.origin || (standInActive && !groups[g]?.length)).length
  const made = [
    ...(cfg.info.group ? [{ name: cfg.info.group, how: 'every host it finds' }] : []),
    ...patterns.map((p) => ({ name: safeGroupName(p.pattern.replace(/<.*>/, '…')), how: <>one per value of <code className="font-mono">{p.key}</code>{p.parent ? <>, inside <code className="font-mono">{safeGroupName(p.parent)}</code></> : null}{p.defaultValue ? <>; empty: <code className="font-mono">{p.defaultValue}</code></> : null}</> })),
    ...Object.entries(cfg.groups).map(([g, cond]) => ({ name: safeGroupName(g), how: <>when <code className="font-mono">{String(cond)}</code></> })),
  ]
  const hostCount = Object.keys(hostGroups).length

  return (
    <section className="text-xs text-ink" aria-label="Dynamic inventory">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        {open ? <ChevronDown size={13} className="shrink-0" /> : <ChevronRight size={13} className="shrink-0" />}
        <Cloud size={13} className="shrink-0" />
        <span className="font-bold">{cfg.short}{cfg.info.cloud ? \` (\${cfg.info.cloud})\` : ''}</span>
        <span className="truncate text-ink2">{standInActive ? \`\${hostCount} stand-in host\${hostCount === 1 ? '' : 's'}\` : 'hosts are only known when it runs'}</span>
        {problems > 0 && <span className="inline-flex shrink-0 items-center gap-1 text-ink"><TriangleAlert size={12} className="text-changed" />{problems} play group{problems === 1 ? '' : 's'} to check</span>}
        {!standInActive && !open && <span className="ml-auto shrink-0 text-ink2 underline underline-offset-2">Add hosts</span>}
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
                        <span><code className="font-mono">{g}</code> <span className="text-ink2">{!u.origin ? 'isn’t a group this inventory makes' : empty ? 'has none of the stand-in hosts: check the spelling' : u.origin}</span></span>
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
                  className={\`rounded-sm px-2.5 py-1 \${tab === k ? 'bg-ink font-bold text-panel' : 'text-ink2 hover:text-ink'}\`}>{label}</button>
              ))}
            </div>
            {tab === 'standin' ? (
              <div>
                <p className="mb-1.5 text-ink2">Made-up hosts and what the cloud would say about them, as YAML. Kept in this browser; not for real secrets.</p>
                <textarea
                  value={standInText}
                  onChange={(e) => onStandInChange?.(e.target.value)}
                  spellCheck={false}
                  rows={Math.min(12, Math.max(5, standInText.split('\\n').length + 1))}
                  aria-label="Stand-in hosts (YAML)"
                  placeholder={'web-1:\\n  tags:\\n    role: web'}
                  className="w-full rounded-sm border border-line bg-panel px-2 py-1.5 font-mono text-xs text-ink outline-none focus:border-line2"
                />
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {!standInText && <button type="button" onClick={() => onStandInChange?.(dumpYaml(exampleHosts(cfg)))} className="rounded-sm border border-line px-2 py-0.5 hover:border-line2">Start from an example</button>}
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
              <div {...imp.dropProps} onPaste={imp.onPaste} className={\`rounded-sm \${imp.isDragging ? 'bg-signalsoft' : ''}\`}>
                <div className="flex flex-col gap-1.5">
                  <ExportCommand command={\`ansible-inventory -i \${path} --list > \${listFile}\`} />
                  <div className="flex items-start gap-2"><div className="flex-1"><ImportHint imp={imp} where="here" /></div><ImportButton imp={imp} /></div>
                </div>
                {/* Nothing is lost by using it (it's a new file, and the picker switches back), so no dialog. */}
                {pending && (
                  <ImportSummary
                    parsed={pending.groups}
                    format={pending.format}
                    question={\`Add it to the project as \${importPath(pending.format)} and use it as the inventory?\`}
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
`
fs.writeFileSync(f, t)
console.log('done')
