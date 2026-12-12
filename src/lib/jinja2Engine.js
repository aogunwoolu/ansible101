/**
 * Ansible-flavoured Jinja2 on top of Nunjucks.
 *
 * Nunjucks covers the syntax; the common Ansible filters and tests are added
 * here. Nunjucks hands keyword arguments to filters as a trailing object
 * tagged `__keywords`, so every filter that takes kwargs goes through
 * `splitArgs` first.
 */
import nunjucks from 'nunjucks'
import yaml from 'js-yaml'

let env = null

function splitArgs(args) {
  const last = args[args.length - 1]
  if (last && typeof last === 'object' && last.__keywords) {
    const { __keywords, ...kw } = last
    return { pos: args.slice(0, -1), kw }
  }
  return { pos: args, kw: {} }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const toList = (v) => {
  if (Array.isArray(v)) return v
  if (v == null) return []
  if (typeof v === 'string') return [...v]
  if (isObj(v)) return Object.keys(v)
  return [v]
}

function getAttr(item, path) {
  if (path == null) return item
  return String(path).split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), item)
}

function compareVersions(a, b) {
  const pa = String(a).split(/[.\-+]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x))
  const pb = String(b).split(/[.\-+]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x))
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const x = pa[i] ?? 0
    const y = pb[i] ?? 0
    if (x === y) continue
    if (typeof x === 'number' && typeof y === 'number') return x < y ? -1 : 1
    return String(x) < String(y) ? -1 : 1
  }
  return 0
}

const VERSION_OPS = {
  '<': (c) => c < 0, lt: (c) => c < 0,
  '<=': (c) => c <= 0, le: (c) => c <= 0,
  '>': (c) => c > 0, gt: (c) => c > 0,
  '>=': (c) => c >= 0, ge: (c) => c >= 0,
  '==': (c) => c === 0, '=': (c) => c === 0, eq: (c) => c === 0,
  '!=': (c) => c !== 0, '<>': (c) => c !== 0, ne: (c) => c !== 0,
}

// Python's re uses \1 for backreferences; JS uses $1.
const pyReplacement = (s) => String(s ?? '').replace(/\\(\d)/g, '$$$1').replace(/\\g<(\d+)>/g, '$$$1')

const pyType = (v) => {
  if (v === undefined) return 'AnsibleUndefined'
  if (v === null) return 'NoneType'
  if (typeof v === 'boolean') return 'bool'
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float'
  if (typeof v === 'string') return 'str'
  if (Array.isArray(v)) return 'list'
  return 'dict'
}

const TESTS = {
  none: (v) => v === null,
  string: (v) => typeof v === 'string',
  number: (v) => typeof v === 'number',
  integer: (v) => Number.isInteger(v),
  float: (v) => typeof v === 'number' && !Number.isInteger(v),
  boolean: (v) => typeof v === 'boolean',
  mapping: (v) => isObj(v),
  sequence: (v) => Array.isArray(v) || typeof v === 'string',
  iterable: (v) => Array.isArray(v) || typeof v === 'string' || isObj(v),
  truthy: (v) => Boolean(v),
  falsy: (v) => !v,
  version: (v, other, op = '==') => (VERSION_OPS[op] ?? VERSION_OPS['=='])(compareVersions(v, other)),
  version_compare: (v, other, op = '==') => (VERSION_OPS[op] ?? VERSION_OPS['=='])(compareVersions(v, other)),
  match: (v, re) => { try { return new RegExp(`^(?:${re})`).test(String(v)) } catch { return false } },
  search: (v, re) => { try { return new RegExp(re).test(String(v)) } catch { return false } },
  regex: (v, re) => { try { return new RegExp(re).test(String(v)) } catch { return false } },
  in: (v, seq) => (Array.isArray(seq) || typeof seq === 'string' ? seq.includes(v) : isObj(seq) && v in seq),
  contains: (seq, v) => (Array.isArray(seq) || typeof seq === 'string' ? seq.includes(v) : isObj(seq) && v in seq),
  subset: (a, b) => toList(a).every((x) => toList(b).includes(x)),
  superset: (a, b) => toList(b).every((x) => toList(a).includes(x)),
  success: (r) => isObj(r) && !r.failed,
  succeeded: (r) => isObj(r) && !r.failed,
  failed: (r) => isObj(r) && Boolean(r.failed),
  changed: (r) => isObj(r) && Boolean(r.changed),
  skipped: (r) => isObj(r) && Boolean(r.skipped),
  equalto: (a, b) => a === b,
  eq: (a, b) => a === b,
  ne: (a, b) => a !== b,
}

function runTest(name, value, args) {
  if (name === 'defined') return value !== undefined
  if (name === 'undefined') return value === undefined
  const fn = TESTS[name]
  return fn ? Boolean(fn(value, ...args)) : Boolean(value)
}

function sortValues(arr, { reverse = false, attribute = null, case_sensitive = false } = {}) {
  const key = (v) => {
    const x = getAttr(v, attribute)
    return typeof x === 'string' && !case_sensitive ? x.toLowerCase() : x
  }
  const out = [...toList(arr)].sort((a, b) => {
    const x = key(a)
    const y = key(b)
    if (x === y) return 0
    return x < y ? -1 : 1
  })
  return reverse ? out.reverse() : out
}

function deepMerge(a, b) {
  const out = { ...a }
  for (const [k, v] of Object.entries(b ?? {})) out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : v
  return out
}

// Nunjucks compiles `x is version('1.0', '>=')` with no comma between the
// test's arguments, which is a JS syntax error. Patch the compiler to join
// them properly.
function patchMultiArgTests() {
  const proto = nunjucks.compiler?.Compiler?.prototype
  if (!proto || proto.__a101Patched) return
  proto.compileIs = function compileIs(node, frame) {
    const right = node.right.name ? node.right.name.value : node.right.value
    this._emit(`env.getTest("${right}").call(context, `)
    this.compile(node.left, frame)
    if (node.right.args) {
      this._emit(',')
      this._compileAggregate(node.right.args, frame)
    }
    this._emit(') === true')
  }
  proto.__a101Patched = true
}

function getEnv() {
  if (env) return env
  patchMultiArgTests()
  if (typeof nunjucks.installJinjaCompat === 'function') nunjucks.installJinjaCompat()
  env = new nunjucks.Environment(null, { autoescape: false, throwOnUndefined: false })

  const add = (name, fn) => env.addFilter(name, (val, ...rest) => {
    const { pos, kw } = splitArgs(rest)
    return fn(val, pos, kw)
  })

  // ── values / logic
  add('default', (v, [def = '', bool = false], kw) => {
    const useBool = kw.boolean ?? bool
    return v === undefined || (useBool && !v) ? (kw.default_value ?? def) : v
  })
  add('d', (v, [def = '', bool = false]) => (v === undefined || (bool && !v) ? def : v))
  add('mandatory', (v, [msg]) => {
    if (v === undefined) throw new Error(msg || 'Mandatory variable is not defined')
    return v
  })
  add('ternary', (v, [t, f, n]) => (v === null && n !== undefined ? n : v ? t : f))
  add('bool', (v) => {
    if (typeof v === 'boolean') return v
    if (typeof v === 'string') return ['yes', 'true', '1', 'on', 'y'].includes(v.trim().toLowerCase())
    return Boolean(v)
  })
  add('type_debug', (v) => pyType(v))

  // ── numbers
  add('int', (v, [def = 0, base = 10]) => { const n = parseInt(v, base); return Number.isNaN(n) ? def : n })
  add('float', (v, [def = 0]) => { const n = parseFloat(v); return Number.isNaN(n) ? def : n })
  add('abs', (v) => Math.abs(v))
  add('round', (v, [precision = 0, method = 'common']) => {
    const f = 10 ** precision
    const n = Number(v) * f
    const r = method === 'ceil' ? Math.ceil(n) : method === 'floor' ? Math.floor(n) : Math.round(n)
    return r / f
  })

  // ── strings
  add('string', (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)))
  add('lower', (v) => String(v ?? '').toLowerCase())
  add('upper', (v) => String(v ?? '').toUpperCase())
  add('trim', (v) => String(v ?? '').trim())
  add('replace', (v, [from, to = '', count]) => {
    let s = String(v ?? '')
    if (count === undefined) return s.split(from).join(to)
    for (let i = 0; i < count; i += 1) s = s.replace(from, to)
    return s
  })
  add('regex_replace', (v, [pattern, replacement = '', ignorecase = false], kw) => {
    const flags = `g${kw.ignorecase ?? ignorecase ? 'i' : ''}${kw.multiline ? 'm' : ''}`
    try { return String(v ?? '').replace(new RegExp(pattern, flags), pyReplacement(replacement)) } catch { return v }
  })
  add('regex_search', (v, [pattern, ...groups], kw) => {
    try {
      const m = String(v ?? '').match(new RegExp(pattern, kw.ignorecase ? 'i' : ''))
      if (!m) return null
      if (!groups.length) return m[0]
      return groups.map((g) => m[Number(String(g).replace(/^\\/, ''))])
    } catch { return null }
  })
  add('regex_findall', (v, [pattern], kw) => {
    try { return [...String(v ?? '').matchAll(new RegExp(pattern, `g${kw.ignorecase ? 'i' : ''}`))].map((m) => (m.length > 2 ? m.slice(1) : m[1] ?? m[0])) } catch { return [] }
  })
  add('regex_escape', (v) => String(v ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  add('split', (v, [sep, max]) => {
    const s = String(v ?? '')
    const parts = sep === undefined || sep === null ? s.trim().split(/\s+/).filter(Boolean) : s.split(sep)
    if (max === undefined) return parts
    return [...parts.slice(0, max), parts.slice(max).join(sep ?? ' ')].filter((p, i) => i < max || p !== '')
  })
  add('join', (v, [sep = ''], kw) => {
    const d = kw.d ?? sep
    const list = toList(v).map((x) => getAttr(x, kw.attribute))
    return list.map((x) => (x == null ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x))).join(d)
  })
  add('quote', (v) => `'${String(v ?? '').replace(/'/g, "'\"'\"'")}'`)
  add('b64encode', (v) => btoa(unescape(encodeURIComponent(String(v ?? '')))))
  add('b64decode', (v) => { try { return decodeURIComponent(escape(atob(String(v ?? '')))) } catch { return v } })
  add('hash', (v, [algo = 'sha1']) => `<${algo} hash of "${v}">`)
  add('checksum', (v) => `<sha1 hash of "${v}">`)
  add('password_hash', (v, [scheme = 'sha512']) => `<${scheme} password hash>`)
  add('comment', (v) => String(v ?? '').split('\n').map((l) => `# ${l}`).join('\n'))

  // ── paths
  add('basename', (v) => String(v ?? '').split('/').pop())
  add('dirname', (v) => { const s = String(v ?? ''); const i = s.lastIndexOf('/'); return i <= 0 ? (i === 0 ? '/' : '') : s.slice(0, i) })
  add('splitext', (v) => { const s = String(v ?? ''); const b = s.lastIndexOf('/'); const d = s.lastIndexOf('.'); return d > b + 1 ? [s.slice(0, d), s.slice(d)] : [s, ''] })
  add('expanduser', (v) => String(v ?? '').replace(/^~(?=\/|$)/, '/home/user'))
  add('realpath', (v) => v)
  add('relpath', (v) => v)
  add('win_basename', (v) => String(v ?? '').split('\\').pop())

  // ── lists
  add('list', (v) => toList(v))
  add('first', (v) => toList(v)[0])
  add('last', (v) => { const l = toList(v); return l[l.length - 1] })
  add('length', (v) => (v == null ? 0 : isObj(v) ? Object.keys(v).length : v.length ?? 0))
  add('count', (v) => (v == null ? 0 : isObj(v) ? Object.keys(v).length : v.length ?? 0))
  add('unique', (v, _pos, kw) => {
    const seen = new Set()
    return toList(v).filter((x) => {
      const k = JSON.stringify(getAttr(x, kw.attribute))
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  })
  add('flatten', (v, [levels], kw) => {
    const depth = kw.levels ?? levels ?? Infinity
    const out = toList(v).flat(depth)
    return kw.skip_nulls === false ? out : out.filter((x) => x != null)
  })
  add('sort', (v, [reverse = false, caseSensitive = false, attribute = null], kw) => sortValues(v, {
    reverse: kw.reverse ?? reverse,
    case_sensitive: kw.case_sensitive ?? caseSensitive,
    attribute: kw.attribute ?? attribute,
  }))
  add('reverse', (v) => (typeof v === 'string' ? [...v].reverse().join('') : [...toList(v)].reverse()))
  add('min', (v, _pos, kw) => { const l = toList(v); return l.length ? sortValues(l, { attribute: kw.attribute, case_sensitive: true })[0] : undefined })
  add('max', (v, _pos, kw) => { const l = toList(v); return l.length ? sortValues(l, { attribute: kw.attribute, case_sensitive: true, reverse: true })[0] : undefined })
  add('sum', (v, [attribute, start = 0], kw) => toList(v).reduce((s, x) => s + Number(getAttr(x, kw.attribute ?? attribute) ?? 0), kw.start ?? start))
  add('map', (v, [filterName, ...fArgs], kw) => {
    const list = toList(v)
    if (kw.attribute !== undefined) return list.map((x) => getAttr(x, kw.attribute) ?? kw.default)
    if (!filterName) return list
    const filter = env.getFilter(filterName)
    return list.map((x) => filter(x, ...fArgs))
  })
  add('select', (v, [test, ...tArgs]) => toList(v).filter((x) => (test ? runTest(test, x, tArgs) : Boolean(x))))
  add('reject', (v, [test, ...tArgs]) => toList(v).filter((x) => !(test ? runTest(test, x, tArgs) : Boolean(x))))
  add('selectattr', (v, [attr, test, ...tArgs]) => toList(v).filter((x) => {
    const a = getAttr(x, attr)
    return test ? runTest(test, a, tArgs) : Boolean(a)
  }))
  add('rejectattr', (v, [attr, test, ...tArgs]) => toList(v).filter((x) => {
    const a = getAttr(x, attr)
    return !(test ? runTest(test, a, tArgs) : Boolean(a))
  }))
  add('zip', (v, others) => toList(v).map((x, i) => [x, ...others.map((o) => toList(o)[i])]))
  add('zip_longest', (v, others, kw) => {
    const lists = [toList(v), ...others.map(toList)]
    const n = Math.max(...lists.map((l) => l.length))
    return Array.from({ length: n }, (_, i) => lists.map((l) => (i < l.length ? l[i] : kw.fillvalue ?? null)))
  })
  add('product', (v, [other]) => toList(v).flatMap((x) => toList(other).map((y) => [x, y])))
  add('union', (v, [other]) => [...new Set([...toList(v), ...toList(other)])])
  add('intersect', (v, [other]) => toList(v).filter((x) => toList(other).includes(x)))
  add('difference', (v, [other]) => toList(v).filter((x) => !toList(other).includes(x)))
  add('symmetric_difference', (v, [other]) => {
    const a = toList(v)
    const b = toList(other)
    return [...a.filter((x) => !b.includes(x)), ...b.filter((x) => !a.includes(x))]
  })
  add('batch', (v, [size, fill]) => {
    const l = toList(v)
    const out = []
    for (let i = 0; i < l.length; i += size) out.push(l.slice(i, i + size))
    if (fill !== undefined && out.length) while (out[out.length - 1].length < size) out[out.length - 1].push(fill)
    return out
  })
  add('extract', (key, [container, morekeys]) => {
    let out = container?.[key]
    for (const k of toList(morekeys)) out = out?.[k]
    return out
  })

  // ── dicts
  add('combine', (v, others, kw) => [v, ...others.flatMap((o) => (Array.isArray(o) ? o : [o]))]
    .filter(isObj)
    .reduce((acc, o) => (kw.recursive ? deepMerge(acc, o) : { ...acc, ...o }), {}))
  add('dict2items', (v, _pos, kw) => Object.entries(v ?? {}).map(([k, val]) => ({ [kw.key_name ?? 'key']: k, [kw.value_name ?? 'value']: val })))
  add('items2dict', (v, _pos, kw) => Object.fromEntries(toList(v).map((i) => [i?.[kw.key_name ?? 'key'], i?.[kw.value_name ?? 'value']])))
  add('dict', (v) => (Array.isArray(v) ? Object.fromEntries(v) : v))

  // ── serialisation
  add('to_json', (v) => JSON.stringify(v))
  add('to_nice_json', (v, [indent = 4], kw) => JSON.stringify(v, null, kw.indent ?? indent))
  add('from_json', (v) => { try { return JSON.parse(v) } catch { return v } })
  add('to_yaml', (v) => yaml.dump(v, { flowLevel: 0 }).trim())
  add('to_nice_yaml', (v, [indent = 4], kw) => yaml.dump(v, { indent: kw.indent ?? indent }).trim())
  add('from_yaml', (v) => { try { return yaml.load(String(v ?? '')) } catch { return v } })

  for (const [name, fn] of Object.entries(TESTS)) env.addTest(name, fn)

  env.addFilter('__a101_capture', (v) => { captured.value = v; return '' })
  env.addFilter('__a101_display', (v) => displayValue(v))
  return env
}

const captured = { value: undefined }

/** How Ansible would print a value inside a template. */
export function displayValue(v) {
  if (v === undefined || v === null) return ''
  if (typeof v === 'boolean') return v ? 'True' : 'False'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

const WHOLE_EXPR_RE = /^\s*\{\{-?([\s\S]*?)-?\}\}\s*$/
const OUTPUT_RE = /\{\{(-?)([\s\S]*?)(-?)\}\}/g

/**
 * Evaluate a bare Jinja2 expression (no braces) and return its real value,
 * so lists and dicts come back as lists and dicts instead of strings.
 */
// Compiled templates, keyed by source. A big repo repeats the same `when:`
// expressions hundreds of times.
const compiled = new Map()
function compile(src) {
  let tpl = compiled.get(src)
  if (!tpl) {
    tpl = new nunjucks.Template(src, getEnv(), null, true)
    if (compiled.size > 5000) compiled.clear()
    compiled.set(src, tpl)
  }
  return tpl
}

export function evaluateExpression(expr, context = {}) {
  try {
    captured.value = undefined
    compile(`{{ (${expr}) | __a101_capture }}`).render(context)
    return { value: captured.value, error: null }
  } catch (err) {
    return { value: undefined, error: cleanError(err) }
  }
}

/**
 * Render a template string. A bare expression (no braces) is treated as
 * `{{ expr }}`, the same way Ansible treats `when:` and `that:` values.
 * Returns { result: string|null, value, error }.
 */
/** Ansible's `omit`: a module option whose value is this is not sent at all. */
export const OMIT = '__omit_place_holder__a101'

export function renderJinja2(template, context = {}) {
  const src = String(template ?? '')
  const whole = src.match(WHOLE_EXPR_RE)
  const bare = !/\{\{|\{%/.test(src)
  if (context && typeof context === 'object' && !('omit' in context)) context = { ...context, omit: OMIT }
  if (whole || bare) {
    const { value, error } = evaluateExpression(whole ? whole[1] : src, context)
    if (error) return { result: null, value: undefined, error }
    if (value === OMIT) return { result: '(omitted: not sent to the module)', value, omitted: true, error: null }
    return { result: displayValue(value), value, error: null }
  }
  try {
    const wrapped = src.replace(OUTPUT_RE, (_m, l, inner, r) => `{{${l} (${inner}) | __a101_display ${r}}}`)
    const result = getEnv().renderString(wrapped, context)
    return { result, value: result, error: null }
  } catch (err) {
    return { result: null, value: undefined, error: cleanError(err) }
  }
}

/**
 * Evaluate a `when:` condition. Ansible strips surrounding `{{ }}` and warns
 * about it, so do the same. Unknown or broken conditions count as true:
 * better to show a task than to hide it behind a parsing gap.
 */
export function evaluateWhen(condition, context = {}) {
  if (condition === undefined || condition === null || condition === '') return { value: true, error: null }
  if (typeof condition === 'boolean') return { value: condition, error: null }
  const expr = String(condition).replace(WHOLE_EXPR_RE, '$1')
  const { value, error } = evaluateExpression(expr, context)
  if (error) return { value: true, error }
  return { value: Boolean(value), error: null }
}

function cleanError(err) {
  const msg = String(err?.message ?? err)
  return msg
    .replace(/^\(unknown path\)\s*/, '')
    .replace(/\s*\[Line \d+, Column \d+\]\s*/g, ' ')
    .replace(/__a101_(capture|display)/g, '')
    .trim()
}
