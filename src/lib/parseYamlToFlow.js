/**
 * Turns parsed Ansible plays into ReactFlow nodes and edges.
 *
 * `fileRegistry` ({ path: parsedYaml }) lets include_tasks, import_tasks,
 * include_role, import_role, roles: and import_playbook expand inline.
 *
 * Every top-level task gets a `stage` number; anything nested inside it
 * (blocks, includes, roles) shares that number. precedence.js walks the
 * playbook in the same order, so the sidebar can show which variables are
 * set by the time a given task runs.
 */
import { evaluateWhen } from './jinja2Engine'

let nodeId = 0
const nextId = () => `n${++nodeId}`

const X_BASE = 300
const TASK_WIDTH = 260
const TASK_HEIGHT = 60
const DIAMOND_HEIGHT = 80
const COL_GAP = 180
const ROW_GAP = 40
const GROUP_PAD = 14
const GROUP_HEADER_HEIGHT = 52
const GROUP_JOIN_OVERLAP = 3
const DIM = 0.35
// Only a backstop: real cycles are caught by the `visited` set.
const MAX_INCLUDE_DEPTH = 24

const KNOWN_MODULES = [
  'apt', 'yum', 'dnf', 'package', 'pip', 'copy', 'template', 'file',
  'service', 'systemd', 'shell', 'command', 'raw', 'script', 'debug',
  'lineinfile', 'blockinfile', 'replace', 'fetch', 'get_url', 'uri',
  'user', 'group', 'cron', 'git', 'unarchive', 'stat', 'wait_for',
  'include_tasks', 'import_tasks', 'include_role', 'import_role',
  'include_vars', 'set_fact', 'fail', 'assert', 'pause', 'meta',
]

// Keys that configure a task rather than name its module.
const TASK_KEYWORDS = new Set([
  'name', 'when', 'tags', 'register', 'notify', 'listen', 'loop', 'loop_control',
  'vars', 'args', 'become', 'become_user', 'become_method', 'become_flags', 'become_exe',
  'delegate_to', 'delegate_facts', 'local_action', 'run_once', 'ignore_errors',
  'ignore_unreachable', 'failed_when', 'changed_when', 'until', 'retries', 'delay',
  'environment', 'no_log', 'check_mode', 'diff', 'async', 'poll', 'throttle',
  'timeout', 'any_errors_fatal', 'module_defaults', 'collections', 'connection',
  'remote_user', 'port', 'debugger', 'rescue', 'always', 'block',
])

/** Alias `ns.collection.module` keys to their short name (copy, never mutates). */
function normaliseFqcn(task) {
  const aliases = {}
  for (const key of Object.keys(task)) {
    if (key.split('.').length < 3) continue
    const short = key.slice(key.lastIndexOf('.') + 1)
    if (short && !(short in task) && !(short in aliases)) aliases[short] = task[key]
  }
  return Object.keys(aliases).length ? { ...task, ...aliases } : task
}

/** The module a task calls, as its short name (null for blocks and bare tasks). */
export function getModuleName(task) {
  if (!task || typeof task !== 'object') return null
  const t = normaliseFqcn(task)
  const known = KNOWN_MODULES.find((k) => t[k] !== undefined)
  if (known) return known
  if (t.action) return String(typeof t.action === 'string' ? t.action.split(/\s+/)[0] : t.action.module ?? 'action').split('.').pop()
  const key = Object.keys(task).find((k) => !TASK_KEYWORDS.has(k) && !k.startsWith('with_'))
  return key ? key.split('.').pop() : null
}

/** { module, args } with FQCN keys handled. */
export function getModuleArgs(task) {
  const module = getModuleName(task)
  if (!module) return { module: null, args: undefined }
  const t = normaliseFqcn(task)
  if (t[module] !== undefined) return { module, args: t[module] }
  const fullKey = Object.keys(task).find((k) => k.split('.').pop() === module)
  return { module, args: fullKey ? task[fullKey] : t.action }
}

export function getTaskLabel(task) {
  if (task?.name) return String(task.name)
  if (Array.isArray(task?.block)) return 'block'
  const module = getModuleName(task)
  return module ? `[${module}]` : 'Task'
}

export function getLoopSource(task) {
  if (task.loop !== undefined) return { key: 'loop', value: task.loop }
  const key = Object.keys(task).find((k) => k.startsWith('with_'))
  return key ? { key, value: task[key] } : null
}

const isTemplated = (v) => typeof v === 'string' && /\{[{%]/.test(v)

function dirnameOf(path) {
  if (!path) return ''
  const i = path.lastIndexOf('/')
  return i === -1 ? '' : path.slice(0, i)
}

function joinRelative(dir, rel) {
  const out = []
  for (const seg of (dir ? `${dir}/${rel}` : rel).split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') out.pop()
    else out.push(seg)
  }
  return out.join('/')
}

/**
 * Ansible looks next to the file that holds the reference first, then from
 * the project root.
 */
function resolveFileRef(ref, sourceFile, registry) {
  if (!ref || isTemplated(ref)) return null
  const dir = dirnameOf(sourceFile)
  if (dir) {
    const nested = joinRelative(dir, ref)
    if (registry[nested]) return nested
  }
  return registry[ref] ? ref : null
}

/** Find roles/<name>/tasks/<file> next to the playbook, at the root, or anywhere in the tree. */
function resolveRoleTasks(roleName, tasksFrom, ctx) {
  const short = String(roleName).split('.').pop()
  const file = tasksFrom ? String(tasksFrom).replace(/\.ya?ml$/, '') : 'main'
  const reg = ctx.fileRegistry
  const candidates = [
    `${ctx.playbookDir ? `${ctx.playbookDir}/` : ''}roles/${short}/tasks/${file}`,
    `roles/${short}/tasks/${file}`,
  ]
  for (const base of candidates) {
    for (const ext of ['.yml', '.yaml']) if (reg[base + ext]) return base + ext
  }
  const suffix = new RegExp(`(^|/)roles/${short.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/tasks/${file}\\.ya?ml$`)
  return Object.keys(reg).find((p) => suffix.test(p)) ?? null
}

function roleHandlersPath(roleTasksPath, registry) {
  const base = roleTasksPath.replace(/\/tasks\/[^/]+$/, '')
  for (const p of [`${base}/handlers/main.yml`, `${base}/handlers/main.yaml`]) if (registry[p]) return p
  return null
}

const asTaskList = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : [])

function nodeWidth(node) {
  if (typeof node?.style?.width === 'number') return node.style.width
  switch (node?.type) {
    case 'conditionalNode': return 160
    case 'skipNode': return 120
    case 'mergeNode': return 12
    case 'endNode': return 70
    case 'handlerNode':
    case 'sectionNode': return 220
    default: return TASK_WIDTH
  }
}

function conditionOf(task, facts) {
  if (task.when === undefined) return null
  const list = Array.isArray(task.when) ? task.when : [task.when]
  return {
    label: list.map(String).join(' and '),
    value: list.every((c) => evaluateWhen(c, facts).value),
  }
}

function dimNodes(nodes) {
  for (const n of nodes) n.style = { ...(n.style ?? {}), opacity: DIM }
}

/**
 * Draw a group (include, role, block): a header node, a tinted background,
 * and whatever `fill` puts inside. Children are drawn into scratch arrays
 * first so the background can be sized to fit them.
 */
function renderGroup(out, { x, y, prevId, edgeExtra, data, dim }, fill) {
  const groupWidth = TASK_WIDTH + GROUP_PAD * 2
  const headerId = nextId()
  const childStartY = y + 56 + ROW_GAP
  const inner = { nodes: [], edges: [], notifies: out.notifies }
  const res = fill(inner, headerId, childStartY, x + GROUP_PAD)

  const xs = inner.nodes.map((n) => n.position.x)
  const minX = xs.length ? Math.min(...xs) : x
  const maxX = inner.nodes.length ? Math.max(...inner.nodes.map((n) => n.position.x + nodeWidth(n))) : x + groupWidth
  const bgX = Math.min(x, minX - GROUP_PAD)
  const bgWidth = Math.max(Math.max(x + groupWidth, maxX + GROUP_PAD) - bgX, groupWidth)

  const header = { id: headerId, type: 'includeNode', position: { x: bgX, y }, style: { width: bgWidth }, data }
  const bg = {
    id: nextId(),
    type: 'groupBgNode',
    position: { x: bgX, y: y + GROUP_HEADER_HEIGHT - GROUP_JOIN_OVERLAP },
    style: { width: bgWidth, height: Math.max(res.y - childStartY + GROUP_PAD * 2 + GROUP_JOIN_OVERLAP, 40), zIndex: -1, pointerEvents: 'none' },
    data: { kind: data.kind },
    selectable: false,
    draggable: false,
  }
  if (dim) dimNodes([header, bg, ...inner.nodes])
  out.nodes.push(header, bg, ...inner.nodes)
  out.edges.push({ id: `e${prevId}-${headerId}`, source: prevId, target: headerId, ...edgeExtra }, ...inner.edges)
  return { entryId: headerId, exitId: res.prevId, y: res.y + ROW_GAP }
}

function missingNode(out, { x, y, prevId, edgeExtra, data, dim }) {
  const id = nextId()
  out.nodes.push({ id, type: 'missingFileNode', position: { x, y }, data, style: dim ? { opacity: DIM } : undefined })
  out.edges.push({ id: `e${prevId}-${id}`, source: prevId, target: id, ...edgeExtra })
  return { entryId: id, exitId: id, y: y + TASK_HEIGHT + ROW_GAP }
}

/**
 * Draw what a single task does, starting at (x, y), connected from prevId.
 * Returns { entryId, exitId, y, taskNodeId? }.
 */
function renderTaskBody(task, out, ctx, depth, { x, y, prevId, edgeExtra, dim, stage }) {
  const { fileRegistry, sourceFile, visited } = ctx
  const childCtx = (extra) => ({ ...ctx, stage, ...extra })
  const place = { x, y: y + ROW_GAP, prevId, edgeExtra, dim }

  // block / rescue / always
  if (Array.isArray(task.block)) {
    const label = task.name ? `block: ${task.name}` : 'block'
    const count = task.block.length + asTaskList(task.rescue).length + asTaskList(task.always).length
    return renderGroup(out, { ...place, data: { label, kind: 'block', taskCount: count, task, stage } }, (inner, headerId, startY, cx) => {
      let r = processTaskList(task.block, inner, headerId, startY, childCtx({ xOffset: cx - X_BASE }), depth + 1)
      for (const [key, title] of [['rescue', 'rescue · runs if the block fails'], ['always', 'always · runs either way']]) {
        const list = asTaskList(task[key])
        if (!list.length) continue
        const secId = nextId()
        inner.nodes.push({ id: secId, type: 'sectionNode', position: { x: cx, y: r.globalY }, data: { label: title } })
        inner.edges.push({ id: `e${r.prevId}-${secId}`, source: r.prevId, target: secId, style: key === 'rescue' ? { strokeDasharray: '4,4' } : undefined })
        r = processTaskList(list, inner, secId, r.globalY + 50 + ROW_GAP, childCtx({ xOffset: cx - X_BASE }), depth + 1)
      }
      return { prevId: r.prevId, y: r.globalY }
    })
  }

  // include_tasks / import_tasks
  const includeKey = task.include_tasks !== undefined ? 'include_tasks' : task.import_tasks !== undefined ? 'import_tasks' : null
  if (includeKey) {
    const raw = task[includeKey]
    const ref = typeof raw === 'string' ? raw : raw?.file ?? raw?.name ?? ''
    const resolved = ref ? resolveFileRef(ref, sourceFile, fileRegistry) : null
    const tasks = resolved ? asTaskList(fileRegistry[resolved]) : null
    const cycle = resolved != null && visited.has(resolved)
    const base = { kind: includeKey, taskName: task.name || null, sourceFile: sourceFile || null, stage, task }
    if (tasks && !cycle && depth < MAX_INCLUDE_DEPTH) {
      return renderGroup(out, { ...place, data: { label: resolved, path: resolved, kind: 'include', taskCount: tasks.length, stage, task } }, (inner, headerId, startY, cx) => {
        const r = processTaskList(tasks, inner, headerId, startY, childCtx({ xOffset: cx - X_BASE, sourceFile: resolved, visited: new Set(visited).add(resolved) }), depth + 1)
        return { prevId: r.prevId, y: r.globalY }
      })
    }
    if (tasks) return missingNode(out, { ...place, data: { ...base, label: resolved, cycle, depthLimited: !cycle } })
    const dir = dirnameOf(sourceFile)
    const suggested = dir && ref && !isTemplated(ref) ? joinRelative(dir, ref) : ref
    return missingNode(out, { ...place, data: { ...base, label: suggested || '(no file given)', suggestedPath: isTemplated(ref) ? null : suggested, dynamic: isTemplated(ref) } })
  }

  // include_role / import_role
  const roleKey = task.include_role !== undefined ? 'include_role' : task.import_role !== undefined ? 'import_role' : null
  if (roleKey) {
    const raw = task[roleKey]
    const roleName = typeof raw === 'string' ? raw : raw?.name ?? ''
    const tasksFrom = typeof raw === 'object' ? raw?.tasks_from : null
    return renderRole(out, ctx, depth, { ...place, roleName, tasksFrom, stage, task })
  }

  // ordinary task
  const id = nextId()
  out.nodes.push({
    id,
    type: getLoopSource(task) ? 'loopNode' : 'taskNode',
    position: { x, y },
    data: { label: getTaskLabel(task), module: getModuleName(task), task, stage, dimmed: dim, sourceFile },
    style: dim ? { opacity: DIM } : undefined,
  })
  out.edges.push({ id: `e${prevId}-${id}`, source: prevId, target: id, ...edgeExtra })
  return { entryId: id, exitId: id, y: y + TASK_HEIGHT + ROW_GAP, taskNodeId: id }
}

function renderRole(out, ctx, depth, { x, y, prevId, edgeExtra, dim, roleName, tasksFrom, stage, task, playLabel }) {
  const label = `role: ${roleName}`
  if (!roleName || isTemplated(roleName)) {
    return missingNode(out, { x, y, prevId, edgeExtra, dim, data: { label, kind: 'role', roleName, playLabel, dynamic: true, sourceFile: ctx.sourceFile, stage } })
  }
  const path = resolveRoleTasks(roleName, tasksFrom, ctx)
  if (!path || ctx.visited.has(path) || depth >= MAX_INCLUDE_DEPTH) {
    const short = String(roleName).split('.').pop()
    const suggestedPath = `${ctx.playbookDir ? `${ctx.playbookDir}/` : ''}roles/${short}/tasks/${tasksFrom ? String(tasksFrom).replace(/\.ya?ml$/, '') : 'main'}.yml`
    return missingNode(out, {
      x, y, prevId, edgeExtra, dim,
      data: { label, kind: 'role', roleName, playLabel, sourceFile: ctx.sourceFile, stage, suggestedPath: path ? null : suggestedPath, cycle: Boolean(path), task },
    })
  }
  const handlers = roleHandlersPath(path, ctx.fileRegistry)
  if (handlers && !ctx.roleHandlers.some((r) => r.path === handlers)) {
    ctx.roleHandlers.push({ role: roleName, path: handlers, tasks: asTaskList(ctx.fileRegistry[handlers]) })
  }
  const tasks = asTaskList(ctx.fileRegistry[path])
  return renderGroup(out, { x, y, prevId, edgeExtra, dim, data: { label, path, kind: 'role', taskCount: tasks.length, stage, task } }, (inner, headerId, startY, cx) => {
    const r = processTaskList(tasks, inner, headerId, startY, { ...ctx, stage, xOffset: cx - X_BASE, sourceFile: path, visited: new Set(ctx.visited).add(path) }, depth + 1)
    return { prevId: r.prevId, y: r.globalY }
  })
}

/**
 * Lay out a list of tasks top to bottom. Returns { prevId, globalY }.
 * depth 0 = a play's own pre_tasks/tasks/post_tasks list.
 */
function processTaskList(tasks, out, prevId, globalY, ctx, depth = 0) {
  const X = X_BASE + (ctx.xOffset ?? 0)

  for (const rawTask of asTaskList(tasks)) {
    if (!rawTask || typeof rawTask !== 'object') continue
    const task = normaliseFqcn(rawTask)
    const stage = depth === 0 ? ctx.stageRef.value++ : ctx.stage
    const cond = conditionOf(task, ctx.facts)
    const parentDim = Boolean(ctx.dim)
    let result

    if (cond) {
      const dim = parentDim || !cond.value
      const diamondId = nextId()
      out.nodes.push({
        id: diamondId,
        type: 'conditionalNode',
        position: { x: X, y: globalY },
        data: { label: `when: ${cond.label}`, condResult: cond.value, stage },
        style: parentDim || !cond.value ? { opacity: DIM } : undefined,
      })
      out.edges.push({ id: `e${prevId}-${diamondId}`, source: prevId, target: diamondId })
      const bodyY = globalY + DIAMOND_HEIGHT + ROW_GAP
      const green = cond.value ? '#4ade80' : '#4ade8066'
      const red = cond.value ? '#f8717166' : '#f87171'
      const trueEdge = { sourceHandle: 'true', label: 'true', type: 'smoothstep', style: { stroke: green }, labelStyle: { fill: green, fontSize: 11 }, labelBgStyle: { fill: '#020617' } }

      const simple = !Array.isArray(task.block) && !['include_tasks', 'import_tasks', 'include_role', 'import_role'].some((k) => task[k] !== undefined)
      const body = renderTaskBody(task, out, { ...ctx, dim }, depth, {
        x: simple ? X + COL_GAP : X, y: bodyY, prevId: diamondId, edgeExtra: trueEdge, dim, stage,
      })
      const skipId = nextId()
      out.nodes.push({
        id: skipId,
        type: 'skipNode',
        position: { x: X - COL_GAP - (simple ? 0 : 60), y: bodyY },
        data: { label: 'skip', stage },
        style: cond.value ? { opacity: DIM } : undefined,
      })
      out.edges.push({ id: `e${diamondId}-f-${skipId}`, source: diamondId, sourceHandle: 'false', target: skipId, label: 'false', type: 'smoothstep', style: { stroke: red }, labelStyle: { fill: red, fontSize: 11 }, labelBgStyle: { fill: '#020617' } })

      const mergeY = Math.max(body.y, bodyY + TASK_HEIGHT + ROW_GAP)
      const mergeId = nextId()
      out.nodes.push({ id: mergeId, type: 'mergeNode', position: { x: X + TASK_WIDTH / 2 - 6, y: mergeY }, data: {} })
      out.edges.push({ id: `e${body.exitId}-${mergeId}`, source: body.exitId, target: mergeId })
      out.edges.push({ id: `e${skipId}-${mergeId}`, source: skipId, target: mergeId, type: 'smoothstep' })
      result = { exitId: mergeId, y: mergeY + 30 + ROW_GAP, taskNodeId: body.taskNodeId }
    } else {
      result = renderTaskBody(task, out, ctx, depth, { x: X, y: globalY, prevId, dim: parentDim, stage })
    }

    if (task.notify !== undefined && result.taskNodeId) {
      for (const name of (Array.isArray(task.notify) ? task.notify : [task.notify])) {
        out.notifies.push({ source: result.taskNodeId, name: String(name), y: globalY, x: X })
      }
    }
    prevId = result.exitId
    globalY = result.y
  }
  return { prevId, globalY }
}

/** Inline `- import_playbook: x.yml` entries so a site.yml shows every play. */
function expandPlaybookImports(plays, sourceFile, registry, visited = new Set(), depth = 0) {
  const out = []
  for (const play of plays) {
    const imp = play?.import_playbook ?? play?.['ansible.builtin.import_playbook']
    if (!imp) { out.push({ play, from: depth ? sourceFile : null }); continue }
    const resolved = resolveFileRef(imp, sourceFile, registry)
    if (!resolved || visited.has(resolved) || depth > 6) { out.push({ missingImport: imp, from: sourceFile }); continue }
    out.push(...expandPlaybookImports(asTaskList(registry[resolved]), resolved, registry, new Set(visited).add(resolved), depth + 1))
  }
  return out
}

/**
 * plays: parsed playbook (array). facts: values for `when:` evaluation.
 * Returns { nodes, edges }.
 */
export function parsePlaybook(plays, facts = {}, fileRegistry = {}, mainPath = null) {
  nodeId = 0
  const out = { nodes: [], edges: [], notifies: [] }
  if (!Array.isArray(plays)) return { nodes: [], edges: [] }

  const stageRef = { value: 0 }
  const playbookDir = dirnameOf(mainPath)
  let globalY = 20

  expandPlaybookImports(plays, mainPath, fileRegistry).forEach((entry, playIndex) => {
    if (entry.missingImport) {
      const id = nextId()
      out.nodes.push({ id, type: 'missingFileNode', position: { x: X_BASE, y: globalY }, data: { label: String(entry.missingImport), kind: 'import_playbook', sourceFile: entry.from, suggestedPath: isTemplated(entry.missingImport) ? null : String(entry.missingImport), dynamic: isTemplated(entry.missingImport) } })
      globalY += TASK_HEIGHT + ROW_GAP * 2
      return
    }
    const { play, from } = entry
    if (!play || typeof play !== 'object') return
    out.notifies = []
    const ctx = {
      facts, fileRegistry, stageRef, playbookDir,
      sourceFile: from ?? mainPath, visited: new Set(), roleHandlers: [],
    }

    const playId = nextId()
    const playLabel = play.name || (Array.isArray(play.hosts) ? play.hosts.join(', ') : play.hosts) || `Play ${playIndex + 1}`
    out.nodes.push({ id: playId, type: 'playNode', position: { x: X_BASE, y: globalY }, data: { label: playLabel, hosts: play.hosts, from, play } })
    globalY += 70 + ROW_GAP
    let prevId = playId

    const section = (label, tasks) => {
      const list = asTaskList(tasks)
      if (!list.length) return
      const id = nextId()
      out.nodes.push({ id, type: 'sectionNode', position: { x: X_BASE, y: globalY }, data: { label } })
      out.edges.push({ id: `e${prevId}-${id}`, source: prevId, target: id })
      const r = processTaskList(list, out, id, globalY + 50 + ROW_GAP, ctx, 0)
      prevId = r.prevId
      globalY = r.globalY
    }

    // Ansible's order: pre_tasks, roles, tasks, post_tasks.
    section('pre_tasks', play.pre_tasks)

    for (const entryRole of asTaskList(play.roles)) {
      const roleName = typeof entryRole === 'string' ? entryRole : entryRole?.role ?? entryRole?.name ?? ''
      const stage = stageRef.value++
      const cond = typeof entryRole === 'object' ? conditionOf(entryRole, facts) : null
      const r = renderRole(out, { ...ctx, stage }, 1, {
        x: X_BASE, y: globalY, prevId, dim: cond ? !cond.value : false, roleName, stage, playLabel,
        task: typeof entryRole === 'object' ? entryRole : null,
      })
      prevId = r.exitId
      globalY = r.y
    }

    if (asTaskList(play.tasks).length) {
      const r = processTaskList(play.tasks, out, prevId, globalY, ctx, 0)
      prevId = r.prevId
      globalY = r.globalY
    }
    section('post_tasks', play.post_tasks)

    const endId = nextId()
    out.nodes.push({ id: endId, type: 'endNode', position: { x: X_BASE + TASK_WIDTH / 2 - 35, y: globalY }, data: { label: 'end of play' } })
    out.edges.push({ id: `e${prevId}-${endId}`, source: prevId, target: endId })
    globalY += 36 + ROW_GAP

    // Handlers: the play's own, then any from roles it ran.
    const handlerList = [
      ...asTaskList(play.handlers).map((h) => ({ h, from: null })),
      ...ctx.roleHandlers.flatMap(({ role, tasks }) => tasks.map((h) => ({ h, from: role }))),
    ].filter(({ h }) => h && typeof h === 'object')
    const byName = new Map()
    if (handlerList.length) {
      const secId = nextId()
      out.nodes.push({ id: secId, type: 'sectionNode', position: { x: X_BASE, y: globalY }, data: { label: 'handlers' } })
      globalY += 50 + ROW_GAP
      let prevHandler = secId
      for (const { h, from: role } of handlerList) {
        const id = nextId()
        const label = h.name || h.listen || 'handler'
        out.nodes.push({ id, type: 'handlerNode', position: { x: X_BASE, y: globalY }, data: { label, role, task: h, listen: h.listen } })
        out.edges.push({ id: `e${prevHandler}-${id}`, source: prevHandler, target: id, style: { stroke: '#fbbf2455' } })
        prevHandler = id
        const listens = Array.isArray(h.listen) ? h.listen : h.listen ? [h.listen] : []
        for (const key of [h.name, ...listens]) {
          if (!key) continue
          if (!byName.has(key)) byName.set(key, [])
          byName.get(key).push(id)
        }
        globalY += TASK_HEIGHT + ROW_GAP
      }
    }

    for (const n of out.notifies) {
      const targets = byName.get(n.name)
      if (targets?.length) {
        for (const target of targets) {
          out.edges.push({ id: `e${n.source}-notify-${target}`, source: n.source, sourceHandle: 'notify', target, targetHandle: 'notifyIn', type: 'smoothstep', style: { strokeDasharray: '6,3', stroke: '#fbbf24aa', strokeWidth: 1.2 } })
        }
      } else {
        const id = nextId()
        out.nodes.push({ id, type: 'handlerNode', position: { x: n.x + 340, y: n.y }, data: { label: n.name, missing: true } })
        out.edges.push({ id: `e${n.source}-notify-${id}`, source: n.source, sourceHandle: 'notify', target: id, targetHandle: 'notifyIn', type: 'smoothstep', style: { strokeDasharray: '6,3', stroke: '#f87171aa', strokeWidth: 1.2 } })
      }
    }
    globalY += 60
  })

  return { nodes: out.nodes, edges: out.edges }
}
