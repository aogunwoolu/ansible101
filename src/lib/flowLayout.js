/**
 * Lays the run model out as a single top-to-bottom spine. Groups (roles,
 * includes, blocks) are nested boxes, so edges never cross: every edge joins
 * one item to the next. Notify edges are only drawn for the selected task.
 */
import { statusAt } from './runLog.js'

const X = 0
const W = 320
const INDENT = 18
const GAP = 14
const H = { play: 64, section: 30, task: 58, handler: 52, missing: 58, groupHeader: 46, end: 30 }

export function layoutFlow(model, { collapsed = new Set(), selectedKey = null, statusByKey = null, host = null } = {}) {
  const nodes = []
  const edges = []
  let y = 0
  let last = null

  const link = (from, to, extra = {}) => {
    if (from && to) edges.push({ id: `e-${from}-${to}`, source: from, target: to, type: 'smoothstep', ...extra })
  }
  const status = (key) => (statusByKey && host ? statusAt(statusByKey, key, host) : null)

  const place = (item, depth, type, height, data = {}) => {
    const x = X + depth * INDENT
    const width = Math.max(220, W - depth * INDENT * 2)
    nodes.push({
      id: item.key,
      type,
      position: { x, y },
      style: { width },
      data: { item, depth, status: status(item.key), logged: Boolean(statusByKey), selected: item.key === selectedKey, ...data },
      selectable: true,
      // Labels aren't stops for the keyboard; everything that opens something is, by name.
      focusable: !['sectionNode', 'endNode'].includes(type),
      ariaLabel: item.label,
    })
    y += height + GAP
    return item.key
  }

  const walk = (items, depth) => {
    for (const it of items) {
      if (it.kind === 'section') {
        const id = place(it, depth, 'sectionNode', H.section)
        link(last, id)
        last = id
        walk(it.children, depth)
        continue
      }
      if (it.kind === 'group') {
        const isCollapsed = collapsed.has(it.key)
        const top = y
        const id = place(it, depth, 'groupNode', H.groupHeader, { collapsed: isCollapsed, count: countRunnable(it) })
        link(last, id)
        last = id
        if (!isCollapsed && it.children.length) {
          walk(it.children, depth + 1)
          // Background box behind the group's children.
          const x = X + depth * INDENT
          nodes.push({
            id: `${it.key}__bg`,
            type: 'groupBgNode',
            position: { x, y: top + H.groupHeader - 2 },
            style: { width: Math.max(220, W - depth * INDENT * 2), height: Math.max(20, y - top - H.groupHeader - GAP + 10), zIndex: -1, pointerEvents: 'none' },
            data: { kind: it.groupKind, skipped: it.skipped },
            selectable: false,
            focusable: false,
            draggable: false,
          })
          y += 6
        }
        continue
      }
      const type = it.kind === 'handler' ? 'handlerNode' : it.kind === 'missing' ? 'missingNode' : 'taskNode'
      const id = place(it, depth, type, H[it.kind] ?? H.task)
      if (it.kind !== 'handler') { link(last, id); last = id }
    }
  }

  for (const play of model.plays) {
    if (play.kind === 'missing') {
      const id = place(play, 0, 'missingNode', H.missing)
      link(last, id)
      last = id
      continue
    }
    const pid = place(play, 0, 'playNode', H.play)
    if (last) link(last, pid, { style: { strokeDasharray: '4 4' } })
    last = pid
    const runSections = play.children.filter((s) => s.sectionKind !== 'handlers')
    walk(runSections, 0)
    const end = { key: `${play.key}__end`, kind: 'end', label: 'end of play' }
    const eid = place(end, 0, 'endNode', H.end)
    link(last, eid)
    last = eid
    const handlers = play.children.find((s) => s.sectionKind === 'handlers')
    if (handlers) {
      const hid = place(handlers, 0, 'sectionNode', H.section)
      let prev = hid
      for (const h of handlers.children) {
        const id = place(h, 0, 'handlerNode', H.handler)
        link(prev, id, { style: { strokeDasharray: '2 4' } })
        prev = id
      }
    }
    y += 40
  }

  // Notify edges for the selected task only, routed down the right-hand side.
  const sel = selectedKey ? model.index.get(selectedKey)?.item : null
  const visible = new Set(nodes.map((n) => n.id))
  const notifyFrom = (t) => (t.notifyTargets ?? []).forEach((hk) => {
    if (visible.has(t.key) && visible.has(hk)) {
      edges.push({ id: `n-${t.key}-${hk}`, source: t.key, sourceHandle: 'notify', target: hk, targetHandle: 'notifyIn', type: 'smoothstep', className: 'notify-edge', zIndex: 5, pathOptions: { offset: 28, borderRadius: 6 } })
    }
  })
  if (sel?.kind === 'task') notifyFrom(sel)
  if (sel?.kind === 'handler') {
    for (const k of sel.notifiedBy ?? []) { const t = model.index.get(k)?.item; if (t) notifyFrom(t) }
  }

  return { nodes, edges }
}

function countRunnable(group) {
  let n = 0
  const walk = (items) => {
    for (const it of items) {
      if (it.children) walk(it.children)
      else if (it.kind === 'task' || it.kind === 'missing') n += 1
    }
  }
  walk(group.children ?? [])
  return n
}
