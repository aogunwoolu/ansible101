/**
 * Runs every filter/test reference example through real Ansible and stores
 * the results in seo/filter-results.json, which the build reads.
 *
 *   npm run verify:filters
 *
 * Needs ansible-playbook on PATH (on Windows it is run through WSL, distro
 * Ubuntu). Expressions are written into the playbook inside YAML double
 * quotes, the way the pages show them, so escaping on the page is exactly
 * what works in a playbook.
 *
 * Results come from native mode (ANSIBLE_JINJA2_NATIVE, the default from
 * ansible-core 2.19), so a list stays a list. Examples marked `textual` are
 * taken from the classic string mode instead, because 2.17's native mode
 * re-parses strings that look like Python literals (shell-quoted text).
 *
 * The same examples also go through Ansible101's own engine. Differences
 * are printed: each is an app bug, or a "Try it" link that would mislead.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { FILTERS } from '../seo/filters.js'
import { exampleKey } from '../seo/util.js'
import { evaluateExpression } from '../src/lib/jinja2Engine.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cacheDir = path.join(root, 'node_modules', '.cache', 'verify-filters')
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

const onWindows = process.platform === 'win32'
const toWsl = (p) => {
  const m = p.match(/^([A-Za-z]):\\(.*)$/)
  return m ? `/mnt/${m[1].toLowerCase()}/${m[2].replaceAll('\\', '/')}` : p
}
function sh(cmd) {
  const [bin, args] = onWindows ? ['wsl', ['-d', 'Ubuntu', '--', 'bash', '-lc', cmd]] : ['bash', ['-lc', cmd]]
  try {
    return execFileSync(bin, args, { maxBuffer: 64 * 1024 * 1024 }).toString()
  } catch (e) {
    const out = e.stdout?.toString() ?? ''
    if (out.includes('{')) return out
    console.error(e.stderr?.toString() || e.message)
    process.exit(1)
  }
}

function run(native) {
  const env = `ANSIBLE_JINJA2_NATIVE=${native} ANSIBLE_STDOUT_CALLBACK=json ANSIBLE_LOCALHOST_WARNING=false ANSIBLE_INVENTORY_UNPARSED_WARNING=false`
  const out = sh(`${env} ansible-playbook -i localhost, -c local '${onWindows ? toWsl(playFile) : playFile}'`)
  const report = JSON.parse(out.slice(out.indexOf('{')))
  const results = {}
  for (const t of report.plays[0].tasks) {
    const r = t.hosts.localhost
    results[t.task.name] = r.failed ? { error: r.msg } : { value: r.msg }
  }
  return results
}

const nativeResults = run(true)
const textResults = run(false)
const version = sh('ansible --version | head -1').trim()

const results = {}
let mismatches = 0
for (const ex of examples) {
  const real = (ex.textual ? textResults : nativeResults)[ex.key]
  if (!real) { console.error(`no result for ${ex.ref}: ${ex.expr}`); process.exit(1) }
  results[ex.key] = real
  const bare = ex.expr.match(/^\{\{([\s\S]*)\}\}$/)
  const mine = bare ? evaluateExpression(bare[1].trim(), ex.vars) : { error: 'not a single expression' }
  const norm = (r) => {
    if (r.error) return 'ERROR'
    const v = r.value === undefined ? null : r.value
    return JSON.stringify(ex.unordered && Array.isArray(v) ? [...v].sort() : v)
  }
  if (norm(real) !== norm(mine)) {
    mismatches += 1
    console.log(`\n[${ex.ref}] ${ex.expr}\n  ansible:    ${real.error ? `ERROR ${real.error}` : norm(real)}\n  ansible101: ${mine.error ? `ERROR ${mine.error}` : norm(mine)}`)
  }
}

fs.writeFileSync(path.join(root, 'seo', 'filter-results.json'), `${JSON.stringify({ ansible: version, results }, null, 1)}\n`)
console.log(`\n${examples.length} examples checked against ${version}. ${mismatches} differ from Ansible101's engine.`)
