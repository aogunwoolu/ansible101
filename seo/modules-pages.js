/**
 * Renders /modules and /modules/<name> from seo/modules.js and the two runs
 * per example recorded by `npm run verify:modules`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MODULES, MODULE_GROUPS } from './modules.js'
import { esc, pre, handover } from './util.js'
import { band, head, rail, group, itemList, NONE, searchText, clip } from './indexes.js'
import { fitTitle, fitDescription, moduleTitles, MODULE_DESCRIPTIONS, fileDates, longDate } from './meta.js'
import { CORE_VERSIONS } from './versions.js'
import { groupResults, variants, versionSwitch, rangeLabel, resultsFor, sameRun } from './versioned.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const byName = new Map(MODULES.map((m) => [m.name, m]))
const versionLabel = (s) => (s.match(/core ([\d.]+)/) ?? [])[1] ?? s

/**
 * Indent the JSON after "=>" so -v results can be read, and drop the
 * interpreter-discovery fact, which only appears because of how the
 * examples are run.
 */
function readable(out) {
  return out.split('\n').map((line) => {
    const m = line.match(/^(.*?=> )(\{.*\})$/)
    if (!m) return line
    try {
      const obj = JSON.parse(m[2])
      if (obj.ansible_facts?.discovered_interpreter_python) {
        delete obj.ansible_facts.discovered_interpreter_python
        if (!Object.keys(obj.ansible_facts).length) delete obj.ansible_facts
      }
      return m[1] + JSON.stringify(obj, null, 2)
    } catch { return line }
  }).join('\n').replace(/"discovered_interpreter_python": "[^"]*",?\n\s*/g, '')
}

const outcome = (out) => (/^(fatal:|ERROR!|\[ERROR\])/m.test(out) ? 'failed' : /^changed:/m.test(out) ? 'changed' : /^skipping:/m.test(out) && !/^ok:/m.test(out) ? 'skipped' : 'ok')

function linkTo(ref) {
  if (byName.has(ref)) return `<a href="/modules/${ref}"><code>${esc(ref)}</code></a>`
  if (!ref.startsWith('/')) return null
  const [, kind, name] = ref.match(/^\/(\w+)\/(.+)$/) ?? []
  const label = { filters: name, tests: name, errors: name?.replace(/-/g, ' '), guides: name?.replace(/^ansible-/, '').replace(/-/g, ' ') }[kind] ?? ref
  return kind === 'filters' || kind === 'tests' ? `<a href="${ref}"><code>${esc(label)}</code></a>` : `<a href="${ref}">${esc(label)}</a>`
}

export function buildModulePages({ exampleUrl }) {
  const data = JSON.parse(fs.readFileSync(path.join(here, 'module-results.json'), 'utf8'))
  const version = rangeLabel(CORE_VERSIONS)
  const newest = resultsFor(data)
  const pages = []

  for (const m of MODULES) {
    let differing = 0
    const examples = m.examples.map((ex, i) => {
      const groups = groupResults(data, `${m.name}#${i}`, sameRun)
      if (groups.length > 1) differing += 1
      const runs = variants(groups, (g, multi) => {
        const r = g.result
        const first = outcome(r.first)
        const second = outcome(r.second)
        const same = r.second === r.first
        const secondNote = first === 'failed' ? ''
          : second === 'ok' && first === 'changed' ? '<p class="verdict ok">Nothing changed the second time: the task is idempotent.</p>'
            : second === 'skipped' ? '<p class="verdict ok">Skipped the second time, because the <code>creates</code> path now exists.</p>'
              : second === 'changed' ? '<p class="verdict warn">It reported changed again on the second run.</p>' : ''
        const inV = multi ? ` in ansible-core ${rangeLabel(g.versions)}` : ''
        return `<p class="lbl">First run${inV}</p>
${pre(readable(r.first))}
${first === 'failed' ? '' : same ? `<p class="lbl">Second run${inV}</p>\n<p class="note">The same as the first run.</p>` : `<p class="lbl">Second run${inV}</p>\n${pre(readable(r.second))}`}
${secondNote}`
      })
      const before = Object.entries(ex.files ?? {}).filter(([p]) => !p.endsWith('/.keep'))
        .map(([p, c]) => `<p class="lbl">${esc(p)}, before the run</p>\n${pre(c || '(empty)')}`).join('\n')
      const project = Object.entries(ex.project ?? {}).map(([p, c]) => `<p class="lbl">${esc(p)}</p>\n${pre(c)}`).join('\n')
      const tryUrl = exampleUrl({ path: '/snippet', yaml: ex.task })
      return `<h3>${esc(ex.title)}</h3>
${before}
${project}
<p class="lbl">Task</p>
${pre(ex.task)}
${runs}
<p class="trylink"><a href="${esc(tryUrl)}">Open this task in Ansible101</a></p>`
    }).join('\n')

    const related = (m.related ?? []).map(linkTo).filter(Boolean)
    const dates = fileDates('seo/modules.js', 'seo/module-results.json')
    const body = `<h1>Ansible <code>${esc(m.name)}</code> module</h1>
<p class="lede">${esc(m.summary.split('. ')[0].replace(/\.$/, ''))}.</p>
<p class="note">Module: <code>${esc(m.fqcn)}</code>${dates ? ` · Updated <time datetime="${dates.modified}">${longDate(dates.modified)}</time>` : ''}</p>
${versionSwitch({ what: 'output', differs: differing && `${differing === m.examples.length ? (differing === 1 ? 'The output' : 'The output of every example') : `The output of ${differing} of ${m.examples.length} examples`} changes between versions.` })}
${m.intro}
<h2>Examples</h2>
<p class="note">Each example was run twice with <code>ansible-playbook --diff</code> in every ansible-core version from ${esc(version)}. The first run shows what changes; the second shows whether running it again changes anything. JSON results are indented for reading.</p>
${examples}
<h2>Options you'll use</h2>
<table>
<thead><tr><th>Option</th><th>What it does</th></tr></thead>
<tbody>
${m.params.map(([n, d]) => `<tr><td><code>${esc(n)}</code></td><td>${esc(d)}</td></tr>`).join('\n')}
</tbody>
</table>
${m.notes.length ? `<h2>Things to know</h2>\n<ul>\n${m.notes.map((n) => `<li>${n}</li>`).join('\n')}\n</ul>` : ''}
${related.length ? `<h2>Related</h2>\n<p>${related.join(' · ')}</p>` : ''}
${handover('Paste a task into Ansible101 to get a plain-English explanation of what it does, with its templates filled in. Nothing is uploaded.', exampleUrl({ path: '/snippet', yaml: m.examples[0].task }), 'Explain the first example')}
<p><a href="/modules/">All modules</a></p>`

    pages.push({
      file: `modules/${m.name}.html`,
      path: `/modules/${m.name}`,
      title: fitTitle(...moduleTitles(m.name, m.fqcn)),
      description: MODULE_DESCRIPTIONS[m.name] ?? fitDescription(m.summary.split('. ')[0].replace(/\.$/, '') + '.', [`Each example run twice in ansible-core ${version} to show what changes and whether it's idempotent.`, `Each example run twice in ansible-core ${version} to check idempotence.`, `Examples run in ansible-core ${version}.`]),
      dates,
      body,
      crumbs: [['Modules', '/modules/'], [m.name, `/modules/${m.name}`]],
    })
  }

  // ── list page
  const groups = MODULE_GROUPS.map((g) => ({ ...g, items: MODULES.filter((m) => m.group === g.id) }))
  for (const m of MODULES) if (!MODULE_GROUPS.some((g) => g.id === m.group)) throw new Error(`seo: module ${m.name} has no group`)
  const row = (m) => {
    const r = newest.results[`${m.name}#0`]
    const first = outcome(r.first)
    const second = outcome(r.second)
    const runs = first === 'failed' ? 'fails' : second === first ? first : `${first}, then ${second}`
    const firstLine = m.examples[0].task.split('\n').find((l) => /^\s+\w+:/.test(l) && !/name:/.test(l)) ?? ''
    return `<a class="row frow" href="/modules/${m.name}" data-ix="${searchText(m.name, m.fqcn, m.summary)}">
<span class="nm">${esc(m.name)}${m.fqcn.startsWith('ansible.builtin.') ? '' : `<span class="tag">${esc(m.fqcn.split('.').slice(0, 2).join('.'))}</span>`}</span>
<span class="sm">${esc(clip(m.summary.split('. ')[0], 150))}.</span>
<span class="ex prose" aria-label="First example"><span class="in">${esc(clip(m.examples[0].title, 60))}</span><span class="out">${esc(runs)}</span></span>
</a>`
  }
  const sections = groups.map((g) => group(g, g.items.length, g.items.map(row).join('\n'))).join('\n')
  const nExamples = MODULES.reduce((a, m) => a + m.examples.length, 0)
  pages.push({
    file: 'modules/index.html',
    path: '/modules/',
    title: 'Ansible modules: examples with real output | Ansible101',
    description: `${MODULES.length} everyday Ansible modules (copy, template, file, lineinfile, command, uri and more), each example run twice in real Ansible to show what changes.`,
    hero: band([['Modules', '/modules/']], MODULES.length, 'modules') + head(
      'Ansible modules',
      `The modules you use every day, with examples you can copy. All ${nExamples} examples were run twice in ansible-core ${esc(version)}: the first run shows what changes, with the diff, and the second shows whether running it again changes anything.`,
    ),
    aside: rail(groups, 'modules', Object.fromEntries(groups.map((g) => [g.id, g.items.length]))),
    body: `<h2 class="vh">All modules</h2>\n${sections}\n${NONE}`,
    jsonLd: itemList('Ansible modules', { self: '/modules/', items: MODULES.map((m) => [m.name, `/modules/${m.name}`]) }),
    wide: true,
  })
  return pages
}
