/**
 * Renders the filter/test reference and the error reference from their data
 * files and the outputs recorded from real Ansible. Used by plugin.js.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import { FILTERS } from './filters.js'
import { ERRORS } from './errors.js'
import { esc, pre, exampleKey, collapseRepeats } from './util.js'
import { REFERENCE_FILTERS, REFERENCE_TESTS } from '../src/lib/referenceNames.js'
import { buildIndexes, FILTER_GROUPS, ERROR_GROUPS } from './indexes.js'
import { evaluateExpression } from '../src/lib/jinja2Engine.js'
import { MORE_FILTERS } from './filters-more.js'
import { MORE_ERRORS } from './errors-more.js'
import { fitTitle, fitDescription, FILTER_HOOKS, ERROR_TITLES, fileDates, longDate } from './meta.js'

for (const n of Object.keys(FILTER_HOOKS)) {
  if (!FILTERS.some((f) => f.name === n)) throw new Error(`seo: seo/meta.js has a title for ${n}, which isn't a filter or test`)
}
for (const s of Object.keys(ERROR_TITLES)) {
  if (!ERRORS.some((e) => e.slug === s)) throw new Error(`seo: seo/meta.js has a title for error ${s}, which doesn't exist`)
}

const here = path.dirname(fileURLToPath(import.meta.url))
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(here, f), 'utf8'))

export const refPath = (f) => `/${f.kind === 'test' ? 'tests' : 'filters'}/${f.name}`
const byName = new Map(FILTERS.map((f) => [f.name, f]))
const errorSlugs = new Set(ERRORS.map((e) => e.slug))

// The app links to these pages from its Jinja2 view, so its list must match.
{
  const want = (kind) => FILTERS.filter((f) => f.kind === kind).map((f) => f.name).sort().join(',')
  if (want('filter') !== [...REFERENCE_FILTERS].sort().join(',') || want('test') !== [...REFERENCE_TESTS].sort().join(',')) {
    throw new Error('seo: src/lib/referenceNames.js is out of step with seo/filters.js')
  }
}

const versionLabel = (s) => (s.match(/core ([\d.]+)/) ?? [])[1] ?? s

function formatValue(v) {
  if (typeof v === 'string' && v.includes('\n')) return { label: 'Result (a string, shown as text)', text: v.replace(/\n$/, '') }
  const flat = JSON.stringify(v ?? null)
  return { label: 'Result', text: flat.length <= 72 ? flat.replaceAll('","', '", "').replaceAll('":', '": ').replaceAll(',"', ', "').replaceAll('],[', '], [') : JSON.stringify(v, null, 2) }
}

function linkTo(ref) {
  if (ref.startsWith('/')) {
    const m = ref.match(/^\/(filters|tests)\/(.+)$/)
    if (m) {
      const f = byName.get(m[2])
      return f ? `<a href="${refPath(f)}"><code>${esc(f.name)}</code></a>` : null
    }
    if (ref.startsWith('/guides/')) return `<a href="${ref}">${esc(guideTitles.get(ref.slice(8)) ?? ref)}</a>`
    if (ref.startsWith('/modules/')) return `<a href="${ref}"><code>${esc(ref.slice(9))}</code> module</a>`
    return `<a href="${ref}">${esc(ref)}</a>`
  }
  if (errorSlugs.has(ref)) return `<a href="/errors/${ref}">${esc(ERRORS.find((e) => e.slug === ref).title)}</a>`
  const f = byName.get(ref)
  return f ? `<a href="${refPath(f)}"><code>${esc(f.name)}</code></a>` : null
}

let guideTitles = new Map()

/** Does Ansible101's own engine return what Ansible returned for this example? */
function engineAgrees(ex, real) {
  const bare = ex.expr.match(/^\{\{([\s\S]*)\}\}$/)
  if (!bare) return false
  const mine = evaluateExpression(bare[1].trim(), ex.vars)
  // Ansible prints dictionary keys sorted; the order isn't part of the value.
  const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v)
  const norm = (r) => {
    if (r.error) return 'ERROR'
    const v = sortKeys(r.value === undefined ? null : r.value)
    return JSON.stringify(ex.unordered && Array.isArray(v) ? [...v].sort() : v)
  }
  return norm(real) === norm(mine)
}

/** "Example: {{ x | f }} returns 'y'." from the first example short enough to quote. */
function exampleSentence(f, filterResults) {
  for (const ex of f.examples) {
    const r = filterResults.results[exampleKey(ex)]
    if (!r || r.error || r.value === undefined) continue
    const v = JSON.stringify(r.value)
    if (ex.expr.length + v.length > 90) continue
    return `Example: ${ex.expr} returns ${v}.`
  }
  return ''
}

export function buildReference({ guides, exampleUrl }) {
  guideTitles = new Map(guides.map((g) => [g.slug, g.title]))
  const filterResults = readJson('filter-results.json')
  const errorResults = readJson('error-results.json')
  const pages = []

  // ── filter and test pages
  for (const f of FILTERS) {
    const kindWord = f.kind === 'test' ? 'test' : 'filter'
    const examples = f.examples.map((ex) => {
      const r = filterResults.results[exampleKey(ex)]
      if (!r) throw new Error(`seo: no recorded Ansible result for ${f.name}: ${ex.expr}. Run npm run verify:filters`)
      const vars = Object.keys(ex.vars).length ? yaml.dump(ex.vars, { flowLevel: 2, lineWidth: 100 }).trim() : null
      const out = r.error ? { label: 'Result', text: `Error: ${r.error}` } : formatValue(r.value)
      const tryUrl = exampleUrl({ path: '/jinja', yaml: ex.expr, facts: ex.vars })
      const shown = `<h3>${esc(ex.title)}</h3>
${vars ? `<p class="lbl">Variables</p>\n${pre(vars).replace('<pre>', '<pre data-run-vars>')}` : ''}
<p class="lbl">Expression</p>
${pre(ex.expr).replace('<pre>', '<pre data-run-expr>')}
<p class="lbl" data-run-core>${out.label === 'Result' ? 'Result from ansible-core' : 'Result from ansible-core (a string, shown as text)'}</p>
${pre(out.text)}`
      if (f.noTry) return shown
      // The runner warns when Ansible101's engine disagrees with Ansible here.
      const agree = engineAgrees(ex, r)
      return `<div class="runex" data-run data-agree="${agree ? 1 : 0}">
${shown}
<p class="runopen"><button type="button" class="btn2" data-run-open hidden>Edit and run</button><a data-run-app href="${esc(tryUrl)}">Open in Ansible101</a></p>
</div>`
    }).join('\n')

    const notes = [...f.notes]
    if (f.examples.some((ex) => ex.unordered)) notes.push('The order of the result isn\'t guaranteed: Ansible may use a set internally. Add <code>| sort</code> if the order matters, for example in a template whose output you compare.')
    const related = (f.related ?? []).map(linkTo).filter(Boolean)
    // Tests are written "x is defined", so that is the name people search for.
    const shown = f.kind === 'test' ? `is ${f.name}` : f.name
    const grp = FILTER_GROUPS.find((g) => g.names.includes(f.name))
    const siblings = grp.names.filter((n) => n !== f.name && !(f.related ?? []).includes(n)).map(linkTo).filter(Boolean)
    const dates = fileDates(MORE_FILTERS.some((m) => m.name === f.name) ? 'seo/filters-more.js' : 'seo/filters.js', 'seo/filter-results.json')
    const version = versionLabel(filterResults.ansible)

    const body = `<h1>Ansible <code>${esc(shown)}</code> ${kindWord}</h1>
<p class="lede">${esc(f.summary)}</p>
${pre(f.syntax)}
<p class="note">Source: ${esc(f.source)}${dates ? ` · Updated <time datetime="${dates.modified}">${longDate(dates.modified)}</time>` : ''}</p>
${f.intro}
<h2>Examples</h2>
<p class="note">Each result below is what ansible-core ${esc(versionLabel(filterResults.ansible))} returned for the example. Expressions are written as they appear inside double quotes in a YAML file.</p>
${examples}
${notes.length ? `<h2>Things to know</h2>\n<ul>\n${notes.map((n) => `<li>${n}</li>`).join('\n')}\n</ul>` : ''}
${related.length ? `<h2>Related</h2>\n<p>${related.join(' · ')}</p>` : ''}
${siblings.length ? `<h2>${grp.name === 'Tests' ? 'More tests' : `More ${kindWord}s: ${esc(grp.name)}`}</h2>\n<p>${siblings.join(' · ')}</p>` : ''}
${f.noTry ? `<p class="note">Ansible101's Jinja2 view doesn't evaluate <code>${esc(f.name)}</code> yet, so these examples have no link into the app. The results above are from real Ansible.</p>` : `<div class="try">
  <p>Ansible101's Jinja2 view shows the value after every filter in a chain, with your own variables, in the browser.</p>
  <a class="btn" href="${esc(exampleUrl({ path: '/jinja', yaml: f.examples[0].expr, facts: f.examples[0].vars }))}">Open the first example</a>
</div>`}
<p><a href="/filters/">All filters and tests</a></p>`

    pages.push({
      file: `${f.kind === 'test' ? 'tests' : 'filters'}/${f.name}.html`,
      path: refPath(f),
      title: fitTitle(
        `Ansible ${shown} ${kindWord}: ${FILTER_HOOKS[f.name] ?? 'examples with real output'}`,
        `Ansible ${shown} ${kindWord}: examples with real output`,
        `Ansible ${shown} ${kindWord}: examples`,
      ),
      description: fitDescription(f.summary, exampleSentence(f, filterResults), [`Every example tested in ansible-core ${version}.`, `Tested in ansible-core ${version}.`]),
      body,
      dates,
      crumbs: [['Filters and tests', '/filters/'], [f.name, refPath(f)]],
    })
  }

  // ── error pages
  for (const e of ERRORS) {
    const out = errorResults.results[e.slug]
    if (!out) throw new Error(`seo: no recorded output for error ${e.slug}. Run npm run verify:errors`)
    const shown = collapseRepeats(out.split('\n').filter((l) => !/^PLAY RECAP|^[\w.-]+\s+: ok=/.test(l)).join('\n').trim())
    // A fatal line carries the message as JSON with \n escapes; print it readably too.
    let decoded = ''
    const fatal = shown.match(/FAILED! => (\{.*\})$/m)
    if (fatal) {
      try {
        const msg = JSON.parse(fatal[1]).msg
        if (typeof msg === 'string' && msg.includes('\n')) decoded = `<p class="lbl">The message with its line breaks</p>\n${pre(msg)}`
      } catch { /* leave it raw */ }
    }
    const files = Object.entries(e.files).filter(([n]) => n !== 'inventory.ini')
    const cmd = `ansible-playbook ${(e.args ?? ['-i', 'inventory.ini', 'site.yml']).join(' ')}`
    const related = (e.related ?? []).map(linkTo).filter(Boolean)
    const grp = ERROR_GROUPS.find((g) => g.slugs.includes(e.slug))
    const siblings = grp.slugs.filter((s) => s !== e.slug && !(e.related ?? []).includes(s)).map(linkTo).filter(Boolean)
    const dates = fileDates(MORE_ERRORS.some((m) => m.slug === e.slug) ? 'seo/errors-more.js' : 'seo/errors.js', 'seo/error-results.json')
    const version = versionLabel(errorResults.ansible)
    const body = `<h1>${esc(e.title)}</h1>
<p class="lede">${esc(e.summary)}</p>
<h2>What Ansible prints</h2>
<p class="note">Reproduced with ansible-core ${esc(version)} by running <code>${esc(cmd)}</code> on the playbook below. Other versions word some messages slightly differently.${dates ? ` Updated <time datetime="${dates.modified}">${longDate(dates.modified)}</time>.` : ''}</p>
${pre(shown)}
${decoded}
${files.map(([n, c]) => `<p class="lbl">${esc(n)}</p>\n${pre(c)}`).join('\n')}
${e.body}
${e.example ? `<div class="try">
  <p>Check this in Ansible101 before you run anything. It reads the YAML in your browser and nothing is uploaded.</p>
  <a class="btn" href="${esc(exampleUrl(e.example))}">Open the example</a>
</div>` : ''}
${related.length ? `<h2>Related</h2>\n<p>${related.join(' · ')}</p>` : ''}
${siblings.length ? `<h2>Other errors: ${esc(grp.name)}</h2>\n<ul>\n${siblings.map((l) => `<li>${l}</li>`).join('\n')}\n</ul>` : ''}
<p><a href="/errors/">All errors</a></p>`
    pages.push({
      file: `errors/${e.slug}.html`,
      path: `/errors/${e.slug}`,
      title: fitTitle(...[
        ERROR_TITLES[e.slug],
        `Ansible: ${e.title} (cause and fix)`,
        `Ansible: ${e.title} (fix)`,
        `Ansible: ${e.title}`,
        e.title,
      ].filter(Boolean)),
      description: fitDescription(e.summary, [`Reproduced in ansible-core ${version}, with the exact output and the fix.`, `Reproduced in ansible-core ${version}.`]),
      body,
      dates,
      crumbs: [['Errors', '/errors/'], [e.title, `/errors/${e.slug}`]],
    })
  }

  return pages
}

export function referenceIndexes({ guides }) {
  return buildIndexes({
    guides,
    refPath,
    filterResults: readJson('filter-results.json'),
    errorResults: readJson('error-results.json'),
  })
}
