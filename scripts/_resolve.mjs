import fs from 'node:fs'
const f = 'src/components/ResolveView.jsx'
let t = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
let bad = 0
const swap = (a, b) => { if (!t.includes(a)) { bad++; console.log('MISSING:', a.slice(0, 90).replace(/\n/g, '⏎')) } else t = t.replace(a, b) }

const start = t.indexOf('      {/* Toolbar */}')
const end = t.indexOf('      {/* Body: table')
if (start < 0 || end < 0) { bad++; console.log('MISSING toolbar block') } else {
  t = t.slice(0, start) + `      {/* One context row: which inventory, which host, compared with what, and which variables. */}
      <div data-tour="resolver-filters" className="shrink-0 flex flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-2">
        <div data-tour="resolver-pickers" className="flex flex-wrap items-center gap-2">
          {invCandidates.length > 0 ? (
            <Select icon={Server} value={invPath} onChange={onInvPathChange}
              options={invCandidates} getValue={(o) => o.path} getLabel={(o) => o.path} ariaLabel="Inventory" />
          ) : (
            <span className="flex items-center gap-1.5 rounded-sm border border-line bg-panel2 px-2 py-1 text-xs text-ink2" title="No inventory file: a stand-in host belongs to every group the plays target">
              <Server size={12} /> No inventory
            </span>
          )}
          <Select icon={Server} value={host} onChange={onHostChange} options={hosts} ariaLabel="Host"
            placeholder={hosts.length ? undefined : 'no hosts'} />
          {compareHost && (
            <button
              onClick={() => { const a = host; onHostChange(compareHost); setCompareHost(a) }}
              title={\`Swap: show \${compareHost} first\`}
              aria-label={\`Swap \${host} and \${compareHost}\`}
              className="grid h-7 w-7 place-items-center rounded-sm border border-line text-ink2 hover:border-line2 hover:text-ink"
            >
              <ArrowRightLeft size={13} />
            </button>
          )}
          {hosts.length > 1 && (
            <Select icon={GitCompareArrows} value={compareHost} onChange={setCompareHost} ariaLabel="Compare with another host"
              options={[{ v: '', l: compareHost ? 'Stop comparing' : 'Compare…' }, ...hosts.filter((h) => h !== host).map((h) => ({ v: h, l: \`Compare with \${h}\` }))]}
              getValue={(o) => o.v} getLabel={(o) => o.l} />
          )}
        </div>
        <label className="flex min-w-[160px] flex-1 items-center gap-1.5 rounded-sm border border-line bg-panel2 px-2 py-1 focus-within:border-line2">
          <Search size={12} className="shrink-0 text-ink3" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Find a variable"
            aria-label="Find a variable"
            className="w-full bg-transparent text-xs text-ink outline-none placeholder:text-ink3"
          />
        </label>
        <FilterMenu
          options={[
            { key: 'referenced', label: 'Only variables the playbook uses', checked: referencedOnly, onChange: setReferencedOnly },
            { key: 'facts', label: 'Show ansible_* facts', checked: showFacts, onChange: setShowFacts },
            ...(resolution2 ? [{ key: 'diff', label: 'Only differences between the hosts', checked: diffOnly, onChange: setDiffOnly }] : []),
          ]}
        />
        {host && <span className="shrink-0 text-xs tabular-nums text-ink3">{rows.length} {resolution2 && diffOnly ? (rows.length === 1 ? 'difference' : 'differences') : 'shown'}</span>}
      </div>
      {inventoryData.plugin && (
        <div className="shrink-0 border-b border-line bg-panel px-3 py-2">
          <DynamicInventoryPanel
            path={invPath}
            cfg={inventoryData.plugin}
            plays={activePlaybook?.plays ?? []}
            standInText={standInText}
            onStandInChange={(text) => onStandInChange?.(invPath, text)}
            onUseList={onUseInventoryList}
            standInActive={Boolean(inventoryData.standIn)}
            groups={inventoryData.groups}
            simErrors={inventoryData.simErrors ?? []}
          />
        </div>
      )}
      {isMobile && resolution && (
        <div className="shrink-0 border-b border-line bg-panel px-3 py-2">
          <HostSummary resolution={resolution} host={host} synthetic={inventoryData.synthetic && !inventoryData.plugin} encryptedFiles={encryptedFiles} onJump={onJump} onOpenLimits={onOpenLimits}
            onUseInFlow={() => onUseInFlow?.(handoffContext())} onOpenInJinja2={() => onOpenInJinja2?.(handoffContext())} compact />
        </div>
      )}

` + t.slice(end)
}

// The empty right column becomes the host's summary and actions.
swap(`            {!anySel ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-ink3 px-6 text-center">
                <Variable size={24} />
                <p className="text-xs leading-relaxed">Click a variable to see every place it&apos;s set and which one wins.</p>
              </div>
            ) : (`, `            {!anySel ? (
              resolution ? (
                <div className="p-4">
                  <HostSummary resolution={resolution} host={host} synthetic={inventoryData.synthetic && !inventoryData.plugin} encryptedFiles={encryptedFiles} onJump={onJump} onOpenLimits={onOpenLimits}
                    onUseInFlow={() => onUseInFlow?.(handoffContext())} onOpenInJinja2={() => onOpenInJinja2?.(handoffContext())} />
                  <p className="mt-6 flex items-center gap-2 text-xs text-ink3"><Variable size={14} className="shrink-0" /> Click a variable to see every place it&apos;s set and which one wins.</p>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center px-6 text-center text-xs text-ink3">Pick a host to see its variables.</div>
              )
            ) : (`)

// Icons
swap('  ArrowRightLeft, Zap, AlertTriangle, ChevronRight, X, ExternalLink, Loader2, FlaskConical, GitCompareArrows, Lock, KeyRound,\n} from \'lucide-react\'',
  '  ArrowRightLeft, Zap, AlertTriangle, ChevronRight, ChevronDown, X, ExternalLink, Loader2, FlaskConical, GitCompareArrows, Lock, KeyRound, Search, Check, SlidersHorizontal,\n} from \'lucide-react\'')

// New components at the end.
t = t.trimEnd() + `

/** The host in one place: its groups, the plays that target it, encrypted files, and what to do with its values. */
function HostSummary({ resolution, host, synthetic, encryptedFiles, onJump, onOpenLimits, onUseInFlow, onOpenInJinja2, compact = false }) {
  const [open, setOpen] = useState(!compact)
  const body = (
    <div className="space-y-3 text-xs">
      {synthetic && (
        <p className="flex items-start gap-1.5 leading-relaxed text-ink">
          <AlertTriangle size={12} className="mt-0.5 shrink-0 text-changed" />
          <span>No inventory file, so <b>{host}</b> is a stand-in in every group the plays target. Add one to see real group_vars and host_vars{onOpenLimits ? <>, or <button type="button" onClick={onOpenLimits} className="underline underline-offset-2">build one</button></> : null}.</span>
        </p>
      )}
      <div>
        <div className="mb-1 text-ink3">In groups</div>
        <div className="flex flex-wrap gap-1">
          {resolution.hostGroups.length === 0 ? <span className="text-ink3">only all</span> : resolution.hostGroups.map((g) => <span key={g} className="rounded-sm border border-line px-1.5 font-mono text-ink">{g}</span>)}
        </div>
      </div>
      <div>
        <div className="mb-1 text-ink3">Targeted by</div>
        <div className="flex flex-wrap gap-1">
          {resolution.plays.length === 0
            ? <span className="inline-flex items-center gap-1 text-ink"><AlertTriangle size={12} className="text-changed" /> no play</span>
            : resolution.plays.map((p, i) => <span key={i} className="rounded-sm border border-line px-1.5 text-ink">{p}</span>)}
        </div>
      </div>
      {encryptedFiles.length > 0 && (
        <div>
          <div className="mb-1 flex items-center gap-1 text-ink3" title="Never decrypted. vault_* names the project uses count as set wherever one of these applies."><Lock size={11} /> Encrypted with ansible-vault</div>
          <div className="flex flex-wrap gap-x-2">
            {encryptedFiles.map((p) => <button key={p} type="button" onClick={() => onJump?.(p, 1)} className="font-mono text-ink underline decoration-line2 underline-offset-2 hover:decoration-ink">{p}</button>)}
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" onClick={onUseInFlow} title={\`Use \${host}'s values in Run order: when: conditions and {{ }} are worked out with them\`}
          className="inline-flex h-8 items-center gap-1.5 rounded-sm border-2 border-ink px-2.5 font-bold text-ink hover:bg-panel2">
          <ArrowRightLeft size={13} /> Use in Run order
        </button>
        <button type="button" onClick={onOpenInJinja2} title={\`Try expressions with \${host}'s values\`}
          className="inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-ink2 hover:bg-panel2 hover:text-ink">
          <Zap size={13} /> Try in Jinja2
        </button>
      </div>
    </div>
  )
  if (!compact) return <section aria-label={\`Host \${host}\`}><h3 className="mb-3 font-mono text-sm font-bold text-ink">{host}</h3>{body}</section>
  return (
    <section aria-label={\`Host \${host}\`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-1.5 text-left text-xs text-ink2">
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <span className="font-mono font-bold text-ink">{host}</span>
        <span className="truncate">in {resolution.hostGroups.length ? resolution.hostGroups.join(', ') : 'all'}</span>
      </button>
      {open && <div className="mt-2">{body}</div>}
    </section>
  )
}

/** The table's filters, behind one button: they change what's listed, not what's true. */
function FilterMenu({ options }) {
  const [open, setOpen] = useState(false)
  const ref = React.useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  const on = options.filter((o) => o.checked).length
  return (
    <div className="relative shrink-0" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true"
        className={\`inline-flex h-7 items-center gap-1.5 rounded-sm border px-2 text-xs \${on ? 'border-ink font-bold text-ink' : 'border-line text-ink2 hover:border-line2 hover:text-ink'}\`}>
        <SlidersHorizontal size={12} /> Filter{on ? \` (\${on})\` : ''}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-64 rounded-sm border-2 border-ink bg-panel p-1 shadow-[0_12px_28px_-10px_rgb(0_0_0/0.4)]">
          {options.map((o) => (
            <button key={o.key} type="button" aria-pressed={o.checked} onClick={() => o.onChange(!o.checked)}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-ink hover:bg-panel2">
              <span className={\`grid h-4 w-4 shrink-0 place-items-center rounded-sm border-2 \${o.checked ? 'border-ink bg-ink text-panel' : 'border-line2'}\`}>{o.checked && <Check size={10} strokeWidth={3} />}</span>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
`
fs.writeFileSync(f, t)
console.log(bad ? `${bad} missing` : 'all applied')
