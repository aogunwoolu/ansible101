/**
 * Runs every filter/test reference example through real Ansible, once per
 * ansible-core version in seo/versions.js, and stores the results in
 * seo/filter-results.json, which the build reads.
 *
 *   npm run verify:filters               every version
 *   npm run verify:filters -- --core 2.22
 *
 * Versions come from scripts/ansible-versions.sh (on Windows, inside WSL).
 * Expressions are written into the playbook inside YAML double quotes, the
 * way the pages show them, so escaping on the page is exactly what works in
 * a playbook.
 *
 * Results come from native mode, which is how ansible-core 2.19 and later
 * always template, so a list stays a list. Before 2.19, examples marked
 * `textual` are taken from the classic string mode instead, because 2.17's
 * native mode re-parses strings that look like Python literals.
 *
 * The same examples also go through Ansible101's own engine, and the
 * differences from the newest version are printed: each is an app bug, or a
 * "Try it" link that would mislead.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FILTERS } from '../seo/filters.js'
import { exampleKey } from '../seo/util.js'
import { evaluateExpression } from '../src/lib/jinja2Engine.js'
import { CORE_VERSIONS } from '../seo/versions.js'
import { sh, toWsl, onWindows, coresToRun, coreEnv, writeResults } from './core.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cacheDir = path.join(root, 'node_modules', '.cache', 'verify-filters')
const outFile = path.join(root, 'seo', 'filter-results.json')
fs.mkdirSync(cacheDir, { recursive: true })

const examples = FILTERS.flatMap((f) => f.examples.map((ex) => ({ ...ex, ref: f.name, key: exampleKey(ex) })))

for (const ex of examples) {
  if (ex.expr.includes('"')) throw new Error(`${ex.ref}: use single quotes inside expressions: ${ex.expr}`)
}

const playbook = `- hosts: localhost
  gather_facts: false
  tasks:
${examples.map((ex) => `    - name: ${ex.key}
      ignore_errors: true
      vars: ${JSON.stringify(ex.vars)}
      ansible.builtin.debug:
        msg: "${ex.expr}"`).join('\n')}
`
const playFile = path.join(cacheDir, 'play.yml')
fs.writeFileSync(playFile, playbook)

const atLeast = (minor, want) => minor.localeCompare(want, undefined, { numeric: true }) >= 0

function run(minor, native) {
  const env = `${coreEnv(minor)} ANSIBLE_JINJA2_NATIVE=${native} ANSIBLE_STDOUT_CALLBACK=json ANSIBLE_LOCALHOST_WARNING=false ANSIBLE_INVENTORY_UNPARSED_WARNING=false ANSIBLE_DEPRECATION_WARNINGS=false`
  const out = sh(`${env} ansible-playbook -i localhost, -c local '${onWindows ? toWsl(playFile) : playFile}' 2>/dev/null`)
  const start = out.indexOf('{\n')
  if (start < 0) throw new Error(`ansible-core ${minor}: no JSON output:\n${out.slice(0, 2000)}`)
  const report = JSON.parse(out.slice(start))
  const results = {}
  for (const t of report.plays[0].tasks) {
    const r = t.hosts.localhost
    // From 2.21, debug leaves out a msg that is None instead of printing null.
    results[t.task.name] = r.failed ? { error: r.msg } : { value: 'msg' in r ? r.msg : null }
  }
  return results
}

const norm = (ex, r) => {
  if (r.error) return 'ERROR'
  const v = r.value === undefined ? null : r.value
  return JSON.stringify(ex.unordered && Array.isArray(v) ? [...v].sort() : v)
}

for (const minor of coresToRun()) {
  const version = sh(`${coreEnv(minor)} ansible --version | head -1`).trim()
  const nativeResults = run(minor, true)
  // 2.19 removed the classic string mode, so native is the only answer there.
  const textResults = atLeast(minor, '2.19') ? nativeResults : run(minor, false)
  const results = {}
  for (const ex of examples) {
    const real = (ex.textual ? textResults : nativeResults)[ex.key]
    if (!real) throw new Error(`ansible-core ${minor}: no result for ${ex.ref}: ${ex.expr}`)
    results[ex.key] = real
  }
  writeResults(outFile, minor, version, results)

  if (minor === CORE_VERSIONS[0]) {
    let mismatches = 0
    for (const ex of examples) {
      const bare = ex.expr.match(/^\{\{([\s\S]*)\}\}$/)
      const mine = bare ? evaluateExpression(bare[1].trim(), ex.vars) : { error: 'not a single expression' }
      if (norm(ex, results[ex.key]) !== norm(ex, mine)) {
        mismatches += 1
        console.log(`\n[${ex.ref}] ${ex.expr}\n  ansible:    ${results[ex.key].error ? `ERROR ${results[ex.key].error}` : norm(ex, results[ex.key])}\n  ansible101: ${mine.error ? `ERROR ${mine.error}` : norm(ex, mine)}`)
      }
    }
    console.log(`\n${mismatches} differ from Ansible101's engine in ${version}.`)
  }
  console.log(`${examples.length} examples checked against ${version}.`)
}
