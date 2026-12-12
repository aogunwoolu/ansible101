/* eslint-disable react/prop-types */
import React, { useMemo, useState } from 'react'
import {
  Package, Terminal, FileCog, Activity, RefreshCw, Bell, HelpCircle, AlertTriangle,
  Info, Zap, FileText, Globe, DownloadCloud, Download, Bug, Clock, GitMerge, User,
  Copy, Folder, FolderOpen, FileQuestion, ExternalLink, ChevronDown, ChevronRight,
  Code2, FilePlus, Shield,
} from 'lucide-react'
import jsyaml from 'js-yaml'
import { generateExplanation, generatePlaySummary } from '../lib/humanSpeak'
import { resolveHostVars, LEVEL_LABEL } from '../lib/precedence'
import { renderJinja2, displayValue } from '../lib/jinja2Engine'
import { getLoopSource } from '../lib/parseYamlToFlow'

const VAR_REF_RE = /\{\{[\s-]*([a-zA-Z_]\w*)|(?:if|elif|when|for\s+\w+\s+in)\s+([a-zA-Z_]\w*)/g
const TEMPLATE_EXPR_RE = /\{\{[\s\S]*?\}\}/g
const EXPR_ROOT_VAR_RE = /\{\{[\s-]*([a-zA-Z_]\w*)/
const BARE_VAR_RE = /^\{\{\s*([a-zA-Z_]\w*)\s*\}\}$/

function referencedVars(task) {
  const found = new Set()
  let blob
  try { blob = JSON.stringify(task) } catch { return found }
  // `when:` values are bare expressions, so catch their leading identifier too.
  for (const w of [].concat(task.when ?? [])) {
    const m = String(w).match(/^\s*(?:not\s+)?([a-zA-Z_]\w*)/)
    if (m && !['true', 'false', 'not'].includes(m[1])) found.add(m[1])
  }
  let m
  VAR_REF_RE.lastIndex = 0
  while ((m = VAR_REF_RE.exec(blob)) !== null) found.add(m[1] || m[2])
  return found
}

const formatValue = (v) => (v === undefined ? 'undefined' : typeof v === 'string' ? v : displayValue(v))

function contextOf(resolution) {
  const ctx = {}
  if (resolution) for (const [k, info] of Object.entries(resolution.vars)) ctx[k] = info.winner.value
  return ctx
}

function tryRender(expr, ctx) {
  if (!ctx) return null
  const { result, error } = renderJinja2(expr, ctx)
  if (error || result == null || /\{\{|\{%/.test(result)) return null
  return result
}

function loopItems(raw, ctx) {
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string' && ctx) {
    const name = raw.match(BARE_VAR_RE)?.[1]
    if (name && Array.isArray(ctx[name])) return ctx[name]
  }
  return null
}

function shortList(items, max = 4, maxLen = 24) {
  const shown = items.slice(0, max).map((v) => {
    const s = formatValue(v)
    return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s
  })
  return `${shown.join(', ')}${items.length > max ? ', …' : ''} (${items.length})`
}

/** Show each `{{ expr }}` in the sentence with the value it has at this point. */
function annotate(text, stageCtx, fullCtx, loop) {
  const out = []
  let last = 0
  let m
  TEMPLATE_EXPR_RE.lastIndex = 0
  while ((m = TEMPLATE_EXPR_RE.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const expr = m[0]
    const root = expr.match(EXPR_ROOT_VAR_RE)?.[1]
    const isLoopVar = loop && root === loop.var
    const now = !isLoopVar ? tryRender(expr, stageCtx) : null
    const later = !isLoopVar && now === null ? tryRender(expr, fullCtx) : null
    out.push(
      <span key={m.index} className={isLoopVar ? 'break-words' : 'whitespace-nowrap'}>
        <span className="text-slate-400">{expr}</span>
        {isLoopVar ? <span className="text-violet-300"> = {loop.preview}</span>
          : now !== null ? <span className="text-emerald-300"> = {now}</span>
            : later !== null ? <span className="text-orange-300/80 italic"> (set later in the play)</span>
              : stageCtx ? <span className="text-red-300/80 italic"> (never set for this host)</span> : null}
      </span>,
    )
    last = TEMPLATE_EXPR_RE.lastIndex
  }
  out.push(text.slice(last))
  return out
}

const ICONS = {
  package: Package, terminal: Terminal, 'file-code': FileCog, activity: Activity, refresh: RefreshCw,
  bell: Bell, 'file-text': FileText, globe: Globe, 'download-cloud': DownloadCloud, download: Download,
  bug: Bug, clock: Clock, 'git-merge': GitMerge, user: User, copy: Copy, folder: Folder, zap: Zap,
  'help-circle': HelpCircle, variable: Zap, shield: Shield,
}

function TaskYaml({ task }) {
  const text = useMemo(() => {
    try { return jsyaml.dump([task], { indent: 2, lineWidth: -1, noRefs: true }).trim() } catch { return null }
  }, [task])
  if (!text) return null
  return <pre className="mt-2 rounded bg-slate-950 border border-slate-700 p-2 text-[11px] text-slate-400 leading-relaxed overflow-x-auto whitespace-pre">{text}</pre>
}

function ExplanationCard({ task, selected, onSelect, stageCtx, fullCtx, stageRes }) {
  const [showYaml, setShowYaml] = useState(false)
  const { text, warning, icon, docUrl } = useMemo(() => generateExplanation(task), [task])
  const names = useMemo(() => referencedVars(task), [task])

  const loopSrc = getLoopSource(task)
  const loopVar = loopSrc ? task.loop_control?.loop_var || 'item' : null
  const items = loopSrc ? loopItems(loopSrc.value, stageCtx ?? fullCtx) : null
  const loop = loopSrc ? { var: loopVar, preview: items ? shortList(items) : 'one value per item' } : null

  const inline = useMemo(() => {
    const found = new Set()
    const re = /\{\{[\s-]*([a-zA-Z_]\w*)/g
    let m
    while ((m = re.exec(text)) !== null) found.add(m[1])
    return found
  }, [text])
  const others = stageRes ? [...names].filter((n) => !inline.has(n) && n !== loopVar).sort() : []
  const Icon = ICONS[icon] || HelpCircle
  const when = task.when !== undefined ? [].concat(task.when).join(' and ') : null

  return (
    <div
      onClick={onSelect}
      className={`rounded-md border p-3 mb-2.5 ${onSelect ? 'cursor-pointer' : ''} ${selected ? 'border-cyan-500 bg-slate-800' : 'border-slate-700 bg-slate-900 hover:border-slate-600'}`}
    >
      {task.name && <div className="text-cyan-300 text-xs font-semibold mb-1 break-words">{task.name}</div>}
      <div className="flex items-start gap-2">
        <Icon size={14} className="text-slate-400 mt-0.5 shrink-0" />
        <p className="text-slate-200 text-xs leading-relaxed min-w-0 break-words">
          {stageCtx || loop ? annotate(text, stageCtx, fullCtx, loop) : text}
        </p>
      </div>

      {when && (
        <div className="mt-2 flex items-start gap-1.5 text-amber-300 text-xs">
          <Info size={12} className="mt-0.5 shrink-0" />
          <span className="min-w-0 break-all">Only if: <span className="text-amber-200">{when}</span></span>
        </div>
      )}

      {loopSrc && (
        <div className="mt-1.5 text-violet-300 text-xs">
          <div className="flex items-start gap-1.5">
            <RefreshCw size={12} className="mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">
              {items
                ? `Runs once for each of ${items.length} item${items.length === 1 ? '' : 's'}, as {{ ${loopVar} }}:`
                : `Runs once per item of ${typeof loopSrc.value === 'string' ? loopSrc.value : loopSrc.key}, as {{ ${loopVar} }}.`}
            </span>
          </div>
          {items && (
            <div className="mt-1 ml-5 flex flex-wrap gap-1">
              {items.slice(0, 12).map((v, i) => {
                const label = formatValue(v)
                return <span key={i} title={label} className="max-w-[160px] truncate px-1.5 py-0.5 rounded bg-violet-950 border border-violet-800 text-[11px]">{label}</span>
              })}
              {items.length > 12 && <span className="px-1.5 py-0.5 text-violet-400 text-[11px]">+{items.length - 12} more</span>}
            </div>
          )}
        </div>
      )}

      {task.notify && (
        <div className="mt-1.5 flex items-start gap-1.5 text-amber-300 text-xs">
          <Bell size={12} className="mt-0.5 shrink-0" />
          <span className="min-w-0 break-all">If it changes something, notifies: {[].concat(task.notify).join(', ')}</span>
        </div>
      )}

      {warning && (
        <div className="mt-2 flex items-start gap-2 rounded bg-amber-950 border border-amber-700 p-2">
          <AlertTriangle size={13} className="text-amber-400 mt-0.5 shrink-0" />
          <p className="text-amber-200 text-xs leading-relaxed">{warning}</p>
        </div>
      )}

      {others.length > 0 && (
        <div className="mt-2 pt-2 border-t border-slate-700/60">
          <div className="text-slate-500 text-[11px] mb-1">Other variables it uses</div>
          <div className="flex flex-col gap-1">
            {others.map((name) => {
              const info = stageRes.vars[name]
              return (
                <div key={name} className="flex items-start gap-2 text-xs">
                  <span className="text-cyan-300 shrink-0">{name}</span>
                  {info ? (
                    <>
                      <span className="text-slate-300 break-all min-w-0">{formatValue(info.winner.value)}</span>
                      <span title={LEVEL_LABEL[info.winner.level]} className="ml-auto shrink-0 text-[10px] px-1 rounded bg-slate-800 border border-slate-700 text-slate-400">
                        {LEVEL_LABEL[info.winner.level]}
                      </span>
                    </>
                  ) : fullCtx && name in fullCtx ? (
                    <span className="text-orange-300/80 italic">set later in the play</span>
                  ) : (
                    <span className="text-red-300/80 italic">never set for this host</span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="mt-2 flex items-center gap-3">
        <button
          onClick={(e) => { e.stopPropagation(); setShowYaml((v) => !v) }}
          className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-300"
        >
          {showYaml ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          <Code2 size={11} />
          YAML
        </button>
        {docUrl && (
          <a
            href={docUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-cyan-300"
          >
            <ExternalLink size={11} />
            Module docs
          </a>
        )}
      </div>
      {showYaml && <TaskYaml task={task} />}
    </div>
  )
}

export default function HumanSidebar({
  plays, nodes, selectedNode, onSelectNode, onAddFile,
  projectModel, activePlaybook, host, inventoryData, invPath, facts, extraVarsLayers, mocks,
}) {
  const sel = selectedNode?.data
  const selType = selectedNode?.type
  const taskNodes = useMemo(() => (nodes ?? []).filter((n) => n.data?.task && n.type !== 'includeNode' && n.type !== 'missingFileNode'), [nodes])

  const canResolve = Boolean(host && projectModel && activePlaybook)
  const baseOpts = useMemo(() => ({
    projectModel, inventoryData, inventoryPath: invPath || '(synthetic)', activePlaybook, facts, extraVarsLayers, runtimeMocks: mocks,
  }), [projectModel, inventoryData, invPath, activePlaybook, facts, extraVarsLayers, mocks])

  const full = useMemo(() => (canResolve ? resolveHostVars(host, baseOpts) : null), [canResolve, host, baseOpts])
  const fullCtx = useMemo(() => (full ? contextOf(full) : null), [full])

  // One resolution per stage, shared by every card in that stage.
  const byStage = useMemo(() => {
    const map = new Map()
    if (!canResolve) return map
    const stages = new Set(taskNodes.map((n) => n.data.stage))
    if (sel?.stage != null) stages.add(sel.stage)
    for (const stage of stages) {
      const res = resolveHostVars(host, { ...baseOpts, stopAtStage: stage })
      map.set(stage, { res, ctx: contextOf(res) })
    }
    return map
  }, [canResolve, host, baseOpts, taskNodes, sel?.stage])

  const card = (n, selected) => {
    const s = byStage.get(n.data.stage)
    return (
      <ExplanationCard
        key={n.id}
        task={n.data.task}
        selected={selected}
        onSelect={selected ? undefined : () => onSelectNode?.(n)}
        stageRes={s?.res}
        stageCtx={s?.ctx}
        fullCtx={fullCtx}
      />
    )
  }

  const showTaskList = selType !== 'missingFileNode' && selType !== 'includeNode'

  return (
    <aside className="h-full flex flex-col bg-slate-900">
      <div className="px-4 py-2.5 border-b border-slate-700 flex items-center gap-2 shrink-0">
        <FileText size={14} className="text-cyan-400" />
        <span className="text-slate-200 text-xs font-semibold">What it does</span>
        {sel?.task && (
          <button onClick={() => onSelectNode?.(null)} className="ml-auto text-[11px] text-slate-400 hover:text-white">
            Show all tasks
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {full && full.plays.length === 0 && <HostMismatch host={host} />}

        {!sel?.task && plays?.length > 0 && (
          <div className="mb-3">
            {plays.map((play, i) => {
              if (!play || typeof play !== 'object' || play.import_playbook) return null
              const { stats, summary } = generatePlaySummary(play)
              return (
                <div key={i} className="mb-2.5 rounded-md border border-blue-800 bg-blue-950/60 p-3">
                  <div className="text-blue-200 text-xs font-semibold mb-1">{play.name || play.hosts || `Play ${i + 1}`}</div>
                  {summary && <p className="text-slate-200 text-xs leading-relaxed mb-1">{summary}</p>}
                  <p className="text-slate-400 text-[11px] leading-relaxed">{stats}</p>
                </div>
              )
            })}
          </div>
        )}

        {selType === 'missingFileNode' && <MissingFileCard data={sel} onAddFile={onAddFile} />}
        {selType === 'includeNode' && <IncludeCard data={sel} />}

        {showTaskList && (sel?.task && selType !== 'playNode' ? card(selectedNode, true) : (
          <>
            {taskNodes.length === 0 && (
              <p className="text-slate-500 text-xs">Tasks will be explained here once the playbook parses.</p>
            )}
            {taskNodes.map((n) => card(n, false))}
          </>
        ))}
      </div>
    </aside>
  )
}

function HostMismatch({ host }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mb-3 rounded-md border border-orange-700 bg-orange-950/40">
      <button onClick={() => setOpen((v) => !v)} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-orange-200 text-xs text-left">
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <AlertTriangle size={12} className="shrink-0" />
        <span className="truncate">No play in this playbook targets {host}</span>
      </button>
      {open && (
        <p className="text-orange-100/80 text-xs leading-relaxed px-2.5 pb-2.5">
          None of the plays&apos; <code>hosts:</code> patterns match this host, so Ansible would never run against it.
          The values below ignore that and use the play and role variables anyway. Pick another host in the
          Variables tab to see a real result.
        </p>
      )}
    </div>
  )
}

function MissingFileCard({ data, onAddFile }) {
  const path = data?.suggestedPath
  const from = data?.sourceFile

  let title = 'Missing file'
  let body = 'This is referenced but isn\'t in the project.'
  if (data?.cycle) { title = 'Circular include'; body = 'This file includes itself somewhere up the chain, so it is only drawn once.' }
  else if (data?.depthLimited) { title = 'Too deeply nested'; body = 'The include chain is very deep, so drawing stopped here. The file is in the project.' }
  else if (data?.dynamic) { title = 'Name decided at runtime'; body = 'The file name is a Jinja2 expression, so it depends on facts or variables. Add each file it could resolve to and they will be drawn when you pick matching facts.' }
  else if (data?.kind === 'role') { title = 'Role not in the project'; body = `Ansible would look for this role's tasks at ${path ?? 'roles/<name>/tasks/main.yml'}.` }
  else if (data?.kind === 'import_playbook') { title = 'Imported playbook not found' }

  return (
    <div className="rounded-md border-2 border-dashed border-orange-700 bg-orange-950/50 p-3 mb-3">
      <div className="flex items-center gap-2 mb-2 text-orange-200 text-xs font-semibold">
        <FileQuestion size={14} className="text-orange-400" />
        {title}
      </div>
      <div className="rounded bg-slate-900 border border-orange-800 px-2 py-1.5 text-orange-200 text-xs break-all select-all">{data?.label}</div>
      <p className="text-slate-300 text-xs leading-relaxed mt-2">{body}</p>
      {from && <p className="text-slate-500 text-[11px] mt-1.5">Referenced from <span className="text-slate-300 break-all">{from}</span></p>}
      {path && !data?.cycle && !data?.depthLimited && onAddFile && (
        <button
          onClick={() => onAddFile(path)}
          className="mt-3 inline-flex items-center gap-1.5 rounded border border-orange-600 bg-orange-900/40 px-2.5 py-1.5 text-xs text-orange-100 hover:bg-orange-900/70"
        >
          <FilePlus size={12} />
          Create {path}
        </button>
      )}
    </div>
  )
}

function IncludeCard({ data }) {
  const what = data?.kind === 'role' ? 'Role' : data?.kind === 'block' ? 'Block' : 'Included file'
  return (
    <div className="rounded-md border border-teal-700 bg-teal-950/60 p-3 mb-3">
      <div className="flex items-center gap-2 mb-1 text-teal-200 text-xs font-semibold">
        <FolderOpen size={14} className="text-teal-400" />
        {what}
      </div>
      <p className="text-slate-300 text-xs leading-relaxed break-words">
        {data?.kind === 'block'
          ? 'A block groups tasks so they share a condition, variables or error handling. Its tasks are drawn inside the box.'
          : <>Tasks from <span className="text-teal-200 break-all">{data?.path ?? data?.label}</span> are drawn inside the box.</>}
      </p>
    </div>
  )
}
