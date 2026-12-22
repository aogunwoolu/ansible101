/**
 * Runs a project whose when: conditions read inventory, group_vars, host_vars,
 * role vars, play vars, -e, facts and registered results with real
 * ansible-playbook (the oldest and newest versions in seo/versions.js), and
 * compares what each task did on each host with what Run order says:
 *   will skip   it must have been skipped
 *   will run    it must have run
 *   not here    the play isn't for this host: it must not be in its part of the log
 *   depends     either; but only the tasks marked "depends" may say it
 *
 *   npm run verify:conditions
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadYaml } from '../src/lib/yamlSchema.js'
import { buildProjectModel } from '../src/lib/projectModel.js'
import { buildRunModel, forEachTask } from '../src/lib/runModel.js'
import { parseInventoryText } from '../src/lib/parseInventory.js'
import { parseRunLog, matchRunLog } from '../src/lib/runLog.js'
import { planFacts, playReaches } from '../src/lib/planFacts.js'
import { CORE_VERSIONS } from '../seo/versions.js'
import { sh, toWsl, onWindows, coreEnv } from './core.mjs'

const when = (name, cond, extra = '') => `    - name: ${name}\n      ansible.builtin.debug: { msg: x }\n      when: ${cond}\n${extra}`
const files = {
  'inventory.ini': '[web]\nweb01 ansible_connection=local tier=front\nweb02 ansible_connection=local\n\n[db]\ndb01 ansible_connection=local\n\n[web:vars]\nfrom_inv=yes_it_is\n',
  'group_vars/all.yml': 'env: prod\nfeature: false\nlevel: 3\nalias: "{{ env }}"\nnested_flag: "{{ feature }}"\ntext_false: "false"\nports: [80, 443]\ncfg: { tls: true }\n',
  'group_vars/web.yml': 'feature: true\nlevel: 6\n',
  'host_vars/web02.yml': 'level: 9\nenv: staging\n',
  'roles/app/defaults/main.yml': 'app_enabled: false\napp_size: small\n',
  'roles/app/vars/main.yml': 'app_mode: strict\nlevel: 15\n',
  'roles/app/tasks/main.yml': `- name: role default
  ansible.builtin.debug: { msg: x }
  when: app_enabled
- name: role var beats host var
  ansible.builtin.debug: { msg: x }
  when: level == 15
- name: role mode
  ansible.builtin.debug: { msg: x }
  when: app_mode == 'strict' and app_size == 'small'
- name: Load by env
  ansible.builtin.include_tasks: "{{ env }}.yml"
`,
  'roles/app/tasks/prod.yml': '- name: only in prod\n  ansible.builtin.debug: { msg: x }\n',
  'roles/app/tasks/staging.yml': '- name: only in staging\n  ansible.builtin.debug: { msg: x }\n',
  'site.yml': `- name: Everything
  hosts: all
  gather_facts: false
  vars:
    play_flag: true
    cli_wins: from_play
  roles:
    - { role: app, when: "'web' in group_names" }
  tasks:
${when('group var', 'feature')}${when('host var', 'level == 9')}${when('inventory host var', "tier is defined and tier == 'front'")}${when('inventory group var', "from_inv | default('') == 'yes_it_is'")}${when('templated value', "alias == 'staging'")}${when('templated boolean', 'nested_flag | bool')}${when('text false', 'text_false | bool')}${when('host name', "inventory_hostname == 'web02'")}${when('group names', '"\'db\' in group_names"')}${when('group members', "inventory_hostname in groups['web']")}${when('play var', 'play_flag')}${when('extra var', "cli_wins == 'from_cli'")}${when('list', "443 in ports and cfg.tls")}${when('several', '[ feature, "level > 5" ]')}${when('not', 'not feature')}${when('or', "env == 'staging' or level == 6")}${when('one false part', "env == 'nowhere' and later.rc == 0")}    - name: Get something
      ansible.builtin.command: "true"
      register: later
      changed_when: false
${when('depends registered', 'later.rc == 0')}${when('depends registered too', "env == 'prod' and later.rc == 0")}    - name: Set something
      ansible.builtin.set_fact:
        made: "{{ 'a' if inventory_hostname == 'web01' else 'b' }}"
${when('depends set_fact', "made == 'a'")}    - name: outer
      when: feature
      block:
        - name: inside a block
          ansible.builtin.debug: { msg: x }
- name: Databases only
  hosts: db
  gather_facts: false
  tasks:
    - { name: for db, ansible.builtin.debug: { msg: x } }
- name: Not staging
  hosts: "{{ chosen }}:!db"
  gather_facts: false
  tasks:
    - { name: for chosen, ansible.builtin.debug: { msg: x } }
- name: Here
  hosts: localhost
  connection: local
  gather_facts: false
  tasks:
    - { name: for localhost, ansible.builtin.debug: { msg: x } }
`,
}
const EXTRA = { cli_wins: 'from_cli', chosen: 'web' }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'node_modules', '.cache', 'verify-conditions')
fs.rmSync(dir, { recursive: true, force: true })
for (const [name, content] of Object.entries(files)) {
  fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
  fs.writeFileSync(path.join(dir, name), content)
}

// The project as the app reads it.
const extra = Object.entries(files).filter(([n]) => n !== 'site.yml').map(([name, content], i) => ({ id: String(i), name, content }))
const projectModel = buildProjectModel([{ id: '__main__', name: 'site.yml', content: files['site.yml'] }, ...extra])
const registry = Object.fromEntries(extra.filter((f) => /\.yml$/.test(f.name)).map((f) => { const d = loadYaml(f.content); return [f.name, Array.isArray(d) ? d : [d]] }))
const activePlaybook = projectModel.playbookCandidates.find((p) => p.path === 'site.yml')
const inventoryData = parseInventoryText(files['inventory.ini'])
const factsFor = (host) => planFacts(host, { projectModel, inventoryData, inventoryPath: 'inventory.ini', activePlaybook, facts: {}, extraVarsLayers: [{ label: '-e', path: '(command line)', vars: EXTRA }] })
const modelFor = (host) => buildRunModel(loadYaml(files['site.yml']), {
  facts: factsFor(host), host, reaches: (play) => playReaches(play, host, inventoryData.groups, factsFor(host)),
  extraVars: EXTRA, registry, sources: projectModel.files, mainPath: 'site.yml',
})

let problems = 0
let compared = 0
const versions = [CORE_VERSIONS[CORE_VERSIONS.length - 1], CORE_VERSIONS[0]]
const say = (m) => { problems += 1; console.log(m) }
for (const v of versions) {
  const out = sh(`cd '${onWindows ? toWsl(dir) : dir}' && ${coreEnv(v)} ANSIBLE_NOCOLOR=1 ANSIBLE_PYTHON_INTERPRETER=auto_silent ansible-playbook -i inventory.ini site.yml -e cli_wins=from_cli -e chosen=web 2>&1`)
  const log = parseRunLog(out)
  if (/^fatal:|^ERROR/m.test(out) || !log.tasks.length) { say(`ansible-core ${v}: the project didn't run\n${out.slice(0, 1500)}`); continue }
  for (const host of ['web01', 'web02', 'db01', 'localhost']) {
    const model = modelFor(host)
    const { byKey } = matchRunLog(log, model, forEachTask)
    for (const play of model.plays) forEachTask(play.children, (t, isGroup) => {
      if (isGroup || t.kind !== 'task') return
      const says = t.offHost ? 'not here' : t.skipped ? 'will skip' : t.cond?.unknown ? 'depends' : 'will run'
      const did = byKey[t.key]?.[host]
      compared += 1
      // An include that another host needed isn't in this host's part of the log.
      if (did === undefined) { if (says !== 'will skip' && says !== 'not here') say(`ansible-core ${v}, ${host}: "${t.label}" ${says}, but it isn't in the log`); return }
      if (says === 'not here') say(`ansible-core ${v}, ${host}: "${t.label}" says its play isn't for this host, Ansible: ${did}`)
      if (says === 'will skip' && did !== 'skipped') say(`ansible-core ${v}, ${host}: "${t.label}" says will skip, Ansible: ${did}`)
      if (says === 'will run' && did === 'skipped') say(`ansible-core ${v}, ${host}: "${t.label}" says will run, Ansible skipped it`)
      if (says === 'depends' && !t.label.startsWith('depends')) say(`ansible-core ${v}, ${host}: "${t.label}" says depends (${t.cond.needs}), but it can be known`)
    }, false)
  }
}
console.log(`${compared} predictions compared with ansible-core ${versions.join(' and ')}. ${problems} problem${problems === 1 ? '' : 's'}.`)
process.exit(problems ? 1 : 0)
