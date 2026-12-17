/**
 * Reproduces every error in seo/errors.js with real ansible-playbook, once
 * per ansible-core version in seo/versions.js, and stores the output in
 * seo/error-results.json, which the build quotes.
 *
 *   npm run verify:errors               every version
 *   npm run verify:errors -- --core 2.22
 *
 * Versions come from scripts/ansible-versions.sh (on Windows, inside WSL).
 * Each error's `expect` is the text that shows the reproducer still hits
 * the error. In the oldest version it must match; in newer versions a
 * message that reads differently, or a playbook that no longer fails, is
 * real information for the page, so it is listed rather than failing.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ERRORS } from '../seo/errors.js'
import { CORE_VERSIONS } from '../seo/versions.js'
import { sh, toWsl, shq, onWindows, coresToRun, coreEnv, writeResults, systemPaths } from './core.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const base = path.join(root, 'node_modules', '.cache', 'verify-errors')
const outFile = path.join(root, 'seo', 'error-results.json')
fs.rmSync(base, { recursive: true, force: true })

for (const err of ERRORS) {
  const dir = path.join(base, err.slug)
  for (const [name, content] of Object.entries(err.files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), content)
  }
}

const user = sh('whoami').trim()
const oldest = CORE_VERSIONS[CORE_VERSIONS.length - 1]
let broken = 0

for (const minor of coresToRun()) {
  const env = coreEnv(minor)
  const version = sh(`${env} ansible --version | head -1`).trim()
  const results = {}
  const differ = []
  for (const err of ERRORS) {
    const unixDir = onWindows ? toWsl(path.join(base, err.slug)) : path.join(base, err.slug)
    const args = (err.args ?? ['-i', 'inventory.ini', 'site.yml']).map(shq).join(' ')
    // Run from a copy under /tmp so paths in messages are short and stable.
    const work = '/tmp/a101-errors/project'
    const raw = sh(`rm -rf /tmp/a101-errors && mkdir -p ${work} && cp -r ${shq(unixDir)}/. ${work} && find ${work} -type f -exec chmod 644 {} + && cd ${work} && ${env} ANSIBLE_NOCOLOR=1 ANSIBLE_FORCE_COLOR=0 ANSIBLE_LOCALHOST_WARNING=false ANSIBLE_DEPRECATION_WARNINGS=false ANSIBLE_PYTHON_INTERPRETER=auto_silent ansible-playbook ${args} 2>&1`)
    const output = systemPaths(raw)
      .replaceAll(work, '/home/user/project')
      .replace(user && user.length > 2 ? new RegExp(`\\b${user}\\b`, 'g') : /$^/, 'deploy')
      .replace(/\/home\/[a-z0-9_-]+\/\.ansible/g, '/home/user/.ansible')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    if (!output.includes(err.expect)) {
      differ.push(err.slug)
      if (minor === oldest) console.log(`\n[${err.slug}] expected "${err.expect}" but got:\n${output}\n`)
    }
    results[err.slug] = output
  }
  writeResults(outFile, minor, version, results)
  console.log(`${ERRORS.length} errors run with ${version}.${differ.length ? ` Expected text not found in ${differ.length}: ${differ.join(', ')}` : ''}`)
  if (minor === oldest) broken += differ.length
}
if (broken) process.exit(1)
