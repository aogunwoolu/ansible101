/**
 * Runs every example in seo/modules.js with real ansible-playbook, twice,
 * and stores both outputs in seo/module-results.json for the build.
 *
 *   npm run verify:modules
 *
 * Examples use real-looking paths (/etc, /srv, /opt, /var, /run, /home). They
 * run under a throwaway root in /tmp instead, and the output is mapped back,
 * so nothing outside /tmp is touched. HTTP examples use a local server and
 * git examples a local repository, so nothing goes to the network.
 *
 * Needs ansible-playbook on PATH (on Windows it runs through WSL, distro
 * Ubuntu). Fails if a first run doesn't end the way the example expects.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { MODULES } from '../seo/modules.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const base = path.join(root, 'node_modules', '.cache', 'verify-modules')
fs.rmSync(base, { recursive: true, force: true })

const FAKE = '/tmp/a101root'
const SYS = /(^|[\s'"=:([,])\/(etc|srv|opt|var|run|home)\//g
const toFake = (s) => s.replace(SYS, (_m, pre, dir) => `${pre}${FAKE}/${dir}/`)
// Map the throwaway paths back, and keep the local user's name off the pages.
let users = null
const fromFake = (s) => {
  let out = s.replaceAll('/tmp/a101mod/project', '/home/user/project').replaceAll(`${FAKE}/`, '/')
  users ??= [...new Set([sh('whoami').trim(), process.env.USER, process.env.USERNAME].filter((u) => u && u.length > 2))]
  for (const u of users) out = out.replace(new RegExp(`\\b${u}\\b`, 'g'), 'deploy')
  return out
}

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

const indent = (text, n) => text.split('\n').map((l) => (l ? ' '.repeat(n) + l : l)).join('\n')

/** Tidy an ansible-playbook run down to the tasks. */
function clean(out) {
  return fromFake(out)
    .split('\n')
    .filter((l) => !/^(Using .* as config file|No config file found|PLAY RECAP|localhost\s+: ok=)/.test(l))
    .join('\n')
    .replace(/^PLAY \[[^\n]*\n+/m, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const results = {}
let failed = 0
for (const mod of MODULES) {
  mod.examples.forEach((ex, i) => {
    const key = `${mod.name}#${i}`
    const dir = path.join(base, `${mod.name}-${i}`)
    fs.mkdirSync(dir, { recursive: true })
    const write = (rel, content) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), content) }

    write('site.yml', `- hosts: localhost\n  connection: local\n  gather_facts: false\n  tasks:\n${indent(toFake(ex.task), 4)}\n`)
    for (const [rel, content] of Object.entries(ex.project ?? {})) write(`project/${rel}`, content)
    for (const [abs, content] of Object.entries(ex.files ?? {})) write(`fake${abs}`, content)
    for (const [rel, content] of Object.entries(ex.serve ?? {})) write(`www${rel === '/' ? '/index.html' : rel}`, content)
    for (const [rel, content] of Object.entries(ex.archive?.files ?? {})) write(`archive/${rel}`, content)

    // Setup, as shell: the fake root, an archive, a git repo, a web server.
    const prep = [
      `mkdir -p ${FAKE}/{etc,srv,opt,var,run,home}`,
      `[ -d fake ] && cp -r fake/. ${FAKE}/ || true`,
      `find ${FAKE} -name .keep -delete`,
      `find ${FAKE} -type f -exec chmod 644 {} +`,
    ]
    if (ex.archive) prep.push(`mkdir -p "$(dirname ${FAKE}${ex.archive.path})" && tar -czf ${FAKE}${ex.archive.path} -C archive .`)
    if (ex.gitRepo) {
      prep.push(`R=${FAKE}${ex.gitRepo}; W=$(mktemp -d); git init -q -b main "$W" && printf 'v1\\n' > "$W/VERSION" && git -C "$W" add . && git -C "$W" -c user.name=demo -c user.email=demo@example.com commit -qm 'Release 1.0' && git -C "$W" tag v1.0 && mkdir -p "$(dirname $R)" && git clone -q --bare "$W" "$R"`)
    }
    if (ex.serve) prep.push('(cd www && nohup python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1 & echo $! > /tmp/a101mod.http)', 'sleep 1')
    // WSL expands $VARS in its command line, so the setup goes in a script file.
    write('stop.sh', 'kill "$(cat /tmp/a101mod.http)" 2>/dev/null || true\n')
    write('prep.sh', `set -e\n${prep.join('\n')}\n`)
    const env = 'ANSIBLE_NOCOLOR=1 ANSIBLE_FORCE_COLOR=0 ANSIBLE_LOCALHOST_WARNING=false ANSIBLE_DEPRECATION_WARNINGS=false ANSIBLE_PYTHON_INTERPRETER=auto_silent ANSIBLE_INVENTORY_UNPARSED_WARNING=false'
    const run = `${env} ansible-playbook -i localhost, site.yml --diff${ex.verbose ? ' -v' : ''} 2>&1`
    const work = '/tmp/a101mod/project'
    const cmd = [
      `rm -rf ${FAKE} /tmp/a101mod && mkdir -p ${work}`,
      `cp -r ${shq(onWindows ? toWsl(dir) : dir)}/. /tmp/a101mod/`,
      'cd /tmp/a101mod',
      'bash prep.sh',
      `cp site.yml project/ && cd project`,
      `${run}; echo '@@SECOND@@'; ${run}`,
      ex.serve ? 'bash ../stop.sh' : 'true',
    ].join(' && ')
    const raw = sh(`${cmd}; true`)
    const [first, second = ''] = raw.split('@@SECOND@@')
    const r = { first: clean(first), second: clean(second) }
    const firstState = /^(fatal:|ERROR!)/m.test(r.first) ? 'failed' : /^changed:/m.test(r.first) ? 'changed' : 'ok'
    if (ex.expect && ex.expect !== firstState) {
      failed += 1
      console.log(`\n[${key}] expected the first run to be ${ex.expect}, got ${firstState}:\n${r.first}\n`)
    }
    results[key] = r
  })
}

const version = sh('ansible --version | head -1').trim()
fs.writeFileSync(path.join(root, 'seo', 'module-results.json'), `${JSON.stringify({ ansible: version, results }, null, 1)}\n`)
console.log(`${Object.keys(results).length} module examples run twice with ${version}. ${failed} didn't end as expected.`)
if (failed) process.exit(1)
