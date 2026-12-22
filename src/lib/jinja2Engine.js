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
import { loadYaml } from './yamlSchema.js'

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
// Ansible's binary size units, largest first (human_readable, human_to_bytes).
const SIZE_RANGES = ['Y', 'Z', 'E', 'P', 'T', 'G', 'M', 'K'].map((s, i) => [s, 2 ** (10 * (8 - i))]).concat([['B', 1]])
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

// Semantic versions: numeric core, and a pre-release sorts before the release.
function compareSemver(a, b) {
  const parse = (s) => {
    const [core, pre] = String(s).replace(/^v/, '').split('+')[0].split(/-(.*)/s)
    return { core: core.split('.').map(Number), pre: pre ? pre.split('.') : null }
  }
  const x = parse(a)
  const y = parse(b)
  for (let i = 0; i < 3; i += 1) if ((x.core[i] ?? 0) !== (y.core[i] ?? 0)) return (x.core[i] ?? 0) < (y.core[i] ?? 0) ? -1 : 1
  if (!x.pre || !y.pre) return x.pre ? -1 : y.pre ? 1 : 0
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i += 1) {
    const p = x.pre[i]
    const q = y.pre[i]
    if (p === undefined) return -1
    if (q === undefined) return 1
    if (p === q) continue
    const pn = /^\d+$/.test(p)
    const qn = /^\d+$/.test(q)
    if (pn && qn) return Number(p) < Number(q) ? -1 : 1
    if (pn !== qn) return pn ? -1 : 1
    return p < q ? -1 : 1
  }
  return 0
}

const reTest = (anchor) => (v, [re, ignorecase = false, multiline = false], kw) => {
  const flags = `${kw.ignorecase ?? ignorecase ? 'i' : ''}${kw.multiline ?? multiline ? 'm' : ''}`
  try { return new RegExp(anchor ? `^(?:${re})` : re, flags).test(String(v)) } catch { return false }
}

const versionTest = (v, [other, op = '==', strict], kw) => {
  const type = kw.version_type ?? ((kw.strict ?? strict) ? 'strict' : 'loose')
  const cmp = type === 'semver' || type === 'semantic' ? compareSemver(v, other) : compareVersions(v, other)
  return (VERSION_OPS[kw.operator ?? op] ?? VERSION_OPS['=='])(cmp)
}

// Python truthiness: empty lists and dicts are false, unlike in JavaScript.
const pyBool = (v) => (Array.isArray(v) ? v.length > 0 : isObj(v) ? Object.keys(v).length > 0 : Boolean(v))
const truthyBool = (v) => (typeof v === 'string' ? ['yes', 'true', '1', 'on', 'y'].includes(v.trim().toLowerCase()) : pyBool(v))
const inSeq = (v, seq) => (Array.isArray(seq) || typeof seq === 'string' ? seq.includes(v) : isObj(seq) && v in seq)

// Every test gets (value, positional args, keyword args).
const TESTS = {
  none: (v) => v === null,
  string: (v) => typeof v === 'string',
  // Python's bool is a number; Jinja2's integer test leaves it out.
  number: (v) => typeof v === 'number' || typeof v === 'boolean',
  integer: (v) => Number.isInteger(v),
  float: (v) => typeof v === 'number' && !Number.isInteger(v),
  boolean: (v) => typeof v === 'boolean',
  mapping: (v) => isObj(v),
  // Anything with a length and indexing, so strings and dicts count too.
  sequence: (v) => Array.isArray(v) || typeof v === 'string' || isObj(v),
  iterable: (v) => Array.isArray(v) || typeof v === 'string' || isObj(v),
  odd: (v) => Number.isInteger(v) && Math.abs(v % 2) === 1,
  even: (v) => Number.isInteger(v) && v % 2 === 0,
  divisibleby: (v, [n]) => Number(n) !== 0 && v % n === 0,
  lower: (v) => typeof v === 'string' && v === v.toLowerCase(),
  upper: (v) => typeof v === 'string' && v === v.toUpperCase(),
  truthy: (v, [cb = false], kw) => ((kw.convert_bool ?? cb) ? truthyBool(v) : pyBool(v)),
  falsy: (v, [cb = false], kw) => !((kw.convert_bool ?? cb) ? truthyBool(v) : pyBool(v)),
  version: versionTest,
  version_compare: versionTest,
  match: reTest(true),
  search: reTest(false),
  regex: (v, [re, ignorecase = false, multiline = false, match_type = 'search'], kw) => reTest((kw.match_type ?? match_type) === 'match')(v, [re, ignorecase, multiline], kw),
  in: (v, [seq]) => inSeq(v, seq),
  contains: (seq, [v]) => inSeq(v, seq),
  subset: (a, [b]) => toList(a).every((x) => toList(b).includes(x)),
  superset: (a, [b]) => toList(b).every((x) => toList(a).includes(x)),
  success: (r) => isObj(r) && !r.failed,
  succeeded: (r) => isObj(r) && !r.failed,
  failed: (r) => isObj(r) && Boolean(r.failed),
  changed: (r) => isObj(r) && Boolean(r.changed),
  skipped: (r) => isObj(r) && Boolean(r.skipped),
  equalto: (a, [b]) => a === b,
  '==': (a, [b]) => a === b,
  eq: (a, [b]) => a === b,
  sameas: (a, [b]) => a === b,
  '!=': (a, [b]) => a !== b,
  ne: (a, [b]) => a !== b,
  '>': (a, [b]) => a > b,
  gt: (a, [b]) => a > b,
  greaterthan: (a, [b]) => a > b,
  '>=': (a, [b]) => a >= b,
  ge: (a, [b]) => a >= b,
  '<': (a, [b]) => a < b,
  lt: (a, [b]) => a < b,
  lessthan: (a, [b]) => a < b,
  '<=': (a, [b]) => a <= b,
  le: (a, [b]) => a <= b,
}

function runTest(name, value, args) {
  if (name === 'defined') return value !== undefined
  if (name === 'undefined') return value === undefined
  const fn = TESTS[name]
  if (!fn) return Boolean(value)
  const { pos, kw } = splitArgs(args)
  return Boolean(fn(value, pos, kw))
}

// Python's json.dumps: ', ' and ': ' separators, optional indent and key sort.
function pyJson(v, { indent = null, sortKeys = false } = {}, depth = 0) {
  if (v === undefined || v === null) return 'null'
  if (typeof v !== 'object') return JSON.stringify(v)
  const pad = indent == null ? '' : `\n${' '.repeat(indent * (depth + 1))}`
  const end = indent == null ? '' : `\n${' '.repeat(indent * depth)}`
  const sep = indent == null ? ', ' : ','
  if (Array.isArray(v)) {
    if (!v.length) return '[]'
    return `[${v.map((x) => pad + pyJson(x, { indent, sortKeys }, depth + 1)).join(sep)}${end}]`
  }
  const keys = Object.keys(v)
  if (!keys.length) return '{}'
  if (sortKeys) keys.sort()
  return `{${keys.map((k) => `${pad}${JSON.stringify(k)}: ${pyJson(v[k], { indent, sortKeys }, depth + 1)}`).join(sep)}${end}}`
}

// PyYAML's default style writes a collection inline when it holds only
// scalars. js-yaml can only switch by depth, so use the depth of the
// deepest collection.
const nesting = (v) => (v && typeof v === 'object' ? 1 + Math.max(0, ...Object.values(v).map(nesting)) : 0)

function mergeLists(a, b, mode) {
  if (mode === 'keep') return a
  if (mode === 'append') return [...a, ...b]
  if (mode === 'prepend') return [...b, ...a]
  if (mode === 'append_rp') return [...a.filter((x) => !b.includes(x)), ...b]
  if (mode === 'prepend_rp') return [...b, ...a.filter((x) => !b.includes(x))]
  return b
}

function combineTwo(a, b, recursive, listMerge) {
  const out = { ...a }
  for (const [k, v] of Object.entries(b ?? {})) {
    if (recursive && isObj(v) && isObj(out[k])) out[k] = combineTwo(out[k], v, recursive, listMerge)
    else if (Array.isArray(v) && Array.isArray(out[k])) out[k] = mergeLists(out[k], v, listMerge)
    else out[k] = v
  }
  return out
}

// Python string methods people call in templates: out.splitlines(), x.strip().
const PY_STR = {
  splitlines: (s) => () => s.split(/\r?\n/).filter((l, i, a) => i < a.length - 1 || l !== ''),
  strip: (s) => (chars) => (chars == null ? s.trim() : s.replace(new RegExp(`^[${regexClass(chars)}]+|[${regexClass(chars)}]+$`, 'g'), '')),
  lstrip: (s) => (chars) => (chars == null ? s.trimStart() : s.replace(new RegExp(`^[${regexClass(chars)}]+`), '')),
  rstrip: (s) => (chars) => (chars == null ? s.trimEnd() : s.replace(new RegExp(`[${regexClass(chars)}]+$`), '')),
  startswith: (s) => (p) => (Array.isArray(p) ? p.some((x) => s.startsWith(x)) : s.startsWith(p)),
  endswith: (s) => (p) => (Array.isArray(p) ? p.some((x) => s.endsWith(x)) : s.endsWith(p)),
  lower: (s) => () => s.toLowerCase(),
  upper: (s) => () => s.toUpperCase(),
  title: (s) => () => s.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (_m, a, b) => a + b.toUpperCase()),
  capitalize: (s) => () => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(),
  isdigit: (s) => () => /^\d+$/.test(s),
  find: (s) => (sub) => s.indexOf(sub),
  count: (s) => (sub) => (sub ? s.split(sub).length - 1 : s.length + 1),
  format: (s) => (...args) => { let i = 0; return s.replace(/\{(\d*)\}/g, (_m, n) => String(args[n === '' ? i++ : Number(n)] ?? '')) },
}
const regexClass = (chars) => String(chars).replace(/[\]\\^-]/g, '\\$&')

// Nunjucks compiles + to JS +, which turns two lists into a string, and
// looks up x[-1] literally. Python adds lists and counts negative indexes
// from the end, and has string methods JS doesn't.
function patchRuntime() {
  const rt = nunjucks.runtime
  if (!rt || rt.__a101Patched) return
  const lookup = rt.memberLookup
  rt.memberLookup = function memberLookup(obj, val) {
    if (typeof val === 'number' && val < 0 && (Array.isArray(obj) || typeof obj === 'string')) return obj[obj.length + val]
    if (typeof obj === 'string' && Object.prototype.hasOwnProperty.call(PY_STR, val)) return PY_STR[val](obj)
    return lookup.call(this, obj, val)
  }
  rt.__a101add = (a, b) => (Array.isArray(a) && Array.isArray(b) ? [...a, ...b] : a + b)
  const proto = nunjucks.compiler?.Compiler?.prototype
  if (proto) {
    proto.compileAdd = function compileAdd(node, frame) {
      this._emit('runtime.__a101add(')
      this.compile(node.left, frame)
      this._emit(', ')
      this.compile(node.right, frame)
      this._emit(')')
    }
  }
  rt.__a101Patched = true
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
  patchRuntime()
  env = new nunjucks.Environment(null, { autoescape: false, throwOnUndefined: false })
  env.addGlobal('dict', (...args) => {
    const { pos, kw } = splitArgs(args)
    const base = pos[0] == null ? {} : Array.isArray(pos[0]) ? Object.fromEntries(pos[0]) : { ...pos[0] }
    return { ...base, ...kw }
  })

  const add = (name, fn) => env.addFilter(name, (val, ...rest) => {
    if (strict && val === undefined && !TAKES_UNDEFINED.has(name)) throw new Error(UNDEFINED_MARK)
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
    // 'common' is Python's round(): exact halves go to the even neighbour.
    const half = Math.abs(n % 1) === 0.5
    const r = method === 'ceil' ? Math.ceil(n) : method === 'floor' ? Math.floor(n) : half ? 2 * Math.round(n / 2) : Math.round(n)
    return r / f
  })

  // ── strings
  add('string', (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)))
  add('lower', (v) => String(v ?? '').toLowerCase())
  add('upper', (v) => String(v ?? '').toUpperCase())
  add('trim', (v) => String(v ?? '').trim())
  add('capitalize', (v) => { const s = String(v ?? ''); return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() })
  // Jinja2 starts a new word after whitespace, hyphens and opening brackets.
  add('title', (v) => String(v ?? '').split(/([-\s({[<]+)/)
    .map((w) => (/^[-\s({[<]+$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join(''))
  add('human_readable', (v, [isbits = false, unit = null], kw) => {
    const bits = kw.isbits ?? isbits
    const want = kw.unit ?? unit
    const n = Number(v)
    let [suffix, limit] = SIZE_RANGES[SIZE_RANGES.length - 1]
    for (const [s, l] of SIZE_RANGES) {
      if ((want == null && n >= l) || (want != null && String(want).toUpperCase()[0] === s)) { [suffix, limit] = [s, l]; break }
    }
    const base = bits ? 'bits' : 'Bytes'
    return `${(n / limit).toFixed(2)} ${limit === 1 ? base : suffix + base[0]}`
  })
  add('human_to_bytes', (v, [defaultUnit = null], kw) => {
    const m = String(v ?? '').trim().match(/^(\d*\.?\d+)\s*([A-Za-z]+)?$/)
    if (!m) throw new Error(`human_to_bytes() can't interpret ${v}`)
    const unit = m[2] ?? kw.default_unit ?? defaultUnit
    if (!unit) return Math.round(Number(m[1]))
    const hit = SIZE_RANGES.find(([s]) => s === unit[0].toUpperCase())
    if (!hit) throw new Error(`human_to_bytes() failed to convert ${v}: unknown unit`)
    return Math.round(Number(m[1]) * hit[1])
  })
  add('replace', (v, [from, to = '', count]) => {
    let s = String(v ?? '')
    if (count === undefined) return s.split(from).join(to)
    for (let i = 0; i < count; i += 1) s = s.replace(from, to)
    return s
  })
  add('regex_replace', (v, [pattern, replacement = '', ignorecase = false, multiline = false, count = 0], kw) => {
    const flags = `g${kw.ignorecase ?? ignorecase ? 'i' : ''}${kw.multiline ?? multiline ? 'm' : ''}`
    const limit = kw.count ?? count
    try {
      const re = new RegExp(pattern, flags)
      const rep = pyReplacement(replacement)
      if (!limit) return String(v ?? '').replace(re, rep)
      let n = 0
      return String(v ?? '').replace(re, (...m) => {
        if (n >= limit) return m[0]
        n += 1
        return m[0].replace(new RegExp(pattern, flags.replace('g', '')), rep)
      })
    } catch { return v }
  })
  add('regex_search', (v, [pattern, ...groups], kw) => {
    try {
      const m = String(v ?? '').match(new RegExp(pattern, `${kw.ignorecase ? 'i' : ''}${kw.multiline ? 'm' : ''}`))
      if (!m) return null
      if (!groups.length) return m[0]
      return groups.map((g) => m[Number(String(g).replace(/^\\/, ''))])
    } catch { return null }
  })
  add('regex_findall', (v, [pattern], kw) => {
    try { return [...String(v ?? '').matchAll(new RegExp(pattern, `g${kw.ignorecase ? 'i' : ''}${kw.multiline ? 'm' : ''}`))].map((m) => (m.length > 2 ? m.slice(1) : m[1] ?? m[0])) } catch { return [] }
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
  // os.path.relpath for absolute POSIX paths.
  add('relpath', (v, [start = '.']) => {
    const parts = (p) => String(p ?? '').split('/').filter((s) => s && s !== '.')
    const a = parts(v)
    const b = parts(start)
    let i = 0
    while (i < a.length && i < b.length && a[i] === b[i]) i += 1
    return [...b.slice(i).map(() => '..'), ...a.slice(i)].join('/') || '.'
  })
  // os.path.join: a later absolute part starts again from the root.
  add('path_join', (v) => toList(v).map(String).reduce((acc, p) => (p.startsWith('/') || !acc ? p : acc.endsWith('/') ? acc + p : `${acc}/${p}`), ''))
  add('combinations', (v, [r]) => {
    const l = toList(v)
    const out = []
    const pick = (start, cur) => {
      if (cur.length === r) { out.push(cur); return }
      for (let i = start; i < l.length; i += 1) pick(i + 1, [...cur, l[i]])
    }
    pick(0, [])
    return out
  })
  add('permutations', (v, [r]) => {
    const l = toList(v)
    const n = r ?? l.length
    const out = []
    const pick = (cur, used) => {
      if (cur.length === n) { out.push(cur); return }
      l.forEach((x, i) => { if (!used.has(i)) pick([...cur, x], new Set([...used, i])) })
    }
    pick([], new Set())
    return out
  })
  // Python's urllib.parse.urlsplit, with the extra fields Ansible adds.
  add('urlsplit', (v, [field]) => {
    const m = String(v ?? '').match(/^(?:([A-Za-z][A-Za-z0-9+.-]*):)?(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/) ?? []
    const netloc = m[2] ?? ''
    const at = netloc.lastIndexOf('@')
    const userinfo = at >= 0 ? netloc.slice(0, at) : null
    const hostport = at >= 0 ? netloc.slice(at + 1) : netloc
    const hp = hostport.match(/^(\[[^\]]+\]|[^:]*)(?::(\d*))?$/) ?? []
    const out = {
      fragment: m[5] ?? '',
      hostname: hp[1] ? hp[1].replace(/^\[|\]$/g, '').toLowerCase() : null,
      netloc,
      password: userinfo && userinfo.includes(':') ? userinfo.slice(userinfo.indexOf(':') + 1) : null,
      path: m[3] ?? '',
      port: hp[2] ? Number(hp[2]) : null,
      query: m[4] ?? '',
      scheme: (m[1] ?? '').toLowerCase(),
      username: userinfo ? userinfo.split(':')[0] : null,
    }
    return field ? out[field] : out
  })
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
  add('select', (v, [test, ...tArgs]) => toList(v).filter((x) => (test ? runTest(test, x, tArgs) : pyBool(x))))
  add('reject', (v, [test, ...tArgs]) => toList(v).filter((x) => !(test ? runTest(test, x, tArgs) : pyBool(x))))
  add('selectattr', (v, [attr, test, ...tArgs]) => toList(v).filter((x) => {
    const a = getAttr(x, attr)
    return test ? runTest(test, a, tArgs) : pyBool(a)
  }))
  add('rejectattr', (v, [attr, test, ...tArgs]) => toList(v).filter((x) => {
    const a = getAttr(x, attr)
    return !(test ? runTest(test, a, tArgs) : pyBool(a))
  }))
  add('zip', (v, others) => { const ls = others.map(toList); const n = Math.min(toList(v).length, ...ls.map((l) => l.length)); return toList(v).slice(0, n).map((x, i) => [x, ...ls.map((l) => l[i])]) })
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
    for (const k of morekeys == null ? [] : Array.isArray(morekeys) ? morekeys : [morekeys]) out = out?.[k]
    return out
  })
  add('subelements', (v, [attr, skipMissing = false], kw) => {
    const skip = kw.skip_missing ?? skipMissing
    return toList(v).flatMap((item) => {
      const sub = getAttr(item, attr)
      if (sub === undefined) {
        if (skip) return []
        throw new Error(`could not find '${attr}' key in iterated item`)
      }
      return toList(sub).map((s) => [item, s])
    })
  })

  // ── dicts
  add('combine', (v, others, kw) => [v, ...others.flatMap((o) => (Array.isArray(o) ? o : [o]))]
    .filter(isObj)
    .reduce((acc, o) => combineTwo(acc, o, Boolean(kw.recursive), kw.list_merge ?? 'replace'), {}))
  add('dict2items', (v, _pos, kw) => Object.entries(v ?? {}).map(([k, val]) => ({ [kw.key_name ?? 'key']: k, [kw.value_name ?? 'value']: val })))
  add('items2dict', (v, _pos, kw) => Object.fromEntries(toList(v).map((i) => [i?.[kw.key_name ?? 'key'], i?.[kw.value_name ?? 'value']])))
  add('dict', (v) => (Array.isArray(v) ? Object.fromEntries(v) : v))

  // ── serialisation
  add('to_json', (v, _pos, kw) => pyJson(v, { indent: kw.indent ?? null, sortKeys: Boolean(kw.sort_keys) }))
  add('to_nice_json', (v, [indent = 4], kw) => pyJson(v, { indent: kw.indent ?? indent, sortKeys: kw.sort_keys ?? true }))
  add('from_json', (v) => { try { return JSON.parse(v) } catch { return v } })
  add('to_yaml', (v, _pos, kw) => yaml.dump(v, { flowLevel: Math.max(0, nesting(v) - 1), sortKeys: kw.sort_keys ?? true, noArrayIndent: true, lineWidth: -1 }))
  add('to_nice_yaml', (v, [indent = 4], kw) => yaml.dump(v, { indent: kw.indent ?? indent, sortKeys: kw.sort_keys ?? true, noArrayIndent: true, lineWidth: -1 }))
  add('from_yaml', (v) => { try { return loadYaml(String(v ?? '')) } catch { return v } })

  for (const [name, fn] of Object.entries(TESTS)) {
    env.addTest(name, (v, ...rest) => { const { pos, kw } = splitArgs(rest); return fn(v, pos, kw) })
  }

  env.addFilter('__a101_capture', (v) => { captured.value = v; return '' })
  env.addFilter('__a101_display', (v) => {
    if (strict && v === undefined) throw new Error(UNDEFINED_MARK)
    return displayValue(v)
  })
  return env
}

const captured = { value: undefined }

// Strict: an undefined value reaching a filter or the output stops, as it does in
// Ansible (checked in 2.18 and 2.22). The run model stays lenient: there, a value the
// project doesn't show is a gap in what's loaded, not an error.
let strict = false
const UNDEFINED_MARK = '__a101_undefined'
export const TAKES_UNDEFINED = new Set(['default', 'd', 'mandatory', 'type_debug'])
const NOT_NAMES = new Set(['if', 'else', 'and', 'or', 'not', 'in', 'is', 'true', 'false', 'none', 'True', 'False', 'None', 'omit', 'for'])

/** The first variable an expression reads that context doesn't have, or null. */
export function undefinedName(expr, context = {}) {
  const bare = String(expr).replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""').replace(/\|\s*[\w.]+/g, '|').replace(/\bis\s+(not\s+)?\w+/g, 'is')
  for (const m of bare.matchAll(/(?<![\w.])([A-Za-z_]\w*)(?!\s*=(?!=))/g)) if (!NOT_NAMES.has(m[1]) && !(m[1] in context)) return m[1]
  return null
}

/** Every filter name the engine can run. */
export const filterNames = () => Object.keys(getEnv().filters).filter((n) => !n.startsWith('__'))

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

/** undef: the result is undefined; stopped: an undefined value reached a filter or the output on the way. */
function strictly(run) {
  strict = true
  try {
    const r = run()
    if (r.error?.includes(UNDEFINED_MARK)) return { ...r, error: null, undef: true, stopped: true }
    return { ...r, undef: !r.error && r.value === undefined, stopped: false }
  } finally { strict = false }
}
const withOmit = (context) => ('omit' in context ? context : { ...context, omit: OMIT })
export const evaluateStrict = (expr, context = {}) => strictly(() => evaluateExpression(expr, withOmit(context)))
export const renderStrict = (template, context = {}) => strictly(() => renderJinja2(template, context))

/**
 * A template worked all the way out, as Ansible does: a variable's value can be a
 * template too. Returns { state, value, name }:
 *   ok       value is the final text, native the real value (a list, a number, a boolean)
 *   runtime  it needs name, which is only known when it runs (in context, but undefined)
 *   undef    it needs name, which nothing sets
 *   unknown  it can't be worked out here
 */
export function resolveTemplate(template, context = {}) {
  const known = Object.fromEntries(Object.entries(context).filter(([, v]) => v !== undefined))
  let out = String(template)
  for (let i = 0; i < 8; i += 1) {
    const r = renderStrict(out, known)
    if (r.error) return { state: 'unknown' }
    if (r.undef) {
      const name = undefinedName((out.match(/\{\{[\s\S]*?\}\}/g) ?? []).map((x) => x.slice(2, -2)).join(' + '), known)
      return { state: name && name in context ? 'runtime' : name ? 'undef' : 'unknown', name }
    }
    out = r.result
    if (!/\{\{|\{%/.test(out)) return { state: 'ok', value: out, native: r.value }
  }
  return { state: 'unknown' }
}

/**
 * Render a template string. A bare expression (no braces) is treated as
 * `{{ expr }}`, the same way Ansible treats `when:` and `that:` values.
 * Returns { result: string|null, value, error }.
 */
/** Ansible's `omit`: a module option whose value is this is not sent at all. */
export const OMIT = '__omit_place_holder__a101'

/** Braces that open and never close (or the other way round), in plain words; null when they pair up. */
function unpaired(src) {
  const bare = src.replace(/\{%-?\s*raw[\s\S]*?endraw\s*-?%\}|\{#[\s\S]*?#\}/g, '')
  for (const [open, close] of [['{{', '}}'], ['{%', '%}']]) {
    const o = bare.split(open).length - 1
    const c = bare.split(close).length - 1
    if (o > c) return `A ${open} is never closed. Add ${close} where it ends.`
    if (c > o && !(close === '}}' && /\}\}\}/.test(bare))) return `There’s a ${close} with no ${open} before it.`
  }
  return null
}

export function renderJinja2(template, context = {}) {
  const src = String(template ?? '')
  const loose = unpaired(src)
  if (loose) return { result: null, value: undefined, error: loose }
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

const TESTED = /[A-Za-z_][\w.[\]'"]*\s+is\s+(?:not\s+)?(?:un)?defined\b/g
const DEFAULTED = /[A-Za-z_][\w.[\]'"]*\s*\|\s*(?:default|d)\b/g

/** Split on a top-level `and`: outside quotes and brackets. */
function conjuncts(expr) {
  const out = []
  let depth = 0
  let quote = null
  let from = 0
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i]
    if (quote) { if (ch === '\\') i += 1; else if (ch === quote) quote = null; continue }
    if (ch === '"' || ch === "'") quote = ch
    else if ('([{'.includes(ch)) depth += 1
    else if (')]}'.includes(ch)) depth -= 1
    else if (!depth && /^\sand\s/.test(expr.slice(i, i + 5))) { out.push(expr.slice(from, i)); i += 4; from = i }
  }
  out.push(expr.slice(from))
  // `a or b and c` isn't (a or b) and c.
  return out.length > 1 && out.some((p) => /\bor\b/.test(p.replace(/(["']).*?\1|\(.*\)/g, ''))) ? [expr] : out
}

function conditionPart(expr, context) {
  const name = undefinedName(expr.replace(TESTED, 'true').replace(DEFAULTED, '"" | default'), context)
  if (name) return { value: null, name }
  const r = evaluateStrict(expr, context)
  if (r.error || r.undef) return { value: null, name: null }
  // A variable holding the text "false" is false, as Ansible reads it again as an expression.
  return { value: typeof r.value === 'string' && /^(true|false)$/i.test(r.value.trim()) ? /^true$/i.test(r.value.trim()) : Boolean(r.value), name: null }
}

/**
 * Is a `when:` true with these values? { value: true | false | null, name }.
 * null means it can't be said: name is the variable that's missing, when that's why.
 * One false part settles it, whatever the others need.
 */
export function conditionValue(when, context = {}) {
  let open = null
  for (const c of [].concat(when)) {
    if (c === undefined || c === null || c === '') continue
    if (typeof c === 'boolean') { if (!c) return { value: false, name: null }; continue }
    const expr = String(c).replace(WHOLE_EXPR_RE, '$1')
    // Values that are templates themselves are worked out first; ones that can't be are left out.
    const ctx = { ...context }
    for (const id of new Set(expr.match(/[A-Za-z_]\w*/g) ?? [])) {
      if (typeof ctx[id] !== 'string' || !/\{\{|\{%/.test(ctx[id])) continue
      const r = resolveTemplate(ctx[id], context)
      if (r.state === 'ok') ctx[id] = r.native
      else delete ctx[id]
    }
    for (const part of conjuncts(expr)) {
      const r = conditionPart(part, ctx)
      if (r.value === false) return r
      if (r.value === null) open ??= r
    }
  }
  return open ?? { value: true, name: null }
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
  // The engine tripping over itself says nothing about the expression.
  if (/TypeError|ReferenceError|Cannot read propert|is not a function/.test(msg) && !/filter|test/i.test(msg)) return 'This can’t be read as Jinja2. Check the brackets, quotes and commas.'
  return msg
    .replace(/^\(unknown path\)\s*/, '')
    .replace(/\s*\[Line \d+, Column \d+\]\s*/g, ' ')
    .replace(/__a101_(capture|display)\b/g, '')
    .trim()
}
