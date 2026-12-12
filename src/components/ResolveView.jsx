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
  ArrowRightLeft, Zap, AlertTriangle, ChevronRight, X, ExternalLink, Loader2, FlaskConical,
} from 'lucide-react'
import { buildProjectModel } from '../lib/projectModel'
import {
  resolveHostVars, extractRuntimeVars, collectReferencedVars, LEVEL_LABEL,
} from '../lib/precedence'
import { renderJinja2 } from '../lib/jinja2Engine'
import ExtraVarsPanel from './ExtraVarsPanel'
import RuntimeMocksPanel from './RuntimeMocksPanel'
import MockContextPanel from './MockContextPanel'
import Select from './Select'
import ImportControls from './ImportControls'

/** Render a value against the host context. Returns {raw, rendered, error, undef, unresolved}. */
function renderVal(value, ctx) {
  if (value === undefined) return { raw: 'no value yet', rendered: null, undef: true }
  if (value === null) return { raw: 'null', rendered: null }
  if (typeof value !== 'string') return { raw: JSON.stringify(value), rendered: null }
  if (!/\{\{|\{%/.test(value)) return { raw: value, rendered: null }
  const { result, error } = renderJinja2(value, ctx)
  if (error) return { raw: value, rendered: null, error }
  return { raw: value, rendered: result, unresolved: /\{\{|\{%/.test(result) }
}

function LevelChip({ level }) {
  return (
    <span
      title={`Priority ${level} of 22: ${LEVEL_LABEL[level]}. Higher numbers win.`}
      className="shrink-0 text-[10px] px-1 rounded bg-slate-800 border border-slate-700 text-slate-400 tabular-nums"
    >
      {level}
    </span>
  )
}

// Persist the resolver's selections so they survive tab switches AND reloads.
const LS_RESOLVER = 'ansible101:resolver'
function loadResolverState() {
  try { return JSON.parse(globalThis.localStorage.getItem(LS_RESOLVER)) || {} } catch { return {} }
}

export default function ResolveView({
  mainPlaybook = '', mainPath = 'playbook.yml', extraFiles = [], facts = {}, onFactsChange, onUseInFlow, onOpenInJinja2, onAddFiles, onOpenLimits, dropProps = {}, isDragging = false, isProcessing = false, dropError = null,
  invPath, onInvPathChange, host, onHostChange, inventoryData, hosts,
  picked, setPicked, pairs, setPairs, mocks, setMocks, extraVarsLayers,
}) {
  const persisted = useMemo(() => loadResolverState(), [])
  const allFiles = useMemo(() => {
    const arr = []
    if (mainPlaybook && mainPlaybook.trim()) arr.push({ id: '__main__', name: mainPath, content: mainPlaybook })
    return [...arr, ...extraFiles]
  }, [mainPlaybook, mainPath, extraFiles])

  const projectModel = useMemo(() => buildProjectModel(allFiles), [allFiles])
  const invCandidates = projectModel.inventoryCandidates
  const pbCandidates = projectModel.playbookCandidates

  const [filter, setFilter] = useState(persisted.filter ?? '')
  const [referencedOnly, setReferencedOnly] = useState(persisted.referencedOnly ?? false)
  const [showFacts, setShowFacts] = useState(persisted.showFacts ?? false)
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
        filter, referencedOnly, showFacts,
      }))
    } catch { /* storage blocked */ }
  }, [filter, referencedOnly, showFacts])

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

  const referenced = useMemo(() => collectReferencedVars(projectModel, activePlaybook), [projectModel, activePlaybook])

  const renderCtx = useMemo(() => {
    const ctx = { ...facts }
    if (resolution) for (const [k, info] of Object.entries(resolution.vars)) ctx[k] = info.winner.value
    return ctx
  }, [resolution, facts])

  const rows = useMemo(() => {
    if (!resolution) return []
    let names = Object.keys(resolution.vars).sort()
    if (filter) names = names.filter((n) => n.toLowerCase().includes(filter.toLowerCase()))
    if (referencedOnly) names = names.filter((n) => referenced.has(n))
    if (!showFacts) {
      names = names.filter((n) => {
        const info = resolution.vars[n]
        const onlyFacts = info.stack.every((s) => s.level === 11)
        return !(onlyFacts && (n.startsWith('ansible_') || n === 'gather_subset' || n === 'module_setup'))
      })
    }
    return names
  }, [resolution, filter, referencedOnly, showFacts, referenced])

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
        className={`flex h-full flex-col items-center justify-center gap-5 px-6 text-center transition-colors ${isDragging ? 'bg-cyan-950/30' : ''}`}
      >
        {busy ? (
          <Loader2 size={40} className="text-cyan-400 animate-spin" />
        ) : (
          <FolderInput size={40} className="text-slate-600" />
        )}
        <div>
          <p className="text-slate-200 text-sm">
            {busy ? 'Reading project files…' : 'Drop your Ansible project folder or .zip here'}
          </p>
          <p className="text-slate-400 text-xs mt-1.5 max-w-md leading-relaxed">
            Include the inventory, group_vars, host_vars and roles. Folder paths are kept, so each
            variable resolves the way ansible-playbook would resolve it.
          </p>
          {importError && (
            <p className="text-red-400 font-mono text-[11px] mt-2 flex items-center justify-center gap-1.5">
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

  return (
    <div {...dropProps} className={`flex h-full flex-col overflow-hidden ${isDragging ? 'bg-cyan-950/20' : ''}`}>
      {/* Toolbar */}
      <div className="shrink-0 border-b border-slate-800 bg-slate-950 px-3 py-2 flex flex-col gap-2">
        {inventoryData.synthetic && (
          <div className="flex items-start gap-1.5 rounded border border-amber-900/60 bg-amber-950/20 px-2.5 py-1.5 text-[11px] text-amber-200/90 leading-relaxed">
            <AlertTriangle size={12} className="mt-0.5 shrink-0" />
            <span className="flex-1">
              No inventory found, so this uses a stand-in host called <b>example-host</b> that belongs to every group
              in the playbook&apos;s <code>hosts:</code>. Add an inventory file to see real group_vars and host_vars.
              {onOpenLimits && (
                <>
                  {' '}
                  <button onClick={onOpenLimits} className="inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200 underline underline-offset-2">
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
              <span className="flex items-center gap-1.5 rounded border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] font-mono text-slate-500">
                <Server size={12} /> synthetic inventory
              </span>
            )}
            <Select icon={Server} value={host} onChange={onHostChange} options={hosts}
              placeholder={hosts.length ? undefined : 'no hosts'} />
          </div>
          <div className="flex-1" />
          {resolution && (
            <div data-tour="resolver-actions" className="flex items-center gap-2">
              <button
                onClick={() => onUseInFlow?.(handoffContext())}
                title="Load this host's resolved vars into the Flow view"
                className="flex items-center gap-1.5 px-2 py-1 rounded border border-slate-700 text-[11px] font-mono text-slate-400 hover:text-cyan-300 hover:border-cyan-700 transition-all"
              >
                <ArrowRightLeft size={12} /> Use in Flow
              </button>
              <button
                onClick={() => onOpenInJinja2?.(handoffContext())}
                title="Load this host's resolved vars into the Jinja2 sandbox"
                className="flex items-center gap-1.5 px-2 py-1 rounded border border-slate-700 text-[11px] font-mono text-slate-400 hover:text-violet-300 hover:border-violet-700 transition-all"
              >
                <Zap size={12} /> Jinja2
              </button>
            </div>
          )}
        </div>

        {/* host group membership */}
        {resolution && (
          <div data-tour="resolver-groups" className="flex flex-wrap items-center gap-1.5">
            <Users size={12} className="text-emerald-500" />
            <span className="text-[11px] text-slate-400">In groups:</span>
            {resolution.hostGroups.length === 0 && <span className="text-[11px] text-slate-500 italic">only all</span>}
            {resolution.hostGroups.map((g) => (
              <span key={g} className="text-[11px] px-1.5 rounded-full bg-slate-900 border border-slate-800 text-emerald-300">{g}</span>
            ))}
            <span className="ml-2 text-[11px] text-slate-400">Targeted by:</span>
            {resolution.plays.length === 0 && <span className="text-[11px] text-orange-300 italic">no play</span>}
            {resolution.plays.map((p, i) => (
              <span key={i} className="text-[11px] px-1.5 rounded-full bg-slate-900 border border-slate-800 text-cyan-300">{p}</span>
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
            defaultCollapsed={isMobile}
          />
        </div>

        {/* runtime mocks + mock facts */}
        <div data-tour="resolver-mocks">
          <RuntimeMocksPanel runtimeVars={runtimeVars} mocks={mocks} onMockChange={onMockChange} defaultCollapsed={isMobile} />
          {onFactsChange && (
            <MockContextPanel facts={facts} onFactsChange={onFactsChange} defaultCollapsed />
          )}
        </div>
      </div>

      <div data-tour="resolver-filters" className="shrink-0 flex flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-950 px-3 py-1.5">
        <label className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2 py-1 flex-1 min-w-[160px] focus-within:border-slate-500">
          <Filter size={12} className="text-slate-500 shrink-0" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Find a variable"
            aria-label="Find a variable"
            className="bg-transparent text-xs text-slate-200 outline-none w-full placeholder:text-slate-500"
          />
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer" title="Hide variables the playbook and its roles never mention">
          <input type="checkbox" checked={referencedOnly} onChange={(e) => setReferencedOnly(e.target.checked)} />
          Used by the playbook
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
          <input type="checkbox" checked={showFacts} onChange={(e) => setShowFacts(e.target.checked)} />
          Show ansible_* facts
        </label>
        {host && <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">{rows.length} shown</span>}
      </div>

      {/* Body: table (+ desktop stack panel; mobile uses a bottom drawer) */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Var table */}
        <div className="flex-1 min-w-0 overflow-auto" data-tour="resolver-table">
          {!host ? (
            <div className="h-full flex items-center justify-center text-slate-500 text-xs px-6 text-center">
              This inventory has no hosts.
            </div>
          ) : rows.length === 0 ? (
            <div className="h-full flex items-center justify-center text-slate-500 text-xs px-6 text-center">
              Nothing matches. {referencedOnly && 'Try unticking "Used by the playbook".'}
            </div>
          ) : (
            <table className="w-full border-collapse">
              <thead className="sticky top-0 bg-slate-950 z-10">
                <tr className="text-[11px] text-slate-500 text-left">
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
                      className={`border-t border-slate-900 cursor-pointer outline-none focus-visible:bg-slate-800/60 ${active ? 'bg-slate-800/60' : 'hover:bg-slate-900/60'}`}
                    >
                      <td className="px-3 py-1.5 align-top">
                        <span className={`text-[11px] font-mono ${referenced.has(name) ? 'text-cyan-300' : 'text-slate-300'}`}>{name}</span>
                        {shadowed > 0 && (
                          <span className="ml-1.5 text-[10px] text-amber-500" title={`Also set in ${shadowed} other place${shadowed === 1 ? '' : 's'} that lost`}>+{shadowed}</span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 align-top max-w-[280px]">
                        {v.rendered != null
                          ? (
                            <div className="flex flex-col">
                              <span className={`text-[11px] font-mono break-all ${v.unresolved ? 'text-amber-300' : 'text-emerald-300'}`}>{v.rendered || '(empty)'}</span>
                              <span className="text-[10px] font-mono text-slate-500 break-all">{v.raw}</span>
                            </div>
                          )
                          : (
                            <span className={`text-[11px] font-mono break-all ${v.undef ? 'text-rose-400' : v.error ? 'text-amber-400' : 'text-slate-200'}`}>{v.raw}</span>
                          )}
                        {v.error && <span className="block text-[10px] text-amber-400">{v.error}</span>}
                      </td>
                      <td className="px-3 py-1.5 align-top">
                        <div className="flex items-center gap-1.5">
                          <LevelChip level={info.winner.level} />
                          <span className="text-[11px] text-slate-400 truncate max-w-[200px]" title={info.winner.source?.path || info.winner.source?.label}>
                            {info.winner.source?.label}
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
          <div data-tour="resolver-stack" className="w-[40%] min-w-[280px] shrink-0 border-l border-slate-800 overflow-y-auto bg-slate-950">
            {!selInfo ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-500 px-6 text-center">
                <Variable size={24} />
                <p className="text-xs leading-relaxed">Click a variable to see every place it&apos;s set and which one wins.</p>
              </div>
            ) : (
              <StackBody selectedVar={selectedVar} selInfo={selInfo} renderCtx={renderCtx} />
            )}
          </div>
        )}
      </div>

      {/* Precedence stack: bottom drawer on mobile */}
      {isMobile && selInfo && createPortal(
        <>
          <button
            aria-label="Close precedence stack"
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setSelectedVar(null)}
          />
          <div className="fixed inset-x-0 bottom-0 z-50 max-h-[72vh] rounded-t-xl border border-slate-800 bg-slate-950 flex flex-col overflow-hidden animate-slide-in-drawer">
            <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-800 shrink-0 bg-slate-900">
              <Variable size={13} className="text-cyan-400 shrink-0" />
              <span className="text-[12px] font-mono font-semibold text-cyan-300 break-all flex-1">{selectedVar}</span>
              <button onClick={() => setSelectedVar(null)} className="text-slate-500 hover:text-white p-1 rounded hover:bg-slate-800" title="Close">
                <X size={15} />
              </button>
            </div>
            <div className="overflow-y-auto">
              <StackBody selectedVar={selectedVar} selInfo={selInfo} renderCtx={renderCtx} hideHeader />
            </div>
          </div>
        </>,
        document.body,
      )}
    </div>
  )
}

/** Shared precedence-stack body used by the desktop side panel and mobile drawer. */
function StackBody({ selectedVar, selInfo, renderCtx, hideHeader = false }) {
  return (
    <div className="p-3">
      {!hideHeader && (
        <div className="flex items-center gap-2 mb-3">
          <Variable size={13} className="text-cyan-400" />
          <span className="text-[12px] font-mono font-semibold text-cyan-300 break-all">{selectedVar}</span>
        </div>
      )}
      <p className="text-[11px] text-slate-400 mb-2 flex items-center gap-1.5">
        <span>
          Set in {selInfo.stack.length} place{selInfo.stack.length !== 1 ? 's' : ''}, highest priority first
        </span>
        <a
          href="https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_variables.html#variable-precedence-where-should-i-put-a-variable"
          target="_blank"
          rel="noopener noreferrer"
          title="Ansible docs: variable precedence"
          className="text-slate-500 hover:text-cyan-300 shrink-0 inline-flex items-center gap-0.5"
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
              className={`rounded border px-2.5 py-2 ${isWinner ? 'border-emerald-700 bg-emerald-950/30' : 'border-slate-800 bg-slate-900/60 opacity-70'}`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                {isWinner ? <ChevronRight size={11} className="text-emerald-400" /> : <span className="w-[11px]" />}
                <LevelChip level={s.level} />
                <span className="text-[11px] text-slate-300 truncate flex-1" title={s.source?.label}>{s.source?.label}</span>
                {isWinner && <span className="text-[10px] text-emerald-400">wins</span>}
              </div>
              <div className="pl-[20px] flex flex-col gap-0.5">
                <span className={`text-[11px] font-mono break-all ${v.undef ? 'text-rose-400' : 'text-slate-200'}`}>{v.raw}</span>
                {v.rendered != null && (
                  <span className={`text-[11px] font-mono break-all ${v.unresolved ? 'text-amber-300' : 'text-emerald-300'}`}>= {v.rendered || '(empty)'}</span>
                )}
                {v.error && <span className="text-[10px] text-amber-400 flex items-center gap-1"><AlertTriangle size={10} />{v.error}</span>}
                {s.source?.path && <span className="text-[10px] font-mono text-slate-500 break-all">{s.source.path}</span>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
