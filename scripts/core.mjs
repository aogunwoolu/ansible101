/**
 * Shared by the verify scripts: which ansible-core versions to run, how to
 * run commands in each one (WSL on Windows), and reading and writing the
 * per-version results files.
 *
 *   node scripts/verify-filters.mjs              every version in seo/versions.js
 *   node scripts/verify-filters.mjs --core 2.22  one version (or a comma list)
 *
 * Versions live in ~/.ansible101-versions/<version>, set up by
 * scripts/ansible-versions.sh.
 */
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { CORE_VERSIONS, normalizeResults } from '../seo/versions.js'

export const onWindows = process.platform === 'win32'
export const toWsl = (p) => {
  const m = p.match(/^([A-Za-z]):\\(.*)$/)
  return m ? `/mnt/${m[1].toLowerCase()}/${m[2].replaceAll('\\', '/')}` : p
}
export const shq = (s) => `'${String(s).replaceAll("'", "'\\''")}'`

/** Run a bash command (in WSL on Windows). Returns stdout+stderr even when it fails. */
export function sh(cmd, { strict = false } = {}) {
  const [bin, args] = onWindows ? ['wsl', ['-d', 'Ubuntu', '--', 'bash', '-lc', cmd]] : ['bash', ['-lc', cmd]]
  try {
    return execFileSync(bin, args, { maxBuffer: 64 * 1024 * 1024 }).toString()
  } catch (e) {
    if (strict) throw e
    return (e.stdout?.toString() ?? '') + (e.stderr?.toString() ?? '')
  }
}

/** Versions asked for with --core, or all of them. */
export function coresToRun() {
  const i = process.argv.indexOf('--core')
  const asked = i > 0 ? process.argv[i + 1].split(',').map((s) => s.trim()) : CORE_VERSIONS
  for (const v of asked) if (!CORE_VERSIONS.includes(v)) throw new Error(`--core ${v}: not in seo/versions.js (${CORE_VERSIONS.join(', ')})`)
  return asked
}

let home = null
/**
 * Environment for running one version: its virtualenv first on PATH, its
 * collections, and no Python warnings (they would end up in the recorded
 * output). Written without $VARS, which WSL would expand on the Windows side.
 */
export function coreEnv(minor) {
  home ??= sh('cd ~ && pwd').trim()
  const dir = `${home}/.ansible101-versions/${minor}`
  if (!sh(`test -x ${dir}/bin/ansible-playbook && echo ok`).includes('ok')) {
    throw new Error(`ansible-core ${minor} isn't installed. Run: bash scripts/ansible-versions.sh`)
  }
  return `PATH=${dir}/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin ANSIBLE_COLLECTIONS_PATH=${dir}/collections PYTHONWARNINGS=ignore`
}

/**
 * Map the per-version virtualenv paths in a recorded output to the system
 * paths a normal install shows, so pages don't show this machine's setup.
 */
export const systemPaths = (s) => s
  .replace(/\/home\/[a-z0-9_-]+\/\.ansible101-versions\/[\d.]+\/bin\/python3(?:\.\d+)?/g, '/usr/bin/python3')
  .replace(/\/home\/[a-z0-9_-]+\/\.ansible101-versions\/[\d.]+\/lib\/python3\.\d+\/site-packages\//g, '/usr/lib/python3/dist-packages/')
  .replace(/\/home\/[a-z0-9_-]+\/\.ansible101-versions\/[\d.]+\/collections\//g, '/home/user/.ansible/collections/')

export function readResults(file) {
  if (!fs.existsSync(file)) return { versions: {} }
  return normalizeResults(JSON.parse(fs.readFileSync(file, 'utf8')))
}

/** Replace one version's results in a results file, keeping the others. */
export function writeResults(file, minor, ansible, results) {
  const data = readResults(file)
  data.versions[minor] = { ansible, results }
  const order = Object.keys(data.versions).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
  const versions = Object.fromEntries(order.map((k) => [k, data.versions[k]]))
  fs.writeFileSync(file, `${JSON.stringify({ versions }, null, 1)}\n`)
}
