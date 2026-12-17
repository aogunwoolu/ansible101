/**
 * Small projects for the warnings, run in real ansible-core by
 * scripts/verify-warnings.mjs. For each:
 *   rule     the warning the check must report (null: it must report none)
 *   fails    Ansible must stop with an error (true) or must not (false)
 *   warns    text Ansible itself must print as a warning
 *   prints   text that must appear in Ansible's output (to confirm a value)
 *   missing  files the check must list as missing (they're listed, not underlined)
 */
const INV = '[web]\nweb01 ansible_connection=local\n[db]\ndb01 ansible_connection=local\n'
const dbg = (msg, extra = '') => `    - name: Show
      ansible.builtin.debug:
        msg: "${msg}"
${extra}`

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
