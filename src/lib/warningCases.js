/**
 * Small projects for the warnings, run in real ansible-core by
 * scripts/verify-warnings.mjs. For each:
 *   rule     the warning the check must report (null: it must report none)
 *   fails    Ansible must stop with an error (true) or must not (false)
 *   warns    text Ansible itself must print as a warning
 *   prints   text that must appear in Ansible's output (to confirm a value)
 *   missing  files the check must list as missing (they're listed, not underlined)
 *   noRun    not run in Ansible (it needs something not here, such as AWS)
 *   inventory  the inventory picked in the app, when it isn't the first one found
 */
const INV = '[web]\nweb01 ansible_connection=local\n[db]\ndb01 ansible_connection=local\n'
const dbg = (msg, extra = '') => `    - name: Show
      ansible.builtin.debug:
        msg: "${msg}"
${extra}`

const AWS_PLUGIN = `plugin: amazon.aws.aws_ec2
regions:
  - eu-west-1
keyed_groups:
  - key: tags.role
    prefix: tag_role
hostnames:
  - private-ip-address
`
const AWS_PLAY = `- hosts: tag_role_web
  gather_facts: false
  tasks:
    - name: Show
      ansible.builtin.debug:
        msg: "{{ tags.Name }} at {{ private_ip_address }} serves {{ app_port }}"
`

export const WARNING_CASES = [
  {
    id: 'notify-missing', rule: 'notify-missing', fails: true,
    files: { 'inventory.ini': INV, 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
    - name: Change a file
      ansible.builtin.command: "true"
      notify: restart nginx
  handlers:
    - name: Restart nginx
      ansible.builtin.debug:
        msg: restarting
` },
  },
  {
    id: 'undefined-on-some-hosts', rule: 'undefined-var', fails: true,
    files: { 'inventory.ini': INV, 'group_vars/web.yml': 'app_port: 80\n', 'site.yml': `- hosts: all
  gather_facts: false
  tasks:
${dbg('port {{ app_port }}')}` },
  },
  {
    id: 'set-nowhere', rule: 'never-set', fails: true,
    files: { 'inventory.ini': INV, 'group_vars/all.yml': 'region: eu\n', 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
${dbg('token {{ api_token }} in {{ region }}')}` },
  },
  {
    id: 'register-order', rule: 'register-order', fails: true,
    files: { 'inventory.ini': INV, 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
${dbg('{{ out.stdout }}')}    - name: Run it
      ansible.builtin.command: echo hi
      register: out
      changed_when: false
` },
  },
  {
    id: 'missing-file', rule: null, missing: ['tasks/setup.yml'], fails: true,
    files: { 'inventory.ini': INV, 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
    - ansible.builtin.import_tasks: tasks/setup.yml
` },
  },
  {
    id: 'nested-item', rule: 'nested-item', fails: false, warns: 'already in use',
    files: { 'inventory.ini': INV, 'inner.yml': `- name: Inner
  ansible.builtin.debug:
    msg: "{{ item }}"
  loop: [a, b]
`, 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
    - name: Outer
      ansible.builtin.include_tasks: inner.yml
      loop: [1, 2]
` },
  },
  {
    id: 'handler-unused', rule: 'handler-unused', fails: false,
    files: { 'inventory.ini': INV, 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
${dbg('hi')}  handlers:
    - name: Reload nginx
      ansible.builtin.debug:
        msg: reload
` },
  },
  {
    id: 'never-wins', rule: 'never-wins', fails: false, prints: 'port 8080',
    files: { 'inventory.ini': INV, 'group_vars/all.yml': 'app_port: 80\n', 'roles/web/vars/main.yml': 'app_port: 8080\n', 'roles/web/tasks/main.yml': `- name: Show
  ansible.builtin.debug:
    msg: "port {{ app_port }}"
`, 'site.yml': `- hosts: web
  gather_facts: false
  roles:
    - web
` },
  },
  {
    id: 'unused-var', rule: 'unused-var', fails: false,
    files: { 'inventory.ini': INV, 'group_vars/all.yml': 'app_port: 80\nold_setting: true\n', 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
${dbg('port {{ app_port }}')}` },
  },
  {
    id: 'duplicate-name', rule: 'duplicate-name', fails: false,
    files: { 'inventory.ini': INV, 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
${dbg('one')}${dbg('two')}` },
  },
  {
    id: 'never-runs', rule: 'never-runs', fails: false, prints: 'skipping',
    files: { 'inventory.ini': INV, 'group_vars/all.yml': 'migrate: false\n', 'site.yml': `- hosts: all
  gather_facts: false
  tasks:
${dbg('migrating', '      when: migrate\n')}` },
  },
  {
    // A playbook pasted on its own: its roles, included file, inventory and
    // group_vars aren't there. Ansible can't run it, but nothing the check
    // can't see is its fault: no warnings, just the missing files listed.
    id: 'pasted-playbook', rule: null, fails: true,
    missing: ['roles/common/tasks/main.yml', 'roles/nginx/tasks/main.yml', 'tasks/db.yml'],
    files: { 'inventory.ini': INV, 'site.yml': `- hosts: web
  become: false
  gather_facts: false
  roles:
    - common
    - nginx
  tasks:
    - name: Deploy the app
      ansible.builtin.debug:
        msg: "/etc/{{ app_name }}/app.conf owned by {{ app_user }}"
      notify: Restart app
    - ansible.builtin.import_tasks: tasks/db.yml
    - name: Open the port
      ansible.builtin.debug:
        msg: "{{ app_port }}/tcp"
      when: enable_firewall
` },
    // The app reads it without the inventory too (only site.yml pasted).
    alone: true,
  },
  {
    // A dynamic AWS inventory: tags and private_ip_address come from EC2, so
    // using them without a default is fine. Nothing to report. (No AWS here,
    // so this one isn't run in Ansible.)
    id: 'aws-plugin-inventory', rule: null, noRun: true,
    files: {
      'inventory/aws_ec2.yml': AWS_PLUGIN,
      'inventory/group_vars/tag_role_web.yml': 'app_port: 8080\n',
      'site.yml': AWS_PLAY,
    },
  },
  {
    // The same project with what ansible-inventory --list found, picked as the
    // inventory: real hosts and their EC2 variables, so the checks run again
    // and catch the database host that doesn't get app_port.
    id: 'aws-inventory-list', rule: 'undefined-var', noRun: true, inventory: 'inventory/inventory.json',
    files: {
      'inventory/aws_ec2.yml': AWS_PLUGIN,
      'inventory/inventory.json': JSON.stringify({
        _meta: { hostvars: {
          '10.0.1.11': { tags: { Name: 'web-1', role: 'web' }, private_ip_address: '10.0.1.11' },
          '10.0.2.21': { tags: { Name: 'db-1', role: 'db' }, private_ip_address: '10.0.2.21' },
        } },
        all: { children: ['ungrouped', 'aws_ec2', 'tag_role_web', 'tag_role_db'] },
        aws_ec2: { hosts: ['10.0.1.11', '10.0.2.21'] },
        tag_role_web: { hosts: ['10.0.1.11'] },
        tag_role_db: { hosts: ['10.0.2.21'] },
      }, null, 2),
      'inventory/group_vars/tag_role_web.yml': 'app_port: 8080\n',
      'site.yml': AWS_PLAY.replace('hosts: tag_role_web', 'hosts: aws_ec2'),
    },
  },
  {
    // A play on one group: db01 doesn't matter here. (Every play was once
    // checked against every host.)
    id: 'play-on-one-group', rule: null, fails: false, prints: 'port 80',
    files: { 'inventory.ini': INV, 'group_vars/web.yml': 'app_port: 80\n', 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
${dbg('port {{ app_port }}')}` },
  },
  {
    // localhost isn't in the inventory; Ansible provides it anyway.
    id: 'implicit-localhost', rule: null, fails: false, prints: 'out /tmp',
    files: { 'inventory.ini': INV, 'group_vars/web.yml': 'app_port: 80\n', 'site.yml': `- hosts: localhost
  gather_facts: false
  vars:
    out_dir: /tmp
  tasks:
${dbg('out {{ out_dir }}')}` },
  },
  {
    // notify: "role : handler" reaches the role's handler.
    id: 'role-prefixed-notify', rule: null, fails: false, prints: 'restarting nginx',
    files: {
      'inventory.ini': INV,
      'roles/nginx/tasks/main.yml': '- name: Configure\n  ansible.builtin.debug:\n    msg: configured\n',
      'roles/nginx/handlers/main.yml': '- name: restart nginx\n  ansible.builtin.debug:\n    msg: restarting nginx\n',
      'site.yml': `- hosts: web
  gather_facts: false
  roles:
    - nginx
  tasks:
    - name: Change something
      ansible.builtin.command: "true"
      notify: "nginx : restart nginx"
`,
    },
  },
  {
    // !unsafe is an Ansible tag: the file must still be read, so region is set.
    id: 'unsafe-tag', rule: null, fails: false, prints: 'eu {{ raw }}',
    files: { 'inventory.ini': INV, 'group_vars/all.yml': 'region: eu\nliteral: !unsafe "{{ raw }}"\n', 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
${dbg('{{ region }} {{ literal }}')}` },
  },
  {
    // Defaults split into a defaults/main/ directory.
    id: 'role-defaults-dir', rule: null, fails: false, prints: 'port 8080',
    files: {
      'inventory.ini': INV,
      'roles/app/defaults/main/ports.yml': 'app_port: 8080\n',
      'roles/app/tasks/main.yml': '- name: Show\n  ansible.builtin.debug:\n    msg: "port {{ app_port }}"\n',
      'site.yml': '- hosts: web\n  gather_facts: false\n  roles:\n    - app\n',
    },
  },
  {
    // A gitignored secrets file: listed as missing, and what it might set isn't reported.
    id: 'missing-vars-file', rule: null, fails: true, missing: ['secrets.yml'],
    files: { 'inventory.ini': INV, 'group_vars/all.yml': 'region: eu\n', 'site.yml': `- hosts: web
  gather_facts: false
  vars_files:
    - secrets.yml
  tasks:
${dbg('{{ db_password }} in {{ region }}')}` },
  },
  {
    // Secrets in a vault-encrypted file (no password here, so not run).
    id: 'vault-file', rule: null, noRun: true,
    files: {
      'inventory.ini': INV,
      'group_vars/all/vars.yml': 'db_password: "{{ vault_db_password }}"\n',
      'group_vars/all/vault.yml': '$ANSIBLE_VAULT;1.1;AES256\n6162636465666768\n',
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
${dbg('{{ db_password }} {{ vault_db_password }}')}`,
    },
  },
  {
    // Ansible's vault_ convention, encrypted for real: vault_db_password is
    // taken to be set, and the checks still run for everything else, so the
    // token that's set nowhere is caught.
    id: 'vault-convention', rule: 'never-set', fails: true, vault: ['group_vars/all/vault.yml'],
    files: {
      'inventory.ini': INV,
      'group_vars/all/vars.yml': 'db_password: "{{ vault_db_password }}"\n',
      'group_vars/all/vault.yml': 'vault_db_password: hunter2-test-only\n',
      'site.yml': `- hosts: web
  gather_facts: false
  tasks:
${dbg('{{ db_password | length }} {{ api_token }}')}`,
    },
  },
  {
    // The encrypted file is only for web, but the play also runs on db01.
    id: 'vault-some-hosts', rule: 'undefined-var', fails: true, vault: ['group_vars/web/vault.yml'],
    files: {
      'inventory.ini': INV,
      'group_vars/web/vault.yml': 'vault_db_password: hunter2-test-only\n',
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
${dbg('{{ vault_db_password | length }}')}`,
    },
  },
  {
    // Set up right: nothing to report, and Ansible decrypts and runs it.
    id: 'vault-clean', rule: null, fails: false, prints: 'length 17', vault: ['group_vars/all/vault.yml'],
    files: {
      'inventory.ini': INV,
      'group_vars/all/vars.yml': 'db_password: "{{ vault_db_password }}"\n',
      'group_vars/all/vault.yml': 'vault_db_password: hunter2-test-only\n',
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
${dbg('length {{ db_password | length }}')}`,
    },
  },
  {
    // A Galaxy role listed in requirements.yml but not installed: listed as
    // missing (with where it comes from), not warned about.
    id: 'galaxy-role-listed', rule: null, fails: true, missing: ['roles/geerlingguy.nginx/tasks/main.yml'],
    files: { 'inventory.ini': INV, 'requirements.yml': 'roles:\n  - name: geerlingguy.nginx\n    version: 3.2.0\n', 'site.yml': '- hosts: web\n  gather_facts: false\n  roles:\n    - geerlingguy.nginx\n' },
  },
  {
    // A role the playbook uses that requirements.yml doesn't list.
    id: 'galaxy-role-unlisted', rule: 'role-not-required', fails: true, missing: ['roles/geerlingguy.mysql/tasks/main.yml'],
    files: { 'inventory.ini': INV, 'requirements.yml': 'roles:\n  - name: geerlingguy.nginx\n', 'site.yml': '- hosts: web\n  gather_facts: false\n  roles:\n    - geerlingguy.mysql\n' },
  },
  {
    // A collection used by its full name but not listed with the others.
    id: 'collection-unlisted', rule: 'collection-not-required', fails: true,
    files: { 'inventory.ini': INV, 'requirements.yml': 'collections:\n  - name: community.general\n', 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
    - name: Ping it
      acme.tools.ping:
` },
  },
  {
    // Listed and installed: a community.general filter runs, nothing to report.
    id: 'collection-listed', rule: null, fails: false, prints: '"k": "a"',
    files: { 'inventory.ini': INV, 'collections/requirements.yml': 'collections:\n  - name: community.general\n    version: ">=8.0.0"\n', 'site.yml': `- hosts: web
  gather_facts: false
  tasks:
${dbg("{{ 'a' | community.general.dict_kv('k') }}")}` },
  },
  {
    // One secret encrypted inline: the rest of the file still counts.
    id: 'inline-vault', rule: null, noRun: true,
    files: { 'inventory.ini': INV, 'group_vars/all.yml': 'api_key: !vault |\n  $ANSIBLE_VAULT;1.1;AES256\n  6162636465\nregion: eu\n', 'site.yml': `- hosts: all
  gather_facts: false
  tasks:
${dbg('{{ api_key }} {{ region }}')}` },
  },
  {
    // A tidy project: everything set, guarded, notified and named. Ansible runs it
    // cleanly and the check must report nothing.
    id: 'clean-project', rule: null, fails: false,
    files: {
      'inventory.ini': INV,
      'group_vars/all.yml': 'app_port: 8080\nfeatures: [cache, metrics]\n',
      'group_vars/web.yml': 'workers: 4\n',
      'roles/app/defaults/main.yml': 'app_user: deploy\ndebug_mode: false\n',
      'roles/app/tasks/main.yml': `- name: Check the config
  ansible.builtin.stat:
    path: /etc/hostname
  register: conf
- name: Write the settings
  ansible.builtin.debug:
    msg: "{{ app_user }} on {{ app_port }} with {{ workers | default(1) }} workers"
  notify: Restart app
- name: Report the config
  ansible.builtin.debug:
    msg: "config exists"
  when: conf.stat.exists
- name: Enable features
  ansible.builtin.include_tasks: feature.yml
  loop: "{{ features }}"
  loop_control:
    loop_var: feature
- name: Debug output
  ansible.builtin.debug:
    msg: "debugging {{ inventory_hostname }}"
  when: debug_mode | bool or extra_debug is defined
`,
      'roles/app/tasks/feature.yml': `- name: Enable a feature
  ansible.builtin.debug:
    msg: "{{ feature }}: {{ item }}"
  loop: [on, checked]
`,
      'roles/app/handlers/main.yml': `- name: Restart app
  ansible.builtin.debug:
    msg: restarting
`,
      'site.yml': `- hosts: all
  gather_facts: false
  roles:
    - app
`,
    },
  },
]
