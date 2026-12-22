/* eslint-disable react/prop-types */
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { ChevronDown, ChevronRight, RefreshCw, Bell, Layers3, Search, X, CircleX, TriangleAlert } from 'lucide-react'
import HostPicker, { NextFailed } from './HostPicker'
import { StatusChip, moduleIcon, GROUP_ICONS, predictedStatus, PathLine, EMPTY_TITLE } from './ui'
import { flattenModel, forEachTask } from '../lib/runModel'
import { ALL_HOSTS, isFailure, statusAt } from '../lib/runLog'

const ROW = 36
/** How much of an element the sheet at the bottom of the screen (height px) covers. */
export const hiddenBelow = (el, height) => (height ? Math.max(0, el.getBoundingClientRect().bottom - (globalThis.innerHeight - height)) : 0)
const OVERSCAN = 12

const shortPath = (p) => (p ? p.split('/').slice(-2).join('/') : '')
const groupWhere = (g) => (g.groupKind === 'role' ? g.path.replace(/\/tasks\/[^/]+$/, '') : shortPath(g.path))

function statusFor(item, statusByKey, host) {
  if (!statusByKey) return predictedStatus(item)
  return observedStatus(item, statusByKey, host)
}

// In the table, only exceptions get a chip when there's no run log; "will run" everywhere is noise.
function rowStatus(item, statusByKey, host) {
  const s = statusFor(item, statusByKey, host)
  // A play that isn't for this host says so once, on its own row.
  return !statusByKey && (s === 'willrun' || s === 'elsewhere') ? null : s
}

function observedStatus(item, statusByKey, host) {
  if (item.kind === 'group' || item.kind === 'section' || item.kind === 'play') return null
  const s = statusAt(statusByKey, item.key, host)
  return s ?? (item.kind === 'missing' ? (item.broken ? 'broken' : 'missing') : 'notrun')
}

const STRIP_COLOR = {
  ok: 'rgb(var(--ok))', changed: 'rgb(var(--changed))', failed: 'rgb(var(--failed))', unreachable: 'rgb(var(--failed))',
  ignored: 'rgb(var(--failed) / .5)', skipped: 'rgb(var(--line))', notrun: 'rgb(var(--line))', willskip: 'rgb(var(--line))',
  willrun: 'rgb(var(--ink-3))', elsewhere: 'rgb(var(--line))', depends: 'rgb(var(--ink-3))', missing: 'rgb(var(--changed))', broken: 'rgb(var(--failed))', rescued: 'rgb(var(--changed))',
}

/**
 * Run order as a table. Thousands of rows stay smooth because only the
 * visible window is rendered.
 */
export default function RunList({
  model, collapsed, onToggleGroup, onExpandAll, onCollapseAll, selectedKey, onSelect,
  statusByKey = null, hosts = [], host = null, onHostChange, warningsByKey = null, forceBare = false,
  plan = null, failed = 0, onNextFailed, coveredBelow = 0,
}) {
  const scrollRef = useRef(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(600)
  const [query, setQuery] = useState('')
  const [outlinePref, setOutlinePref] = useState(() => { try { return localStorage.getItem('ansible101:outline') !== 'off' } catch { return true } })
  const [width, setWidth] = useState(900)
  const narrow = width < 640
  const showOutline = outlinePref && !narrow && model.plays.length > 0 && model.taskCount > 20
  const toggleOutline = () => setOutlinePref((v) => { try { localStorage.setItem('ansible101:outline', v ? 'off' : 'on') } catch { /* blocked */ } return !v })

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return undefined
    const ro = new ResizeObserver(() => { setHeight(el.clientHeight); setWidth(el.parentElement?.parentElement?.clientWidth ?? 900) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const rows = useMemo(() => {
    if (!query.trim()) return flattenModel(model, collapsed)
    const q = query.trim().toLowerCase()
    const out = []
    for (const p of model.plays) {
      if (!p.children) continue
      forEachTask(p.children, (t, isGroup) => {
        if (isGroup) return
        const hay = `${t.label} ${t.module ?? ''} ${t.sourceFile ?? ''}`.toLowerCase()
        if (hay.includes(q)) out.push({ item: t, depth: 0 })
      })
    }
    return out
  }, [model, collapsed, query])

  const allTasks = useMemo(() => {
    const out = []
    for (const p of model.plays) if (p.children) forEachTask(p.children, (t, g) => { if (!g) out.push(t) })
    return out
  }, [model])

  // A column per host only where they all fit; otherwise one column, for every host at once or the one picked.
  const showHosts = statusByKey && hosts.length > 1 && hosts.length <= 4 && !forceBare && width - (showOutline ? 240 : 0) >= 500 + hosts.length * 104 ? hosts : null
  // With the outline open the table is narrow: drop the module column (the icon shows it).
  const compact = showOutline
  // Phone width: just the task and its state. The task details show module and file:line.
  const bare = (narrow || forceBare) && !showHosts
  // The task name is capped so its module and file:line stay beside it on wide screens; the source column takes what's left.
  const cols = bare ? '28px minmax(0,1fr) 76px' : `36px minmax(140px,0.9fr) ${compact ? '' : 'minmax(60px,110px) '}${compact ? 'minmax(120px,1fr)' : 'minmax(200px,1fr)'} ${showHosts ? showHosts.map(() => '92px').join(' ') : '72px'}`

  // Keep the selected row in view.
  useEffect(() => {
    const idx = rows.findIndex((r) => r.item.key === selectedKey)
    const el = scrollRef.current
    if (idx === -1 || !el) return
    const top = idx * ROW
    // On a phone the task sheet covers the bottom of the list: only what shows above it counts.
    const seen = Math.max(ROW * 3, el.clientHeight - hiddenBelow(el, coveredBelow))
    const far = top < el.scrollTop - ROW * 4 || top > el.scrollTop + seen + ROW * 4
    // A jump lands in the middle with context above; stepping keeps a small margin.
    if (far) el.scrollTop = Math.max(0, top - seen / 3)
    else if (top < el.scrollTop + ROW) el.scrollTop = Math.max(0, top - ROW * 2)
    else if (top > el.scrollTop + seen - ROW * 2) el.scrollTop = top - seen + ROW * 3
    // On a phone the page scrolls, not the list: bring the row above the sheet there too.
    if (!coveredBelow) return
    const row = el.querySelector('[role="row"][aria-selected="true"]')
    if (!row) return
    row.style.scrollMargin = `12px 0 ${coveredBelow + 12}px`
    row.scrollIntoView({ block: 'nearest' })
  }, [selectedKey, rows, coveredBelow])

  const onKeyDown = useCallback((e) => {
    const idx = rows.findIndex((r) => r.item.key === selectedKey)
    const cur = rows[idx]?.item
    const go = (d) => {
      let i = idx
      do { i += d } while (rows[i] && rows[i].item.kind === 'section')
      if (rows[i]) { e.preventDefault(); onSelect(rows[i].item.key) }
    }
    if (e.key === 'ArrowDown' || e.key === 'j') go(1)
    else if (e.key === 'ArrowUp' || e.key === 'k') go(-1)
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Enter') && cur?.kind === 'group') {
      const isCollapsed = collapsed.has(cur.key)
      if ((e.key === 'ArrowRight' && isCollapsed) || (e.key === 'ArrowLeft' && !isCollapsed) || e.key === 'Enter') { e.preventDefault(); onToggleGroup(cur.key) }
    }
  }, [rows, selectedKey, onSelect, onToggleGroup, collapsed])

  const start = Math.max(0, Math.floor(scrollTop / ROW) - OVERSCAN)
  const end = Math.min(rows.length, Math.ceil((scrollTop + height) / ROW) + OVERSCAN)

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <label className="flex h-10 min-w-[180px] md:h-8 flex-1 items-center gap-2 rounded-sm border-2 border-line2 bg-panel px-2 focus-within:border-signal">
          <Search size={14} className="text-ink3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); if (query) setQuery(''); else e.currentTarget.blur(); return }
              // Down or Enter goes from what you typed to the first match.
              const first = rows.find((r) => r.item.kind !== 'section' && r.item.kind !== 'play')
              if ((e.key === 'ArrowDown' || e.key === 'Enter') && first) { e.preventDefault(); onSelect(first.item.key); scrollRef.current?.focus() }
            }}
            placeholder={`Find among ${model.taskCount} task${model.taskCount === 1 ? '' : 's'}`}
            aria-label="Find a task by name, module or file"
            data-find
            className="w-full bg-transparent text-sm outline-none placeholder:text-ink3"
          />
          {query ? <button onClick={() => setQuery('')} aria-label="Clear search" className="text-ink3 hover:text-ink"><X size={14} /></button> : <kbd className="hidden rounded-sm border border-line px-1 font-mono text-xs text-ink3 sm:inline" title="Press / to find">/</kbd>}
        </label>
        <NextFailed count={failed} onClick={onNextFailed} />
        {/* What will run or skip depends on the host, so it's named and picked here. */}
        {!showHosts && <HostPicker plan={plan} log={statusByKey ? { hosts, host, onChange: onHostChange } : null} />}
        <div className="flex items-center gap-1 text-xs">
          {model.taskCount > 20 && !narrow && (
            <button onClick={toggleOutline} aria-pressed={outlinePref} className={`rounded-sm px-2 py-1 font-bold ${outlinePref ? 'bg-sign text-signink' : 'text-ink2 hover:bg-panel2 hover:text-ink'}`}>Outline</button>
          )}
          <button onClick={onExpandAll} className="min-h-10 rounded-sm px-2 py-1 md:min-h-0 font-bold text-ink2 hover:bg-panel2 hover:text-ink">Expand all</button>
          <button onClick={onCollapseAll} className="min-h-10 rounded-sm px-2 py-1 md:min-h-0 font-bold text-ink2 hover:bg-panel2 hover:text-ink">Collapse all</button>
        </div>
      </div>


      <div className="flex min-h-0 flex-1">
        {showOutline && <Outline model={model} selectedKey={selectedKey} onSelect={onSelect} statusByKey={statusByKey} host={host} />}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="grid shrink-0 items-center gap-3 border-b border-line bg-panel2 px-3 text-xs font-bold text-ink2" style={{ gridTemplateColumns: cols, height: 30 }}>
          <span className="text-right">#</span>
          <span>Task</span>
          {!compact && !bare && <span>Module</span>}
          {!bare && <span>Source</span>}
          {showHosts ? showHosts.map((h) => <span key={h} className="truncate" title={h}>{h}</span>) : <span className="truncate">{!statusByKey ? 'Notes' : host === ALL_HOSTS ? 'Result' : host}</span>}
        </div>        {!query && <ContextBar rows={rows} index={Math.floor(scrollTop / ROW)} onSelect={onSelect} />}
        <div
          ref={scrollRef}
          className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden outline-none"
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          tabIndex={0}
          onKeyDown={onKeyDown}
          role="grid"
          aria-label="Run order"
          aria-rowcount={rows.length}
        >
          {rows.length === 0 && (
            <p className="p-6 text-sm text-ink2">{query ? `No task matches "${query}".` : 'No tasks yet.'}</p>
          )}
          <div style={{ height: rows.length * ROW, position: 'relative', marginBottom: coveredBelow || undefined }}>
            {rows.slice(start, end).map((r, i) => (
              <Row
                key={r.item.key}
                row={r}
                top={(start + i) * ROW}
                cols={cols}
                selected={r.item.key === selectedKey}
                warning={warningsByKey?.get(r.item.key) ?? null}
                collapsed={collapsed.has(r.item.key)}
                onSelect={onSelect}
                onToggle={onToggleGroup}
                statusByKey={statusByKey}
                hosts={showHosts}
                host={host}
                flat={Boolean(query)}
                bare={bare}
                compact={compact}
              />
            ))}
          </div>
        </div>
        </div>
        {allTasks.length > 12 && (
          <OverviewStrip tasks={allTasks} statusByKey={statusByKey} host={host} selectedKey={selectedKey} onSelect={onSelect} />
        )}
      </div>
    </div>
  )
}

function Row({ row, top, cols, selected, collapsed, onSelect, onToggle, statusByKey, hosts, host, flat, compact, warning, bare = false }) {
  const { item, depth } = row
  const style = { position: 'absolute', top, left: 0, right: 0, height: ROW, gridTemplateColumns: cols }

  if (item.kind === 'play') {
    return (
      <div role="row" style={style} onClick={() => onSelect(item.key)}
        className={`grid cursor-pointer items-center gap-3 px-3 ${selected ? 'bg-signal text-onsignal' : 'bg-sign text-signink'}`}>
        <Layers3 size={15} className="justify-self-end" />
        <span className="col-[2/-1] truncate text-sm font-bold">{item.label}<span className={`ml-2 font-normal ${selected ? 'text-onsignal/80' : 'text-signink2'}`}>hosts: {Array.isArray(item.hosts) ? item.hosts.join(', ') : String(item.hosts ?? 'all')}{item.from ? ` · from ${item.from}` : ''}{item.offHost && !statusByKey ? ` · doesn’t run on ${item.offHost}` : ''}</span></span>
      </div>
    )
  }
  if (item.kind === 'section') {
    return (
      <div role="row" style={style} className="grid items-end gap-3 px-3 pb-1.5">
        <span />
        <span className="text-xs font-bold text-ink2" style={{ paddingLeft: depth * 16 }}>{item.label}</span>
      </div>
    )
  }

  const isGroup = item.kind === 'group'
  const Icon = isGroup ? GROUP_ICONS[item.groupKind] : item.kind === 'handler' ? Bell : item.kind === 'missing' ? GROUP_ICONS.missing : moduleIcon(item.module)
  const struck = !statusByKey && item.skipped && !item.offHost
  const muted = !statusByKey && (item.skipped || Boolean(item.offHost))
  const st = isGroup ? null : rowStatus(item, statusByKey, host)
  const base = selected ? 'bg-signal text-onsignal' : isGroup ? 'bg-panel2 hover:bg-signalsoft/60' : 'hover:bg-signalsoft/60'

  return (
    <div
      role="row"
      aria-selected={selected}
      style={style}
      onClick={() => onSelect(item.key)}
      onDoubleClick={() => isGroup && onToggle(item.key)}
      className={`grid cursor-pointer items-center gap-3 border-b border-line/70 px-3 ${base} ${muted && !selected ? 'text-ink3' : ''}`}
    >
      <span className={`text-right text-xs ${selected ? 'text-onsignal/80' : 'text-ink3'}`}>{item.n ?? ''}</span>
      <span className="flex min-w-0 items-center gap-2" style={{ paddingLeft: flat ? 0 : Math.max(0, depth - 1) * 12 }}>
        {isGroup && item.emptyNote ? <span className="w-6 shrink-0" /> : isGroup ? (
          <button
            onClick={(e) => { e.stopPropagation(); onToggle(item.key) }}
            aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${item.label ?? ''}`.trim()}
            aria-expanded={!collapsed}
            className={`grid h-6 w-6 shrink-0 place-items-center rounded-sm ${selected ? 'hover:bg-white/20' : 'hover:bg-line'}`}
          >
            {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
        ) : <span className="w-1 shrink-0" />}
        <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-sm ${selected ? 'bg-sign text-signink' : muted ? 'bg-line text-ink2' : 'bg-sign text-signink'}`}>
          <Icon size={12} strokeWidth={2.4} />
        </span>
        <span className={`min-w-0 truncate text-sm ${isGroup ? 'font-bold' : ''} ${struck && !selected ? 'line-through decoration-1' : ''}`} title={item.label}>{item.label}</span>
        {item.loop && <RefreshCw size={12} className="shrink-0 opacity-70" aria-label="loops" />}
        {warning && (() => {
          const W = warning.severity === 'error' ? CircleX : TriangleAlert
          const text = `${warning.severity === 'error' ? 'Will fail' : 'Check'}: ${warning.titles.join('; ')}`
          return <W size={14} strokeWidth={2.4} role="img" aria-label={text} className={`shrink-0 ${selected ? '' : warning.severity === 'error' ? 'text-failed' : 'text-changed'}`}><title>{text}</title></W>
        })()}
      </span>
      {!compact && !bare && <span title={isGroup ? undefined : item.module ?? undefined} className={`truncate font-mono text-xs ${selected ? 'text-onsignal/85' : 'text-ink2'}`}>{isGroup ? item.groupKind : item.module ?? ''}</span>}
      {!bare && <span className={`truncate font-mono text-xs ${selected ? 'text-onsignal/85' : 'text-ink3'}`} title={isGroup && item.path ? item.path : item.sourceFile ? `${item.sourceFile}${item.line ? `:${item.line}` : ''}` : ''}>
        {isGroup && item.path ? groupWhere(item) : item.sourceFile ? <PathLine path={item.sourceFile} line={item.line} /> : ''}
      </span>}
      {hosts
        ? hosts.map((h) => <span key={h}>{!isGroup && <StatusChip status={rowStatus(item, statusByKey, h)} />}</span>)
        : <span>{isGroup ? <GroupCount item={item} selected={selected} /> : st && <StatusChip status={st} title={item.cond?.unknown && !statusByKey ? `when: ${item.cond.label}` : undefined} />}</span>}
    </div>
  )
}

/** Every task in the repo as one thin bar, coloured by state. Click to jump. */
function OverviewStrip({ tasks, statusByKey, host, selectedKey, onSelect }) {
  const ref = useRef(null)
  const canvasRef = useRef(null)
  const [h, setH] = useState(400)

  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const ro = new ResizeObserver(() => setH(el.clientHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    c.width = 14 * dpr
    c.height = h * dpr
    const ctx = c.getContext('2d')
    const css = getComputedStyle(document.documentElement)
    const resolve = (v) => v.replace(/var\(--([\w-]+)\)/g, (_m, name) => css.getPropertyValue(`--${name}`).trim().split(' ').join(','))
      .replace(/rgb\(([\d,]+) \/ ([\d.]+)\)/, 'rgba($1,$2)')
    ctx.scale(dpr, dpr)
    const per = h / tasks.length
    tasks.forEach((t, i) => {
      const st = statusFor(t, statusByKey, host)
      ctx.fillStyle = t.key === selectedKey ? `rgb(${css.getPropertyValue('--signal').trim().split(' ').join(',')})` : resolve(STRIP_COLOR[st] ?? STRIP_COLOR.willrun)
      const y = i * per
      const bh = t.key === selectedKey ? Math.max(4, per) : Math.max(1, per - (per > 3 ? 1 : 0))
      ctx.fillRect(t.key === selectedKey ? 0 : 3, y, t.key === selectedKey ? 14 : 8, bh)
    })
  }, [tasks, statusByKey, host, selectedKey, h])

  const pick = (e) => {
    const rect = ref.current.getBoundingClientRect()
    const i = Math.min(tasks.length - 1, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * tasks.length)))
    onSelect(tasks[i].key, { reveal: true })
  }

  return (
    <div ref={ref} className="relative w-[18px] shrink-0 cursor-pointer border-l border-line bg-panel2 py-0" onClick={pick} title="Every task in run order. Click to jump." role="presentation">
      <canvas ref={canvasRef} style={{ width: 14, height: h, marginLeft: 2 }} />
    </div>
  )
}

function GroupCount({ item, selected }) {
  if (item.emptyNote) return <span className={`text-xs ${selected ? 'text-onsignal/85' : 'text-ink3'}`} title={EMPTY_TITLE[item.emptyNote]}>{item.emptyNote}</span>
  if (!item.count) return null
  return (
    <span className={`text-xs ${selected ? 'text-onsignal/85' : 'text-ink3'}`} title={item.skippedCount ? `${item.skippedCount} of them skipped with these values` : undefined}>
      {item.count} task{item.count === 1 ? '' : 's'}
    </span>
  )
}

const inPlay = (play, key) => Boolean(key) && (key === play.key || key.startsWith(`${play.key}.`))

/** Plays, and the roles and blocks of the current play, with task counts. */
function Outline({ model, selectedKey, onSelect, statusByKey, host }) {
  const failedIn = useMemo(() => {
    if (!statusByKey) return null
    const out = new Set()
    for (const p of model.plays) {
      if (!p.children) continue
      forEachTask(p.children, (t, g) => {
        if (g) return
        if (isFailure(statusAt(statusByKey, t.key, host))) out.add(p.key)
      })
    }
    return out
  }, [model, statusByKey, host])

  return (
    <nav aria-label="Outline" className="w-[228px] shrink-0 overflow-y-auto border-r border-line bg-panel2 py-1 text-sm">
      {model.plays.map((p, i) => {
        const current = inPlay(p, selectedKey)
        if (p.kind === 'missing') {
          return (
            <button key={p.key} onClick={() => onSelect(p.key)} className="flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-changed hover:bg-panel">
              <span className="w-4 shrink-0 text-right text-xs">{i + 1}</span>
              <span className="min-w-0 truncate">{p.broken ? 'YAML error' : 'missing'}: {p.label}</span>
            </button>
          )
        }
        const groups = []
        for (const s of p.children ?? []) for (const g of s.children ?? []) if (g.kind === 'group' || g.kind === 'missing') groups.push(g)
        return (
          <div key={p.key} className={current ? 'bg-panel' : ''}>
            <button
              onClick={() => onSelect(p.firstTask ?? p.key, { reveal: true })}
              aria-current={current ? 'true' : undefined}
              className={`flex w-full items-baseline gap-2 px-3 py-1.5 text-left hover:bg-panel ${current ? 'font-bold text-ink shadow-[inset_3px_0_0_rgb(var(--signal))]' : 'text-ink2'}`}
            >
              <span className="w-4 shrink-0 text-right text-xs text-ink3">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate" title={p.label}>{p.label}</span>
              {failedIn?.has(p.key) && <span className="shrink-0 text-xs font-bold text-failed">failed</span>}
              <span className="shrink-0 text-xs font-normal text-ink3">{p.count}</span>
            </button>
            {current && groups.length > 0 && (
              <ul className="pb-1.5">
                {groups.map((g) => {
                  const here = selectedKey === g.key || selectedKey?.startsWith(`${g.key}.`)
                  return (
                    <li key={g.key}>
                      <button
                        onClick={() => onSelect(g.firstTask ?? g.key, { reveal: true })}
                        className={`flex w-full items-baseline gap-2 py-1 pl-9 pr-3 text-left text-xs hover:bg-panel2 ${here ? 'font-bold text-signal' : g.kind === 'missing' ? 'text-changed' : 'text-ink2'}`}
                      >
                        <span className="min-w-0 flex-1 truncate" title={g.label}>{g.kind === 'missing' ? `${g.broken ? 'YAML error' : 'missing'}: ${g.label}` : g.label.replace(/^role /, '')}</span>
                        {g.count > 0 && <span className="shrink-0 text-ink3">{g.count}</span>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )
      })}
    </nav>
  )
}

/** Which play, section and role the top of the list is inside, so deep rows keep their context. */
function ContextBar({ rows, index, onSelect }) {
  const chain = useMemo(() => {
    const top = rows[Math.min(index, rows.length - 1)]
    if (!top || top.item.kind === 'play') return []
    const out = []
    let depth = top.depth
    for (let i = Math.min(index, rows.length - 1) - 1; i >= 0; i--) {
      const r = rows[i]
      if (r.item.kind === 'play') { out.unshift(r.item); break }
      if ((r.item.kind === 'group' || r.item.kind === 'section') && r.depth < depth) { out.unshift(r.item); depth = r.depth }
    }
    return out
  }, [rows, index])

  if (!chain.length) return null
  return (
    <div className="flex h-7 shrink-0 items-center gap-1 overflow-hidden border-b border-line bg-panel px-3 text-xs text-ink2">
      {chain.map((c, i) => (
        <React.Fragment key={c.key}>
          {i > 0 && <ChevronRight size={12} className="shrink-0 text-ink3" />}
          <button
            onClick={() => (c.kind === 'section' ? onSelect(c.children?.[0]?.key ?? c.key) : onSelect(c.key))}
            className={`min-w-0 truncate rounded-sm px-1 hover:bg-panel2 hover:text-ink ${i === 0 ? 'font-bold text-ink' : ''}`}
            title={c.label}
          >
            {c.label}
          </button>
        </React.Fragment>
      ))}
    </div>
  )
}
