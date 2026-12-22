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
  ArrowRightLeft, Zap, AlertTriangle, ChevronRight, ChevronDown, X, ExternalLink, Loader2, FlaskConical, GitCompareArrows, Lock, KeyRound, Search, Check, SlidersHorizontal,
} from 'lucide-react'
import { isVaulted, secretStoreOf, VAULTED } from '../lib/secrets'
import { isVaultFile } from '../lib/yamlSchema'
import {
  resolveHostVars, extractRuntimeVars, collectReferencedVars, LEVEL_LABEL,
} from '../lib/precedence'
import { resolveTemplate } from '../lib/jinja2Engine'
import { provided } from './TaskPanel'
import ExtraVarsPanel from './ExtraVarsPanel'
import RuntimeMocksPanel from './RuntimeMocksPanel'
import MockContextPanel from './MockContextPanel'
import Select from './Select'
import ImportControls from './ImportControls'
import { SourceLink, isMadeUpSource } from './ui'
import DynamicInventoryPanel from './DynamicInventoryPanel'

/** A value worked out against the host context: { raw, rendered, error, note, undef }. note: why it isn't known yet; error: what's missing. */
function renderVal(value, ctx) {
  // Secrets are named, never shown: Ansible101 doesn't decrypt or fetch them.
  if (isVaulted(value)) return { raw: null, rendered: null, locked: true }
  const store = secretStoreOf(value)
  if (store) return { raw: value, rendered: null, store: store.store }
  if (value === undefined) return { raw: 'set when it runs', rendered: null, undef: true }
  if (value === null) return { raw: 'null', rendered: null }
  if (typeof value !== 'string') return { raw: JSON.stringify(value), rendered: null }
  if (!/\{\{|\{%/.test(value)) return { raw: value, rendered: null }
  const r = resolveTemplate(value, ctx)
  if (r.state === 'undef' && !provided(r.name)) return { raw: value, rendered: null, error: `needs ${r.name}, which nothing here sets` }
  if (r.state !== 'ok') return { raw: value, rendered: null, note: r.name ? `needs ${r.name}, known when it runs` : 'worked out when it runs' }
  const result = r.value
  // Built from an encrypted value: still a secret, so still not shown.
  if (typeof result === 'string' && result.includes(VAULTED)) return { raw: value, rendered: null, locked: true }
  return { raw: value, rendered: result }
}

function LevelChip({ level, magic = false }) {
  if (magic) return <span title="Set by Ansible itself, from the inventory. It isn’t one of the 22 precedence levels." className="shrink-0 rounded border border-line bg-panel2 px-1 text-xs text-ink2">auto</span>
  return (
    <span
      title={`Precedence level ${level} of 22: ${LEVEL_LABEL[level]}. Higher levels win.`}
      aria-label={`Precedence level ${level} of 22: ${LEVEL_LABEL[level]}`}
      className="shrink-0 text-xs px-1 rounded bg-panel2 border border-line text-ink2 tabular-nums"
    >
      {level}
    </span>
  )
}

/** Lists and dicts are cut to a glance in the table; the panel has all of it. */
const glance = (v) => (v.length > 90 && /^[[{]/.test(v) ? `${v.slice(0, 84)}…` : v)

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
  standInText = '', onStandInChange, onUseInventoryList, compactSide = false,
}) {
  const persisted = useMemo(() => loadResolverState(), [])
  const invCandidates = projectModel.inventoryCandidates
  const pbCandidates = projectModel.playbookCandidates
  // Host variables of stand-in hosts are made up by the person, not read from anywhere.
  const isMadeUp = (w) => isMadeUpSource(w, inventoryData, invPath)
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

  // Esc closes the variable, as it closes a task. Menus, dialogs and text boxes use it first.
  useEffect(() => {
    if (!selectedVar) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || /^(INPUT|TEXTAREA)$/.test(e.target?.tagName) || document.querySelector('[role="listbox"], [role="menu"], [aria-modal="true"], [data-filter-menu]')) return
      setSelectedVar(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selectedVar])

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

  const { rows, sameHidden } = useMemo(() => {
    if (!resolution) return { rows: [], sameHidden: [] }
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
    // Keep what "Only differences" hid, so an empty search can say why.
    if (resolution2 && diffOnly) {
      const shown = names.filter((n) => { const d = diffOf(n); return !HOST_IDENTITY.has(n) && (d.source || d.value) })
      const kept = new Set(shown)
      return { rows: shown, sameHidden: names.filter((n) => !kept.has(n)) }
    }
    return { rows: names, sameHidden: [] }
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

  // Little room (a phone, or the source open beside a picked variable): two columns, the source under the name.
  const tight = isMobile || (compactSide && Boolean(selectedVar))
  const selInfo = selectedVar && resolution ? resolution.vars[selectedVar] : null
  const selInfo2 = selectedVar && resolution2 ? resolution2.vars[selectedVar] : null
  const anySel = selInfo || selInfo2

  // One precedence stack, or one per host when comparing.
  const Stacks = ({ hideHeader = false }) => (!resolution2 ? (
    <StackBody selectedVar={selectedVar} selInfo={selInfo} renderCtx={renderCtx} onJump={onJump} hideHeader={hideHeader} files={projectModel.files} isMadeUp={isMadeUp} />
  ) : (
    <>
      {[[host, selInfo, renderCtx], [compareHost, selInfo2, renderCtx2]].map(([h, info, ctx], i) => (
        <section key={h} className={i ? 'border-t-2 border-ink' : ''}>
          <h3 className="px-3 pt-3 text-xs font-bold text-ink3">On <span className="font-mono text-ink">{h}</span></h3>
          {info
            ? <StackBody selectedVar={selectedVar} selInfo={info} renderCtx={ctx} onJump={onJump} hideHeader={hideHeader || i > 0} files={projectModel.files} isMadeUp={isMadeUp} />
            : <p className="px-3 py-2 text-xs text-ink3">Not set on this host.</p>}
        </section>
      ))}
    </>
  ))

  return (
    <div {...dropProps} className={`flex h-full flex-col overflow-hidden ${isDragging ? 'bg-signalsoft' : ''}`}>
      {/* One context row: which inventory, which host, compared with what, and which variables. */}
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
            getLabel={(h) => (inventoryData.synthetic ? `${h} (placeholder)` : inventoryData.standIn ? `${h} (stand-in)` : h)}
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
            <Select icon={GitCompareArrows} value={compareHost} onChange={setCompareHost} ariaLabel="Compare with another host"
              options={[{ v: '', l: compareHost ? 'Stop comparing' : 'Compare…' }, ...hosts.filter((h) => h !== host).map((h) => ({ v: h, l: `Compare with ${h}` }))]}
              getValue={(o) => o.v} getLabel={(o) => o.l} isCode={() => false} />
          )}
        </div>
        <label className="flex min-h-10 min-w-[160px] flex-1 items-center gap-1.5 rounded-sm border border-line bg-panel2 px-2 py-1 md:min-h-0 focus-within:border-line2">
          <Search size={12} className="shrink-0 text-ink3" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); if (filter) setFilter(''); else e.currentTarget.blur(); return }
              // Down goes to the first match, Enter opens it.
              const first = document.querySelector('[data-tour="resolver-table"] tbody tr')
              if ((e.key === 'ArrowDown' || e.key === 'Enter') && first) { e.preventDefault(); first.focus(); if (e.key === 'Enter') first.click() }
            }}
            placeholder="Find a variable"
            aria-label="Find a variable"
            data-find
            className="w-full bg-transparent text-xs text-ink outline-none placeholder:text-ink3"
          />
          {!filter && <kbd className="hidden rounded-sm border border-line px-1 font-mono text-xs text-ink3 sm:inline" title="Press / to find">/</kbd>}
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
      {(isMobile || (compactSide && !selectedVar)) && resolution && (
        <div className="shrink-0 border-b border-line bg-panel px-3 py-2">
          <HostSummary resolution={resolution} host={host} synthetic={inventoryData.synthetic && !inventoryData.plugin} encryptedFiles={encryptedFiles} onJump={onJump} onOpenLimits={onOpenLimits}
            onUseInFlow={() => onUseInFlow?.(handoffContext())} onOpenInJinja2={() => onOpenInJinja2?.(handoffContext())} compact />
        </div>
      )}

      {/* Body: table (+ desktop stack panel; mobile uses a bottom drawer) */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Var table */}
        <div className="flex-1 min-w-0 overflow-auto" data-tour="resolver-table"
          onKeyDown={(e) => {
            if (e.target.tagName !== 'TR' || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
            const to = e.key === 'ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling
            e.preventDefault()
            if (to) { to.focus(); if (selectedVar) to.click() }
          }}>
          {!host ? (
            <div className="h-full flex items-center justify-center text-ink3 text-xs px-6 text-center">
              This inventory has no hosts.
            </div>
          ) : rows.length === 0 ? (
            <div className="h-full flex items-center justify-center text-ink3 text-xs px-6 text-center">
              {/* Say what was searched for and where, with the way back. */}
              {filter.trim() && sameHidden.length > 0
                ? <p>{sameHidden.length === 1
                    ? <><span className="font-mono text-ink2">{sameHidden[0]}</span> is the same on</>
                    : <>{sameHidden.length} variables matching &quot;{filter.trim()}&quot; are the same on</>} <span className="font-mono text-ink2">{host}</span> and <span className="font-mono text-ink2">{compareHost}</span>. <button type="button" onClick={() => setDiffOnly(false)} className="ml-1 rounded-sm border-2 border-ink px-2 py-0.5 font-bold text-ink hover:bg-panel2">Show {sameHidden.length === 1 ? 'it' : 'them'}</button></p>
                : filter.trim()
                ? <p>No variable matches &quot;{filter.trim()}&quot; for <span className="font-mono text-ink2">{host}</span>{resolution2 && <> or <span className="font-mono text-ink2">{compareHost}</span></>}{referencedOnly ? ' among those the playbook uses' : ''}. <button type="button" onClick={() => setFilter('')} className="ml-1 rounded-sm border-2 border-ink px-2 py-0.5 font-bold text-ink hover:bg-panel2">Clear</button></p>
                : resolution2 && diffOnly
                ? `Every variable gets its value from the same place on ${host} and ${compareHost}.`
                : <p>Nothing to show for <span className="font-mono text-ink2">{host}</span>.{referencedOnly && <> <button type="button" onClick={() => setReferencedOnly(false)} className="ml-1 rounded-sm border-2 border-ink px-2 py-0.5 font-bold text-ink hover:bg-panel2">Show every variable</button></>}</p>}
            </div>
          ) : resolution2 ? (
            <table className={`w-full table-fixed border-collapse ${tight ? '' : 'min-w-[620px]'}`}>
              {!tight && <colgroup><col className="w-[30%]" /><col className="w-[35%]" /><col className="w-[35%]" /></colgroup>}
              <thead className={tight ? 'sr-only' : 'sticky top-0 bg-panel z-10'}>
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
                      className={`border-t border-line cursor-pointer outline-none ${active ? 'row-sel' : 'hover:bg-panel2 focus-visible:bg-panel2'}`}
                    >
                      <td className={`px-3 py-1.5 align-top ${tight ? 'block' : ''}`}>
                        <span className={`block text-xs font-mono break-all ${referenced.has(name) ? 'font-bold text-ink' : 'text-ink2'}`}>{name}</span>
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
                          <td key={i} className={`min-w-0 overflow-hidden px-3 align-top ${tight ? `block ${i ? 'pb-2.5' : 'pb-1.5'}` : 'py-1.5'}`}>
                            {tight && <span className="block font-mono text-xs text-ink3">{i ? compareHost : host}</span>}
                            {info ? (
                              <>
                                <ValueText v={renderVal(info.winner.value, ctx)} />
                                <SourceLine winner={info.winner} onJump={onJump} files={projectModel.files} name={name} madeUp={isMadeUp(info.winner)} />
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
            <table className={`w-full border-collapse ${tight ? 'table-fixed' : 'min-w-[560px]'}`}>
              {tight && <colgroup><col className="w-[55%]" /><col className="w-[45%]" /></colgroup>}
              <thead className="sticky top-0 bg-panel z-10">
                <tr className="text-xs text-ink3 text-left">
                  <th className="px-3 py-2 font-medium">Variable</th>
                  <th className="px-3 py-2 font-medium">Final value</th>
                  {!tight && <th className="px-3 py-2 font-medium" title="The number is the precedence level, 1 to 22: higher wins. -e is 22.">Set by <span className="font-normal text-ink3">(level · file)</span></th>}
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
                      className={`border-t border-line cursor-pointer outline-none ${active ? 'row-sel' : 'hover:bg-panel2 focus-visible:bg-panel2'}`}
                    >
                      <td className="px-3 py-1.5 align-top">
                        <span className={`text-xs font-mono ${referenced.has(name) ? 'font-bold text-ink' : 'text-ink2'}`}>{name}</span>
                        {shadowed > 0 && (
                          <span className="ml-1.5 text-xs text-ink3" title={`Also set in ${shadowed} other place${shadowed === 1 ? '' : 's'}, overridden by this one`}>+{shadowed} overridden</span>
                        )}
                        {/* On a phone the source sits under the name instead of in its own column. */}
                        {tight && <SourceLine winner={info.winner} onJump={onJump} files={projectModel.files} name={name} madeUp={isMadeUp(info.winner)} />}
                      </td>
                      <td className="min-w-[16ch] max-w-[280px] px-3 py-1.5 align-top">
                        {v.locked || v.store ? <SecretText v={v} /> : v.rendered != null
                          ? (
                            <div className="flex flex-col">
                              <span className={`text-xs font-mono break-words text-ink`}>{v.rendered || '(empty)'}</span>
                              <span className="text-xs font-mono text-ink3 break-words">{v.raw}</span>
                            </div>
                          )
                          : (
                            <span title={v.raw} className={`text-xs font-mono break-words ${v.undef ? 'italic text-ink3' : 'text-ink'}`}>{glance(v.raw)}</span>
                          )}
                        {(v.error || v.note) && <span className={`block text-xs ${v.error ? 'text-changed' : 'text-ink3'}`}>{v.error ?? v.note}</span>}
                      </td>
                      {!tight && (
                      <td className="px-3 py-1.5 align-top">
                        <div className="flex items-center gap-1.5">
                          <LevelChip level={info.winner.level} magic={info.winner.source?.magic} />
                          <span className="min-w-0">
                            <span className="block truncate max-w-[220px] text-xs text-ink2" title={info.winner.source?.label}>{info.winner.source?.label}</span>
                            {info.winner.source?.path && !info.winner.source.path.startsWith('(') && (
                              <span className="block max-w-[260px]"><SourceLink files={projectModel.files} source={info.winner.source} name={name} onJump={onJump} madeUp={isMadeUp(info.winner)} /></span>
                            )}
                          </span>
                        </div>
                      </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Precedence stack: side panel on desktop. With the source pane also open on a smaller screen, only while a variable is picked. */}
        {!isMobile && (!compactSide || selectedVar) && (
          <div data-tour="resolver-stack" className="w-[40%] min-w-[280px] shrink-0 border-l border-line overflow-y-auto bg-panel">
            {!anySel ? (
              resolution ? (
                <div className="p-4">
                  <HostSummary resolution={resolution} host={host} synthetic={inventoryData.synthetic && !inventoryData.plugin} encryptedFiles={encryptedFiles} onJump={onJump} onOpenLimits={onOpenLimits}
                    onUseInFlow={() => onUseInFlow?.(handoffContext())} onOpenInJinja2={() => onOpenInJinja2?.(handoffContext())} />
                  <p className="mt-6 flex items-center gap-2 text-xs text-ink3"><Variable size={14} className="shrink-0" /> Click a variable to see every place it&apos;s set and which one wins.</p>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center px-6 text-center text-xs text-ink3">Pick a host to see its variables.</div>
              )
            ) : (
              <div className="relative">
                <button type="button" onClick={() => setSelectedVar(null)} aria-label="Close and show the host" title="Close (shows the host again)" className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-sm text-ink3 hover:bg-panel2 hover:text-ink"><X size={16} /></button>
                <Stacks />
              </div>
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
              <Variable size={14} className="shrink-0 text-ink2" />
              <span className="flex-1 break-all font-mono text-sm font-bold text-ink">{selectedVar}</span>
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
    return <span className={`block text-xs font-mono break-all text-ink`}>{v.rendered || '(empty)'}</span>
  }
  return (
    <>
      <span title={v.raw} className={`block text-xs font-mono break-all ${v.undef ? 'italic text-ink3' : 'text-ink'}`}>{glance(v.raw)}</span>
      {(v.error || v.note) && <span className={`block text-xs ${v.error ? 'text-changed' : 'text-ink3'}`}>{v.error ?? v.note}</span>}
    </>
  )
}

/** Precedence level, source and a jump link, on one line under a value. */
function SourceLine({ winner, onJump, files = {}, name, madeUp = false }) {
  return (
    <span className="mt-0.5 flex w-full min-w-0 items-center gap-1.5">
      <LevelChip level={winner.level} magic={winner.source?.magic} />
      <SourceLink files={files} source={winner.source} name={name} onJump={onJump} madeUp={madeUp} />
    </span>
  )
}

/** Shared precedence-stack body used by the desktop side panel and mobile drawer. */
function StackBody({ selectedVar, selInfo, renderCtx, onJump, hideHeader = false, files = {}, isMadeUp = () => false }) {
  return (
    <div className="p-3">
      {!hideHeader && (
        <div className="flex items-center gap-2 mb-3">
          <Variable size={14} className="shrink-0 text-ink2" />
          <h3 className="break-all pr-9 font-mono text-sm font-bold text-ink">{selectedVar}</h3>
        </div>
      )}
      <p className="text-xs text-ink2 mb-2 flex items-center gap-1.5">
        <span>
          {selInfo.stack.length === 1 ? 'Set in 1 place' : `Set in ${selInfo.stack.length} places, highest priority first`}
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
                
                <LevelChip level={s.level} magic={s.source?.magic} />
                <span className={`text-xs font-bold truncate flex-1 ${isWinner ? '' : 'text-ink'}`} title={s.source?.label}>{s.source?.label}</span>
                {isWinner && <span className="text-xs font-bold">wins</span>}
              </div>
              <div className="pl-[26px] flex flex-col gap-0.5">
                <span className={`text-xs font-mono break-all ${v.undef ? 'opacity-70' : ''}`}>{v.raw}</span>
                {v.rendered != null && (
                  <span className="text-xs font-mono break-all font-bold">= {v.rendered || '(empty)'}</span>
                )}
                {v.error && <span className={`flex items-center gap-1 text-xs ${isWinner ? '' : 'text-changed'}`}><AlertTriangle size={10} />{v.error}</span>}
                {v.note && <span className="text-xs opacity-90">{v.note}</span>}
                {/* The same link as the table: a folder resolves to its file and line, and a stand-in host's value says it's made up. */}
                <span className="flex min-w-0"><SourceLink files={files} source={s.source} name={selectedVar} onJump={onJump} madeUp={isMadeUp(s)} onSignal={isWinner} showLabel={false} /></span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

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
        <button type="button" onClick={onUseInFlow} title={`Run order for ${host}: its when: conditions and {{ }} are worked out with these values`}
          className="inline-flex h-8 items-center gap-1.5 rounded-sm border-2 border-ink px-2.5 font-bold text-ink hover:bg-panel2">
          <ArrowRightLeft size={13} /> See its run order
        </button>
        <button type="button" onClick={onOpenInJinja2} title={`Try expressions with ${host}'s values`}
          className="inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-ink2 hover:bg-panel2 hover:text-ink">
          <Zap size={13} /> Try in Jinja2
        </button>
      </div>
    </div>
  )
  if (!compact) return <section aria-label={`Host ${host}`}><h3 className="mb-3 font-mono text-sm font-bold text-ink">{host}</h3>{body}</section>
  return (
    <section aria-label={`Host ${host}`}>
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
        className={`inline-flex h-10 items-center gap-1.5 rounded-sm border px-2 text-xs md:h-7 ${on ? 'border-ink font-bold text-ink' : 'border-line text-ink2 hover:border-line2 hover:text-ink'}`}>
        <SlidersHorizontal size={12} /> Filter{on ? ` (${on})` : ''}
      </button>
      {open && (
        <div data-filter-menu className="absolute right-0 top-full z-30 mt-1 w-64 rounded-sm border-2 border-ink bg-panel p-1 shadow-[0_12px_28px_-10px_rgb(0_0_0/0.4)]">
          {options.map((o) => (
            <button key={o.key} type="button" aria-pressed={o.checked} onClick={() => o.onChange(!o.checked)}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-ink hover:bg-panel2">
              <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-sm border-2 ${o.checked ? 'border-ink bg-ink text-panel' : 'border-line2'}`}>{o.checked && <Check size={10} strokeWidth={3} />}</span>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
