/* eslint-disable react/prop-types */
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { ChevronDown, ChevronRight, RefreshCw, Bell, Layers3, Search, X } from 'lucide-react'
import { StatusChip, moduleIcon, GROUP_ICONS, predictedStatus } from './ui'
import { flattenModel, forEachTask } from '../lib/runModel'

const ROW = 36
const OVERSCAN = 12

const shortPath = (p) => (p ? p.split('/').slice(-2).join('/') : '')

function statusFor(item, statusByKey, host) {
  if (!statusByKey) return predictedStatus(item)
  if (item.kind === 'group' || item.kind === 'section' || item.kind === 'play') return null
  const s = statusByKey[item.key]?.[host]
  return s ?? (item.kind === 'missing' ? 'missing' : 'notrun')
}

const STRIP_COLOR = {
  ok: 'rgb(var(--ok))', changed: 'rgb(var(--changed))', failed: 'rgb(var(--failed))', unreachable: 'rgb(var(--failed))',
  ignored: 'rgb(var(--failed) / .5)', skipped: 'rgb(var(--line))', notrun: 'rgb(var(--line))', willskip: 'rgb(var(--line))',
  willrun: 'rgb(var(--ink-3))', missing: 'rgb(var(--changed))', rescued: 'rgb(var(--changed))',
}

/**
 * Run order as a table. Thousands of rows stay smooth because only the
 * visible window is rendered.
 */
export default function RunList({
  model, collapsed, onToggleGroup, onExpandAll, onCollapseAll, selectedKey, onSelect,
  statusByKey = null, hosts = [], host = null, onHostChange,
}) {
  const scrollRef = useRef(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(600)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return undefined
    const ro = new ResizeObserver(() => setHeight(el.clientHeight))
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

  const showHosts = statusByKey && hosts.length > 1 && hosts.length <= 4 ? hosts : null
  const cols = `44px minmax(150px,1fr) minmax(64px,110px) minmax(80px,170px) ${showHosts ? showHosts.map(() => '92px').join(' ') : '96px'}`

  // Keep the selected row in view.
  useEffect(() => {
    const idx = rows.findIndex((r) => r.item.key === selectedKey)
    const el = scrollRef.current
    if (idx === -1 || !el) return
    const top = idx * ROW
    if (top < el.scrollTop + ROW) el.scrollTop = Math.max(0, top - ROW * 2)
    else if (top > el.scrollTop + el.clientHeight - ROW * 2) el.scrollTop = top - el.clientHeight + ROW * 3
  }, [selectedKey, rows])

  const onKeyDown = useCallback((e) => {
    const idx = rows.findIndex((r) => r.item.key === selectedKey)
    const cur = rows[idx]?.item
    const go = (d) => {
      let i = idx
      do { i += d } while (rows[i] && rows[i].item.kind === 'section')
      if (rows[i]) { e.preventDefault(); onSelect(rows[i].item.key) }
    }
    if (e.key === 'ArrowDown') go(1)
    else if (e.key === 'ArrowUp') go(-1)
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
        <label className="flex h-8 min-w-[180px] flex-1 items-center gap-2 rounded-sm border-2 border-line2 bg-panel px-2 focus-within:border-signal">
          <Search size={14} className="text-ink3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Find among ${model.taskCount} tasks by name, module or file`}
            aria-label="Find a task"
            className="w-full bg-transparent text-sm outline-none placeholder:text-ink3"
          />
          {query && <button onClick={() => setQuery('')} aria-label="Clear search" className="text-ink3 hover:text-ink"><X size={14} /></button>}
        </label>
        {statusByKey && hosts.length > 4 && (
          <select value={host ?? ''} onChange={(e) => onHostChange?.(e.target.value)} aria-label="Host from run log" className="h-8 rounded-sm border-2 border-line2 bg-panel px-2 text-sm">
            {hosts.map((h) => <option key={h} value={h}>{h}</option>)}
          </select>
        )}
        <div className="flex items-center gap-1 text-xs">
          <button onClick={onExpandAll} className="rounded-sm px-2 py-1 font-bold text-ink2 hover:bg-panel2 hover:text-ink">Expand all</button>
          <button onClick={onCollapseAll} className="rounded-sm px-2 py-1 font-bold text-ink2 hover:bg-panel2 hover:text-ink">Collapse all</button>
        </div>
      </div>

      <div className="grid shrink-0 items-center gap-3 border-b border-line bg-panel2 px-3 text-xs font-bold text-ink2" style={{ gridTemplateColumns: cols, height: 30 }}>
        <span className="text-right">#</span>
        <span>Task</span>
        <span>Module</span>
        <span>Source</span>
        {showHosts ? showHosts.map((h) => <span key={h} className="truncate" title={h}>{h}</span>) : <span>{statusByKey ? host : 'Expected'}</span>}
      </div>

      <div className="flex min-h-0 flex-1">
        <div
          ref={scrollRef}
          className="relative min-h-0 flex-1 overflow-y-auto outline-none"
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
          <div style={{ height: rows.length * ROW, position: 'relative' }}>
            {rows.slice(start, end).map((r, i) => (
              <Row
                key={r.item.key}
                row={r}
                top={(start + i) * ROW}
                cols={cols}
                selected={r.item.key === selectedKey}
                collapsed={collapsed.has(r.item.key)}
                onSelect={onSelect}
                onToggle={onToggleGroup}
                statusByKey={statusByKey}
                hosts={showHosts}
                host={host}
                flat={Boolean(query)}
              />
            ))}
          </div>
        </div>
        {allTasks.length > 12 && (
          <OverviewStrip tasks={allTasks} statusByKey={statusByKey} host={host} selectedKey={selectedKey} onSelect={onSelect} />
        )}
      </div>
    </div>
  )
}

function Row({ row, top, cols, selected, collapsed, onSelect, onToggle, statusByKey, hosts, host, flat }) {
  const { item, depth } = row
  const style = { position: 'absolute', top, left: 0, right: 0, height: ROW, gridTemplateColumns: cols }

  if (item.kind === 'play') {
    return (
      <div role="row" style={style} onClick={() => onSelect(item.key)}
        className={`grid cursor-pointer items-center gap-3 px-3 ${selected ? 'bg-signal text-onsignal' : 'bg-sign text-signink'}`}>
        <Layers3 size={15} className="justify-self-end" />
        <span className="col-span-3 truncate text-sm font-bold">{item.label}<span className={`ml-2 font-normal ${selected ? 'text-onsignal/80' : 'text-signink2'}`}>hosts: {Array.isArray(item.hosts) ? item.hosts.join(', ') : String(item.hosts ?? 'all')}{item.from ? ` · from ${item.from}` : ''}</span></span>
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
  const muted = !statusByKey && item.skipped
  const st = isGroup ? null : statusFor(item, statusByKey, host)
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
      <span className="flex min-w-0 items-center gap-2" style={{ paddingLeft: flat ? 0 : depth * 16 }}>
        {isGroup ? (
          <button
            onClick={(e) => { e.stopPropagation(); onToggle(item.key) }}
            aria-label={collapsed ? 'Expand' : 'Collapse'}
            className={`grid h-5 w-5 shrink-0 place-items-center rounded-sm ${selected ? 'hover:bg-white/20' : 'hover:bg-line'}`}
          >
            {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
        ) : <span className="w-5 shrink-0" />}
        <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-sm ${selected ? 'bg-sign text-signink' : muted ? 'bg-line text-ink2' : 'bg-sign text-signink'}`}>
          <Icon size={12} strokeWidth={2.4} />
        </span>
        <span className={`min-w-[40%] truncate text-sm ${isGroup ? 'font-bold' : ''} ${muted && !selected ? 'line-through decoration-1' : ''}`} title={item.label}>{item.label}</span>
        {item.loop && <RefreshCw size={12} className="shrink-0 opacity-70" aria-label="loops" />}
        {item.cond && !isGroup && (
          <span className={`hidden min-w-0 shrink-[3] truncate text-xs 2xl:inline ${selected ? 'text-onsignal/80' : 'text-ink3'}`} title={`when: ${item.cond.label}`}>when {item.cond.label}</span>
        )}
      </span>
      <span className={`truncate font-mono text-xs ${selected ? 'text-onsignal/85' : 'text-ink2'}`}>{isGroup ? item.groupKind : item.module ?? ''}</span>
      <span className={`truncate font-mono text-xs ${selected ? 'text-onsignal/85' : 'text-ink3'}`} title={item.sourceFile ? `${item.sourceFile}${item.line ? `:${item.line}` : ''}` : ''}>
        {item.sourceFile ? `${shortPath(item.sourceFile)}${item.line ? `:${item.line}` : ''}` : ''}
      </span>
      {hosts
        ? hosts.map((h) => <span key={h}>{!isGroup && <StatusChip status={statusFor(item, statusByKey, h)} />}</span>)
        : <span>{st && <StatusChip status={st} />}</span>}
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
