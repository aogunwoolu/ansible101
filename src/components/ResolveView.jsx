/**
 * Variable resolver: pick an inventory and host, see the value every
 * variable ends up with and every place it was set.
 */
/* eslint-disable react/prop-types */
/* eslint-disable jsx-a11y/no-static-element-interactions */
import React, { useState, useMemo, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import {
  FolderInput, Server, Users, Filter, Variable,
  ArrowRightLeft, Zap, AlertTriangle, ChevronRight, X, ExternalLink, Loader2, FlaskConical, GitCompareArrows, Lock, KeyRound,
} from 'lucide-react'
import { isVaulted, secretStoreOf, VAULTED } from '../lib/secrets'
import { isVaultFile } from '../lib/yamlSchema'
import {
  resolveHostVars, extractRuntimeVars, collectReferencedVars, LEVEL_LABEL,
} from '../lib/precedence'
import { renderJinja2 } from '../lib/jinja2Engine'
import ExtraVarsPanel from './ExtraVarsPanel'
import RuntimeMocksPanel from './RuntimeMocksPanel'
import MockContextPanel from './MockContextPanel'
import Select from './Select'
import ImportControls from './ImportControls'
import DynamicInventoryPanel from './DynamicInventoryPanel'

/** Render a value against the host context. Returns {raw, rendered, error, undef, unresolved}. */
function renderVal(value, ctx) {
  // Secrets are named, never shown: Ansible101 doesn't decrypt or fetch them.
  if (isVaulted(value)) return { raw: null, rendered: null, locked: true }
  const store = secretStoreOf(value)
  if (store) return { raw: value, rendered: null, store: store.store }
  if (value === undefined) return { raw: 'no value yet', rendered: null, undef: true }
  if (value === null) return { raw: 'null', rendered: null }
  if (typeof value !== 'string') return { raw: JSON.stringify(value), rendered: null }
  if (!/\{\{|\{%/.test(value)) return { raw: value, rendered: null }
  const { result, error } = renderJinja2(value, ctx)
  if (error) return { raw: value, rendered: null, error }
  // Built from an encrypted value: still a secret, so still not shown.
  if (typeof result === 'string' && result.includes(VAULTED)) return { raw: value, rendered: null, locked: true }
  return { raw: value, rendered: result, unresolved: /\{\{|\{%/.test(result) }
}

function LevelChip({ level }) {
  return (
    <span
      title={`Priority ${level} of 22: ${LEVEL_LABEL[level]}. Higher numbers win.`}
      className="shrink-0 text-xs px-1 rounded bg-panel2 border border-line text-ink2 tabular-nums"
    >
      {level}
    </span>
  )
}

const HOST_IDENTITY = new Set(['inventory_hostname', 'inventory_hostname_short', 'ansible_host', 'ansible_hostname'])

// Persist the resolver's selections so they survive tab switches AND reloads.
const LS_RESOLVER = 'ansible101:resolver'
function loadResolverState() {
  try { return JSON.parse(globalThis.localStorage.getItem(LS_RESOLVER)) || {} } catch { return {} }
}

export default function ResolveView({
  projectModel, mainPath = 'playbook.yml', facts = {}, onFactsChange, onUseInFlow, onOpenInJinja2, onAddFiles, onOpenLimits, onJump, dropProps = {}, isDragging = false, isProcessing = false, dropError = null,
  invPath, onInvPathChange, host, onHostChange, inventoryData, hosts,
  picked, setPicked, pairs, setPairs, mocks, setMocks, extraVarsLayers, initialCompareHost = null,
  standInText = '', onStandInChange, onUseInventoryList,
}) {
  const persisted = useMemo(() => loadResolverState(), [])
  const invCandidates = projectModel.inventoryCandidates
  const pbCandidates = projectModel.playbookCandidates
  const encryptedFiles = useMemo(() => Object.keys(projectModel.files).filter((p) => isVaultFile(projectModel.files[p])).sort(), [projectModel])

  const [filter, setFilter] = useState(persisted.filter ?? '')
  const [referencedOnly, setReferencedOnly] = useState(persisted.referencedOnly ?? false)
  const [showFacts, setShowFacts] = useState(persisted.showFacts ?? false)
  // Second host to compare against. Empty means no comparison.
  const [compareHost, setCompareHost] = useState(initialCompareHost ?? persisted.compareHost ?? '')
  // A shared link that was comparing two hosts opens comparing them.
  useEffect(() => { if (initialCompareHost) setCompareHost(initialCompareHost) }, [initialCompareHost])
  const [diffOnly, setDiffOnly] = useState(persisted.diffOnly ?? true)
  const [selectedVar, setSelectedVar] = useState(null)

  const [isMobile, setIsMobile] = useState(() => globalThis.matchMedia?.('(max-width: 767px)').matches ?? false)
  useEffect(() => {
    const mq = globalThis.matchMedia('(max-width: 767px)')
    const handler = (e) => setIsMobile(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  // Inventory, host, -e and mocks live in App.jsx (the sidebar uses them too).
  useEffect(() => {
    try {
      globalThis.localStorage.setItem(LS_RESOLVER, JSON.stringify({
        filter, referencedOnly, showFacts, compareHost, diffOnly,
      }))
    } catch { /* storage blocked */ }
  }, [filter, referencedOnly, showFacts, compareHost, diffOnly])

  const activePlaybook = useMemo(() => pbCandidates.find((p) => p.path === mainPath) ?? null, [pbCandidates, mainPath])

  const varsFileCandidates = useMemo(
    () => Object.keys(projectModel.files).filter((p) => /\.(ya?ml|json)$/i.test(p)).sort(),
    [projectModel],
  )

  const runtimeVars = useMemo(() => (activePlaybook ? extractRuntimeVars(activePlaybook, projectModel) : []), [activePlaybook, projectModel])

  const resolution = useMemo(() => {
    if (!host) return null
    return resolveHostVars(host, {
      projectModel, inventoryData, inventoryPath: invPath || '(synthetic)', activePlaybook,
      facts, runtimeMocks: mocks, extraVarsLayers,
    })
  }, [host, projectModel, inventoryData, invPath, activePlaybook, facts, mocks, extraVarsLayers])

  useEffect(() => { if (compareHost && (compareHost === host || !hosts.includes(compareHost))) setCompareHost('') }, [host, hosts, compareHost])

  const resolution2 = useMemo(() => {
    if (!host || !compareHost) return null
    return resolveHostVars(compareHost, {
      projectModel, inventoryData, inventoryPath: invPath || '(synthetic)', activePlaybook,
      facts, runtimeMocks: mocks, extraVarsLayers,
    })
  }, [host, compareHost, projectModel, inventoryData, invPath, activePlaybook, facts, mocks, extraVarsLayers])

  const referenced = useMemo(() => collectReferencedVars(projectModel, activePlaybook), [projectModel, activePlaybook])

  const ctxFor = useCallback((res) => {
    const ctx = { ...facts }
    if (res) for (const [k, info] of Object.entries(res.vars)) ctx[k] = info.winner.value
    return ctx
  }, [facts])
  const renderCtx = useMemo(() => ctxFor(resolution), [ctxFor, resolution])
  const renderCtx2 = useMemo(() => ctxFor(resolution2), [ctxFor, resolution2])

  /** How a variable differs between the two hosts: source, value, or missing on one side. */
  const diffOf = useCallback((name) => {
    const a = resolution?.vars[name]
    const b = resolution2?.vars[name]
    if (!a || !b) return { source: true, value: true, missing: true }
    const src = (w) => `${w.level}|${w.source?.path ?? ''}|${w.source?.label ?? ''}`
    const val = (w, ctx) => { const r = renderVal(w.value, ctx); return r.rendered ?? r.raw }
    return {
      source: src(a.winner) !== src(b.winner),
      value: val(a.winner, renderCtx) !== val(b.winner, renderCtx2),
      missing: false,
    }
  }, [resolution, resolution2, renderCtx, renderCtx2])

  const rows = useMemo(() => {
    if (!resolution) return []
    const all = { ...(resolution2?.vars ?? {}), ...resolution.vars }
    let names = Object.keys(all).sort()
    if (filter) names = names.filter((n) => n.toLowerCase().includes(filter.toLowerCase()))
    if (referencedOnly) names = names.filter((n) => referenced.has(n))
    if (!showFacts) {
      names = names.filter((n) => {
        const info = all[n]
        const onlyFacts = info.stack.every((s) => s.level === 11)
        return !(onlyFacts && (n.startsWith('ansible_') || n === 'gather_subset' || n === 'module_setup'))
      })
    }
    // A host's own name and address always differ, so they'd bury the real differences.
    if (resolution2 && diffOnly) names = names.filter((n) => { const d = diffOf(n); return !HOST_IDENTITY.has(n) && (d.source || d.value) })
    return names
  }, [resolution, resolution2, diffOnly, diffOf, filter, referencedOnly, showFacts, referenced])

  const onMockChange = useCallback((name, value) => setMocks((m) => ({ ...m, [name]: value })), [setMocks])
  const togglePick = useCallback((f) => setPicked((p) => (p.includes(f) ? p.filter((x) => x !== f) : [...p, f])), [setPicked])

  const [clickBusy, setClickBusy] = useState(false)
  const [clickError, setClickError] = useState(null)
  const busy = isProcessing || clickBusy
  const importError = dropError || clickError

  const handoffContext = useCallback(() => {
    const out = {}
    if (resolution) for (const [k, info] of Object.entries(resolution.vars)) out[k] = info.winner.value
    return out
  }, [resolution])

  if (!projectModel.isProject && pbCandidates.length === 0) {
    return (
      <div
        {...dropProps}
        className={`flex h-full flex-col items-center justify-center gap-5 px-6 text-center transition-colors ${isDragging ? 'bg-signalsoft' : ''}`}
      >
        {busy ? (
          <Loader2 size={40} className="text-signalink animate-spin" />
        ) : (
          <FolderInput size={40} className="text-ink3" />
        )}
        <div>
          <p className="text-ink text-sm">
            {busy ? 'Reading project files…' : 'Drop your Ansible project folder or .zip here'}
          </p>
          <p className="text-ink2 text-xs mt-1.5 max-w-md leading-relaxed">
            Include the inventory, group_vars, host_vars and roles. Folder paths are kept, so each
            variable resolves the way ansible-playbook would resolve it.
          </p>
          {importError && (
            <p className="text-failed font-mono text-xs mt-2 flex items-center justify-center gap-1.5">
              <AlertTriangle size={12} className="shrink-0" />
              {importError}
            </p>
          )}
        </div>
        <ImportControls
          onFiles={onAddFiles}
          onError={setClickError}
          onBusyChange={setClickBusy}
        />
      </div>
    )
  }

  const selInfo = selectedVar && resolution ? resolution.vars[selectedVar] : null
  const selInfo2 = selectedVar && resolution2 ? resolution2.vars[selectedVar] : null
  const anySel = selInfo || selInfo2

  // One precedence stack, or one per host when comparing.
  const Stacks = ({ hideHeader = false }) => (!resolution2 ? (
    <StackBody selectedVar={selectedVar} selInfo={selInfo} renderCtx={renderCtx} onJump={onJump} hideHeader={hideHeader} />
  ) : (
    <>
      {[[host, selInfo, renderCtx], [compareHost, selInfo2, renderCtx2]].map(([h, info, ctx], i) => (
        <section key={h} className={i ? 'border-t-2 border-ink' : ''}>
          <h3 className="px-3 pt-3 text-xs font-bold text-ink3">On <span className="font-mono text-ink">{h}</span></h3>
          {info
            ? <StackBody selectedVar={selectedVar} selInfo={info} renderCtx={ctx} onJump={onJump} hideHeader={hideHeader || i > 0} />
            : <p className="px-3 py-2 text-xs text-ink3">Not set on this host.</p>}
        </section>
      ))}
    </>
  ))

  return (
    <div {...dropProps} className={`flex h-full flex-col overflow-hidden ${isDragging ? 'bg-signalsoft' : ''}`}>
      {/* Toolbar */}
      <div className="shrink-0 border-b border-line bg-panel px-3 py-2 flex flex-col gap-2">
        {inventoryData.synthetic && !inventoryData.plugin && (
          <div className="flex items-start gap-1.5 rounded border border-changed bg-changed/10 px-2.5 py-1.5 text-xs text-ink leading-relaxed">
            <AlertTriangle size={12} className="mt-0.5 shrink-0 text-changed" />
            <span className="flex-1">
              No inventory found, so this uses a stand-in host called <b>example-host</b> that belongs to every group
              in the playbook&apos;s <code>hosts:</code>. Add an inventory file to see real group_vars and host_vars.
              {onOpenLimits && (
                <>
                  {' '}
                  <button onClick={onOpenLimits} className="inline-flex items-center gap-1 text-ok hover:text-ok underline underline-offset-2">
                    <FlaskConical size={11} /> Build one in the --limit tester
                  </button>
                </>
              )}
            </span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div data-tour="resolver-pickers" className="flex flex-wrap items-center gap-2">
            {invCandidates.length > 0 ? (
              <Select icon={Server} value={invPath} onChange={onInvPathChange}
                options={invCandidates} getValue={(o) => o.path} getLabel={(o) => o.path} />
            ) : (
              <span className="flex items-center gap-1.5 rounded border border-line bg-panel2 px-2 py-1 text-xs font-mono text-ink3">
                <Server size={12} /> synthetic inventory
              </span>
            )}
            <Select icon={Server} value={host} onChange={onHostChange} options={hosts}
              placeholder={hosts.length ? undefined : 'no hosts'} />
            {compareHost && (
              <button
                onClick={() => { const a = host; onHostChange(compareHost); setCompareHost(a) }}
                title={`Swap: show ${compareHost} first`}
                aria-label={`Swap ${host} and ${compareHost}`}
                className="grid h-7 w-7 place-items-center rounded-sm border border-line text-ink2 hover:border-line2 hover:text-ink"
              >
                <ArrowRightLeft size={13} />
              </button>
            )}
            {hosts.length > 1 && (
              <Select icon={GitCompareArrows} value={compareHost} onChange={setCompareHost}
                options={[{ v: '', l: compareHost ? 'Stop comparing' : 'Compare with another host' }, ...hosts.filter((h) => h !== host).map((h) => ({ v: h, l: `Compare with ${h}` }))]}
                getValue={(o) => o.v} getLabel={(o) => o.l} />
            )}
          </div>
          <div className="flex-1" />
          {resolution && (
            <div data-tour="resolver-actions" className="flex items-center gap-2">
              <button
                onClick={() => onUseInFlow?.(handoffContext())}
                title="Load this host's resolved vars into the Flow view"
                className="flex items-center gap-1.5 px-2 py-1 rounded border border-line text-xs font-mono text-ink2 hover:text-signalink hover:border-signal transition-all"
              >
                <ArrowRightLeft size={12} /> Use in Flow
              </button>
              <button
                onClick={() => onOpenInJinja2?.(handoffContext())}
                title="Load this host's resolved vars into the Jinja2 sandbox"
                className="flex items-center gap-1.5 px-2 py-1 rounded border border-line text-xs font-mono text-ink2 hover:text-ink hover:border-line2 transition-all"
              >
                <Zap size={12} /> Jinja2
              </button>
            </div>
          )}
        </div>

        {inventoryData.plugin && (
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
        )}
        {/* encrypted files: named, never opened */}
        {encryptedFiles.length > 0 && (
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink2">
            <Lock size={12} className="shrink-0" />
            {encryptedFiles.length} file{encryptedFiles.length === 1 ? ' is' : 's are'} encrypted with ansible-vault:
            {encryptedFiles.map((p) => <button key={p} onClick={() => onJump?.(p, 1)} className="font-mono text-signalink underline underline-offset-2">{p}</button>)}
            <span className="text-ink3">Never decrypted. vault_* names the project uses are shown as set wherever one applies.</span>
          </p>
        )}

        {/* host group membership */}
        {resolution && (
          <div data-tour="resolver-groups" className="flex flex-wrap items-center gap-1.5">
            <Users size={12} className="text-ok" />
            <span className="text-xs text-ink2">In groups:</span>
            {resolution.hostGroups.length === 0 && <span className="text-xs text-ink3 italic">only all</span>}
            {resolution.hostGroups.map((g) => (
              <span key={g} className="text-xs px-1.5 rounded-sm bg-panel2 border border-line text-ok">{g}</span>
            ))}
            <span className="ml-2 text-xs text-ink2">Targeted by:</span>
            {resolution.plays.length === 0 && <span className="text-xs text-changed italic">no play</span>}
            {resolution.plays.map((p, i) => (
              <span key={i} className="text-xs px-1.5 rounded-sm bg-panel2 border border-line text-signalink">{p}</span>
            ))}
          </div>
        )}

        {/* extra vars */}
        <div data-tour="resolver-extravars">
          <ExtraVarsPanel
            candidateFiles={varsFileCandidates}
            picked={picked}
            onTogglePick={togglePick}
            pairs={pairs}
            onPairsChange={setPairs}
            defaultCollapsed
          />
        </div>

        {/* runtime mocks + mock facts */}
        <div data-tour="resolver-mocks">
          <RuntimeMocksPanel runtimeVars={runtimeVars} mocks={mocks} onMockChange={onMockChange} defaultCollapsed />
          {onFactsChange && (
            <MockContextPanel facts={facts} onFactsChange={onFactsChange} defaultCollapsed />
          )}
        </div>
      </div>

      <div data-tour="resolver-filters" className="shrink-0 flex flex-wrap items-center gap-3 border-b border-line bg-panel px-3 py-1.5">
        <label className="flex items-center gap-1.5 rounded border border-line bg-panel2 px-2 py-1 flex-1 min-w-[160px] focus-within:border-line2">
          <Filter size={12} className="text-ink3 shrink-0" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Find a variable"
            aria-label="Find a variable"
            className="bg-transparent text-xs text-ink outline-none w-full placeholder:text-ink3"
          />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-ink2 cursor-pointer" title="Hide variables the playbook and its roles never mention">
          <input type="checkbox" checked={referencedOnly} onChange={(e) => setReferencedOnly(e.target.checked)} />
          Used by the playbook
        </label>
        <label className="flex items-center gap-1.5 text-xs text-ink2 cursor-pointer">
          <input type="checkbox" checked={showFacts} onChange={(e) => setShowFacts(e.target.checked)} />
          Show ansible_* facts
        </label>
        {resolution2 && (
          <label className="flex items-center gap-1.5 text-xs text-ink2 cursor-pointer" title="Show only variables whose winning source or value isn't the same on both hosts. Each host's own name and address (inventory_hostname, ansible_host) always differ, so they're left out.">
            <input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} />
            Only differences
          </label>
        )}
        {host && <span className="text-xs text-ink3 shrink-0 tabular-nums">{rows.length} {resolution2 && diffOnly ? (rows.length === 1 ? 'difference' : 'differences') : 'shown'}</span>}
      </div>

      {/* Body: table (+ desktop stack panel; mobile uses a bottom drawer) */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Var table */}
        <div className="flex-1 min-w-0 overflow-auto" data-tour="resolver-table">
          {!host ? (
            <div className="h-full flex items-center justify-center text-ink3 text-xs px-6 text-center">
              This inventory has no hosts.
            </div>
          ) : rows.length === 0 ? (
            <div className="h-full flex items-center justify-center text-ink3 text-xs px-6 text-center">
              {resolution2 && diffOnly
                ? `Every variable gets its value from the same place on ${host} and ${compareHost}.`
                : <>Nothing matches. {referencedOnly && 'Try unticking "Used by the playbook".'}</>}
            </div>
          ) : resolution2 ? (
            <table className="w-full min-w-[620px] table-fixed border-collapse">
              <colgroup><col className="w-[30%]" /><col className="w-[35%]" /><col className="w-[35%]" /></colgroup>
              <thead className="sticky top-0 bg-panel z-10">
                <tr className="text-xs text-ink3 text-left">
                  <th className="px-3 py-2 font-medium">Variable</th>
                  <th className="px-3 py-2 font-medium font-mono truncate">{host}</th>
                  <th className="px-3 py-2 font-medium font-mono truncate">{compareHost}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((name) => {
                  const d = diffOf(name)
                  const active = selectedVar === name
                  return (
                    <tr
                      key={name}
                      onClick={() => setSelectedVar(name)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedVar(name) } }}
                      tabIndex={0}
                      className={`border-t border-line cursor-pointer outline-none focus-visible:bg-panel2 ${active ? 'bg-panel2' : 'hover:bg-panel2'}`}
                    >
                      <td className="px-3 py-1.5 align-top">
                        <span className={`block text-xs font-mono break-all ${referenced.has(name) ? 'text-signalink' : 'text-ink2'}`}>{name}</span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          {d.missing && <DiffTag>set on one host only</DiffTag>}
                          {!d.missing && d.source && !d.value && <DiffTag title="Both hosts get the same value today, but from different places. Changing one of them changes only one host.">same value, different source</DiffTag>}
                          {!d.missing && d.source && d.value && <DiffTag>different value and source</DiffTag>}
                          {!d.missing && !d.source && d.value && <DiffTag>different value</DiffTag>}
                        </span>
                      </td>
                      {[[resolution, renderCtx], [resolution2, renderCtx2]].map(([res, ctx], i) => {
                        const info = res.vars[name]
                        return (
                          <td key={i} className="px-3 py-1.5 align-top min-w-0 overflow-hidden">
                            {info ? (
                              <>
                                <ValueText v={renderVal(info.winner.value, ctx)} />
                                <SourceLine winner={info.winner} onJump={onJump} />
                              </>
                            ) : <span className="text-xs text-ink3">not set</span>}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[560px] border-collapse">
              <thead className="sticky top-0 bg-panel z-10">
                <tr className="text-xs text-ink3 text-left">
                  <th className="px-3 py-2 font-medium">Variable</th>
                  <th className="px-3 py-2 font-medium">Final value</th>
                  <th className="px-3 py-2 font-medium">Set by</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((name) => {
                  const info = resolution.vars[name]
                  const v = renderVal(info.winner.value, renderCtx)
                  const active = selectedVar === name
                  const shadowed = info.stack.length - 1
                  return (
                    <tr
                      key={name}
                      onClick={() => setSelectedVar(name)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedVar(name) } }}
                      tabIndex={0}
                      className={`border-t border-line cursor-pointer outline-none focus-visible:bg-panel2 ${active ? 'bg-panel2' : 'hover:bg-panel2'}`}
                    >
                      <td className="px-3 py-1.5 align-top">
                        <span className={`text-xs font-mono ${referenced.has(name) ? 'text-signalink' : 'text-ink2'}`}>{name}</span>
                        {shadowed > 0 && (
                          <span className="ml-1.5 text-xs text-changed" title={`Also set in ${shadowed} other place${shadowed === 1 ? '' : 's'} that lost`}>+{shadowed}</span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 align-top max-w-[280px]">
                        {v.locked || v.store ? <SecretText v={v} /> : v.rendered != null
                          ? (
                            <div className="flex flex-col">
                              <span className={`text-xs font-mono break-all ${v.unresolved ? 'text-changed' : 'text-ok'}`}>{v.rendered || '(empty)'}</span>
                              <span className="text-xs font-mono text-ink3 break-all">{v.raw}</span>
                            </div>
                          )
                          : (
                            <span className={`text-xs font-mono break-all ${v.undef ? 'text-failed' : v.error ? 'text-changed' : 'text-ink'}`}>{v.raw}</span>
                          )}
                        {v.error && <span className="block text-xs text-changed">{v.error}</span>}
                      </td>
                      <td className="px-3 py-1.5 align-top">
                        <div className="flex items-center gap-1.5">
                          <LevelChip level={info.winner.level} />
                          <span className="min-w-0">
                            <span className="block truncate max-w-[220px] text-xs text-ink2" title={info.winner.source?.label}>{info.winner.source?.label}</span>
                            {info.winner.source?.path && !info.winner.source.path.startsWith('(') && (
                              <button
                                onClick={(e) => { e.stopPropagation(); onJump?.(info.winner.source.path, info.winner.source.line) }}
                                className="block truncate max-w-[220px] font-mono text-xs text-signalink underline underline-offset-2"
                                title="Show in the editor"
                              >
                                {info.winner.source.path}{info.winner.source.line ? `:${info.winner.source.line}` : ''}
                              </button>
                            )}
                          </span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Precedence stack: side panel on desktop */}
        {!isMobile && (
          <div data-tour="resolver-stack" className="w-[40%] min-w-[280px] shrink-0 border-l border-line overflow-y-auto bg-panel">
            {!anySel ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-ink3 px-6 text-center">
                <Variable size={24} />
                <p className="text-xs leading-relaxed">Click a variable to see every place it&apos;s set and which one wins.</p>
              </div>
            ) : (
              <Stacks />
            )}
          </div>
        )}
      </div>

      {/* Precedence stack: bottom drawer on mobile */}
      {isMobile && anySel && createPortal(
        <>
          <button
            aria-label="Close precedence stack"
            className="fixed inset-0 z-40 bg-sign/50 "
            onClick={() => setSelectedVar(null)}
          />
          <div className="fixed inset-x-0 bottom-0 z-50 max-h-[72vh] rounded-t-sm border border-line bg-panel flex flex-col overflow-hidden animate-drawer">
            <div className="flex items-center gap-2 px-3 py-2.5 border-b border-line shrink-0 bg-panel2">
              <Variable size={13} className="text-signalink shrink-0" />
              <span className="text-xs font-mono font-semibold text-signalink break-all flex-1">{selectedVar}</span>
              <button onClick={() => setSelectedVar(null)} className="text-ink3 hover:text-ink p-1 rounded hover:bg-panel2" title="Close">
                <X size={15} />
              </button>
            </div>
            <div className="overflow-y-auto">
              <Stacks hideHeader />
            </div>
          </div>
        </>,
        document.body,
      )}
    </div>
  )
}

function DiffTag({ children, title }) {
  return <span title={title} className="text-xs px-1 rounded-sm border border-line2 text-ink2">{children}</span>
}

/** An encrypted value or a secret-store lookup: where it comes from, never what it is. */
function SecretText({ v }) {
  if (v.locked) {
    return (
      <span className="flex flex-col">
        <span className="inline-flex items-center gap-1 text-xs text-ink2" title="Encrypted with ansible-vault. Ansible101 never decrypts it, so the value isn't shown or known.">
          <Lock size={11} className="shrink-0" /> encrypted (ansible-vault)
        </span>
        {v.raw && <span className="text-xs font-mono text-ink3 break-all">{v.raw}</span>}
      </span>
    )
  }
  return (
    <span className="flex flex-col">
      <span className="inline-flex items-center gap-1 text-xs text-ink2" title={`Fetched from ${v.store} when the playbook runs. Ansible101 never connects to it.`}>
        <KeyRound size={11} className="shrink-0" /> from {v.store} when it runs
      </span>
      <span className="text-xs font-mono text-ink3 break-all">{v.raw}</span>
    </span>
  )
}

function ValueText({ v }) {
  if (v.locked || v.store) return <SecretText v={v} />
  if (v.rendered != null) {
    return <span className={`block text-xs font-mono break-all ${v.unresolved ? 'text-changed' : 'text-ink'}`}>{v.rendered || '(empty)'}</span>
  }
  return <span className={`block text-xs font-mono break-all ${v.undef ? 'text-failed' : v.error ? 'text-changed' : 'text-ink'}`}>{v.raw}</span>
}

/** Precedence level, source and a jump link, on one line under a value. */
function SourceLine({ winner, onJump }) {
  const path = winner.source?.path
  return (
    <span className="mt-0.5 flex w-full items-center gap-1.5 min-w-0">
      <LevelChip level={winner.level} />
      {path && !path.startsWith('(') ? (
        <button
          onClick={(e) => { e.stopPropagation(); onJump?.(path, winner.source.line) }}
          className="min-w-0 truncate text-left font-mono text-xs text-signalink underline underline-offset-2"
          title={`${winner.source?.label}: ${path}${winner.source.line ? `:${winner.source.line}` : ''}. Show in the editor`}
        >
          {path}{winner.source.line ? `:${winner.source.line}` : ''}
        </button>
      ) : <span className="truncate text-xs text-ink2">{winner.source?.label}</span>}
    </span>
  )
}

/** Shared precedence-stack body used by the desktop side panel and mobile drawer. */
function StackBody({ selectedVar, selInfo, renderCtx, onJump, hideHeader = false }) {
  return (
    <div className="p-3">
      {!hideHeader && (
        <div className="flex items-center gap-2 mb-3">
          <Variable size={13} className="text-signalink" />
          <span className="text-xs font-mono font-semibold text-signalink break-all">{selectedVar}</span>
        </div>
      )}
      <p className="text-xs text-ink2 mb-2 flex items-center gap-1.5">
        <span>
          Set in {selInfo.stack.length} place{selInfo.stack.length !== 1 ? 's' : ''}, highest priority first
        </span>
        <a
          href="https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_variables.html#variable-precedence-where-should-i-put-a-variable"
          target="_blank"
          rel="noopener noreferrer"
          title="Ansible docs: variable precedence"
          className="text-ink3 hover:text-signalink shrink-0 inline-flex items-center gap-0.5"
        >
          docs <ExternalLink size={10} />
        </a>
      </p>
      <div className="flex flex-col gap-1.5">
        {[...selInfo.stack].reverse().map((s, i) => {
          const isWinner = i === 0
          const v = renderVal(s.value, renderCtx)
          return (
            <div
              key={`${s.level}-${i}`}
              className={`rounded-sm px-2.5 py-2 ${isWinner ? 'bg-signal text-onsignal' : 'bg-panel2'}`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                
                <LevelChip level={s.level} />
                <span className={`text-xs font-bold truncate flex-1 ${isWinner ? '' : 'text-ink'}`} title={s.source?.label}>{s.source?.label}</span>
                {isWinner && <span className="text-xs font-bold">wins</span>}
              </div>
              <div className="pl-[26px] flex flex-col gap-0.5">
                <span className={`text-xs font-mono break-all ${v.undef ? 'opacity-70' : ''}`}>{v.raw}</span>
                {v.rendered != null && (
                  <span className="text-xs font-mono break-all font-bold">= {v.rendered || '(empty)'}</span>
                )}
                {v.error && <span className="text-xs text-changed flex items-center gap-1"><AlertTriangle size={10} />{v.error}</span>}
                {s.source?.path && !s.source.path.startsWith('(') && <button onClick={() => onJump?.(s.source.path, s.source.line)} className="text-left text-xs font-mono underline underline-offset-2 break-all opacity-90">{s.source.path}{s.source.line ? `:${s.source.line}` : ''}</button>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
