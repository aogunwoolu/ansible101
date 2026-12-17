/**
 * The three list pages: /guides, /filters (+ /tests) and /errors.
 *
 * Each one is grouped, searchable (optional script; the page is complete
 * without it) and shows something real on every row: the first recorded
 * example and its output for a filter, the message Ansible printed for an
 * error, the topic and length for a guide.
 *
 * Every filter, error and guide must have a group below, so a new page can't
 * land in a pile at the bottom. The build fails and names it otherwise.
 */
import { FILTERS } from './filters.js'
import { ERRORS } from './errors.js'
import { MODULES } from './modules.js'
import { createRequire } from 'node:module'
import { esc, exampleKey } from './util.js'
import { CORE_VERSIONS, normalizeResults } from './versions.js'

const SITE = 'https://ansible101.com'

// ── groups ────────────────────────────────────────────────────────────────

export const FILTER_GROUPS = [
  { id: 'defaults', icon: 'CircleHelp', name: 'Defaults and conditions', note: 'Fallback values, required values and picking between two values.',
    names: ['default', 'mandatory', 'ternary', 'bool'] },
  { id: 'selecting', icon: 'ListFilter', name: 'Picking items from lists', note: 'Keep, drop or pull out fields from a list of items, usually a list of dictionaries.',
    names: ['selectattr', 'rejectattr', 'map', 'select', 'reject', 'extract', 'first', 'last'] },
  { id: 'dicts', icon: 'Braces', name: 'Dictionaries', note: 'Merge dictionaries and turn them into lists you can loop over, and back.',
    names: ['combine', 'dict2items', 'items2dict', 'json_query'] },
  { id: 'lists', icon: 'List', name: 'Lists and sets', note: 'Flatten, de-duplicate, combine, sort and measure lists.',
    names: ['list', 'flatten', 'unique', 'union', 'intersect', 'difference', 'symmetric_difference', 'zip', 'zip_longest', 'product', 'combinations', 'permutations', 'subelements', 'batch', 'sort', 'reverse', 'max', 'min', 'sum', 'length'] },
  { id: 'strings', icon: 'Type', name: 'Strings and regular expressions', note: 'Change case, trim, split, join, replace and search text.',
    names: ['regex_replace', 'regex_search', 'regex_findall', 'split', 'join', 'replace', 'trim', 'lower', 'upper', 'capitalize', 'title', 'quote', 'regex_escape', 'comment', 'hash', 'to_uuid'] },
  { id: 'formats', icon: 'FileJson', name: 'JSON, YAML and base64', note: 'Read command output and API responses, and write config files.',
    names: ['b64decode', 'b64encode', 'from_json', 'to_json', 'to_nice_json', 'from_yaml', 'to_yaml', 'to_nice_yaml'] },
  { id: 'paths', icon: 'Folder', name: 'File paths', note: 'Take paths apart.',
    names: ['basename', 'dirname', 'splitext', 'path_join', 'relpath'] },
  { id: 'network', icon: 'Network', name: 'IP addresses and URLs', note: 'Take apart and check addresses, networks and URLs.',
    names: ['ipaddr', 'urlsplit'] },
  { id: 'dates', icon: 'Calendar', name: 'Dates and times', note: 'Parse dates, work out durations and format timestamps.',
    names: ['to_datetime', 'strftime'] },
  { id: 'types', icon: 'Hash', name: 'Numbers, sizes and types', note: 'Convert between strings and numbers, round, read and print sizes, and check what type a value really is.',
    names: ['int', 'float', 'round', 'string', 'human_readable', 'human_to_bytes', 'type_debug'] },
  { id: 'results', icon: 'ListChecks', name: 'Task result tests', note: 'Check a registered result: did the task fail, change something or get skipped?',
    names: ['failed', 'succeeded', 'changed', 'skipped'] },
  { id: 'tests', icon: 'CircleCheck', name: 'Tests', note: 'Yes-or-no checks used with is, in when: and inside select and selectattr.',
    names: ['defined', 'equalto', 'in', 'contains', 'subset', 'superset', 'version', 'match', 'search', 'regex', 'truthy', 'falsy', 'number', 'mapping', 'sequence'] },
]

export const ERROR_GROUPS = [
  { id: 'variables', icon: 'Variable', name: 'Variables and templates', note: 'A value is missing, has the wrong shape or a template can\'t be read.',
    slugs: ['undefined-variable', 'dict-object-has-no-attribute', 'list-object-has-no-attribute', 'none-has-no-attribute', 'str-object-has-no-attribute', 'item-is-undefined', 'recursive-loop-detected', 'missing-quotes-around-template', 'template-error-expected-token', 'unexpected-end-of-template', 'unexpected-templating-type-error', 'conditional-check-failed', 'conditional-jinja2-delimiters', 'loop-requires-a-list', 'found-variable-using-reserved-name', 'ansibleundefinedvariable'] },
  { id: 'yaml', icon: 'FileWarning', name: 'YAML syntax', note: 'The file isn\'t valid YAML, so Ansible stops before anything runs.',
    slugs: ['mapping-values-not-allowed', 'did-not-find-expected-key', 'did-not-find-expected-indicator', 'found-tab-character', 'found-unknown-escape-character', 'found-a-duplicate-dict-key'] },
  { id: 'tasks', icon: 'SquareTerminal', name: 'Plays, tasks and modules', note: 'A play or task is written wrongly, uses a module Ansible can\'t find, or its command fails.',
    slugs: ['hosts-field-required', 'not-a-valid-attribute-for-a-play', 'vars-must-be-a-dictionary', 'no-module-action-detected', 'conflicting-action-statements', 'couldnt-resolve-module-action', 'unsupported-parameters', 'missing-required-arguments', 'invalid-variable-name-in-register', 'non-zero-return-code', 'no-such-file-or-directory', 'command-not-found', 'unable-to-change-directory', 'value-of-state-must-be-one-of', 'src-or-content-required', 'could-not-find-the-requested-service', 'no-package-matching', 'assertion-failed', 'handler-not-found'] },
  { id: 'connection', icon: 'Plug', name: 'Connections, SSH and permissions', note: 'Ansible can\'t reach or log in to a host, or the user it runs as isn\'t allowed to do something.',
    slugs: ['host-unreachable', 'sshpass-required', 'sudo-password-required', 'failed-to-create-temporary-directory', 'destination-not-writable', 'permission-denied'] },
  { id: 'inventory', icon: 'Server', name: 'Inventory and hosts', note: 'Ansible can\'t read the inventory, a group name is a problem, or no host matches.',
    slugs: ['could-not-match-supplied-host-pattern', 'unable-to-parse-inventory', 'invalid-characters-in-group-names'] },
  { id: 'vault', icon: 'Lock', name: 'Vault', note: 'Encrypted variables and files that can\'t be decrypted.',
    slugs: ['vault-no-secrets', 'vault-decryption-failed'] },
  { id: 'files', icon: 'FolderSearch', name: 'Files and roles', note: 'A playbook, file, directory or role isn\'t where Ansible looks for it.',
    slugs: ['playbook-could-not-be-found', 'could-not-find-or-access', 'destination-directory-does-not-exist', 'lineinfile-destination-does-not-exist', 'unable-to-retrieve-file-contents', 'file-lookup-not-found', 'role-not-found'] },
]

export const GUIDE_TOPICS = [
  { id: 'variables', icon: 'Variable', name: 'Variables',
    slugs: ['ansible-variable-precedence', 'ansible-pass-variables-between-plays', 'ansible-magic-variables', 'ansible-facts', 'ansible-default-omit', 'ansible-vault'] },
  { id: 'flow', icon: 'ListOrdered', name: 'Run order, conditions and hosts',
    slugs: ['ansible-playbook-execution-order', 'ansible-when-task-skipped', 'ansible-handlers', 'ansible-tags', 'ansible-check-mode-diff', 'ansible-delegate-to', 'ansible-rolling-updates-serial', 'ansible-limit-host-patterns'] },
  { id: 'tasks', icon: 'Repeat', name: 'Loops, results and errors',
    slugs: ['ansible-loops', 'ansible-register-variables', 'ansible-error-handling'] },
  { id: 'jinja', icon: 'Braces', name: 'Jinja2 and templating',
    slugs: ['ansible-jinja2-filters', 'ansible-template-module-jinja2'] },
  { id: 'cli', icon: 'Terminal', name: 'Command line',
    slugs: ['ansible-cheat-sheet'] },
  { id: 'upgrading', icon: 'CircleArrowUp', name: 'Upgrading',
    slugs: ['ansible-core-2-19-upgrade'] },
]

const TOOL_NAMES = { '/playbook': 'Playbook viewer', '/jinja': 'Jinja2 tester', '/limits': '--limit tester', '/snippet': 'Task explainer' }

function checkGroups(kind, groups, key, all) {
  const seen = new Map()
  for (const g of groups) for (const k of g[key]) {
    if (seen.has(k)) throw new Error(`seo: ${kind} ${k} is in two groups (${seen.get(k)}, ${g.id})`)
    seen.set(k, g.id)
  }
  for (const k of all) if (!seen.has(k)) throw new Error(`seo: ${kind} ${k} has no group. Add it to seo/indexes.js`)
  for (const k of seen.keys()) if (!all.includes(k)) throw new Error(`seo: seo/indexes.js lists ${kind} ${k}, which doesn't exist`)
}

// ── shared pieces ─────────────────────────────────────────────────────────

const versionLabel = (s) => (s.match(/core ([\d.]+(?: to [\d.]+)?)/) ?? [])[1] ?? s
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').trim()
export const searchText = (...parts) => esc(parts.join(' ').toLowerCase().replace(/\s+/g, ' '))
export const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

const SEARCH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'

export function band(crumbs, count, unit) {
  return `<div class="band"><div class="in">
<nav aria-label="Breadcrumb"><a href="/" class="root">Ansible101</a><span class="sep root" aria-hidden="true">/</span>${crumbs.map(([t, u], i) => (i === crumbs.length - 1 ? `<span aria-current="page">${esc(t)}</span>` : `<a href="${u}">${esc(t)}</a><span class="sep" aria-hidden="true">/</span>`)).join('')}</nav>
<p class="num"><b data-ixcount>${count}</b><span>${esc(unit)}</span></p>
</div></div>`
}

export function head(title, lede, extra = '') {
  return `<header class="ixhead">
<h1>${esc(title)}</h1>
<p class="lede">${lede}</p>
${extra}
</header>`
}

// The app's own icon set (Lucide), drawn as SVG at build time.
const require = createRequire(import.meta.url)
const Lucide = require('lucide-react')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
export function iconSvg(name) {
  if (!Lucide[name]) throw new Error(`seo: no Lucide icon called ${name}`)
  return renderToStaticMarkup(createElement(Lucide[name], { size: 16, strokeWidth: 2, 'aria-hidden': true }))
}

export function rail(groups, label, counts) {
  return `<aside class="rail">
<label class="search"><span class="vh">Search ${esc(label)}</span>${SEARCH_ICON}<input type="search" data-ixq placeholder="Search ${esc(label)}" autocomplete="off" spellcheck="false" /><kbd aria-hidden="true">/</kbd></label>
<p class="railhead">Sections</p>
<ul class="cats">
${groups.map((g) => `<li><a href="#${g.id}"><span>${esc(g.name)}</span><span class="c">${counts[g.id]}</span></a></li>`).join('\n')}
</ul>
</aside>`
}

export function group(g, count, inner, cls = 'rows') {
  return `<section class="grp" id="${g.id}" data-ixgroup>
<h2><span class="pic" aria-hidden="true">${iconSvg(g.icon)}</span>${esc(g.name)}<span class="n">${count}</span></h2>
${g.note ? `<p class="gnote">${esc(g.note)}</p>` : ''}
<div class="${cls}">
${inner}
</div>
</section>`
}

export const NONE = '<p class="none" data-ixnone hidden>Nothing matches. Try a shorter word, or <a href="/guides/">browse the guides</a>.</p>'

export function itemList(name, urls) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    url: `${SITE}${urls.self}`,
    isPartOf: { '@type': 'WebSite', name: 'Ansible101', url: SITE },
    mainEntity: { '@type': 'ItemList', numberOfItems: urls.items.length, itemListElement: urls.items.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, url: `${SITE}${u}` })) },
  }
}

// ── filters ───────────────────────────────────────────────────────────────

function shortValue(r) {
  if (!r) return ''
  if (r.error) return `error: ${r.error.split('\n')[0]}`
  const v = r.value
  if (typeof v === 'string') return JSON.stringify(v.length > 60 ? `${v.slice(0, 59)}…` : v)
  return JSON.stringify(v ?? null).replaceAll('","', '", "').replaceAll('":', '": ').replaceAll(',"', ', "')
}

function filterRow(f, refPath, filterResults) {
  const ex = f.examples[0]
  const r = filterResults.results[exampleKey(ex)]
  const expr = ex.expr.replace(/^\{\{\s*|\s*\}\}$/g, '')
  return `<a class="row frow" href="${refPath(f)}" data-ix="${searchText(f.name, f.summary, f.source, f.kind)}">
<span class="nm">${esc(f.name)}${f.kind === 'test' ? '<span class="tag">test</span>' : ''}</span>
<span class="sm">${esc(f.summary)}</span>
<span class="ex" aria-label="Example"><span class="in">${esc(clip(expr, 64))}</span><span class="out">${esc(clip(shortValue(r), 64))}</span></span>
</a>`
}

function filtersPage({ refPath, filterResults, guides }) {
  checkGroups('filter', FILTER_GROUPS, 'names', FILTERS.map((f) => f.name))
  const byName = new Map(FILTERS.map((f) => [f.name, f]))
  const counts = Object.fromEntries(FILTER_GROUPS.map((g) => [g.id, g.names.length]))
  const nFilters = FILTERS.filter((f) => f.kind === 'filter').length
  const nTests = FILTERS.length - nFilters
  const nExamples = FILTERS.reduce((a, f) => a + f.examples.length, 0)
  const version = versionLabel(filterResults.ansible)
  const hasGuide = guides.some((g) => g.slug === 'ansible-jinja2-filters')

  const sections = FILTER_GROUPS.map((g) => group(g, g.names.length,
    g.names.map((n) => filterRow(byName.get(n), refPath, filterResults)).join('\n'))).join('\n')

  return {
    file: 'filters/index.html',
    path: '/filters/',
    title: 'Ansible filters and tests: examples with real output | Ansible101',
    description: `${FILTERS.length} Ansible and Jinja2 filters and tests with examples and the output real Ansible returned: selectattr, map, combine, default, regex_replace and more.`,
    hero: band([['Filters and tests', '/filters/']], FILTERS.length, 'filters and tests') + head(
      'Ansible filters and tests',
      `One page for each of ${nFilters} filters and ${nTests} tests. Each row shows an example and the value it returned; all ${nExamples} examples were run in every ansible-core version from ${esc(version)}.`,
      hasGuide ? '<p class="hnote">New to filters? Start with the <a href="/guides/ansible-jinja2-filters">Jinja2 filters guide</a>, then come back here.</p>' : '',
    ),
    aside: rail(FILTER_GROUPS, 'filters', counts),
    body: `<h2 class="vh">All filters and tests</h2>\n${sections}\n${NONE}`,
    jsonLd: itemList('Ansible filters and tests', { self: '/filters/', items: FILTERS.map((f) => [f.name, refPath(f)]) }),
  }
}

function testsPage({ refPath, filterResults }) {
  const tests = FILTERS.filter((f) => f.kind === 'test')
  const byName = new Map(tests.map((f) => [f.name, f]))
  const groups = FILTER_GROUPS.filter((x) => x.names.some((n) => byName.has(n)))
  for (const x of groups) if (!x.names.every((n) => byName.has(n))) throw new Error(`seo: group ${x.id} mixes filters and tests`)
  return {
    file: 'tests/index.html',
    path: '/tests/',
    title: 'Ansible tests (is defined, version, match, search) | Ansible101',
    description: 'Ansible and Jinja2 tests with worked examples and real output: defined, version, match, search, contains, subset and truthy.',
    hero: band([['Filters and tests', '/filters/'], ['Tests', '/tests/']], tests.length, 'tests') + head(
      'Ansible tests',
      'Tests answer yes or no and are used with <code>is</code>: in <code>when:</code> conditions, and inside <code>select</code> and <code>selectattr</code>. For filters, see <a href="/filters/">all filters and tests</a>.',
    ),
    aside: rail(groups, 'tests', Object.fromEntries(groups.map((x) => [x.id, x.names.length]))),
    body: `${groups.map((x) => group(x, x.names.length, x.names.map((n) => filterRow(byName.get(n), refPath, filterResults)).join('\n'))).join('\n')}\n${NONE}`,
    jsonLd: itemList('Ansible tests', { self: '/tests/', items: tests.map((f) => [f.name, refPath(f)]) }),
  }
}

// ── errors ────────────────────────────────────────────────────────────────

/** The line a person would recognise from their terminal, and when it happens. */
export function errorGist(out) {
  const lines = out.split('\n')
  // The result is JSON on one line, or pretty-printed over several.
  const fatal = out.match(/^fatal: \[([^\]]+)\]: (FAILED|UNREACHABLE)! => (\{.*\}|\{\n[\s\S]*?\n\})$/m)
  if (fatal) {
    let msg = ''
    try {
      const r = JSON.parse(fatal[3])
      msg = r.msg
      // A module that crashed says so; the reason is in its stderr.
      if (typeof msg === 'string' && msg.startsWith('MODULE FAILURE') && r.module_stderr) msg = `MODULE FAILURE: ${r.module_stderr.trim()}`
    } catch { /* keep raw */ }
    if (typeof msg !== 'string' || !msg) msg = fatal[3]
    // Nested template errors wrap the real message many times; show the innermost.
    const inner = msg.lastIndexOf('original message: ')
    if (inner >= 0) msg = msg.slice(inner + 'original message: '.length)
    return { stage: fatal[2] === 'UNREACHABLE' ? 'unreach' : 'run', prefix: `fatal: [${fatal[1]}]: ${fatal[2]}!`, text: msg.split('\n')[0] }
  }
  const at = lines.findIndex((l) => /^(ERROR!|\[ERROR\])/.test(l))
  if (at >= 0) {
    const [, prefix, rest] = lines[at].match(/^(ERROR!|\[ERROR\]:?)\s*(.*)$/)
    // YAML errors open with a generic line; the parser's reason is further down.
    const yamlAt = lines.indexOf('Syntax Error while loading YAML.', at)
    if (yamlAt >= 0 && lines[yamlAt + 1]) {
      return { stage: 'pre', prefix, text: `Syntax Error while loading YAML. ${lines[yamlAt + 1].trim().replace(/\. (while|mapping values).*$/, '')}` }
    }
    return { stage: 'pre', prefix, text: rest }
  }
  // Warnings that leave nothing to run: one message, possibly wrapped.
  const w = lines.findIndex((l) => l.startsWith('[WARNING]:'))
  if (w >= 0) {
    const parts = [lines[w].slice('[WARNING]:'.length).trim()]
    for (let i = w + 1; i < lines.length && lines[i].trim() && !lines[i].startsWith('['); i += 1) parts.push(lines[i].trim())
    const stage = out.includes('skipping: no hosts matched') ? 'warn' : 'warnrun'
    return { stage, prefix: '[WARNING]:', text: parts.join(' ') }
  }
  return { stage: 'pre', prefix: '', text: lines.find((l) => l.trim()) ?? '' }
}

const STAGE_LABEL = {
  pre: 'Stops before any task runs', run: 'Fails a task', unreach: 'Host unreachable',
  warn: 'Warning, then nothing runs', warnrun: 'Warning, the play still runs',
}

function errorsPage({ errorResults }) {
  checkGroups('error', ERROR_GROUPS, 'slugs', ERRORS.map((e) => e.slug))
  const bySlug = new Map(ERRORS.map((e) => [e.slug, e]))
  const counts = Object.fromEntries(ERROR_GROUPS.map((g) => [g.id, g.slugs.length]))
  const gists = Object.fromEntries(ERRORS.map((e) => [e.slug, errorGist(errorResults.results[e.slug] ?? '')]))
  const nPre = Object.values(gists).filter((g) => g.stage === 'pre').length
  const nRun = Object.values(gists).filter((g) => g.stage === 'run').length

  const row = (e) => {
    const g = gists[e.slug]
    return `<a class="row erow" href="/errors/${e.slug}" data-ix="${searchText(e.title, e.summary, g.text)}">
<span class="body"><span class="chip ${g.stage}">${STAGE_LABEL[g.stage]}</span>
<span class="ttl">${esc(e.title)}</span>
<span class="sm">${esc(e.summary)}</span></span>
<span class="term" aria-label="What Ansible prints">${g.prefix ? `<b${g.stage.startsWith('warn') ? ' class="warn"' : ''}>${esc(g.prefix)}</b> ` : ''}${esc(clip(g.text, 180))}</span>
</a>`
  }
  const sections = ERROR_GROUPS.map((g) => group(g, g.slugs.length, g.slugs.map((s) => row(bySlug.get(s))).join('\n'))).join('\n')

  return {
    file: 'errors/index.html',
    path: '/errors/',
    title: 'Common Ansible errors and how to fix them | Ansible101',
    description: `${ERRORS.length} common Ansible errors, each reproduced with a real playbook, with the fix: undefined variables, 'dict object' has no attribute, YAML syntax errors and more.`,
    hero: band([['Errors', '/errors/']], ERRORS.length, 'errors') + head(
      'Common Ansible errors',
      `Search for part of the message you got. Each page shows the output of a small playbook that reproduces the error in every ansible-core version from ${esc(versionLabel(errorResults.ansible))}, why it happens and how to fix it. ${nPre} stop the run before any task, ${nRun} fail a task.`,
    ),
    aside: rail(ERROR_GROUPS, 'errors', counts),
    body: `<h2 class="vh">All errors</h2>\n${sections}\n${NONE}`,
    jsonLd: itemList('Common Ansible errors', { self: '/errors/', items: ERRORS.map((e) => [e.title, `/errors/${e.slug}`]) }),
  }
}

// ── guides ────────────────────────────────────────────────────────────────

function guidesPage({ guides }) {
  checkGroups('guide', GUIDE_TOPICS, 'slugs', guides.map((g) => g.slug))
  const bySlug = new Map(guides.map((g) => [g.slug, g]))
  const counts = Object.fromEntries(GUIDE_TOPICS.map((t) => [t.id, t.slugs.length]))
  const row = (g, topic) => {
    const words = plain(g.body).split(' ').length
    const tool = TOOL_NAMES[g.example?.path] ?? 'Ansible101'
    return `<a class="row grow" href="/guides/${g.slug}" data-ix="${searchText(g.title, g.description, topic.name)}">
<span class="ttl">${esc(g.title)}</span>
<span class="sm">${esc(g.description)}</span>
<span class="meta">${Math.max(1, Math.round(words / 220))} min read · example opens in the ${esc(tool)}</span>
</a>`
  }
  const sections = GUIDE_TOPICS.map((t) => group(t, t.slugs.length, t.slugs.map((s) => row(bySlug.get(s), t)).join('\n'))).join('\n')
  const reference = group({ id: 'reference', icon: 'BookOpen', name: 'Reference', note: 'Look things up by name, with output from real Ansible.' }, 3, `
<a class="row grow" href="/modules/" data-ix="${searchText('modules reference', MODULES.map((m) => m.name).join(' '))}">
<span class="ttl">Modules</span>
<span class="sm">copy, template, lineinfile, command, uri and more, each example run twice in Ansible to show what changes and whether it's idempotent.</span>
<span class="meta">${MODULES.length} pages</span>
</a>
<a class="row grow" href="/filters/" data-ix="${searchText('filters and tests reference', FILTERS.map((f) => f.name).join(' '))}">
<span class="ttl">Filters and tests</span>
<span class="sm">One page per filter and test, such as selectattr, combine, regex_replace and version, with every example run in Ansible.</span>
<span class="meta">${FILTERS.length} pages</span>
</a>
<a class="row grow" href="/errors/" data-ix="${searchText('common errors reference', ERRORS.map((e) => e.title).join(' '))}">
<span class="ttl">Common errors</span>
<span class="sm">The exact message, a playbook that causes it, and the fix: undefined variables, 'dict object' has no attribute, YAML syntax errors and more.</span>
<span class="meta">${ERRORS.length} pages</span>
</a>`)

  return {
    file: 'guides/index.html',
    path: '/guides/',
    title: 'Ansible guides: tags, loops, handlers, variables | Ansible101',
    description: `${guides.length} short Ansible guides with worked examples: variable precedence, loops, handlers, tags, --limit, facts, Vault, error handling and more.`,
    hero: band([['Guides', '/guides/']], guides.length, 'guides') + head(
      'Ansible guides',
      'Short answers to the questions that come up when a playbook doesn\'t do what you expected. Each one ends with a worked example that opens in Ansible101, so you can change it and see what happens.',
    ),
    aside: rail([...GUIDE_TOPICS, { id: 'reference', name: 'Reference' }], 'guides', { ...counts, reference: 3 }),
    body: `<h2 class="vh">All guides</h2>\n${sections}\n${reference}\n${NONE}`,
    jsonLd: itemList('Ansible guides', { self: '/guides/', items: guides.map((g) => [g.title, `/guides/${g.slug}`]) }),
  }
}

const span = () => `${CORE_VERSIONS[CORE_VERSIONS.length - 1]} to ${CORE_VERSIONS[0]}`

export function buildIndexes({ guides, refPath, filterResults: filterData, errorResults: errorData }) {
  // Rows show the newest version's result. For errors, the newest version
  // that still prints the message the page is about, since that is the
  // message the row names.
  const fv = normalizeResults(filterData).versions
  const ev = normalizeResults(errorData).versions
  const filterResults = { ansible: `core ${span()}`, results: fv[CORE_VERSIONS[0]].results }
  const errorResults = {
    ansible: `core ${span()}`,
    results: Object.fromEntries(ERRORS.map((e) => {
      const v = CORE_VERSIONS.find((c) => ev[c].results[e.slug]?.includes(e.expect)) ?? CORE_VERSIONS[CORE_VERSIONS.length - 1]
      return [e.slug, ev[v].results[e.slug]]
    })),
  }
  return [
    guidesPage({ guides }),
    filtersPage({ refPath, filterResults, guides }),
    testsPage({ refPath, filterResults }),
    errorsPage({ errorResults }),
  ]
}

// Filters rows as you type. The lists are complete without it.
export const INDEX_SCRIPT = `<script>(function(){var q=document.querySelector('[data-ixq]');if(!q)return;var items=[].slice.call(document.querySelectorAll('[data-ix]')),groups=[].slice.call(document.querySelectorAll('[data-ixgroup]')),cnt=document.querySelector('[data-ixcount]'),none=document.querySelector('[data-ixnone]');
function run(){var t=q.value.trim().toLowerCase().split(/\\s+/).filter(Boolean),n=0;items.forEach(function(el){var s=el.getAttribute('data-ix'),ok=t.every(function(w){return s.indexOf(w)>=0});el.hidden=!ok;if(ok)n++});groups.forEach(function(g){var any=!!g.querySelector('[data-ix]:not([hidden])');g.hidden=!any;var l=document.querySelector('.cats a[href="#'+g.id+'"]');if(l)l.parentNode.hidden=!any});if(cnt)cnt.textContent=n;if(none)none.hidden=n>0;try{var u=new URL(location.href);if(q.value)u.searchParams.set('q',q.value);else u.searchParams.delete('q');history.replaceState(null,'',u)}catch(e){}}
q.addEventListener('input',run);document.addEventListener('keydown',function(e){var a=document.activeElement;if(e.key==='/'&&a!==q&&!/^(input|textarea|select)$/i.test(a.tagName)){e.preventDefault();q.focus()}else if(e.key==='Escape'&&a===q){q.value='';run()}});
var p=new URLSearchParams(location.search).get('q');if(p){q.value=p;run()}})()</script>`
