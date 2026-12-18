/**
 * Runs every case in src/lib/warningCases.js with real ansible-playbook (the
 * oldest and newest versions in seo/versions.js) and checks:
 *   1. Ansible fails, warns or prints what the case says
 *   2. the warnings report exactly the expected rule (and nothing for the clean project)
 * The project is read the same way the app reads it.
 *
 *   npm run verify:warnings
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadYaml } from '../src/lib/yamlSchema.js'
import { WARNING_CASES } from '../src/lib/warningCases.js'
import { computeWarnings } from '../src/lib/warnings.js'
import { buildProjectModel } from '../src/lib/projectModel.js'
import { buildRunModel } from '../src/lib/runModel.js'
import { parseInventoryText, syntheticInventory } from '../src/lib/parseInventory.js'
import { DEFAULT_FACTS } from '../src/lib/defaultFacts.js'
import { SAMPLE_PROJECT } from '../src/lib/sampleProject.js'
import { CORE_VERSIONS } from '../seo/versions.js'
import { sh, toWsl, onWindows, coreEnv } from './core.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const base = path.join(root, 'node_modules', '.cache', 'verify-warnings')
fs.rmSync(base, { recursive: true, force: true })
const versions = [CORE_VERSIONS[CORE_VERSIONS.length - 1], CORE_VERSIONS[0]]
const failedRe = /^(fatal:|ERROR!|\[ERROR\])/m
let problems = 0

/** What the app does with a project: models, inventory, then the warnings. */
export function warningsFor(files, mainPath = 'site.yml', inventory = null) {
  const extra = Object.entries(files).filter(([n]) => n !== mainPath).map(([name, content], i) => ({ id: String(i), name, content }))
  const projectModel = buildProjectModel([{ id: '__main__', name: mainPath, content: files[mainPath] }, ...extra])
  const registry = {}
  for (const f of extra) if (/\.ya?ml$/i.test(f.name)) { const p = loadYaml(f.content); if (p) registry[f.name] = Array.isArray(p) ? p : [p] }
  const doc = loadYaml(files[mainPath])
  const plays = Array.isArray(doc) ? doc : [doc]
  const model = buildRunModel(plays, { facts: DEFAULT_FACTS, registry, sources: projectModel.files, mainPath })
  const invPath = inventory ?? projectModel.inventoryCandidates[0]?.path ?? ''
  const activePlaybook = projectModel.playbookCandidates.find((p) => p.path === mainPath) ?? null
  const parsed = invPath ? parseInventoryText(projectModel.files[invPath]) : null
  const inventoryData = parsed?.groups ? parsed : syntheticInventory(activePlaybook?.plays)
  return computeWarnings({ model, projectModel, activePlaybook, inventoryData, invPath, facts: DEFAULT_FACTS })
}

for (const c of WARNING_CASES) {
  const dir = path.join(base, c.id)
  for (const [name, content] of Object.entries(c.files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), content)
  }
  // Files the case wants encrypted: done with the real ansible-vault and a
  // throwaway password that exists only for this test. The app then reads the
  // encrypted files, as it would in a real project.
  let files = c.files
  if (c.vault?.length) {
    // In /tmp, not the project: on a Windows drive WSL marks every file
    // executable, and Ansible would then run the password file as a script.
    sh(`printf 'ansible101-test-only\\n' > /tmp/a101-vault-pass && chmod 600 /tmp/a101-vault-pass`)
    sh(`cd '${onWindows ? toWsl(dir) : dir}' && ${coreEnv(versions[0])} ansible-vault encrypt --vault-password-file /tmp/a101-vault-pass ${c.vault.map((p) => `'${p}'`).join(' ')} 2>&1`)
    files = { ...c.files }
    for (const p of c.vault) files[p] = fs.readFileSync(path.join(dir, p), 'utf8')
    if (!c.vault.every((p) => files[p].startsWith('$ANSIBLE_VAULT;'))) { problems += 1; console.log(`[${c.id}] ansible-vault didn't encrypt ${c.vault.join(', ')}`) }
  }
  const vaultArg = c.vault?.length ? ' --vault-password-file /tmp/a101-vault-pass' : ''
  for (const v of c.noRun ? [] : versions) {
    const out = sh(`cd '${onWindows ? toWsl(dir) : dir}' && ${coreEnv(v)} ANSIBLE_NOCOLOR=1 ANSIBLE_LOCALHOST_WARNING=false ANSIBLE_PYTHON_INTERPRETER=auto_silent ansible-playbook -i inventory.ini site.yml${vaultArg} 2>&1`)
    const failed = failedRe.test(out)
    const say = (m) => { problems += 1; console.log(`[${c.id}] ansible-core ${v}: ${m}\n${out.split('\n').filter((l) => l.trim()).slice(0, 14).map((l) => `    ${l}`).join('\n')}`) }
    if (c.fails !== undefined && failed !== c.fails) say(`expected it to ${c.fails ? 'fail' : 'run'}`)
    if (c.warns && !out.includes(c.warns)) say(`expected the warning "${c.warns}"`)
    if (c.prints && !out.includes(c.prints)) say(`expected the output to include "${c.prints}"`)
  }
  const { findings, missing } = warningsFor(files, 'site.yml', c.inventory ?? null)
  const rules = findings.map((f) => f.rule)
  const gotMissing = missing.map((m) => m.path).sort()
  if (JSON.stringify(gotMissing) !== JSON.stringify((c.missing ?? []).slice().sort())) { problems += 1; console.log(`[${c.id}] missing files listed: ${JSON.stringify(gotMissing)}, expected ${JSON.stringify(c.missing ?? [])}`) }
  if (c.alone) {
    const lone = warningsFor({ 'site.yml': files['site.yml'] }).findings
    if (lone.length) { problems += 1; console.log(`[${c.id}] with only site.yml the check reported ${JSON.stringify(lone.map((f) => f.rule))}, expected nothing`) }
  }
  const ok = c.rule ? rules.includes(c.rule) && rules.every((r) => r === c.rule) : rules.length === 0
  if (!ok) { problems += 1; console.log(`[${c.id}] the check reported ${JSON.stringify(findings.map((f) => `${f.rule} ${f.file}:${f.line}`))}, expected ${c.rule ?? 'nothing'}`) }
}

// The bundled example projects are realistic and must stay quiet: a false
// positive here is a bug. The only expected finding is the precedence lesson
// ansible-demo is built around.
const EXPECTED = { 'ansible-demo': ['never-wins group_vars/web.yml'] }
const readDir = (dir) => {
  const out = {}
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (!/\.(zip|md|cfg)$/.test(e.name)) out[path.relative(dir, p).replace(/\\/g, '/')] = fs.readFileSync(p, 'utf8') } }
  walk(dir)
  return out
}
const projects = { 'sample project': Object.fromEntries(SAMPLE_PROJECT.map((f) => [f.name, f.content])) }
for (const d of fs.readdirSync(path.join(root, 'examples'), { withFileTypes: true })) if (d.isDirectory() && d.name !== 'single-files') projects[d.name] = readDir(path.join(root, 'examples', d.name))
for (const [name, files] of Object.entries(projects)) {
  const got = warningsFor(files).findings.map((f) => `${f.rule} ${f.file}`).sort()
  const want = (EXPECTED[name] ?? []).slice().sort()
  if (JSON.stringify(got) !== JSON.stringify(want)) { problems += 1; console.log(`[example ${name}] reported ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`) }
}

console.log(`${WARNING_CASES.length} cases run in ansible-core ${versions.join(' and ')}, ${Object.keys(projects).length} example projects checked. ${problems} problem${problems === 1 ? '' : 's'}.`)
if (problems) process.exit(1)
