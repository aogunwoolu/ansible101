/**
 * Walks parsed plays in the order Ansible runs them and returns a tree:
 *
 *   play → section (pre_tasks, roles, tasks, post_tasks, handlers)
 *        → task | group (role, include, block) | missing
 *
 * Every task knows the file and line it came from. Top-level tasks take the
 * next `stage` number and everything nested inside them shares it;
 * precedence.js walks the same order, so a task can be shown with only the
 * variables set by the time it runs.
 */
import { conditionValue, resolveTemplate } from './jinja2Engine.js'

const MAX_DEPTH = 24

const KNOWN_MODULES = [
  'apt', 'yum', 'dnf', 'package', 'pip', 'copy', 'template', 'file',
  'service', 'systemd', 'shell', 'command', 'raw', 'script', 'debug',
  'lineinfile', 'blockinfile', 'replace', 'fetch', 'get_url', 'uri',
  'user', 'group', 'cron', 'git', 'unarchive', 'stat', 'wait_for',
  'include_tasks', 'import_tasks', 'include_role', 'import_role',
  'include_vars', 'set_fact', 'fail', 'assert', 'pause', 'meta',
]

const TASK_KEYWORDS = new Set([
  'name', 'when', 'tags', 'register', 'notify', 'listen', 'loop', 'loop_control',
  'vars', 'args', 'become', 'become_user', 'become_method', 'become_flags', 'become_exe',
  'delegate_to', 'delegate_facts', 'local_action', 'run_once', 'ignore_errors',
  'ignore_unreachable', 'failed_when', 'changed_when', 'until', 'retries', 'delay',
  'environment', 'no_log', 'check_mode', 'diff', 'async', 'poll', 'throttle',
  'timeout', 'any_errors_fatal', 'module_defaults', 'collections', 'connection',
  'remote_user', 'port', 'debugger', 'rescue', 'always', 'block',
])

// Only ansible.builtin/ansible.legacy names mean the same as the short name;
// acme.ops.copy is a different module from copy.
const isBuiltinFqcn = (key) => /^ansible\.(builtin|legacy)\.[\w]+$/.test(key)

function normaliseFqcn(task) {
  const aliases = {}
  for (const key of Object.keys(task)) {
    if (!isBuiltinFqcn(key)) continue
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
  // Builtins are shown by their short name; collection and custom modules keep
  // their full name, so community.general.timezone isn't mistaken for a builtin.
  const shorten = (k) => (isBuiltinFqcn(k) ? k.split('.').pop() : k)
  if (t.action) return shorten(String(typeof t.action === 'string' ? t.action.split(/\s+/)[0] : t.action.module ?? 'action'))
  const key = Object.keys(task).find((k) => !TASK_KEYWORDS.has(k) && !k.startsWith('with_'))
  return key ? shorten(key) : null
}

/** The key the module is written under in the YAML (may be an FQCN). */
function moduleKeyOf(task) {
  const module = getModuleName(task)
  if (!module) return null
  return Object.keys(task).find((k) => k === module || k.split('.').pop() === module) ?? module
}

export function getModuleArgs(task) {
  const module = getModuleName(task)
  if (!module) return { module: null, args: undefined }
  const key = moduleKeyOf(task)
  return { module, args: task[key] ?? task.action }
}

export function getTaskLabel(task) {
  if (task?.name) return String(task.name)
  if (Array.isArray(task?.block)) return 'block'
  const module = getModuleName(task)
  return module ? `[${module}]` : 'task'
}

export function getLoopSource(task) {
  if (!task) return null
  if (task.loop !== undefined) return { key: 'loop', value: task.loop }
  const key = Object.keys(task).find((k) => k.startsWith('with_'))
  return key ? { key, value: task[key] } : null
}

const isTemplated = (v) => typeof v === 'string' && /\{[{%]/.test(v)
const asList = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : [])
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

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

/** Next to the referencing file first, then from the project root. */
function resolveFileRef(ref, sourceFile, registry) {
  if (!ref || isTemplated(ref)) return null
  const dir = dirnameOf(sourceFile)
  const candidates = []
  if (dir) candidates.push(joinRelative(dir, ref), joinRelative(dir, `tasks/${ref}`))
  candidates.push(ref)
  // A role's include_tasks resolves against the role's tasks/ directory.
  const roleBase = sourceFile?.match(/^(.*\/roles\/[^/]+)\//)?.[1] ?? sourceFile?.match(/^(roles\/[^/]+)\//)?.[1]
  if (roleBase) candidates.push(joinRelative(`${roleBase}/tasks`, ref))
  return candidates.find((c) => registry[c]) ?? null
}

function findRole(roleName, tasksFrom, ctx) {
  const short = String(roleName).split('.').pop()
  const file = tasksFrom ? String(tasksFrom).replace(/\.ya?ml$/, '') : 'main'
  const reg = ctx.registry
  for (const base of [`${ctx.playbookDir ? `${ctx.playbookDir}/` : ''}roles/${short}`, `roles/${short}`]) {
    for (const ext of ['.yml', '.yaml']) if (reg[`${base}/tasks/${file}${ext}`]) return { base, tasks: `${base}/tasks/${file}${ext}` }
  }
  // Collections: ns.coll.role lives under ansible_collections/ns/coll/roles/role
  const parts = String(roleName).split('.')
  const want = parts.length === 3
    ? new RegExp(`ansible_collections/${escapeRe(parts[0])}/${escapeRe(parts[1])}/roles/${escapeRe(short)}/tasks/${file}\\.ya?ml$`)
    : new RegExp(`(^|/)roles/${escapeRe(short)}/tasks/${file}\\.ya?ml$`)
  const hit = Object.keys(reg).find((p) => want.test(p))
  if (hit) return { base: hit.replace(/\/tasks\/[^/]+$/, ''), tasks: hit }
  // A role folder opened on its own: <name>/tasks/<file>.yml with no roles/ above it.
  if (parts.length !== 3) {
    const bare = new RegExp(`(^|/)${escapeRe(short)}/tasks/${file}\\.ya?ml$`)
    const b = Object.keys(reg).find((p) => bare.test(p) && !p.includes('ansible_collections/'))
    if (b) return { base: b.replace(/\/tasks\/[^/]+$/, ''), tasks: b }
  }
  // A role with only defaults/vars/meta (no tasks) is still a valid role.
  if (tasksFrom) return null
  const prefix = parts.length === 3
    ? new RegExp(`ansible_collections/${escapeRe(parts[0])}/${escapeRe(parts[1])}/roles/${escapeRe(short)}/(defaults|vars|meta|handlers)/main\\.ya?ml$`)
    : new RegExp(`(^|/)roles/${escapeRe(short)}/(defaults|vars|meta|handlers)/main\\.ya?ml$`)
  const other = Object.keys(reg).find((p) => prefix.test(p))
  return other ? { base: other.replace(/\/(defaults|vars|meta|handlers)\/[^/]+$/, ''), tasks: null } : null
}

function firstExisting(reg, paths) {
  return paths.find((p) => reg[p]) ?? null
}

/** Tracks where we are in a file so each task finds its own line, in order. */
function cursorFor(path, sources) {
  const text = sources[path]
  return { path, lines: typeof text === 'string' ? text.split('\n') : [], pos: 0 }
}

// Split "  - key: value  # comment" into { key, value }. Plain string work:
// building a RegExp per task is slow once a repo has thousands of them.
function splitLine(line) {
  let s = line.trimStart()
  if (s.startsWith('- ')) s = s.slice(2).trimStart()
  else if (s === '-') return { dash: true, key: null, value: '' }
  const colon = s.indexOf(':')
  if (colon === -1) return { key: null, value: s }
  let value = s.slice(colon + 1).trim()
  const hash = value.search(/\s#/)
  if (hash !== -1) value = value.slice(0, hash).trim()
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1)
  return { key: s.slice(0, colon).trim(), value }
}

function findLine(cur, task) {
  if (!cur || !cur.lines.length) return null
  const scan = (test) => {
    for (let i = cur.pos; i < cur.lines.length; i += 1) {
      if (test(cur.lines[i])) { cur.pos = i + 1; return i + 1 }
    }
    return null
  }
  if (task?.__role) {
    const want = String(task.__role)
    return scan((l) => {
      if (!/^\s*-/.test(l)) return false
      const { key, value } = splitLine(l)
      return (key === null && value.replace(/^["']|["']$/g, '') === want) || ((key === 'role' || key === 'name') && value === want)
    })
  }
  if (task?.name) {
    const want = String(task.name)
    const hit = scan((l) => l.includes('name') && (() => { const { key, value } = splitLine(l); return key === 'name' && value === want })())
    if (hit) return hit
  }
  const key = task ? (Array.isArray(task.block) ? 'block' : moduleKeyOf(task)) : null
  if (key) {
    const hit = scan((l) => l.includes(key) && splitLine(l).key === key)
    if (hit) return hit
  }
  return scan((l) => /^\s*-\s+\S/.test(l))
}

// Same condition + same facts = same answer; big repos repeat conditions a lot.
const condCache = new WeakMap()
function conditionOf(task, facts) {
  if (task?.when === undefined) return null
  const list = Array.isArray(task.when) ? task.when : [task.when]
  let cache = condCache.get(facts)
  if (!cache) { cache = new Map(); condCache.set(facts, cache) }
  const k = JSON.stringify(list)
  if (!cache.has(k)) cache.set(k, conditionValue(list, facts))
  const { value, name } = cache.get(k)
  // unknown: it can't be said until it runs (needs names what it waits for). It isn't counted as skipped.
  return { label: list.map(String).join(' and '), value: value !== false, unknown: value === null, needs: name }
}

function walkTasks(list, ctx, depth, parentSkipped) {
  const out = []
  for (const raw of asList(list)) {
    if (!raw || typeof raw !== 'object') continue
    const task = normaliseFqcn(raw)
    const stage = depth === 0 ? ctx.stageRef.value++ : ctx.stage
    const line = findLine(ctx.cur, raw)
    const cond = conditionOf(task, ctx.facts)
    const skipped = parentSkipped || (cond ? !cond.value : false)
    const base = {
      key: `${ctx.keyPrefix}.${out.length}`,
      task,
      label: getTaskLabel(task),
      module: getModuleName(task),
      sourceFile: ctx.cur?.path ?? null,
      line,
      stage,
      cond,
      skipped,
      loop: getLoopSource(task),
      notify: task.notify === undefined ? [] : asList(Array.isArray(task.notify) ? task.notify : [task.notify]).map(String),
    }
    const childCtx = (extra) => ({ ...ctx, stage, keyPrefix: base.key, ...extra })
    out.push(walkOne(task, base, ctx, childCtx, depth, skipped))
  }
  return out
}

/** A file that's here but whose YAML can't be read (registry[path].parseError): not missing, broken. */
function broken(base, path, registry, extra) {
  return { ...base, ...extra, kind: 'missing', broken: { path, ...registry[path].parseError }, suggestedPath: null }
}

function walkOne(task, base, ctx, childCtx, depth, skipped) {
  const { registry, visited } = ctx

  if (Array.isArray(task.block)) {
    const sections = []
    sections.push(...walkTasks(task.block, childCtx(), depth + 1, skipped))
    for (const [key, title] of [['rescue', 'rescue: runs only if the block fails'], ['always', 'always: runs either way']]) {
      const list = asList(task[key])
      if (!list.length) continue
      sections.push({ kind: 'section', key: `${base.key}.${key}`, label: title, sectionKind: key, children: walkTasks(list, childCtx({ keyPrefix: `${base.key}.${key}` }), depth + 1, skipped) })
    }
    return { ...base, kind: 'group', groupKind: 'block', label: task.name ? task.name : 'block', children: sections }
  }

  const includeKey = task.include_tasks !== undefined ? 'include_tasks' : task.import_tasks !== undefined ? 'import_tasks' : null
  if (includeKey) {
    const raw = task[includeKey]
    const ref = typeof raw === 'string' ? raw : raw?.file ?? raw?.name ?? ''
    // A templated name ({{ ansible_os_family }}.yml) is rendered with the
    // mock facts; if that names a real file, follow it.
    const rendered = isTemplated(ref) ? resolveTemplate(ref, ctx.facts).value ?? null : null
    const resolved = ref
      ? resolveFileRef(rendered && !isTemplated(rendered) ? rendered : ref, ctx.cur?.path, registry)
      : null
    if (registry[resolved]?.parseError) return broken(base, resolved, registry, { missingKind: includeKey, label: task.name ? String(task.name) : resolved.split('/').pop() })
    if (resolved && !visited.has(resolved) && depth < MAX_DEPTH) {
      const kids = walkTasks(registry[resolved], childCtx({ cur: cursorFor(resolved, ctx.sources), visited: new Set(visited).add(resolved) }), depth + 1, skipped)
      return { ...base, kind: 'group', groupKind: 'include', label: task.name ? String(task.name) : resolved.split('/').pop(), path: resolved, includeKey, templatedFrom: isTemplated(ref) ? ref : null, emptyNote: kids.length ? null : 'no tasks', children: kids }
    }
    const dir = dirnameOf(ctx.cur?.path)
    return {
      ...base,
      kind: 'missing',
      missingKind: includeKey,
      label: resolved || (dir && ref && !isTemplated(ref) ? joinRelative(dir, ref) : ref) || '(no file given)',
      suggestedPath: resolved || isTemplated(ref) || !ref ? null : (dir ? joinRelative(dir, ref) : ref),
      dynamic: isTemplated(ref),
      cycle: Boolean(resolved && visited.has(resolved)),
      depthLimited: Boolean(resolved && !visited.has(resolved)),
    }
  }

  const roleKey = task.include_role !== undefined ? 'include_role' : task.import_role !== undefined ? 'import_role' : null
  if (roleKey) {
    const raw = task[roleKey]
    const roleName = typeof raw === 'string' ? raw : raw?.name ?? ''
    const tasksFrom = typeof raw === 'object' ? raw?.tasks_from : null
    return walkRole({ roleName, tasksFrom, base, ctx: childCtx(), depth, skipped })
  }

  return { ...base, kind: 'task' }
}

function walkRole({ roleName, tasksFrom, base, ctx, depth, skipped, seenRoles = new Set() }) {
  const label = roleName ? String(roleName) : '(role)'
  if (!roleName || isTemplated(roleName)) {
    return { ...base, kind: 'missing', missingKind: 'role', roleName: label, label: `role ${label}`, dynamic: true }
  }
  const found = findRole(roleName, tasksFrom, ctx)
  if (!found || (found.tasks && ctx.visited.has(found.tasks)) || depth >= MAX_DEPTH) {
    // ns.coll.role lives in a collection; a Galaxy role (author.role) is installed under its full name.
    const short = String(roleName).split('.').length === 3 ? String(roleName).split('.').pop() : String(roleName)
    const suggestedPath = found ? null : `${ctx.playbookDir ? `${ctx.playbookDir}/` : ''}roles/${short}/tasks/${tasksFrom ? String(tasksFrom).replace(/\.ya?ml$/, '') : 'main'}.yml`
    return { ...base, kind: 'missing', missingKind: 'role', roleName: label, label: `role ${label}`, suggestedPath, cycle: Boolean(found) }
  }

  if (ctx.registry[found.tasks]?.parseError) return broken(base, found.tasks, ctx.registry, { missingKind: 'role', roleName: label, label: `role ${label}` })

  const children = []
  // meta/main.yml dependencies run first.
  const metaPath = firstExisting(ctx.registry, [`${found.base}/meta/main.yml`, `${found.base}/meta/main.yaml`])
  const deps = metaPath ? asList(ctx.registry[metaPath])[0]?.dependencies : null
  for (const [i, dep] of asList(Array.isArray(deps) ? deps : []).entries()) {
    const depName = typeof dep === 'string' ? dep : dep?.role ?? dep?.name
    if (!depName || seenRoles.has(depName)) continue
    seenRoles.add(depName)
    children.push(walkRole({
      roleName: depName,
      base: { ...base, key: `${base.key}.dep${i}`, label: `role ${depName}`, line: null, sourceFile: metaPath, task: typeof dep === 'object' ? dep : { role: dep }, cond: null },
      ctx: { ...ctx, keyPrefix: `${base.key}.dep${i}` },
      depth: depth + 1,
      skipped,
      seenRoles,
    }))
  }

  const handlersPath = firstExisting(ctx.registry, [`${found.base}/handlers/main.yml`, `${found.base}/handlers/main.yaml`])
  if (handlersPath && !ctx.roleHandlers.some((h) => h.path === handlersPath)) {
    ctx.roleHandlers.push({ role: label, path: handlersPath, tasks: asList(ctx.registry[handlersPath]) })
  }

  if (found.tasks) {
    // `when:` inside a role sees its defaults (below play vars) and its vars and
    // role params (above them), so `when: x_enabled | bool` isn't read as undefined.
    const load = (dir) => {
      const p = firstExisting(ctx.registry, [`${found.base}/${dir}/main.yml`, `${found.base}/${dir}/main.yaml`])
      const doc = p ? asList(ctx.registry[p])[0] : null
      return doc && typeof doc === 'object' && !Array.isArray(doc) ? doc : {}
    }
    const params = base.task && typeof base.task === 'object'
      ? { ...(typeof base.task.vars === 'object' && base.task.vars ? base.task.vars : {}), ...Object.fromEntries(Object.entries(base.task).filter(([k]) => !['role', 'name', 'vars', 'when', 'tags', 'tasks_from'].includes(k))) }
      : {}
    children.push(...walkTasks(ctx.registry[found.tasks], {
      ...ctx,
      facts: { ...load('defaults'), ...ctx.facts, ...load('vars'), ...params, ...ctx.extraVars },
      keyPrefix: base.key,
      cur: cursorFor(found.tasks, ctx.sources),
      visited: new Set(ctx.visited).add(found.tasks),
    }, depth + 1, skipped))
  }

  // Nothing to run: a role that only brings defaults or vars says so, instead of an empty group to open.
  // One with handlers or meta as well isn't "vars only": it just has no tasks.
  const hasVars = (dir) => Boolean(firstExisting(ctx.registry, [`${found.base}/${dir}/main.yml`, `${found.base}/${dir}/main.yaml`]))
  const onlyVars = (hasVars('defaults') || hasVars('vars')) && !hasVars('handlers') && !hasVars('meta')
  const emptyNote = !children.length ? (!found.tasks && onlyVars ? 'vars only' : 'no tasks') : null
  return { ...base, kind: 'group', groupKind: 'role', label: `role ${label}`, roleName: label, path: found.tasks ?? found.base, noTasks: !found.tasks, emptyNote, children }
}

function expandImports(plays, sourceFile, registry, visited = new Set(), depth = 0) {
  const out = []
  for (const play of plays) {
    const imp = play?.import_playbook ?? play?.['ansible.builtin.import_playbook']
    if (!imp) { out.push({ play, file: sourceFile }); continue }
    const resolved = resolveFileRef(imp, sourceFile, registry)
    if (registry[resolved]?.parseError) { out.push({ missingImport: String(imp), file: sourceFile, broken: { path: resolved, ...registry[resolved].parseError } }); continue }
    if (!resolved || visited.has(resolved) || depth > 8) { out.push({ missingImport: String(imp), file: sourceFile }); continue }
    out.push(...expandImports(asList(registry[resolved]), resolved, registry, new Set(visited).add(resolved), depth + 1))
  }
  return out
}

/**
 * plays: the parsed main playbook. registry: { path: parsed YAML as a list }; a file that
 * doesn't parse is an empty list with parseError: { line, message }.
 * sources: { path: raw text } for line numbers. facts: values for `when:`;
 * extraVars (-e) beat play and role vars too. host and reaches(play): the host
 * this is for, and whether a play runs on it; plays that don't get offHost = host.
 */
export function buildRunModel(plays, { facts = {}, extraVars = {}, registry = {}, sources = {}, mainPath = 'playbook.yml', host = null, reaches = null } = {}) {
  const fullRegistry = { ...registry, [mainPath]: plays }
  const stageRef = { value: 0 }
  const playbookDir = dirnameOf(mainPath)
  const playCursors = {}
  const model = { plays: [], taskCount: 0 }

  expandImports(asList(plays), mainPath, fullRegistry).forEach((entry, pi) => {
    if (entry.missingImport) {
      model.plays.push({ kind: 'missing', key: `p${pi}`, missingKind: 'import_playbook', label: entry.missingImport, sourceFile: entry.file, broken: entry.broken ?? null, suggestedPath: entry.broken || isTemplated(entry.missingImport) ? null : entry.missingImport, dynamic: isTemplated(entry.missingImport), children: [] })
      return
    }
    const { play, file } = entry
    if (!play || typeof play !== 'object') return
    playCursors[file] = playCursors[file] ?? cursorFor(file, sources)
    const playCur = playCursors[file]
    const playLine = findLine(playCur, play.name ? { name: play.name } : { hosts: play.hosts })
    const key = `p${pi}`
    const ctx = {
      facts: { ...facts, ...(play.vars && typeof play.vars === 'object' && !Array.isArray(play.vars) ? play.vars : {}), ...extraVars },
      extraVars,
      registry: fullRegistry, sources, stageRef, playbookDir,
      cur: playCur, visited: new Set([file]), roleHandlers: [], keyPrefix: key,
    }
    const sections = []
    const section = (name, children) => { if (children.length) sections.push({ kind: 'section', key: `${key}.${name}`, label: name, sectionKind: name, children }) }
    // Each section gets its own cursor starting at its key, because a play
    // may list roles: after tasks: (or any other order) in the file.
    const cursors = []
    const sectionCur = (name) => {
      const cur = cursorFor(file, sources)
      const from = Math.max(0, (playLine ?? 1) - 1)
      const at = cur.lines.findIndex((l, i) => i >= from && new RegExp(`^\\s*${name}\\s*:`).test(l))
      cur.pos = at === -1 ? from : at
      cursors.push(cur)
      return cur
    }

    section('pre_tasks', walkTasks(play.pre_tasks, { ...ctx, cur: play.pre_tasks ? sectionCur('pre_tasks') : playCur, keyPrefix: `${key}.pre` }, 0, false))

    const roles = []
    const rolesCur = play.roles ? sectionCur('roles') : playCur
    for (const [ri, entryRole] of asList(play.roles).entries()) {
      const roleName = typeof entryRole === 'string' ? entryRole : entryRole?.role ?? entryRole?.name ?? ''
      const stage = stageRef.value++
      const cond = typeof entryRole === 'object' ? conditionOf(entryRole, ctx.facts) : null
      const line = findLine(rolesCur, { __role: roleName })
      roles.push(walkRole({
        roleName,
        base: { key: `${key}.roles.${ri}`, task: typeof entryRole === 'object' ? entryRole : { role: entryRole }, label: `role ${roleName}`, sourceFile: file, line, stage, cond, skipped: cond ? !cond.value : false, loop: null, notify: [] },
        ctx: { ...ctx, stage, keyPrefix: `${key}.roles.${ri}` },
        depth: 1,
        skipped: cond ? !cond.value : false,
      }))
    }
    section('roles', roles)
    section('tasks', walkTasks(play.tasks, { ...ctx, cur: play.tasks ? sectionCur('tasks') : playCur, keyPrefix: `${key}.tasks` }, 0, false))
    section('post_tasks', walkTasks(play.post_tasks, { ...ctx, cur: play.post_tasks ? sectionCur('post_tasks') : playCur, keyPrefix: `${key}.post` }, 0, false))
    // The next play in this file starts after everything this one used.
    playCur.pos = Math.max(playCur.pos, ...cursors.map((c) => c.pos))

    // Handlers: the play's own, then those of roles it ran.
    const handlerCur = cursorFor(file, sources)
    const handlers = []
    const addHandlers = (list, from, cur, prefix) => {
      for (const h of asList(list)) {
        if (!h || typeof h !== 'object') continue
        const task = normaliseFqcn(h)
        handlers.push({
          kind: 'handler',
          key: `${prefix}.${handlers.length}`,
          task,
          label: h.name || (Array.isArray(h.listen) ? h.listen.join(', ') : h.listen) || 'handler',
          module: getModuleName(task),
          sourceFile: cur.path,
          line: findLine(cur, h),
          role: from,
          listen: Array.isArray(h.listen) ? h.listen.map(String) : h.listen ? [String(h.listen)] : [],
          notifiedBy: [],
          stage: null,
        })
      }
    }
    if (play.handlers) {
      // Skip ahead to this play's handlers: block so lines aren't taken from tasks.
      const at = handlerCur.lines.findIndex((l, i) => i >= (playLine ?? 1) - 1 && /^\s*handlers\s*:/.test(l))
      if (at !== -1) handlerCur.pos = at
      addHandlers(play.handlers, null, handlerCur, `${key}.h`)
    }
    for (const rh of ctx.roleHandlers) addHandlers(rh.tasks, rh.role, cursorFor(rh.path, sources), `${key}.h`)

    // Link notify → handlers by name or listen.
    const byName = new Map()
    const link = (n, h) => byName.set(n, [...(byName.get(n) ?? []), h])
    for (const h of handlers) {
      for (const n of [h.task.name, ...h.listen]) if (n) link(n, h)
      // A role's handler can also be notified as "role : handler" (FQCN or short role name).
      if (h.role && h.task.name) for (const r of new Set([h.role, String(h.role).split('.').pop()])) link(`${r}:${h.task.name}`, h)
    }
    const lookup = (n) => byName.get(n) ?? (() => { const m = /^\s*([^:]+?)\s*:\s*(.+?)\s*$/.exec(n); return m ? byName.get(`${m[1]}:${m[2]}`) : undefined })()
    forEachTask(sections, (t) => {
      if (!t.notify?.length) return
      t.notifyTargets = []
      t.notifyMissing = []
      for (const n of t.notify) {
        const hs = lookup(n)
        if (hs) for (const h of hs) { t.notifyTargets.push(h.key); h.notifiedBy.push(t.key) }
        else t.notifyMissing.push(n)
      }
    })
    if (handlers.length) sections.push({ kind: 'section', key: `${key}.handlers`, label: 'handlers', sectionKind: 'handlers', children: handlers })

    model.plays.push({
      kind: 'play',
      key,
      label: play.name || (Array.isArray(play.hosts) ? play.hosts.join(', ') : play.hosts) || `Play ${pi + 1}`,
      hosts: play.hosts,
      play,
      sourceFile: file,
      line: playLine,
      from: file !== mainPath ? file : null,
      offHost: reaches?.(play) === false ? host : null,
      children: sections,
    })
  })

  for (const p of model.plays) if (p.offHost) forEachTask(p.children, (t) => { t.offHost = p.offHost }, true)

  // Number every runnable item in run order.
  let n = 0
  for (const p of model.plays) forEachTask(p.children ?? [], (t, isGroup) => { if (!isGroup) t.n = ++n }, true)
  model.taskCount = n
  // Task counts and first/last task for every container, for the outline and jumps.
  const summarise = (node) => {
    let count = 0
    let skipped = 0
    let first = null
    let last = null
    for (const ch of node.children ?? []) {
      if (ch.children) {
        const s = summarise(ch)
        count += s.count
        skipped += s.skipped
        first = first ?? s.first
        last = s.last ?? last
      } else if (ch.n) {
        count += 1
        if (ch.skipped) skipped += 1
        first = first ?? ch.key
        last = ch.key
      }
    }
    Object.assign(node, { count, skippedCount: skipped, firstTask: first, lastTask: last })
    return { count, skipped, first, last }
  }
  for (const p of model.plays) summarise(p)
  // Roles a play runs, counted the way the location band counts them: every role group, dependencies included.
  for (const p of model.plays) {
    const roles = new Set()
    forEachTask(p.children ?? [], (g, isGroup) => { if (isGroup && g.groupKind === 'role') roles.add(g.roleName) }, true)
    p.roleCount = roles.size
  }
  model.index = indexModel(model)
  return model
}

/** Visit tasks, handlers and missing items (and groups when withGroups). */
export function forEachTask(items, fn, includeHandlers = true) {
  for (const it of items) {
    if (it.kind === 'section' || it.kind === 'group') {
      if (it.kind === 'group') fn(it, true)
      forEachTask(it.children ?? [], fn, includeHandlers)
    } else if (it.kind === 'task' || it.kind === 'missing' || (includeHandlers && it.kind === 'handler')) {
      fn(it, false)
    }
  }
}

function indexModel(model) {
  const byKey = new Map()
  const walk = (items, parents) => {
    for (const it of items) {
      byKey.set(it.key, { item: it, parents })
      if (it.children) walk(it.children, [...parents, it])
    }
  }
  walk(model.plays, [])
  return byKey
}

/**
 * Flatten the tree into rows for the run list, hiding the children of
 * collapsed groups. Returns [{ item, depth, type }].
 */
export function flattenModel(model, collapsed = new Set()) {
  const rows = []
  const walk = (items, depth) => {
    for (const it of items) {
      rows.push({ item: it, depth })
      if (it.children && it.children.length && !collapsed.has(it.key)) walk(it.children, depth + 1)
    }
  }
  walk(model.plays, 0)
  return rows
}

export function countTasks(item) {
  let n = 0
  forEachTask(item.children ?? [], (t, isGroup) => { if (!isGroup) n += 1 })
  return n
}

export function allGroupKeys(model) {
  const keys = []
  for (const { item } of model.index.values()) if (item.kind === 'group') keys.push(item.key)
  return keys
}
