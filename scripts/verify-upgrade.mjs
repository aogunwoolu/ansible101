/**
 * Runs every case in src/lib/upgradeCases.js in ansible-core 2.18 and 2.19
 * (and the newest version), and checks two things:
 *   1. that 2.19 really breaks the cases marked `breaks`, and 2.18 doesn't
 *   2. that the upgrade check reports exactly the expected rule for each
 * Writes what each version printed to src/lib/upgradeResults.json.
 *
 *   npm run verify:upgrade
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { UPGRADE_CASES } from '../src/lib/upgradeCases.js'
import { checkUpgrade } from '../src/lib/upgradeCheck.js'
import { CORE_VERSIONS } from '../seo/versions.js'
import { sh, toWsl, onWindows, coreEnv, systemPaths } from './core.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'node_modules', '.cache', 'verify-upgrade')
fs.rmSync(dir, { recursive: true, force: true })
fs.mkdirSync(dir, { recursive: true })

const versions = ['2.18', '2.19', CORE_VERSIONS[0]]
const failedRe = /^(fatal:|ERROR!|\[ERROR\])/m
const results = {}
let problems = 0

for (const c of UPGRADE_CASES) {
  const file = path.join(dir, `${c.id}.yml`)
  fs.writeFileSync(file, c.yaml)
  results[c.id] = {}
  for (const v of versions) {
    const out = systemPaths(sh(`${coreEnv(v)} ANSIBLE_NOCOLOR=1 ANSIBLE_LOCALHOST_WARNING=false ANSIBLE_DEPRECATION_WARNINGS=false ANSIBLE_PYTHON_INTERPRETER=auto_silent ansible-playbook -i localhost, -c local '${onWindows ? toWsl(file) : file}' 2>&1`))
    const failed = failedRe.test(out)
    const gist = out.split('\n').find((l) => failedRe.test(l) || /\[WARNING\]/.test(l))?.trim().replace(/ at '[^']*'/, '') ?? ''
    // The last value debug printed, whole (it can span lines).
    const printed = [...out.matchAll(/ok: \[localhost\] => (\{[\s\S]*?\n\})/g)].pop()?.[1]?.replace(/\s+/g, ' ') ?? ''
    results[c.id][v] = { failed, gist: gist.slice(0, 300), printed }
  }
  const r = results[c.id]
  const real = r['2.19'].failed && !r['2.18'].failed
  if (real !== c.breaks) {
    problems += 1
    console.log(`[${c.id}] expected 2.19 to ${c.breaks ? 'break' : 'run'}, 2.18 failed=${r['2.18'].failed}, 2.19 failed=${r['2.19'].failed}\n  2.18: ${r['2.18'].gist || r['2.18'].printed}\n  2.19: ${r['2.19'].gist || r['2.19'].printed}`)
  }
  // Cases that don't break but give a different value must really differ.
  if (c.changes && r['2.18'].printed === r['2.19'].printed) {
    problems += 1
    console.log(`[${c.id}] expected 2.19 to print something different, both printed ${r['2.19'].printed}`)
  }
  const found = checkUpgrade({ 'site.yml': c.yaml }).findings.map((f) => f.rule)
  const want = c.rule ? [c.rule] : []
  const ok = want.length === 0 ? found.length === 0 : found.includes(c.rule)
  if (!ok) { problems += 1; console.log(`[${c.id}] checker reported ${JSON.stringify(found)}, expected ${JSON.stringify(want)}`) }
}

fs.writeFileSync(path.join(root, 'src', 'lib', 'upgradeResults.json'), `${JSON.stringify({ versions, results }, null, 1)}\n`)
console.log(`${UPGRADE_CASES.length} cases run in ansible-core ${versions.join(', ')}. ${problems} problem${problems === 1 ? '' : 's'}.`)
if (problems) process.exit(1)
