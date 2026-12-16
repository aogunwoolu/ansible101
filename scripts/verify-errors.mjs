/**
 * Reproduces every error in seo/errors.js with real ansible-playbook and
 * stores the output in seo/error-results.json, which the build quotes.
 *
 *   npm run verify:errors
 *
 * Needs ansible-playbook on PATH (on Windows it runs through WSL, distro
 * Ubuntu). Fails if a reproducer no longer prints its expected message.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ERRORS } from '../seo/errors.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const base = path.join(root, 'node_modules', '.cache', 'verify-errors')
fs.rmSync(base, { recursive: true, force: true })

const onWindows = process.platform === 'win32'
const toWsl = (p) => {
  const m = p.match(/^([A-Za-z]):\\(.*)$/)
  return m ? `/mnt/${m[1].toLowerCase()}/${m[2].replaceAll('\\', '/')}` : p
}
const shq = (s) => `'${String(s).replaceAll("'", "'\\''")}'`
function sh(cmd) {
  const [bin, args] = onWindows ? ['wsl', ['-d', 'Ubuntu', '--', 'bash', '-lc', cmd]] : ['bash', ['-lc', cmd]]
  try {
    return execFileSync(bin, args, { maxBuffer: 16 * 1024 * 1024 }).toString()
  } catch (e) {
    return (e.stdout?.toString() ?? '') + (e.stderr?.toString() ?? '')
  }
}

const results = {}
let failed = 0
let user = null
for (const err of ERRORS) {
  const dir = path.join(base, err.slug)
  for (const [name, content] of Object.entries(err.files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), content)
  }
  const unixDir = onWindows ? toWsl(dir) : dir
  const args = (err.args ?? ['-i', 'inventory.ini', 'site.yml']).map(shq).join(' ')
  // Run from a copy under /tmp so paths in messages are short and stable.
  const work = `/tmp/a101-errors/project`
  const raw = sh(`rm -rf /tmp/a101-errors && mkdir -p ${work} && cp -r ${shq(unixDir)}/. ${work} && find ${work} -type f -exec chmod 644 {} + && cd ${work} && ANSIBLE_NOCOLOR=1 ANSIBLE_FORCE_COLOR=0 ANSIBLE_LOCALHOST_WARNING=false ANSIBLE_DEPRECATION_WARNINGS=false ANSIBLE_PYTHON_INTERPRETER=auto_silent ansible-playbook ${args} 2>&1`)
  user ??= sh('whoami').trim()
  const output = raw
    .replaceAll(work, '/home/user/project')
    .replace(user && user.length > 2 ? new RegExp(`\\b${user}\\b`, 'g') : /$^/, 'deploy')
    .replace(/\/home\/[a-z0-9_-]+\/\.ansible/g, '/home/user/.ansible')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (!output.includes(err.expect)) {
    failed += 1
    console.log(`\n[${err.slug}] expected "${err.expect}" but got:\n${output}\n`)
  }
  results[err.slug] = output
}

const version = sh('ansible --version | head -1').trim()
fs.writeFileSync(path.join(root, 'seo', 'error-results.json'), `${JSON.stringify({ ansible: version, results }, null, 1)}\n`)
console.log(`${ERRORS.length} errors reproduced with ${version}. ${failed} did not match.`)
if (failed) process.exit(1)
