/* eslint-disable react/prop-types */
import React, { useMemo, useState } from 'react'
import {
  AlertTriangle, Bell, ExternalLink, ChevronDown, ChevronRight, Code2, FilePlus, RefreshCw,
  Layers3, FileQuestion, CornerDownRight, MapPin, Server, Info,
} from 'lucide-react'
import jsyaml from 'js-yaml'
import { generateExplanation, generatePlaySummary, moduleOrigin } from '../lib/humanSpeak'
import { resolveHostVars, LEVEL_LABEL } from '../lib/precedence'
import { resolveTemplate, displayValue } from '../lib/jinja2Engine'
import { countTasks } from '../lib/runModel'
import { findRequirements, requirementForRole } from '../lib/requirements'
import { STATUS_LABEL, isFailure } from '../lib/runLog'
import Select from './Select'
import { explainYaml } from '../lib/explainErrors'
import { Pictogram, StatusChip, Button, moduleIcon, GROUP_ICONS, predictedStatus, PathLine, SourceLink, isMadeUpSource } from './ui'

const VAR_REF_RE = /\{\{[\s-]*([a-zA-Z_]\w*)/g
const TEMPLATE_RE = /\{\{[\s\S]*?\}\}/g
const ROOT_RE = /\{\{[\s-]*([a-zA-Z_]\w*)/
const BARE_RE = /^\{\{\s*([a-zA-Z_]\w*)\s*\}\}$/
const IGNORE = new Set(['item', 'true', 'false', 'not', 'none', 'omit', 'loop', 'True', 'False', 'None'])
// Variables and functions Ansible provides itself. The project never sets
// them, so flagging them as missing would be wrong.
const BUILTIN = new Set([
  'hostvars', 'groups', 'group_names', 'inventory_hostname', 'inventory_hostname_short',
  'ansible_play_hosts', 'ansible_play_hosts_all', 'ansible_play_batch', 'play_hosts',
  'inventory_dir', 'inventory_file', 'playbook_dir', 'role_path', 'role_name', 'ansible_role_names',
  'ansible_check_mode', 'ansible_diff_mode', 'ansible_version', 'ansible_facts', 'ansible_loop',
  'ansible_loop_var', 'ansible_index_var', 'ansible_run_tags', 'ansible_skip_tags', 'ansible_parent_role_names',
  'ansible_play_name', 'ansible_config_file', 'ansible_forks', 'ansible_limit', 'ansible_search_path',
  'lookup', 'query', 'q', 'range', 'dict', 'now', 'undef', 'lipsum', 'cycler', 'joiner', 'namespace',
])

function referencedVars(task) {
  const found = new Set()
  let blob
  // The task's name is plain words ("Upgrade when old"): only its {{ }} count.
  try { blob = JSON.stringify(task && typeof task === 'object' ? { ...task, name: undefined } : task) } catch { return found }
  for (const w of [].concat(task?.when ?? [])) {
    const m = String(w).match(/^\s*(?:not\s+)?([a-zA-Z_]\w*)/)
    if (m) found.add(m[1])
  }
  if (typeof task?.name === 'string') for (const x of task.name.matchAll(/\{\{[\s-]*([a-zA-Z_]\w*)/g)) found.add(x[1])
  let m
  VAR_REF_RE.lastIndex = 0
  while ((m = VAR_REF_RE.exec(blob)) !== null) found.add(m[1])
  // if / elif / for only mean a variable inside {% %}.
  for (const block of blob.match(/\{%[\s\S]*?%\}/g) ?? []) {
    for (const x of block.matchAll(/\b(?:if|elif|for\s+\w+\s+in)\s+([a-zA-Z_]\w*)/g)) found.add(x[1])
  }
  for (const n of IGNORE) found.delete(n)
  return found
}

const fmt = (v) => (v === undefined ? 'not set' : typeof v === 'string' ? v : displayValue(v))
const contextOf = (res) => {
  const ctx = {}
  if (res) for (const [k, info] of Object.entries(res.vars)) ctx[k] = info.winner.value
  return ctx
}
const isTemplate = (v) => typeof v === 'string' && /\{\{|\{%/.test(v)
/** Names Ansible sets itself: not in the project, and not missing either. */
export const provided = (name) => BUILTIN.has(name) || /^ansible_/.test(name)

/** A sentence with each {{ }} as code and what it comes to. unset: what to say when nothing sets it. */
export function annotate(text, stageCtx, fullCtx, loopVar, loopPreview, unset = 'never set for this host') {
  const out = []
  let last = 0
  let m
  TEMPLATE_RE.lastIndex = 0
  while ((m = TEMPLATE_RE.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const expr = m[0]
    const root = expr.match(ROOT_RE)?.[1]
    const isLoop = loopVar && root === loopVar
    const now = isLoop || !stageCtx ? null : resolveTemplate(expr, stageCtx)
    const later = now && now.state !== 'ok' && fullCtx ? resolveTemplate(expr, fullCtx) : null
    out.push(
      <span key={m.index} className="whitespace-normal">
        <code className="rounded-sm bg-panel2 px-1 text-[12px] text-ink2">{expr}</code>
        {isLoop ? <span className="font-bold"> = {loopPreview}</span>
          : !now ? null
            : now.state === 'ok' ? <span className="font-bold text-ink"> = {now.value || '(empty)'}</span>
              : later?.state === 'ok' ? <span className="text-changed"> (set later in the play)</span>
                : now.state === 'runtime' || (now.state === 'undef' && provided(now.name)) ? <span className="text-ink3"> (known when it runs)</span>
                  : now.state === 'undef' ? <span className="text-ink"> (<AlertTriangle size={11} className="inline align-[-1px] text-changed" aria-hidden="true" /> {now.name === root ? unset : `needs ${now.name}, ${unset}`})</span> : null}
      </span>,
    )
    last = TEMPLATE_RE.lastIndex
  }
  out.push(text.slice(last))
  return out
}

function JumpLink({ file, line, onJump, className = '' }) {
  if (!file) return null
  return (
    <button onClick={() => onJump?.(file, line)} className={`-my-1 inline-flex min-w-0 max-w-full items-center gap-1 py-1 text-left font-mono text-xs text-signalink underline decoration-1 underline-offset-2 hover:decoration-2 ${className}`} title="Show in the editor">
      <MapPin size={12} className="shrink-0" />
      <PathLine path={file} line={line} />
    </button>
  )
}

function Heading({ children }) {
  return <h4 className="mb-1.5 mt-5 text-xs font-bold text-ink2 first:mt-0">{children}</h4>
}

/** One variable and every place it was set, highest priority first. */
function VarTrace({ name, info, laterInfo, onJump, files = {}, madeUp = () => false, ctx = {} }) {
  const [open, setOpen] = useState(false)
  if (!info) {
    const builtin = !laterInfo && BUILTIN.has(name)
    return (
      <div className="flex items-baseline gap-2 border-b border-line py-2 text-sm">
        <code className="text-[13px] font-bold">{name}</code>
        {/* Needs attention: an orange sign, the words in ink (red is for what happened in a run). */}
        <span className={`ml-auto inline-flex items-center gap-1 text-xs ${laterInfo ? 'text-changed' : builtin ? 'text-ink3' : 'text-ink'}`}>{!laterInfo && !builtin && <AlertTriangle size={12} className="shrink-0 text-changed" aria-hidden="true" />}{laterInfo ? 'set later in the play' : builtin ? 'built in to Ansible' : 'never set for this host'}</span>
      </div>
    )
  }
  const stack = [...info.stack].reverse()
  // A value that's a template shows what it comes to, then the template.
  const worked = isTemplate(info.winner.value) ? resolveTemplate(info.winner.value, ctx) : null
  return (
    <div className="border-b border-line py-2">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-baseline gap-2 text-left" aria-expanded={open}>
        {open ? <ChevronDown size={13} className="shrink-0 self-center" /> : <ChevronRight size={13} className="shrink-0 self-center" />}
        <code className="text-[13px] font-bold">{name}</code>
        <span className="min-w-0 flex-1 truncate font-mono text-[13px] font-bold text-ink">{worked?.state === 'ok' ? worked.value || '(empty)' : info.winner.value === undefined ? 'known when it runs' : fmt(info.winner.value)}</span>
        {stack.length > 1 && <span className="shrink-0 text-xs text-ink3">set in {stack.length} places</span>}
      </button>
      {worked?.state === 'ok' && <code className="mt-0.5 block break-all pl-5 text-xs text-ink3">{info.winner.value}</code>}
      <div className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-1 pl-5 text-xs text-ink2">
        <span>{info.winner.source?.label ?? LEVEL_LABEL[info.winner.level]}</span><SourceLink files={files} source={info.winner.source} name={name} onJump={onJump} madeUp={madeUp(info.winner)} showLabel={false} />
      </div>
      {open && (
        <ol className="mt-2 space-y-1 pl-5">
          {stack.map((s, i) => (
            <li key={i} className={`flex items-start gap-2 rounded-sm px-2 py-1.5 text-xs ${i === 0 ? 'bg-signal text-onsignal' : 'bg-panel2'}`}>
              <span title={`Precedence level ${s.level} of 22: ${LEVEL_LABEL[s.level]}`} aria-label={`Precedence level ${s.level} of 22: ${LEVEL_LABEL[s.level]}`} className={`grid h-5 w-5 shrink-0 place-items-center rounded-sm text-xs font-bold ${i === 0 ? 'bg-sign text-signink' : 'bg-line text-ink2'}`}>{s.level}</span>
              <span className="min-w-0 flex-1">
                <span className="font-bold">{s.source?.label ?? LEVEL_LABEL[s.level]}</span>
                <span className={`block truncate font-mono ${i === 0 ? 'text-onsignal/90' : 'text-ink2'}`}>{fmt(s.value)}</span>
                <SourceLink files={files} source={s.source} name={name} onJump={onJump} madeUp={madeUp(s)} onSignal={i === 0} showLabel={false} />
              </span>
              {i === 0 && <span className="shrink-0 font-bold">wins</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export default function TaskPanel({
  model, selectedKey, onSelect, onJump, onAddFile, onToggleGroup, collapsed,
  statusByKey, logHosts, projectModel, activePlaybook, host, hosts = [], hostGroup = null, onHostChange, inventoryData, invPath, facts, extraVarsLayers, mocks,
}) {
  const entry = selectedKey ? model?.index.get(selectedKey) : null
  const item = entry?.item ?? null

  const canResolve = Boolean(host && projectModel && activePlaybook)
  const opts = useMemo(() => ({
    projectModel, inventoryData, inventoryPath: invPath || '(synthetic)', activePlaybook, facts, extraVarsLayers, runtimeMocks: mocks,
  }), [projectModel, inventoryData, invPath, activePlaybook, facts, extraVarsLayers, mocks])
  const full = useMemo(() => (canResolve ? resolveHostVars(host, opts) : null), [canResolve, host, opts])
  const stageRes = useMemo(() => {
    if (!canResolve || item?.stage == null) return full
    return resolveHostVars(host, { ...opts, stopAtStage: item.stage })
  }, [canResolve, host, opts, item?.stage, full])

  if (!model) return <Empty>Tasks are explained here once the playbook parses.</Empty>

  if (!item) {
    return (
      <div className="h-full overflow-y-auto p-4">
        {full && full.plays.length === 0 && <HostMismatch host={host} />}
        {model.plays.filter((p) => p.kind === 'play').map((p) => {
          const { stats, summary } = generatePlaySummary(p.play, p)
          return (
            <button key={p.key} onClick={() => onSelect(p.firstTask ?? p.key)} className="mb-3 block w-full rounded-sm border border-line bg-panel p-3 text-left hover:border-ink">
              <div className="flex items-center gap-2">
                <Pictogram icon={Layers3} size={24} />
                <span className="font-bold">{p.label}</span>
              </div>
              {summary && <p className="mt-2 text-sm">{summary}</p>}
              <p className="mt-1 text-xs text-ink2">{stats}</p>
            </button>
          )
        })}
        <p className="text-sm text-ink2">Pick a task in the list or graph to see what it does and where its values come from. <span className="whitespace-nowrap">Arrow keys move through the run.</span></p>
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="border-b border-line p-4">
        {/* Where it runs, its file:line and its number are in the location band above: not said twice. */}
        <Header item={item} />
        <Outcome item={item} statusByKey={statusByKey} logHosts={logHosts} host={host} />
      </div>
      <div className="p-4">
        <Body
          item={item}
          model={model}
          stageRes={stageRes}
          full={full}
          onSelect={onSelect}
          onJump={onJump}
          onAddFile={onAddFile}
          onToggleGroup={onToggleGroup}
          collapsed={collapsed}
          host={host}
          hosts={hosts}
          hostGroup={hostGroup}
          onHostChange={onHostChange}
          files={projectModel?.files}
          madeUp={(w) => isMadeUpSource(w, inventoryData, invPath)}
        />
      </div>
    </div>
  )
}

function Header({ item }) {
  const icon = item.kind === 'play' ? Layers3 : item.kind === 'group' ? GROUP_ICONS[item.groupKind] : item.kind === 'handler' ? Bell : item.kind === 'missing' ? FileQuestion : moduleIcon(item.module)
  const kind = item.kind === 'group' ? item.groupKind : item.kind === 'task' ? item.module : item.broken ? 'file with a YAML error' : item.kind
  return (
    <div className="flex items-start gap-3">
      <Pictogram icon={icon} size={36} tone={item.broken ? 'failed' : item.kind === 'missing' ? 'changed' : 'sign'} />
      <div className="min-w-0 pr-8">
        <h2 className="text-lg font-bold leading-snug break-words">{item.label}</h2>
        {kind && <div className="text-xs text-ink2">{kind}</div>}
      </div>
    </div>
  )
}

function Outcome({ item, statusByKey, logHosts, host }) {
  if (item.kind === 'section' || item.kind === 'play') return null
  if (!statusByKey) {
    const st = predictedStatus(item)
    if (item.kind === 'group') return null
    return (
      <div className="mt-3 flex items-center gap-2 text-sm">
        <StatusChip status={st} />
        <span className="text-ink2">
          {item.broken ? 'Ansible stops when it reads this file' : item.offHost && item.kind !== 'missing' ? <>this play doesn&apos;t run on <span className="font-mono">{host}</span></> : item.skipped && !(item.cond && !item.cond.value) ? 'something around it is skipped' : item.cond ? (item.skipped ? <>its condition is false on <span className="font-mono">{host}</span></> : item.cond.unknown ? 'its condition is only known when it runs' : <>its condition is true on <span className="font-mono">{host}</span></>) : item.kind === 'handler' ? (item.notifiedBy?.length ? 'runs at the end of the play if a notifying task changes something' : 'no task notifies it') : host ? <>on <span className="font-mono">{host}</span>, expected from reading the YAML</> : 'expected from reading the YAML'}
        </span>
      </div>
    )
  }
  const results = statusByKey[item.key]
  const items = results?.__items
  return (
    <div className="mt-3">
      <div className="mb-1 text-xs font-bold text-ink2">From the run log</div>
      <div className="flex flex-wrap gap-1.5">
        {logHosts.map((h) => (
          <span key={h} className="inline-flex items-center gap-1.5 rounded-sm border border-line px-1.5 py-1 text-xs">
            <span className="max-w-[120px] truncate">{h}</span>
            <StatusChip status={results?.[h] ?? 'notrun'} title={STATUS_LABEL[results?.[h]]} />
          </span>
        ))}
      </div>
      {logHosts.filter((h) => results?.__detail?.[h] && (isFailure(results[h]) || results[h] === 'ignored')).map((h) => {
        const d = results.__detail[h]
        return (
          <div key={h} className="mt-2 rounded-sm border border-failed px-2.5 py-2 text-xs">
            <div className="font-bold text-ink"><span className="font-mono">{h}</span>{d.rc !== undefined ? `, return code ${d.rc}` : ''}</div>
            {d.msg && <p className="mt-0.5 whitespace-pre-wrap break-words text-ink">{d.msg}</p>}
            {d.stderr && <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-ink2">{d.stderr}</pre>}
          </div>
        )
      })}
      {items && Object.keys(items).length > 0 && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-ink2">Loop items</summary>
          {Object.entries(items).map(([h, list]) => (
            <div key={h} className="mt-1"><b>{h}</b>: {list.map((x) => `${x.item} (${x.status})`).join(', ')}</div>
          ))}
        </details>
      )}
    </div>
  )
}

function Body({ item, model, stageRes, full, onSelect, onJump, onAddFile, onToggleGroup, collapsed, host, hosts, hostGroup, onHostChange, files, madeUp }) {
  if (item.kind === 'play') {
    const { stats, summary } = generatePlaySummary(item.play, item)
    return (
      <>
        {summary && <p className="text-sm leading-relaxed">{summary}</p>}
        <p className="mt-1 text-sm text-ink2">{stats}</p>
        {full && !full.plays.includes(item.label) && <p className="mt-3 text-sm text-changed">This play doesn&apos;t target {host}.</p>}
      </>
    )
  }

  if (item.kind === 'group') {
    const n = countTasks(item)
    const isCollapsed = collapsed?.has(item.key)
    const what = {
      role: `A role. Its ${n} task${n === 1 ? '' : 's'} run here, after any roles listed in its meta/main.yml dependencies.`,
      include: `Tasks from ${item.path}, ${item.includeKey === 'include_tasks' ? 'loaded while the play runs (include_tasks)' : 'inlined before the play starts (import_tasks)'}.${item.templatedFrom ? ` The file name is ${item.templatedFrom}, which gives this file with your facts; other hosts may load a different one.` : ''}`,
      block: 'A block groups tasks so they share a condition, variables and error handling. If a task in it fails, rescue runs; always runs either way.',
    }[item.groupKind]
    return (
      <>
        <p className="text-sm leading-relaxed">{what}</p>
        {item.cond && <Condition item={item} host={host} />}
        <div className="mt-4 flex gap-2">
          <Button size="sm" onClick={() => onToggleGroup(item.key)}>{isCollapsed ? 'Show its tasks' : 'Hide its tasks'}</Button>
          {item.path && <Button size="sm" variant="quiet" onClick={() => onJump(item.path, 1)}>Open {item.path.split('/').pop()}</Button>}
        </div>
      </>
    )
  }

  if (item.kind === 'missing') return <Missing item={item} onAddFile={onAddFile} onJump={onJump} files={files} />

  return <TaskBody item={item} model={model} stageRes={stageRes} full={full} onSelect={onSelect} onJump={onJump} files={files} madeUp={madeUp} host={host} hosts={hosts} hostGroup={hostGroup} onHostChange={onHostChange} />
}

function Condition({ item, host }) {
  const { value, unknown, needs, label } = item.cond
  return (
    <>
      <Heading>Runs only if</Heading>
      <div className={`rounded-sm border-2 px-2.5 py-2 ${unknown ? 'border-line2' : value ? 'border-ink' : 'border-dashed border-line2'}`}>
        <code className="text-[13px] break-all">{label}</code>
        <div className="mt-1 text-xs font-bold text-ink2">
          {/* On a host the play doesn't target the condition never comes up. */}
          {item.offHost
            ? <>Not checked on <code>{host}</code>: this play doesn&apos;t run there</>
            : unknown
            ? needs ? <>Depends on <code>{needs}</code>, {provided(needs) ? 'which Ansible sets when it runs' : 'which isn’t known until it runs'}. Give it a value in Inputs to see.</> : 'Can’t be worked out before it runs'
            : <>{value ? 'True' : 'False'} on <code>{host}</code>{value ? '' : ', so it is skipped there'}</>}
        </div>
      </div>
    </>
  )
}

function TaskBody({ item, model, stageRes, full, onSelect, onJump, files, madeUp, host, hosts, hostGroup, onHostChange }) {
  const [showYaml, setShowYaml] = useState(false)
  const task = item.task
  const { text, warning, docUrl, generic, moduleKey, collection } = useMemo(() => generateExplanation(task), [task])
  const names = useMemo(() => [...referencedVars(task)].sort(), [task])
  const stageCtx = useMemo(() => (stageRes ? contextOf(stageRes) : null), [stageRes])
  const fullCtx = useMemo(() => (full ? contextOf(full) : null), [full])
  const loopVar = item.loop ? task.loop_control?.loop_var || 'item' : null
  const loopItems = useMemo(() => {
    if (!item.loop) return null
    if (Array.isArray(item.loop.value)) return item.loop.value
    const n = typeof item.loop.value === 'string' ? item.loop.value.match(BARE_RE)?.[1] : null
    const v = n ? (stageCtx ?? fullCtx)?.[n] : null
    return Array.isArray(v) ? v : null
  }, [item.loop, stageCtx, fullCtx])
  const loopPreview = loopItems ? `${loopItems.slice(0, 3).map(fmt).join(', ')}${loopItems.length > 3 ? ', …' : ''}` : 'each item'
  const yamlText = useMemo(() => { try { return jsyaml.dump([task], { lineWidth: -1, noRefs: true }).trim() } catch { return '' } }, [task])

  return (
    <>
      <p className="text-base leading-relaxed">{annotate(text, stageCtx, fullCtx, loopVar, loopPreview)}</p>
      {docUrl && (
        <a href={docUrl} target="_blank" rel="noopener noreferrer" className="mt-1 flex w-fit items-center gap-1 text-xs text-ink2 underline underline-offset-2 hover:text-ink">
          {item.module} module docs <ExternalLink size={11} />
        </a>
      )}
      {generic && moduleKey && <ModuleOrigin task={task} moduleKey={moduleKey} collection={collection} files={files} onJump={onJump} />}

      {warning && (
        // Advice, not a problem: orange is for things in Checks.
        <div className="mt-3 flex items-start gap-2 rounded-sm border border-line bg-panel2 p-2.5 text-sm text-ink2">
          <Info size={16} className="mt-0.5 shrink-0 text-ink3" />
          <p>{warning}</p>
        </div>
      )}

      {item.cond && <Condition item={item} host={host} />}

      {item.loop && (
        <>
          <Heading>Repeats for each item ({item.loop.key})</Heading>
          {loopItems ? (
            <div className="flex flex-wrap gap-1">
              {loopItems.slice(0, 24).map((v, i) => <code key={i} className="max-w-[200px] truncate rounded-sm border border-line bg-panel2 px-1.5 py-0.5 text-xs" title={fmt(v)}>{fmt(v)}</code>)}
              {loopItems.length > 24 && <span className="text-xs text-ink3">+{loopItems.length - 24} more</span>}
            </div>
          ) : (
            <p className="text-sm text-ink2">
              <RefreshCw size={13} className="mr-1.5 inline align-[-2px]" />
              Over <code className="break-all rounded-sm bg-panel2 px-1 font-mono text-xs text-ink">{typeof item.loop.value === 'string' ? item.loop.value : item.loop.key}</code>, known only at runtime.
            </p>
          )}
        </>
      )}

      {item.kind === 'task' && item.notify?.length > 0 && (
        <>
          <Heading>Notifies, if it changes something</Heading>
          <ul className="space-y-1">
            {(item.notifyTargets ?? []).map((k) => {
              const h = model.index.get(k)?.item
              return h && (
                <li key={k}>
                  <button onClick={() => onSelect(k)} className="flex items-center gap-2 text-sm font-bold text-signalink hover:underline">
                    <CornerDownRight size={14} /> {h.label}{h.role ? <span className="font-normal text-ink3">role {h.role}</span> : null}
                  </button>
                </li>
              )
            })}
            {(item.notifyMissing ?? []).map((n) => (
              <li key={n} className="flex items-center gap-2 text-sm text-failed"><AlertTriangle size={14} /> {n}: no handler has this name or listens for it</li>
            ))}
          </ul>
        </>
      )}

      {item.kind === 'handler' && (
        <>
          <Heading>Notified by</Heading>
          {item.notifiedBy?.length ? (
            <ul className="space-y-1">
              {item.notifiedBy.map((k) => {
                const t = model.index.get(k)?.item
                return t && (
                  <li key={k}><button onClick={() => onSelect(k)} className="text-sm font-bold text-signalink hover:underline">{t.n}. {t.label}</button></li>
                )
              })}
            </ul>
          ) : <p className="text-sm text-ink2">Nothing in this play notifies it, so it never runs.</p>}
        </>
      )}

      {task.register && (
        <p className="mt-4 text-sm">Saves its result as <code className="font-bold">{task.register}</code>.</p>
      )}

      {names.length > 0 && stageRes && (
        <>
          <div className="mb-1.5 mt-5 flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-bold text-ink2">Where its values come from on</h4>
            {hosts.length > 1 ? <Select icon={Server} value={host} onChange={onHostChange} options={hosts} getGroup={hostGroup} ariaLabel="Host" /> : <code className="text-xs font-bold text-ink">{host}</code>}
          </div>
          <div>
            {names.map((n) => <VarTrace key={n} name={n} info={stageRes.vars[n]} laterInfo={full?.vars[n]} onJump={onJump} files={files} madeUp={madeUp} ctx={stageCtx ?? {}} />)}
          </div>
        </>
      )}

      <button onClick={() => setShowYaml((v) => !v)} className="mt-5 inline-flex items-center gap-1 text-xs font-bold text-ink2 hover:text-ink" aria-expanded={showYaml}>
        {showYaml ? <ChevronDown size={13} /> : <ChevronRight size={13} />} <Code2 size={13} /> YAML
      </button>
      {showYaml && <pre className="mt-2 overflow-x-auto rounded-sm border border-line bg-panel2 p-2.5 text-xs leading-relaxed">{yamlText}</pre>}
    </>
  )
}

function Missing({ item, onAddFile, onJump, files }) {
  if (item.broken) {
    const { path, line, message } = item.broken
    const { hint, url } = explainYaml(message, String(files?.[path] ?? '').split('\n')[line - 1])
    return (
      <>
        <p className="text-sm leading-relaxed"><code className="font-mono">{path}</code> is in the project, but its YAML doesn&apos;t parse, so its tasks can&apos;t be shown.</p>
        {hint && <p className="mt-2 text-sm leading-relaxed">{hint}</p>}
        <p className="mt-2 text-xs text-ink2">Line {line}. The parser says: {message}.</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button size="sm" icon={MapPin} onClick={() => onJump(path, line)}>Show line {line}</Button>
          {url && <a href={url} target="_blank" rel="noreferrer" className="text-xs text-signalink underline underline-offset-2">More about this error</a>}
        </div>
      </>
    )
  }
  const req = item.missingKind === 'role' && item.roleName && files ? requirementForRole(findRequirements(files), item.roleName) : null
  if (req && !item.dynamic && !item.cycle) {
    return (
      <>
        <p className="text-sm leading-relaxed">
          This role is installed by ansible-galaxy: <code className="font-mono">{req.src ?? req.name}</code>{req.version ? <> version <code className="font-mono">{req.version}</code></> : null}, listed in <code className="font-mono">{req.file}</code>. It isn&apos;t in the project, so its tasks, defaults and handlers can&apos;t be shown.
        </p>
        <p className="mt-2 text-xs text-ink2">Install it, then add the role&apos;s folder here to see inside it:</p>
        <pre className="mt-1 overflow-x-auto rounded-sm border border-line bg-panel2 px-2.5 py-1.5 font-mono text-xs">ansible-galaxy install -r {req.file} -p roles/</pre>
      </>
    )
  }
  let body = "It's referenced but isn't in the project."
  if (item.cycle) body = 'This file includes itself further up the chain, so it is drawn only once.'
  else if (item.depthLimited) body = 'The include chain is very deep, so drawing stopped here. The file is in the project.'
  else if (item.dynamic) body = 'The name is a Jinja2 expression, so it depends on facts or variables. Add each file it could resolve to.'
  else if (item.missingKind === 'role') body = `Ansible would look for this role's tasks at ${item.suggestedPath ?? 'roles/<name>/tasks/main.yml'}. Drop the role's folder in, or create the file.`
  else if (item.missingKind === 'import_playbook') body = 'The imported playbook isn\'t in the project.'
  return (
    <>
      <p className="text-sm leading-relaxed">{body}</p>
      {item.suggestedPath && onAddFile && (
        <Button className="mt-3" size="sm" icon={FilePlus} onClick={() => onAddFile(item.suggestedPath)}>Create {item.suggestedPath}</Button>
      )}
    </>
  )
}

function HostMismatch({ host }) {
  return (
    <div className="mb-3 flex items-start gap-2 rounded-sm border-2 border-changed bg-panel p-2.5 text-sm">
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-changed" />
      <p>No play targets <b>{host}</b>, so Ansible would never run against it. Values below use the play and role variables anyway; pick another host in Variables to see a real result.</p>
    </div>
  )
}

function Empty({ children }) {
  return <div className="p-6 text-sm text-ink2">{children}</div>
}

// Where a module's code lives in this repo, if it is here at all.
function findModuleFile(files, moduleKey, collection) {
  if (!files) return null
  const short = moduleKey.split('.').pop()
  const paths = Object.keys(files)
  const re = collection
    ? new RegExp(`(^|/)ansible_collections/${collection.replace('.', '/')}/plugins/(modules|action)/${short}\\.(py|ps1)$`)
    : new RegExp(`(^|/)(library|plugins/modules|roles/[^/]+/library)/${short}\\.(py|ps1|sh)$`)
  return paths.find((p) => re.test(p)) ?? null
}

/** For modules the app has no description of: where it comes from and what it is given. */
function ModuleOrigin({ task, moduleKey, collection, files, onJump }) {
  const file = findModuleFile(files, moduleKey, collection)
  const origin = moduleOrigin(moduleKey)
  const raw = task.action && typeof task.action === 'object' ? task.action : task[moduleKey] ?? task.args
  const args = raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.entries(raw).filter(([k]) => k !== 'module') : []
  let note
  if (file) note = <>Its code is in this repo: <JumpLink file={file} line={1} onJump={onJump} /></>
  else if (collection && origin?.docUrl) note = <>From the {collection} collection, installed with ansible-galaxy. Ansible101 doesn&apos;t describe this module in detail, so check its docs for what each argument does.</>
  else if (collection) note = <>From the {collection} collection, which isn&apos;t in these files. It is probably installed from Galaxy or a private hub (see requirements.yml).</>
  else note = <>Not a module Ansible101 knows, and its code isn&apos;t in these files. It may be in a library/ folder you didn&apos;t open, or come from a collection listed under the play&apos;s collections: keyword.</>

  return (
    <>
      <p className="mt-3 text-sm text-ink2">{note}</p>
      {args.length > 0 && (
        <>
          <Heading>Arguments</Heading>
          <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
            {args.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="font-mono font-bold">{k}</dt>
                <dd className="min-w-0 break-all font-mono text-ink2">{fmt(v)}</dd>
              </React.Fragment>
            ))}
          </dl>
        </>
      )}
    </>
  )
}