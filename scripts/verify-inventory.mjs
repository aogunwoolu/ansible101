/**
 * Checks how src/lib/dynamicInventory.js works out groups and composed
 * variables against real ansible-inventory, using the built-in `constructed`
 * plugin (cloud plugins share its keyed_groups / groups / compose code) over
 * stand-in hosts, in the oldest and newest versions in seo/versions.js.
 *
 *   npm run verify:inventory
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { simulate, parsePluginConfig } from '../src/lib/dynamicInventory.js'
import { CORE_VERSIONS } from '../seo/versions.js'
import { sh, toWsl, onWindows, coreEnv } from './core.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const base = path.join(root, 'node_modules', '.cache', 'verify-inventory')
fs.rmSync(base, { recursive: true, force: true })
const versions = [CORE_VERSIONS[CORE_VERSIONS.length - 1], CORE_VERSIONS[0]]

const HOSTS = {
  'web-1': { tags: { role: 'web', env: 'prod', Name: 'web-1' }, instance_type: 't3.small', zones: ['eu-west-1a', 'eu-west-1b'], private_ip_address: '10.0.1.11', state: 'running', team: '' },
  'web-2': { tags: { role: 'web', env: 'staging', Name: 'web-2' }, instance_type: 't3.medium', zones: ['eu-west-1a'], private_ip_address: '10.0.1.12', state: 'stopped', team: 'blue' },
  'db-1': { tags: { role: 'db', env: 'prod', Name: 'db-1', backup: '' }, instance_type: 'r6g.large', zones: [], private_ip_address: '10.0.2.21', state: 'running', team: 'red' },
}

const CASES = [
  { id: 'aws-style', config: `plugin: ansible.builtin.constructed
strict: false
keyed_groups:
  - key: tags.role
    prefix: tag_role
  - key: tags
    prefix: tag
  - key: instance_type
    prefix: type
    separator: "-"
  - key: zones
    prefix: zone
groups:
  running: state == "running"
  big: instance_type.startswith("r6g")
  prod_web: tags.env == "prod" and tags.role == "web"
compose:
  ansible_host: private_ip_address
  short_name: tags.Name | upper
` },
  { id: 'defaults-and-separators', config: `plugin: constructed
keyed_groups:
  - key: team
    prefix: team
    default_value: unassigned
  - key: tags
    prefix: t
    trailing_separator: false
  - key: tags.env
    parent_group: environments
  - key: state
    prefix: ""
    separator: ""
leading_separator: false
compose:
  env_upper: tags.env | upper
groups:
  has_upper: env_upper == "PROD"
` },
]

let problems = 0
const hostsYaml = `all:\n  hosts:\n${Object.entries(HOSTS).map(([h, v]) => `    ${h}: ${JSON.stringify(v)}`).join('\n')}\n`

/** Hosts in each group from ansible-inventory --list, through children. */
function membership(list) {
  const memo = {}
  const of = (g) => {
    if (memo[g]) return memo[g]
    memo[g] = new Set()
    for (const h of list[g]?.hosts ?? []) memo[g].add(h)
    for (const c of list[g]?.children ?? []) for (const h of of(c)) memo[g].add(h)
    return memo[g]
  }
  const out = {}
  for (const g of Object.keys(list)) if (g !== '_meta' && g !== 'all' && g !== 'ungrouped') { const s = [...of(g)].sort(); if (s.length) out[g] = s }
  return out
}

for (const c of CASES) {
  const dir = path.join(base, c.id)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'hosts.yml'), hostsYaml)
  fs.writeFileSync(path.join(dir, 'constructed.yml'), c.config)
  const cfg = parsePluginConfig(c.config)
  const ours = simulate(cfg, HOSTS)
  const ourGroups = Object.fromEntries(Object.entries(ours.groups).sort())
  for (const v of versions) {
    const out = sh(`cd '${onWindows ? toWsl(dir) : dir}' && ${coreEnv(v)} ANSIBLE_NOCOLOR=1 ansible-inventory -i hosts.yml -i constructed.yml --list 2>/dev/null`)
    let list
    try { list = JSON.parse(out.slice(out.indexOf('{'))) } catch { problems += 1; console.log(`[${c.id}] ${v}: couldn't read ansible-inventory output:\n${out.slice(0, 600)}`); continue }
    const theirs = Object.fromEntries(Object.entries(membership(list)).sort())
    if (JSON.stringify(theirs) !== JSON.stringify(ourGroups)) {
      problems += 1
      const names = [...new Set([...Object.keys(theirs), ...Object.keys(ourGroups)])].sort()
      console.log(`[${c.id}] ansible-core ${v}: groups differ`)
      for (const g of names) if (JSON.stringify(theirs[g]) !== JSON.stringify(ourGroups[g])) console.log(`    ${g}: ansible ${JSON.stringify(theirs[g] ?? null)}, ours ${JSON.stringify(ourGroups[g] ?? null)}`)
    }
    for (const h of Object.keys(HOSTS)) {
      for (const name of Object.keys(cfg.compose)) {
        // 2.22 prints untrusted text as { __ansible_unsafe: value }.
        const unwrap = (x) => (x && typeof x === 'object' && '__ansible_unsafe' in x ? x.__ansible_unsafe : x)
        const a = unwrap(list._meta?.hostvars?.[h]?.[name])
        const b = ours.hostvars[h][name]
        if (JSON.stringify(a) !== JSON.stringify(b)) { problems += 1; console.log(`[${c.id}] ansible-core ${v}: ${h} ${name} is ${JSON.stringify(a)} in Ansible, ${JSON.stringify(b)} here`) }
      }
    }
  }
}

console.log(`${CASES.length} inventory configs checked against ansible-inventory ${versions.join(' and ')}. ${problems} problem${problems === 1 ? '' : 's'}.`)
if (problems) process.exit(1)
