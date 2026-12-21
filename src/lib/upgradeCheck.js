/**
 * ansible-core 2.19 upgrade check. Reads every YAML file in a project and
 * reports what 2.19 (and later) stops on, or does differently, with the file
 * and line and a suggested fix. Static: nothing runs.
 *
 * Every rule here has cases in upgradeCases.js that are run in real
 * ansible-core 2.18 and 2.19 by scripts/verify-upgrade.mjs, which also checks
 * this file reports exactly the expected rule for each.
 *
 * Severity:
 *   breaks  2.19 stops with an error here.
 *   check   2.19 may stop, or gives a different value; look at it.
 */
import { loadAllYaml } from './yamlSchema.js'

export const RULES = {
  'non-boolean': { severity: 'breaks', title: 'Condition isn’t true or false' },
  'maybe-non-boolean': { severity: 'check', title: 'Condition must be true or false' },
  'embedded-template': { severity: 'breaks', title: '{{ }} inside an expression' },
  range: { severity: 'breaks', title: 'range() returned without | list' },
  'stat-exists': { severity: 'breaks', title: 'stat result read without .stat' },
  'async-finished': { severity: 'breaks', title: 'async_status finished/started used as true or false' },
  'string-filter-on-list': { severity: 'check', title: 'Text filter applied to a list' },
  'if-without-else': { severity: 'check', title: '{% if %} without {% else %}' },
}

const CONDITION_KEYS = ['when', 'failed_when', 'changed_when', 'until']
const ASSERT_KEYS = new Set(['assert', 'ansible.builtin.assert', 'ansible.legacy.assert'])
const TASK_KEYWORDS = new Set(['name', 'when', 'register', 'loop', 'with_items', 'with_dict', 'with_list', 'loop_control', 'vars', 'tags', 'notify', 'become', 'become_user', 'ignore_errors', 'failed_when', 'changed_when', 'until', 'retries', 'delay', 'delegate_to', 'run_once', 'no_log', 'environment', 'args', 'block', 'rescue', 'always', 'check_mode', 'diff', 'listen', 'async', 'poll', 'throttle', 'any_errors_fatal', 'local_action', 'action', 'connection', 'timeout', 'debugger', 'module_defaults', 'collections', 'remote_user', 'port', 'become_method', 'become_flags', 'ignore_unreachable'])
const STRING_FILTERS = new Set(['replace', 'regex_replace', 'upper', 'lower', 'trim', 'capitalize', 'title', 'quote', 'b64encode', 'b64decode'])

// What a registered result's fields are, for any module.
const RESULT_FIELDS = {
  changed: 'bool', failed: 'bool', skipped: 'bool', unreachable: 'bool',
  rc: 'int', status: 'int', elapsed: 'int',
  stdout: 'str', stderr: 'str', msg: 'str', content: 'str', path: 'str', dest: 'str',
  stdout_lines: 'list', stderr_lines: 'list', results: 'list', files: 'list',
  json: 'dict', stat: 'dict',
}
const MAGIC = { ansible_check_mode: 'bool', ansible_diff_mode: 'bool', inventory_hostname: 'str', inventory_hostname_short: 'str', ansible_hostname: 'str', ansible_host: 'str', groups: 'dict', hostvars: 'dict', group_names: 'list', ansible_play_hosts: 'list', ansible_verbosity: 'int' }

const TYPE_WORD = { str: 'a string', int: 'a number', float: 'a number', list: 'a list', dict: 'a dictionary', null: 'None' }

// ── reading the project ──────────────────────────────────────────────────

const isVarsFile = (p) => /(^|\/)(group_vars|host_vars)\//.test(p) || /(^|\/)roles\/[^/]+\/(defaults|vars)\//.test(p) || /(^|\/)vars\/[^/]+\.ya?ml$/.test(p)
const typeOf = (v) => (v === null || v === undefined ? 'null' : Array.isArray(v) ? 'list' : typeof v === 'boolean' ? 'bool' : typeof v === 'number' ? (Number.isInteger(v) ? 'int' : 'float') : typeof v === 'string' ? (/\{\{|\{%/.test(v) ? 'template' : 'str') : 'dict')

function loadDocs(text) {
  try { return loadAllYaml(text ?? '', { json: true }) } catch { return [] }
}

/** Variable name → where it's set and with what type; register name → module. */
function collectContext(files) {
  const vars = new Map()
  const registers = new Map()
  const addVar = (name, value, file) => {
    if (!vars.has(name)) vars.set(name, [])
    vars.get(name).push({ type: typeOf(value), file, value })
  }
  for (const [file, text] of Object.entries(files)) {
    if (!/\.ya?ml$/i.test(file)) continue
    for (const doc of loadDocs(text)) {
      if (isVarsFile(file) && doc && typeof doc === 'object' && !Array.isArray(doc)) {
        for (const [k, v] of Object.entries(doc)) addVar(k, v, file)
        continue
      }
      walk(doc, (obj) => {
        if (obj.vars && typeof obj.vars === 'object' && !Array.isArray(obj.vars)) for (const [k, v] of Object.entries(obj.vars)) addVar(k, v, file)
        const sf = obj.set_fact ?? obj['ansible.builtin.set_fact']
        if (sf && typeof sf === 'object') for (const [k, v] of Object.entries(sf)) if (k !== 'cacheable') addVar(k, v, file)
        if (typeof obj.register === 'string') registers.set(obj.register, moduleOf(obj))
      })
    }
  }
  return { vars, registers }
}

function moduleOf(task) {
  const k = Object.keys(task).find((key) => !TASK_KEYWORDS.has(key) && !key.startsWith('with_'))
  return k ? k.replace(/^ansible\.(builtin|legacy)\./, '') : null
}

function walk(node, visit) {
  if (Array.isArray(node)) { for (const n of node) walk(n, visit); return }
  if (!node || typeof node !== 'object') return
  visit(node)
  for (const v of Object.values(node)) if (v && typeof v === 'object') walk(v, visit)
}

// ── reading expressions ──────────────────────────────────────────────────

/** Split at a separator that isn't inside quotes or brackets. Word separators need spaces around them. */
function splitTop(expr, sep) {
  const parts = []
  let depth = 0; let quote = null; let start = 0
  const word = /^[a-z]+$/.test(sep)
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i]
    if (quote) { if (ch === '\\') i += 1; else if (ch === quote) quote = null; continue }
    if (ch === '"' || ch === "'") { quote = ch; continue }
    if ('([{'.includes(ch)) depth += 1
    else if (')]}'.includes(ch)) depth -= 1
    else if (depth === 0 && expr.startsWith(sep, i)) {
      if (word && !(/\s/.test(expr[i - 1] ?? ' ') && /\s/.test(expr[i + sep.length] ?? ' '))) continue
      if (sep === '|' && expr[i + 1] === '|') { i += 1; continue }
      parts.push(expr.slice(start, i)); start = i + sep.length; i += sep.length - 1
    }
  }
  parts.push(expr.slice(start))
  return parts.map((p) => p.trim())
}

function hasTop(expr, re) {
  let depth = 0; let quote = null; let flat = ''
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i]
    if (quote) { if (ch === '\\') i += 1; else if (ch === quote) quote = null; flat += ' '; continue }
    if (ch === '"' || ch === "'") { quote = ch; flat += ' '; continue }
    if ('([{'.includes(ch)) depth += 1
    else if (')]}'.includes(ch)) { depth -= 1; flat += ' '; continue }
    flat += depth === 0 ? ch : ' '
  }
  return re.test(flat)
}

function stripParens(e) {
  let s = e.trim()
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0; let wraps = true
    for (let i = 0; i < s.length; i += 1) {
      if (s[i] === '(') depth += 1
      else if (s[i] === ')') { depth -= 1; if (depth === 0 && i < s.length - 1) { wraps = false; break } }
    }
    if (!wraps) break
    s = s.slice(1, -1).trim()
  }
  return s
}

/**
 * What a conditional expression evaluates to: { kind: bool | nonbool |
 * unknown, type?, why? }. Uses the types of variables set in the project.
 */
function classify(expr, ctx) {
  const e = stripParens(expr)
  for (const op of ['or', 'and']) {
    const parts = splitTop(e, op)
    if (parts.length > 1) {
      const kinds = parts.map((p) => classify(p, ctx))
      // and/or give back one of their operands, not true or false.
      const bad = kinds.find((k) => k.kind === 'nonbool')
      if (bad) return { ...bad, why: `${op} gives back one of its sides, and ${bad.why ?? 'one side isn’t true or false'}` }
      return kinds.every((k) => k.kind === 'bool') ? { kind: 'bool' } : { kind: 'unknown', name: kinds.find((k) => k.name)?.name }
    }
  }
  if (/^not\s/.test(e)) return { kind: 'bool' }
  if (hasTop(e, /==|!=|<=|>=|<|>|\s(not\s+)?in\s/)) return { kind: 'bool' }
  if (hasTop(e, /\sis\s/)) {
    // A test binds tighter than ~ and +, so "x is t ~ 'y'" is a string.
    if (hasTop(e, /~|\s\+\s/)) return { kind: 'nonbool', type: 'str', why: 'the test runs first and ~ then joins its result into a string' }
    return { kind: 'bool' }
  }
  if (/^(["']).*\1$/s.test(e)) return { kind: 'nonbool', type: 'str', why: 'it’s quoted, so it’s a string' }
  if (/^(true|false|True|False)$/.test(e)) return { kind: 'bool' }
  if (/^-?\d+(\.\d+)?$/.test(e)) return { kind: 'nonbool', type: 'int', why: 'it’s a number' }
  if (/^(none|None)$/.test(e)) return { kind: 'nonbool', type: 'null', why: 'it’s None' }

  const chain = splitTop(e, '|')
  if (chain.length > 1) {
    const last = chain[chain.length - 1]
    const name = last.match(/^([\w.]+)/)?.[1]?.split('.').pop()
    if (name === 'bool') return { kind: 'bool' }
    if (['length', 'count', 'int', 'float', 'abs', 'round', 'sum'].includes(name)) return { kind: 'nonbool', type: 'int', why: `| ${name} gives a number` }
    if (name === 'default' || name === 'd') {
      const arg = last.match(/\((.*)\)$/s)?.[1]?.split(',')[0]?.trim() ?? ''
      const base = classify(chain.slice(0, -1).join(' | '), ctx)
      const fallback = classify(arg || 'None', ctx)
      if (base.kind === 'nonbool') return base
      if (fallback.kind === 'nonbool') return { ...fallback, why: `the default is ${TYPE_WORD[fallback.type] ?? 'not true or false'}` }
      if (base.kind === 'bool' && fallback.kind === 'bool') return { kind: 'bool' }
      return fallback.kind === 'bool' ? { kind: 'bool' } : { kind: 'unknown', name: base.name }
    }
    if (name && ['ternary'].includes(name)) return { kind: 'unknown' }
    return { kind: 'nonbool', type: 'str', why: `| ${name} doesn’t give true or false` }
  }

  const ident = e.match(/^([A-Za-z_]\w*)((?:\.\w+|\[[^\]]+\])*)$/)
  if (ident) {
    const [, base, rest] = ident
    const path = [...rest.matchAll(/\.(\w+)|\[["']?([^\]"']+)["']?\]/g)].map((m) => m[1] ?? m[2])
    // A loop item: its shape comes from what the task loops over.
    if (base === (ctx.loopVar ?? 'item')) {
      let v = ctx.loopSample
      for (const p of path) v = v && typeof v === 'object' ? v[p] : undefined
      if (v === undefined) return { kind: 'bool-unknowable' }
      const t = typeOf(v)
      if (t === 'bool') return { kind: 'bool' }
      if (t === 'template' || t === 'null') return { kind: 'bool-unknowable' }
      return { kind: 'nonbool', type: t, why: `${e} is ${TYPE_WORD[t]} in what the task loops over` }
    }
    if (ctx.registers.has(base) && path.length) {
      const field = path[0]
      if (field === 'stat' && path.length > 1) return path[1] === 'exists' || path[1].startsWith('is') ? { kind: 'bool' } : { kind: 'unknown', name: e }
      const t = RESULT_FIELDS[field]
      if (t === 'bool') return { kind: 'bool' }
      if (t) return { kind: 'nonbool', type: t, why: `${field} on a registered result is ${TYPE_WORD[t]}` }
      return { kind: 'unknown', name: e }
    }
    if (!path.length) {
      if (MAGIC[base]) return MAGIC[base] === 'bool' ? { kind: 'bool' } : { kind: 'nonbool', type: MAGIC[base], why: `${base} is ${TYPE_WORD[MAGIC[base]]}` }
      const seen = ctx.vars.get(base)
      if (seen?.length) {
        const types = new Set(seen.map((s) => s.type))
        if (types.size === 1 && types.has('bool')) return { kind: 'bool' }
        const bad = seen.find((s) => !['bool', 'template', 'null'].includes(s.type))
        if (bad) return { kind: 'nonbool', type: bad.type, why: `${base} is ${TYPE_WORD[bad.type]} in ${bad.file}` }
      }
    }
    return { kind: 'unknown', name: e }
  }
  return { kind: 'unknown' }
}

/** One element of what a task loops over, when the project shows it. */
function loopSample(task, ctx) {
  const src = task.loop ?? task.with_items ?? task.with_list ?? task.with_dict
  if (Array.isArray(src)) return src[0]
  if (typeof src !== 'string') return undefined
  const m = src.match(/^\{\{\s*([A-Za-z_]\w*)\s*(\|[\s\S]*?)?\}\}$/)
  if (!m) return undefined
  const value = ctx.vars.get(m[1])?.find((x) => x.value !== undefined)?.value
  if (value === undefined) return undefined
  if (/dict2items/.test(m[2] ?? '') || task.with_dict) {
    const [k, v] = Object.entries(value ?? {})[0] ?? []
    return k === undefined ? undefined : { key: k, value: v }
  }
  return Array.isArray(value) ? value[0] : undefined
}

/** A fix for a condition that isn't true or false. */
function boolFix(expr, type) {
  const e = expr.trim()
  if (type === 'str') return `${e} | length > 0   (or ${e} | bool, if it holds yes/no)`
  if (type === 'int' || type === 'float') return `${e} != 0`
  if (type === 'list' || type === 'dict') return `${e} | length > 0`
  return `${e} is truthy`
}

// ── the check ────────────────────────────────────────────────────────────

/**
 * files: { path: text }. Returns { findings, scanned, unparsed }: unparsed lists
 * the files whose YAML can't be read ({ file, line }), which weren't checked. Each finding:
 * { rule, severity, file, line, key, expr, message, fix }.
 */
export function checkUpgrade(files) {
  const ctx = collectContext(files)
  const findings = []
  let scanned = 0
  const unparsed = []
  for (const [file, text] of Object.entries(files)) {
    if (!/\.ya?ml$/i.test(file)) continue
    try { loadAllYaml(text ?? '', { json: true }) } catch (e) { unparsed.push({ file, line: (e.mark?.line ?? 0) + 1 }); continue }
    scanned += 1
    const lines = (text ?? '').split('\n')
    const cursor = new Map()
    // The line a key and its value start on. Repeats of the same text are matched in order.
    const lineOf = (needle, key) => {
      const probe = String(needle).trim().slice(0, 40)
      const k = `${key}|${probe}`
      const from = (cursor.get(k) ?? -1) + 1
      for (const start of [from, 0]) {
        for (let i = start; i < lines.length; i += 1) {
          if (lines[i].includes(probe) || (key && new RegExp(`^\\s*-?\\s*${key}\\s*:`).test(lines[i]) && lines.slice(i, i + 6).some((l) => l.includes(probe)))) {
            cursor.set(k, i)
            return i + 1
          }
        }
      }
      return null
    }
    const add = (rule, key, expr, message, fix) => {
      findings.push({ rule, severity: RULES[rule].severity, title: RULES[rule].title, file, line: lineOf(expr, key), key, expr: String(expr), message, fix })
    }

    const checkCondition = (key, value) => {
      if (typeof value === 'boolean') return
      if (typeof value === 'number') { add('non-boolean', key, value, `This ${key}: is a number. From 2.19 a condition has to be true or false.`, boolFix(String(value), 'int')); return }
      if (typeof value !== 'string' || !value.trim()) return
      let expr = value.trim()
      const whole = expr.match(/^\{\{-?([\s\S]*?)-?\}\}$/)
      if (whole && !whole[1].includes('{{')) expr = whole[1].trim()
      else if (/\{\{|\{%/.test(expr)) {
        add('embedded-template', key, value, `${key}: is already an expression, so {{ }} inside it is an error from 2.19. Use the variable directly.`, value.replace(/\{\{\s*|\s*\}\}/g, ''))
        return
      }
      const statUse = expr.match(/\b(\w+)\.exists\b/)
      if (statUse && ctx.registers.get(statUse[1]) === 'stat') {
        add('stat-exists', key, value, `stat puts exists under .stat, so ${statUse[1]}.exists is undefined. Before 2.19 this condition silently never matched; 2.19 reports it.`, expr.replace(`${statUse[1]}.exists`, `${statUse[1]}.stat.exists`))
        return
      }
      const asyncUse = expr.match(/^(\w+)\.(finished|started)$/)
      if (asyncUse) {
        add('async-finished', key, value, `async_status gives ${asyncUse[2]} as a number (0 or 1), which isn’t true or false from 2.19.`, `${asyncUse[1]} is ${asyncUse[2]}`)
        return
      }
      const c = classify(expr, ctx)
      if (c.kind === 'nonbool') add('non-boolean', key, value, `This ${key}: gives ${TYPE_WORD[c.type] ?? 'something'} (${c.why}), not true or false. 2.19 stops here.`, boolFix(expr, c.type))
      else if (c.kind === 'unknown' && c.name && /^[\w.[\]'"]+$/.test(c.name)) {
        add('maybe-non-boolean', key, value, `From 2.19 this only works if ${c.name} is true or false. If it can be a string, a list or a number, say what you mean.`, boolFix(expr, 'str'))
      }
    }

    const checkString = (key, s) => {
      if (typeof s !== 'string' || !/\{\{|\{%/.test(s)) return
      for (const m of s.matchAll(/\{\{-?([\s\S]*?)-?\}\}/g)) {
        const inner = m[1].trim()
        const chain = splitTop(inner, '|')
        if (/^range\s*\(/.test(chain[chain.length - 1])) add('range', key, s, 'From 2.19 range() stays a range, which can’t be stored or looped over until it’s turned into a list.', s.replace(m[0], `{{ ${inner} | list }}`))
        if (chain.length > 1 && /^\[/.test(chain[0])) {
          const f = chain[1].match(/^(\w+)/)?.[1]
          if (STRING_FILTERS.has(f)) add('string-filter-on-list', key, s, `| ${f} works on text. From 2.19 it gets the text of the list, so you get one string like "['a', 'b']" instead of a list.`, s.replace(`| ${chain[1]}`, `| map('${f}'${chain[1].slice(f.length).replace(/^\(/, ', ').replace(/\)$/, '')}) | list`).replace(", )", ')'))
        } else if (chain.length > 1 && /^[A-Za-z_]\w*$/.test(chain[0])) {
          const f = chain[1].match(/^(\w+)/)?.[1]
          const seen = ctx.vars.get(chain[0])
          if (STRING_FILTERS.has(f) && seen?.some((x) => x.type === 'list')) add('string-filter-on-list', key, s, `${chain[0]} is a list, and | ${f} works on text. From 2.19 you get one string like "['a', 'b']" instead of a list.`, `{{ ${chain[0]} | map('${f}'${chain[1].slice(f.length).replace(/^\(/, ', ').replace(/\)$/, '')}) | list }}`.replace(", )", ')'))
        }
      }
      if (/\{%-?\s*if\b/.test(s) && !/\{%-?\s*else\b/.test(s)) add('if-without-else', key, s, 'When the if is false, 2.19 gives None here instead of an empty string. Since 2.19.1, module options that expect text treat None as empty, but your own variables and templates still see None.', s.replace(/\{%-?\s*endif\s*-?%\}/, '{% else %}{{ "" }}{% endif %}'))
    }

    for (const doc of loadDocs(text)) {
      walk(doc, (obj) => {
        ctx.loopVar = obj.loop_control?.loop_var ?? 'item'
        ctx.loopSample = loopSample(obj, ctx)
        for (const key of CONDITION_KEYS) {
          if (!(key in obj)) continue
          for (const v of Array.isArray(obj[key]) ? obj[key] : [obj[key]]) checkCondition(key, v)
        }
        for (const [k, args] of Object.entries(obj)) {
          if (ASSERT_KEYS.has(k) && args && typeof args === 'object' && 'that' in args) {
            for (const v of Array.isArray(args.that) ? args.that : [args.that]) checkCondition('that', v)
          }
          if (typeof args === 'string' && !CONDITION_KEYS.includes(k)) checkString(k, args)
          if (Array.isArray(args)) for (const v of args) if (typeof v === 'string') checkString(k, v)
        }
      })
    }
  }
  findings.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'breaks' ? -1 : 1) || a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0))
  return { findings, scanned, unparsed }
}
