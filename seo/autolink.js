/**
 * Links a guide's inline code to the reference pages: the first time a guide
 * writes a filter, test or module in <code>, that mention links to its page.
 *
 * Only clear mentions count. A distinctive name (dict2items, regex_replace,
 * lineinfile) links on its own. A name that is also an ordinary word or a
 * result key (length, changed, default, file) links only when it is written
 * as a filter call: "| length", "default(omit)". Code blocks, headings and
 * existing links are left alone, and each page is linked at most once.
 */
import { FILTERS } from './filters.js'
import { MODULES } from './modules.js'

// Names that are also everyday words, keys or keywords in Ansible.
const AMBIGUOUS = new Set([
  'default', 'list', 'string', 'int', 'float', 'bool', 'in', 'version', 'match', 'search', 'regex',
  'changed', 'failed', 'skipped', 'succeeded', 'defined', 'select', 'reject', 'first', 'last', 'join',
  'map', 'reverse', 'sort', 'length', 'title', 'comment', 'hash', 'number', 'mapping', 'sequence',
  'subset', 'superset', 'unique', 'lower', 'upper', 'capitalize', 'trim', 'replace', 'split', 'round',
  'max', 'min', 'sum', 'zip', 'product', 'batch', 'union', 'difference', 'contains', 'truthy', 'falsy',
  'equalto', 'quote', 'extract', 'flatten', 'combinations', 'permutations', 'intersect', 'basename', 'dirname',
  // modules
  'file', 'copy', 'template', 'command', 'shell', 'service', 'user', 'group', 'package', 'debug', 'script', 'raw', 'stat', 'fetch', 'cron', 'git',
])

const decode = (s) => s.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')

const targets = new Map()
for (const f of FILTERS) targets.set(`${f.kind}:${f.name}`, { name: f.name, kind: f.kind, href: `/${f.kind === 'test' ? 'tests' : 'filters'}/${f.name}` })
for (const m of MODULES) targets.set(`module:${m.name}`, { name: m.name, kind: 'module', href: `/modules/${m.name}`, fqcn: m.fqcn })

/** The reference page a piece of inline code names, or null. */
function targetFor(text) {
  const t = decode(text).trim().replace(/^\{\{\s*|\s*\}\}$/g, '').replace(/^"|"$/g, '').trim()
  // A module by its full name: ansible.builtin.copy
  for (const m of MODULES) if (t === m.fqcn || t === `${m.fqcn}:`) return targets.get(`module:${m.name}`)
  // A filter call: "| name", "name(...)", "x | name(...)"
  const call = t.match(/(?:^|\|\s*)([a-z_][a-z0-9_]*)\s*(\(.*\))?\s*$/)
  if (call) {
    const [, name, args] = call
    const piped = /\|\s*[a-z_]/.test(t)
    const f = targets.get(`filter:${name}`)
    if (f && (piped || args || !AMBIGUOUS.has(name)) && (t === name || piped || args)) return f
  }
  // A test: "is defined", "x is version('2.0', '>=')"
  const test = t.match(/\bis\s+(?:not\s+)?([a-z_][a-z0-9_]*)/)
  if (test && targets.has(`test:${test[1]}`)) return targets.get(`test:${test[1]}`)
  // A bare distinctive name: dict2items, lineinfile
  if (/^[a-z_][a-z0-9_]*$/.test(t) && !AMBIGUOUS.has(t)) return targets.get(`filter:${t}`) ?? targets.get(`module:${t}`) ?? null
  return null
}

/** Returns the guide body with the first clear mention of each reference page linked. */
export function linkReferences(html, self = '') {
  const done = new Set()
  // Pages the guide already links to by hand count as done.
  for (const m of html.matchAll(/href="(\/(?:filters|tests|modules)\/[^"#]+)"/g)) done.add(m[1])
  // Leave code blocks, headings, links and figures as they are.
  const parts = html.split(/(<pre[\s\S]*?<\/pre>|<h[1-6][\s\S]*?<\/h[1-6]>|<a\b[\s\S]*?<\/a>|<figure[\s\S]*?<\/figure>|<svg[\s\S]*?<\/svg>)/)
  return parts.map((part, i) => {
    if (i % 2 === 1) return part
    return part.replace(/<code>([^<]+)<\/code>/g, (all, inner) => {
      const t = targetFor(inner)
      if (!t || done.has(t.href) || t.href === self) return all
      done.add(t.href)
      return `<a href="${t.href}">${all}</a>`
    })
  }).join('')
}
