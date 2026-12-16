/**
 * Guides on the everyday mechanics people search for: handlers, loops,
 * error handling and registered results. Behaviour described here was
 * checked by running the examples in ansible-core 2.17.
 */
import { pre, c } from './util.js'

export const EXTRA_GUIDES = [
  {
    slug: 'ansible-cheat-sheet',
    title: 'Ansible cheat sheet: ansible-playbook options and everyday commands',
    description: 'The ansible-playbook options you actually use (--limit, --tags, --check, --diff, -e, -b, --start-at-task, --list-tasks), plus everyday ansible, ansible-inventory, ansible-vault, ansible-doc and ansible-galaxy commands. Checked against ansible-core 2.17.',
    cta: 'Before running a playbook, open it in Ansible101 to see the run order, what a --limit matches and what each when: would skip.',
    example: {
      path: '/playbook',
      yaml: `- hosts: web
  tasks:
    - name: Install nginx
      ansible.builtin.apt:
        name: nginx
      tags: packages

    - name: Write the site config
      ansible.builtin.template:
        src: site.conf.j2
        dest: /etc/nginx/conf.d/site.conf
      tags: config
`,
    },
    body: `
<p>A one-page reference for running Ansible. The options below are from <code>ansible-playbook --help</code> in ansible-core 2.17; the most used come first.</p>

<h2>Running a playbook</h2>
${pre(`
ansible-playbook -i inventory.ini site.yml
ansible-playbook site.yml --limit web01            # only some hosts
ansible-playbook site.yml --tags config            # only some tasks
ansible-playbook site.yml --check --diff           # dry run, show file changes
ansible-playbook site.yml -e version=1.4.2         # set a variable
ansible-playbook site.yml -b -K                    # sudo, ask for its password
`)}

<h2>Choosing what runs</h2>
<table>
<thead><tr><th>Option</th><th>What it does</th></tr></thead>
<tbody>
<tr><td>-i, --inventory</td><td>Inventory file, directory or a comma-separated host list (<code>-i web01,web02,</code>). Can be given more than once.</td></tr>
<tr><td>-l, --limit</td><td>Narrow the play's hosts with a pattern: <code>web:&amp;production</code>, <code>all:!db01</code>. See <a href="/guides/ansible-limit-host-patterns">host patterns</a>.</td></tr>
<tr><td>-t, --tags</td><td>Run only tasks with these tags. See <a href="/guides/ansible-tags">tags</a>.</td></tr>
<tr><td>--skip-tags</td><td>Run everything except these tags.</td></tr>
<tr><td>--start-at-task</td><td>Start at the task with this name. Handy after a failure, but earlier tasks' <code>register</code> and <code>set_fact</code> values won't exist.</td></tr>
<tr><td>--step</td><td>Ask before each task.</td></tr>
</tbody>
</table>

<h2>Looking before you run</h2>
<table>
<thead><tr><th>Option</th><th>What it does</th></tr></thead>
<tbody>
<tr><td>--list-hosts</td><td>Which hosts each play would run on, with your <code>--limit</code> applied. Runs nothing.</td></tr>
<tr><td>--list-tasks</td><td>Every task that would run, with your <code>--tags</code> applied.</td></tr>
<tr><td>--list-tags</td><td>All tags in the playbook.</td></tr>
<tr><td>--syntax-check</td><td>Load the playbook and report YAML and structure errors without running it.</td></tr>
<tr><td>-C, --check</td><td>Dry run: modules report what they would change. See <a href="/guides/ansible-check-mode-diff">check mode</a>.</td></tr>
<tr><td>-D, --diff</td><td>Show the line-by-line change for files and templates. Works with or without <code>--check</code>.</td></tr>
</tbody>
</table>

<h2>Variables</h2>
<table>
<thead><tr><th>Option</th><th>What it does</th></tr></thead>
<tbody>
<tr><td>-e key=value</td><td>Extra variable. Highest precedence, always wins. Values given this way are strings.</td></tr>
<tr><td>-e '{"debug": true}'</td><td>JSON keeps types: numbers, booleans, lists.</td></tr>
<tr><td>-e @vars/prod.yml</td><td>Load extra variables from a file.</td></tr>
</tbody>
</table>
<p>See <a href="/guides/ansible-variable-precedence">variable precedence</a> for how <code>-e</code> beats everything else, and <a href="/filters/bool">bool</a> for turning <code>-e flag=false</code> into a real boolean.</p>

<h2>Connecting and becoming root</h2>
<table>
<thead><tr><th>Option</th><th>What it does</th></tr></thead>
<tbody>
<tr><td>-u, --user</td><td>Log in as this user.</td></tr>
<tr><td>--private-key</td><td>SSH key file to use.</td></tr>
<tr><td>-k, --ask-pass</td><td>Ask for the SSH password. Needs <code>sshpass</code>; see <a href="/errors/sshpass-required">sshpass required</a>.</td></tr>
<tr><td>-c, --connection</td><td>Connection type: <code>ssh</code> (default), <code>local</code>, <code>docker</code> and others.</td></tr>
<tr><td>-T, --timeout</td><td>Connection timeout in seconds.</td></tr>
<tr><td>-b, --become</td><td>Run tasks with sudo (or another become method). Doesn't ask for a password on its own.</td></tr>
<tr><td>-K, --ask-become-pass</td><td>Ask for the sudo password. See <a href="/errors/sudo-password-required">sudo: a password is required</a>.</td></tr>
<tr><td>--become-user</td><td>Become this user instead of root.</td></tr>
</tbody>
</table>

<h2>Vault, output and speed</h2>
<table>
<thead><tr><th>Option</th><th>What it does</th></tr></thead>
<tbody>
<tr><td>-J, --ask-vault-pass</td><td>Ask for the vault password. See <a href="/guides/ansible-vault">Vault</a>.</td></tr>
<tr><td>--vault-password-file</td><td>Read it from a file or script.</td></tr>
<tr><td>--vault-id</td><td>Name a password: <code>--vault-id prod@prompt</code>.</td></tr>
<tr><td>-v … -vvvv</td><td>More output. <code>-v</code> shows task results, <code>-vvv</code> the connection, <code>-vvvv</code> SSH debugging.</td></tr>
<tr><td>-f, --forks</td><td>How many hosts at once (default 5).</td></tr>
<tr><td>--force-handlers</td><td>Run notified handlers even if a later task fails. See <a href="/guides/ansible-handlers">handlers</a>.</td></tr>
<tr><td>--flush-cache</td><td>Clear the fact cache for every host.</td></tr>
</tbody>
</table>

<h2>Ad-hoc commands with ansible</h2>
${pre(`
ansible all -i inventory.ini -m ansible.builtin.ping
ansible web -m ansible.builtin.setup -a 'filter=ansible_distribution*'
ansible web -m ansible.builtin.command -a 'uptime'
ansible web -b -m ansible.builtin.apt -a 'name=nginx state=present'
ansible web -m ansible.builtin.service -a 'name=nginx state=restarted' -b
`)}
<p><code>-m</code> is the module and <code>-a</code> its arguments. Without <code>-m</code>, <code>ansible</code> runs <a href="/modules/command"><code>command</code></a>.</p>

<h2>Inventory</h2>
${pre(`
ansible-inventory -i inventory.ini --graph            # groups and hosts as a tree
ansible-inventory -i inventory.ini --host web01       # one host's variables
ansible-inventory -i inventory.ini --list -y          # everything, as YAML
ansible all -i inventory.ini --list-hosts --limit 'web:&production'
`)}

<h2>Vault</h2>
${pre(`
ansible-vault create secrets.yml
ansible-vault edit secrets.yml
ansible-vault view secrets.yml
ansible-vault encrypt_string 'hunter2' --name db_password
ansible-vault rekey secrets.yml
`)}

<h2>Docs, config and collections</h2>
${pre(`
ansible-doc ansible.builtin.copy           # a module's documentation
ansible-doc -s ansible.builtin.copy        # just a task snippet with every option
ansible-doc -l | grep -i docker            # find modules
ansible-config dump --only-changed         # settings that differ from the defaults
ansible-galaxy collection install -r requirements.yml
ansible-galaxy role init my_role           # a new role's directory layout
`)}

<h2>Where to look things up</h2>
<ul>
<li><a href="/modules/">Modules</a>: copy, template, lineinfile, command, uri and more, each example run twice.</li>
<li><a href="/filters/">Filters and tests</a>: every example run in real Ansible.</li>
<li><a href="/errors/">Common errors</a>: the exact message, a playbook that causes it, and the fix.</li>
</ul>
`,
  },
  {
    slug: 'ansible-magic-variables',
    title: 'Ansible magic variables: inventory_hostname, hostvars, groups and friends',
    description: 'The variables Ansible sets for you: inventory_hostname vs ansible_hostname vs ansible_host, hostvars, groups, group_names, ansible_play_hosts and ansible_play_batch, playbook_dir, role_path and ansible_version, with what each holds.',
    cta: 'Open this playbook in Ansible101 to see which tasks read hostvars and groups, and the values for each host.',
    example: {
      path: '/playbook',
      yaml: `- hosts: web
  tasks:
    - name: Write the upstream list
      ansible.builtin.copy:
        dest: /etc/nginx/conf.d/upstream.conf
        content: |
          upstream app {
          {% for h in groups['app'] %}
            server {{ hostvars[h]['ansible_host'] }}:8080;
          {% endfor %}
          }

    - name: Say which host this is
      ansible.builtin.debug:
        msg: "{{ inventory_hostname }} is in {{ group_names }}"
`,
    },
    body: `
<p>Ansible sets some variables itself. You can read them anywhere, and you shouldn't set them. The ones people mix up most are the three host names.</p>

<h2>Three names for a host</h2>
<table>
<thead><tr><th>Variable</th><th>Holds</th><th>Comes from</th></tr></thead>
<tbody>
<tr><td>inventory_hostname</td><td>The name in your inventory, like <code>web01</code></td><td>The inventory. Always set.</td></tr>
<tr><td>ansible_host</td><td>The address Ansible connects to, like <code>10.0.0.11</code></td><td>The inventory. Falls back to the inventory name if not set.</td></tr>
<tr><td>ansible_hostname</td><td>The hostname the machine reports about itself</td><td>Facts. Only there if facts were gathered.</td></tr>
</tbody>
</table>
<p><code>inventory_hostname</code> is the one to use as a key: in <code>hostvars</code>, in <code>when:</code>, in <code>delegate_to</code>. <code>ansible_hostname</code> can be anything the machine was named and is missing with <code>gather_facts: false</code>. <code>inventory_hostname_short</code> is the inventory name up to the first dot.</p>

<h2>Other hosts: hostvars and groups</h2>
<table>
<thead><tr><th>Variable</th><th>Holds</th></tr></thead>
<tbody>
<tr><td>hostvars</td><td>Every host's variables, by inventory name: <code>hostvars['db01']['ansible_host']</code></td></tr>
<tr><td>groups</td><td>Every group and its hosts: <code>groups['web']</code> is a list of names. <code>groups['all']</code> is every host.</td></tr>
<tr><td>group_names</td><td>The groups the current host is in, like <code>['web', 'production']</code>.</td></tr>
</tbody>
</table>
${pre(`
# Every web server's address, from any host
"{{ groups['web'] | map('extract', hostvars, 'ansible_host') | list }}"

# Run a task only on hosts in a group
when: "'db' in group_names"
`)}
<p>Inventory variables are always in <code>hostvars</code>. Facts and <code>set_fact</code> values for another host are only there once that host has gathered or set them in this run. See <a href="/filters/extract">extract</a> and <a href="/guides/ansible-pass-variables-between-plays">passing variables between plays</a>.</p>

<h2>The current play</h2>
<table>
<thead><tr><th>Variable</th><th>Holds</th></tr></thead>
<tbody>
<tr><td>ansible_play_hosts</td><td>Hosts in this play that haven't failed or become unreachable.</td></tr>
<tr><td>ansible_play_hosts_all</td><td>Every host the play started with.</td></tr>
<tr><td>ansible_play_batch</td><td>Hosts in the current batch. With <code>serial</code>, a subset; see <a href="/guides/ansible-rolling-updates-serial">rolling updates</a>.</td></tr>
<tr><td>ansible_check_mode</td><td>True with <code>--check</code>. See <a href="/guides/ansible-check-mode-diff">check mode</a>.</td></tr>
</tbody>
</table>

<h2>Paths and versions</h2>
<table>
<thead><tr><th>Variable</th><th>Holds</th></tr></thead>
<tbody>
<tr><td>playbook_dir</td><td>The directory of the playbook being run.</td></tr>
<tr><td>inventory_dir, inventory_file</td><td>Where this host's inventory came from.</td></tr>
<tr><td>role_path</td><td>Inside a role: the role's directory.</td></tr>
<tr><td>ansible_version</td><td>The Ansible version: <code>ansible_version.full</code> is like <code>2.17.7</code>.</td></tr>
<tr><td>ansible_facts</td><td>The gathered facts. See <a href="/guides/ansible-facts">facts</a>.</td></tr>
</tbody>
</table>
<p>Setting a variable with one of these names doesn't change what Ansible does, and makes playbooks confusing. Ansible warns about some names: see <a href="/errors/found-variable-using-reserved-name">reserved variable names</a>.</p>
`,
  },

  {
    slug: 'ansible-rolling-updates-serial',
    title: 'Ansible rolling updates: serial, max_fail_percentage, throttle and run_once',
    description: 'How to update a few hosts at a time in Ansible: serial with numbers, percentages and lists, stopping with max_fail_percentage, why run_once runs once per batch, throttle, order, and taking hosts out of a load balancer.',
    cta: 'Open this playbook in Ansible101 to see the tasks each batch runs, in order, including the delegated load balancer steps.',
    example: {
      path: '/playbook',
      yaml: `- hosts: web
  serial: [1, "25%", "100%"]
  max_fail_percentage: 0
  tasks:
    - name: Take the host out of the load balancer
      ansible.builtin.command: /usr/local/bin/lb-disable {{ inventory_hostname }}
      delegate_to: lb01

    - name: Deploy the new release
      ansible.builtin.copy:
        src: app-{{ release }}.tar.gz
        dest: /opt/app/

    - name: Restart the app
      ansible.builtin.service:
        name: app
        state: restarted

    - name: Wait until it answers
      ansible.builtin.uri:
        url: http://{{ ansible_host }}:8080/health
      register: health
      until: health.status == 200
      retries: 20
      delay: 3

    - name: Put it back
      ansible.builtin.command: /usr/local/bin/lb-enable {{ inventory_hostname }}
      delegate_to: lb01
`,
    },
    body: `
<p>By default a play runs each task on every host before moving to the next task. For a deploy, that means every server restarts at once. <code>serial</code> splits the hosts into batches and runs the <strong>whole play</strong> on one batch before starting the next.</p>

<h2>serial</h2>
${pre(`
serial: 2               # two hosts at a time
serial: "25%"           # a quarter of the hosts at a time
serial: [1, 2, "50%"]   # one host, then two, then half of all hosts per batch until done
`)}
<p>A list is the usual choice for production: a single canary host first, then growing batches. The last value repeats until every host is done. With five hosts, <code>[1, 2, "50%"]</code> runs batches of 1, 2 and 2.</p>
<p>Each batch shows as its own <code>PLAY</code> header in the output, and facts are gathered per batch.</p>

<h2>Stopping a bad rollout</h2>
<p>Without more settings, a failed host drops out and the next batches carry on. Two settings stop the rollout instead:</p>
<ul>
<li><strong><code>max_fail_percentage: 0</code></strong> stops the play as soon as any host in a batch fails. A higher number allows that share of a batch to fail. The check is "more than", so 25 allows exactly a quarter.</li>
<li><strong><code>any_errors_fatal: true</code></strong> stops everything on the first failure, in any batch.</li>
</ul>
<p>Put a health check at the end of the play, so a broken release fails on the first batch and the rest are never touched.</p>

<h2>run_once runs once per batch</h2>
<p><code>run_once: true</code> runs a task on the first host of the <em>batch</em>, not of the play. With <code>serial</code>, a database migration marked <code>run_once</code> runs once in every batch. Move one-off steps to their own play before the rolling one:</p>
${pre(`
- hosts: web[0]
  tasks:
    - name: Migrate the database
      ansible.builtin.command: /opt/app/bin/migrate

- hosts: web
  serial: 2
  tasks:
    # ... rolling restart
`)}

<h2>Related settings</h2>
<table>
<thead><tr><th>Setting</th><th>What it does</th></tr></thead>
<tbody>
<tr><td>throttle: 1</td><td>On a task or block: at most this many hosts run it at the same time. The play still moves through all hosts together.</td></tr>
<tr><td>forks</td><td>How many hosts Ansible works on in parallel overall (default 5). <code>serial</code> larger than <code>forks</code> still only runs <code>forks</code> at once.</td></tr>
<tr><td>order</td><td>Host order within the play: <code>inventory</code> (default), <code>sorted</code>, <code>reverse_sorted</code>, <code>reverse_inventory</code>, <code>shuffle</code>.</td></tr>
<tr><td>ansible_play_batch</td><td>The hosts in the current batch, for templates and messages.</td></tr>
</tbody>
</table>

<h2>The load balancer steps</h2>
<p>Taking a host out of the pool and back runs on the load balancer, not the web server, so those tasks use <code>delegate_to</code>. They still run once per web host, with that web host's variables. See <a href="/guides/ansible-delegate-to">delegate_to</a> for what changes and what doesn't.</p>
`,
  },

  {
    slug: 'ansible-template-module-jinja2',
    title: 'Ansible templates: the template module, whitespace, loops and ansible_managed',
    description: 'How to write Jinja2 templates for the Ansible template module: where the .j2 files go, if and for blocks, the trim_blocks and lstrip_blocks whitespace rules that leave stray spaces, ansible_managed, and validating a config before it\'s installed.',
    cta: 'Try the expressions from your templates in Ansible101\'s Jinja2 tester, with your own variables, before running anything.',
    example: {
      path: '/playbook',
      yaml: `- hosts: web
  vars:
    app_port: 8080
    backends: [10.0.0.11, 10.0.0.12]
  tasks:
    - name: Write the nginx site
      ansible.builtin.template:
        src: site.conf.j2
        dest: /etc/nginx/conf.d/site.conf
        mode: '0644'
        validate: nginx -t -c %s
      notify: Reload nginx

  handlers:
    - name: Reload nginx
      ansible.builtin.service:
        name: nginx
        state: reloaded
`,
    },
    body: `
<p>The <code>template</code> module renders a Jinja2 file on the machine running Ansible, with the host's variables, and copies the result to the host. It's how most config files are written.</p>
${pre(`
- name: Write the nginx site
  ansible.builtin.template:
    src: site.conf.j2           # looked up in templates/
    dest: /etc/nginx/conf.d/site.conf
    owner: root
    mode: '0644'
`)}
<p>Ansible looks for <code>src</code> in a <code>templates/</code> directory next to the playbook, or in the role's <code>templates/</code> inside a role. If it isn't found, you get <a href="/errors/could-not-find-or-access">Could not find or access</a> with the list of paths it tried.</p>

<h2>What goes in a template</h2>
${pre(`
# {{ ansible_managed }}
upstream app {
{% for b in backends %}
    server {{ b }}:{{ app_port }};
{% endfor %}
}
server {
    listen 80;
{% if enable_tls | default(false) %}
    listen 443 ssl;
{% endif %}
}
`)}
<ul>
<li><code>{{ }}</code> prints a value. Filters work as in playbooks: <code>{{ name | upper }}</code>.</li>
<li><code>{% %}</code> is a statement: <code>if</code>, <code>for</code>, <code>set</code>. Every block needs its end tag, or you get <a href="/errors/unexpected-end-of-template">Unexpected end of template</a>.</li>
<li><code>{# #}</code> is a comment that doesn't appear in the output.</li>
</ul>

<h2>Whitespace: where stray spaces and blank lines come from</h2>
<p>The template module turns on <code>trim_blocks</code> by default: the newline after a <code>{% %}</code> tag is removed, so a line holding only a tag doesn't leave a blank line. But the spaces <em>before</em> the tag stay. An indented tag leaves its indentation glued to the start of the next line:</p>
${pre(`
# Template                     # Output with the defaults
  {% if true %}
indented-if                    →   indented-if
  {% endif %}
end                            →   end
`)}
<p>Three ways to fix it:</p>
${pre(`
# 1. Strip leading space before tags too, for the whole file
- ansible.builtin.template:
    src: site.conf.j2
    dest: /etc/nginx/conf.d/site.conf
    lstrip_blocks: true

# 2. Or as the first line of the template
#jinja2: lstrip_blocks: True

# 3. Or per tag: a dash removes whitespace on that side
  {%- if true %}
`)}
<p>With <code>trim_blocks: false</code> every tag line also leaves an empty line behind. If a generated file has odd blank lines or indentation, these settings are the first thing to check.</p>

<h2>ansible_managed</h2>
<p><code>{{ ansible_managed }}</code> prints a marker string, <em>Ansible managed</em> by default, so people know not to edit the file by hand. Put it in a comment with the file's own comment syntax. You can change the text with <code>ansible_managed</code> in the <code>[defaults]</code> section of <code>ansible.cfg</code>.</p>

<h2>Check the result before it's installed</h2>
<p><code>validate</code> runs a command against the rendered file before it replaces the real one; <code>%s</code> is the temporary file's path. If the command fails, the old file stays:</p>
${pre(`
validate: nginx -t -c %s
validate: visudo -cf %s
validate: /usr/sbin/sshd -t -f %s
`)}
<p>Run with <code>--check --diff</code> to see the change without writing it. See <a href="/guides/ansible-check-mode-diff">check mode and diff</a>.</p>

<h2>Try expressions first</h2>
<p>A wrong filter in a template only shows up when the task runs. Paste the expression into Ansible101's <a href="/jinja">Jinja2 tester</a> with your variables to see the value after each step. The <a href="/filters/">filters reference</a> has examples run in real Ansible.</p>
`,
  },

  {
    slug: 'ansible-vault',
    title: 'Ansible Vault: encrypting secrets, encrypt_string, vault IDs and passwords',
    description: 'How to use Ansible Vault: encrypt a whole file or a single value with encrypt_string, view and edit encrypted files, pass the password at run time or from a file, use several passwords with vault IDs, and keep variable names searchable.',
    cta: 'Open a playbook in Ansible101 to see where each variable, including encrypted ones, is set.',
    example: {
      path: '/playbook',
      yaml: `- hosts: db
  vars_files:
    - vars/db.yml
    - vars/db_vault.yml
  tasks:
    - name: Create the app database user
      ansible.builtin.debug:
        msg: "user {{ db_user }} with password from vault"
`,
    },
    body: `
<p>Ansible Vault encrypts files or single values with a password, so secrets can live in the same repository as the playbooks. Ansible decrypts them in memory when it needs them, given the password.</p>

<h2>Encrypting</h2>
${pre(`
# A whole file
ansible-vault create group_vars/prod/vault.yml
ansible-vault encrypt group_vars/prod/vault.yml

# One value, to paste into a normal YAML file
ansible-vault encrypt_string 'hunter2' --name 'db_password'
`)}
<p><code>encrypt_string</code> prints a block you paste in place of the value:</p>
${pre(`
db_password: !vault |
          $ANSIBLE_VAULT;1.1;AES256
          6539313437303430336363623536...
`)}

<h2>Reading and changing</h2>
${pre(`
ansible-vault view group_vars/prod/vault.yml
ansible-vault edit group_vars/prod/vault.yml
ansible-vault decrypt group_vars/prod/vault.yml      # back to plain text on disk
ansible-vault rekey group_vars/prod/vault.yml        # change the password
`)}
<p>For a single encrypted value, there's no <code>view</code>; print it with <code>ansible localhost -m debug -a var=db_password -e @file.yml --ask-vault-pass</code>.</p>

<h2>Giving Ansible the password</h2>
${pre(`
ansible-playbook site.yml --ask-vault-pass
ansible-playbook site.yml --vault-password-file ~/.vault_pass
export ANSIBLE_VAULT_PASSWORD_FILE=~/.vault_pass
`)}
<p>A password file must not be committed. It can also be an executable script that prints the password, which is how you read it from a password manager or a CI secret store. Without a password, a run fails at the first task that needs a secret with <a href="/errors/vault-no-secrets">no vault secrets found</a>; with the wrong one, <a href="/errors/vault-decryption-failed">Decryption failed</a>.</p>

<h2>Several passwords: vault IDs</h2>
<p>Use a different password per environment by labelling them:</p>
${pre(`
ansible-vault encrypt_string --vault-id prod@prompt 's3cret' --name db_password
ansible-playbook site.yml --vault-id dev@~/.vault_dev --vault-id prod@prompt
`)}
<p>The label is written into the encrypted data's header, and Ansible tries the matching password first.</p>

<h2>Keep variable names findable</h2>
<p>An encrypted file hides its variable names too, so <code>grep db_password</code> finds nothing. A common layout keeps a plain file that refers to the encrypted one:</p>
${pre(`
# group_vars/prod/vars.yml   (plain)
db_password: "{{ vault_db_password }}"

# group_vars/prod/vault.yml  (encrypted)
vault_db_password: hunter2
`)}
<p>Anyone reading the plain file can see that the value comes from Vault, and where to look.</p>

<h2>Things to watch</h2>
<ul>
<li><strong>Output isn't hidden.</strong> A decrypted value printed by <code>debug</code>, or shown in <code>--diff</code>, is in the log. Use <code>no_log: true</code> on tasks that handle secrets.</li>
<li><strong>Vault protects files at rest,</strong> not the machines Ansible writes the secrets to.</li>
<li><strong>Re-encrypting a file changes all of it</strong>, so diffs of encrypted files aren't useful in code review. The plain/vault split above keeps most changes reviewable.</li>
</ul>
`,
  },
  {
    slug: 'ansible-tags',
    title: 'Ansible tags: --tags, --skip-tags, always, never, and tags on imports and includes',
    description: 'How Ansible tags work: running part of a playbook with --tags and --skip-tags, the special always and never tags, why tags on import_tasks reach every task but tags on include_tasks don\'t, and how to list what will run.',
    cta: 'Open this playbook in Ansible101 to see every task in run order with its tags.',
    example: {
      path: '/playbook',
      yaml: `- hosts: web
  tasks:
    - name: Install packages
      ansible.builtin.apt:
        name: [nginx, git]
      tags: packages

    - name: Write nginx config
      ansible.builtin.template:
        src: nginx.conf.j2
        dest: /etc/nginx/nginx.conf
      tags: [config, nginx]

    - name: Check config syntax
      ansible.builtin.command: nginx -t
      changed_when: false
      tags: always

    - name: Dump all variables
      ansible.builtin.debug:
        var: hostvars[inventory_hostname]
      tags: [never, debug]
`,
    },
    body: `
<p>Tags let you run part of a playbook. Put ${c('tags:')} on tasks, blocks, roles or plays, then choose at run time:</p>
${pre(`
ansible-playbook site.yml --tags config            # only tasks tagged config
ansible-playbook site.yml --tags "config,packages" # either tag
ansible-playbook site.yml --skip-tags packages     # everything except
`)}

<h2>See what will run before running it</h2>
${pre(`
ansible-playbook site.yml --list-tags
ansible-playbook site.yml --tags config --list-tasks
`)}
<p><code>--list-tasks</code> with your <code>--tags</code> shows exactly which tasks are selected, and is the fastest way to debug a tag that doesn't do what you expect.</p>

<h2>The special tags</h2>
<table>
<thead><tr><th>Tag</th><th>Behaviour</th></tr></thead>
<tbody>
<tr><td>always</td><td>Runs whatever <code>--tags</code> you pick. Only <code>--skip-tags always</code> stops it.</td></tr>
<tr><td>never</td><td>Never runs, unless you ask for one of its other tags. <code>tags: [never, debug]</code> runs only with <code>--tags debug</code>.</td></tr>
<tr><td>tagged / untagged</td><td>As <code>--tags</code> values: every task with any tag, or every task with none.</td></tr>
<tr><td>all</td><td>The default: every task except those tagged <code>never</code>.</td></tr>
</tbody>
</table>

<h2>Tags on imports reach every task; tags on includes don't</h2>
<p>This is the part that catches people out. <code>import_tasks</code>, <code>import_role</code> and <code>roles:</code> are expanded when the playbook loads, so a tag on them is copied to every task inside.</p>
<p><code>include_tasks</code> and <code>include_role</code> are worked out while the play runs. A tag on them applies only to the include itself: with <code>--tags</code>, the file gets included, and then the tasks inside are skipped unless they carry the tag too. Use <code>apply</code> to pass the tag down:</p>
${pre(`
# --tags app runs the include AND every task in app.yml
- ansible.builtin.include_tasks:
    file: app.yml
    apply:
      tags: app
  tags: app

# --tags app runs the include, but nothing inside it
- ansible.builtin.include_tasks: app.yml
  tags: app
`)}
<p>The tag is needed in both places: on the include so it is selected, and under <code>apply</code> so its tasks are. See <a href="/guides/ansible-playbook-execution-order">execution order</a> for more on import versus include.</p>

<h2>Things to watch for</h2>
<ul>
<li><strong>Facts are gathered regardless of tags</strong> (the fact-gathering step is tagged <code>always</code>). Skip it with <code>--skip-tags always</code> only if no task needs facts.</li>
<li><strong>Handlers run if a selected task notifies them,</strong> whatever their own tags.</li>
<li><strong>Skipping a task skips its <code>register</code>.</strong> A later task that reads the result will fail with an undefined variable. Tag them together, or tag the setup task <code>always</code>.</li>
<li><strong>Tags on a block or role add to the tags of the tasks inside,</strong> they don't replace them.</li>
</ul>
`,
  },

  {
    slug: 'ansible-check-mode-diff',
    title: 'Ansible --check and --diff: dry runs and what they can\'t tell you',
    description: 'How ansible-playbook --check and --diff work, why command and shell tasks are skipped in check mode, how to force a task to run with check_mode: false, using ansible_check_mode, and the limits of a dry run.',
    cta: 'Open this playbook in Ansible101 to see the run order, which tasks depend on earlier results, and where check mode would leave a gap.',
    example: {
      path: '/playbook',
      yaml: `- hosts: web
  tasks:
    - name: Read the current release
      ansible.builtin.command: cat /opt/app/RELEASE
      register: current
      changed_when: false
      check_mode: false

    - name: Write the config
      ansible.builtin.template:
        src: app.conf.j2
        dest: /etc/app/app.conf
      notify: Restart app

    - name: Run migrations
      ansible.builtin.command: /opt/app/bin/migrate
      when: not ansible_check_mode

  handlers:
    - name: Restart app
      ansible.builtin.service:
        name: app
        state: restarted
`,
    },
    body: `
<p>${c('--check')} runs the playbook without changing anything: each module reports what it would do. ${c('--diff')} shows the changes to files line by line. Together they are the usual way to review a run before doing it.</p>
${pre(`
ansible-playbook site.yml --check --diff
ansible-playbook site.yml --check --diff --limit web01    # one host first
`)}
<p>A file that would change shows as <code>changed</code> with a diff underneath, and is left as it was.</p>

<h2>Why command and shell tasks are skipped</h2>
<p>Ansible can't know what an arbitrary command would do, so <code>command</code> and <code>shell</code> skip themselves in check mode, with the message <em>Command would have run if not in check mode</em>. Their registered result has <code>skipped: true</code> and an empty <code>stdout</code>, which can make later tasks behave differently than in a real run.</p>
<p>For a command that only reads, let it run in check mode too:</p>
${pre(`
- name: Read the current release
  ansible.builtin.command: cat /opt/app/RELEASE
  register: current
  changed_when: false
  check_mode: false      # runs even with --check
`)}
<p>With <code>creates:</code> or <code>removes:</code>, a command can tell in check mode whether it would run, and reports that instead of skipping.</p>

<h2>Doing something different in check mode</h2>
<p><code>ansible_check_mode</code> is true during <code>--check</code>. Use it to skip steps that make no sense in a dry run, or that would fail without an earlier step having really happened:</p>
${pre(`
- name: Run migrations
  ansible.builtin.command: /opt/app/bin/migrate
  when: not ansible_check_mode
`)}
<p>The opposite setting, <code>check_mode: true</code> on a task, makes it always run in check mode, even in a real run.</p>

<h2>What a dry run can't tell you</h2>
<ul>
<li><strong>Tasks that depend on earlier changes.</strong> If a task installs a package and the next one configures it, the second may fail in check mode because the package isn't really there.</li>
<li><strong>Anything from skipped commands.</strong> Registered values are empty, so conditions based on them may pick the other branch.</li>
<li><strong>Modules without check mode support</strong> skip or ignore it; the module documentation lists support for each one.</li>
<li><strong>Handlers</strong> are reported as they would run, but nothing restarts, so a broken config isn't caught by a restart failing.</li>
</ul>
<p>Ansible101 works from the other direction: it reads the playbook without touching any host and shows the run order, which tasks a <code>when:</code> would skip, and where each variable comes from.</p>

<h2>Diff without check</h2>
<p><code>--diff</code> also works on a real run, showing what changed. Turn it off for a task that handles secrets with <code>diff: false</code>, so passwords in templates don't end up in the log.</p>
`,
  },

  {
    slug: 'ansible-facts',
    title: 'Ansible facts: gather_facts, ansible_facts and how to use them',
    description: 'What Ansible facts are, how to see them with the setup module, ansible_facts[\'x\'] versus ansible_x, speeding up with gather_subset and fact caching, using another host\'s facts, and custom facts in facts.d.',
    cta: 'Open this playbook in Ansible101: the Variables view shows facts with the mock values the app uses, and which tasks read them.',
    example: {
      path: '/playbook',
      yaml: `- hosts: all
  gather_facts: true
  tasks:
    - name: Install on Debian family
      ansible.builtin.apt:
        name: nginx
      when: ansible_facts['os_family'] == 'Debian'

    - name: Install on Red Hat family
      ansible.builtin.dnf:
        name: nginx
      when: ansible_facts['os_family'] == 'RedHat'

    - name: Size the worker count
      ansible.builtin.debug:
        msg: "workers: {{ ansible_facts['processor_vcpus'] }}"
`,
    },
    body: `
<p>Facts are what Ansible finds out about each host before the first task: the OS and version, IP addresses, CPU count, memory, disks and more. The <code>setup</code> module collects them, and <code>gather_facts: true</code> (the default) runs it at the start of each play.</p>

<h2>See what facts a host has</h2>
${pre(`
ansible web01 -m ansible.builtin.setup
ansible web01 -m ansible.builtin.setup -a 'filter=ansible_distribution*'
`)}
<p>Or in a play: <code>- ansible.builtin.debug: var=ansible_facts</code>. The commonly used ones:</p>
<table>
<thead><tr><th>Fact</th><th>Example</th></tr></thead>
<tbody>
<tr><td>os_family</td><td>Debian, RedHat, Suse, Darwin</td></tr>
<tr><td>distribution, distribution_version, distribution_major_version</td><td>Ubuntu, 22.04, 22</td></tr>
<tr><td>hostname, fqdn</td><td>web01, web01.example.com</td></tr>
<tr><td>default_ipv4.address</td><td>The address on the default route</td></tr>
<tr><td>processor_vcpus, memtotal_mb</td><td>4, 7821</td></tr>
<tr><td>mounts</td><td>A list with mount, size_total, size_available for each filesystem</td></tr>
<tr><td>env</td><td>The remote user's environment variables</td></tr>
</tbody>
</table>

<h2>ansible_facts['x'] or ansible_x?</h2>
<p>Both work by default. <code>ansible_facts['distribution']</code> is the same value as <code>ansible_distribution</code>; the second form exists because of the <code>inject_facts_as_vars</code> setting, which is on by default. Prefer <code>ansible_facts</code>: it can't be confused with a variable of the same name, and it keeps working if that setting is turned off.</p>

<h2>When facts aren't there</h2>
<ul>
<li><strong><code>gather_facts: false</code></strong> means no facts for that play, unless an earlier play already gathered them for the same host: facts stay with the host for the rest of the run.</li>
<li><strong>A fact that doesn't apply</strong> to the host, like <code>default_ipv4</code> on a machine without a default route, is simply missing. Guard with <code>| default(...)</code>; see <a href="/errors/dict-object-has-no-attribute">'dict object' has no attribute</a>.</li>
<li><strong>Another host's facts</strong> are only there if that host was in a play that gathered them. Read them through <code>hostvars['db01']['ansible_facts']</code>.</li>
</ul>

<h2>Making it faster</h2>
<p>Gathering can take seconds per host. Three ways to cut it:</p>
${pre(`
# Only the basic set: no hardware, mounts or network details
- hosts: all
  gather_subset: [min]

# Or turn it off and gather only where needed
- hosts: all
  gather_facts: false
  tasks:
    - ansible.builtin.setup:
        gather_subset: [network]
`)}
<p>Fact caching keeps facts between runs, so later runs can skip gathering:</p>
${pre(`
# ansible.cfg
[defaults]
gathering = smart
fact_caching = jsonfile
fact_caching_connection = ~/.ansible/facts
fact_caching_timeout = 86400
`)}

<h2>Your own facts</h2>
<p>Files on a host in <code>/etc/ansible/facts.d/</code> ending in <code>.fact</code> appear under <code>ansible_local</code>. A file can be JSON or INI, or an executable that prints JSON. <code>/etc/ansible/facts.d/app.fact</code> becomes <code>ansible_local.app</code>.</p>
<p>For a value worked out during a run, <code>set_fact</code> is simpler. With <code>cacheable: true</code> it is stored in the fact cache too.</p>
`,
  },

  {
    slug: 'ansible-handlers',
    title: 'Ansible handlers: notify, flush_handlers, and why a handler didn\'t run',
    description: 'When Ansible handlers run, in what order, and the usual reasons one doesn\'t: the task didn\'t change, a later task failed, the name doesn\'t match, or the play ended first. With flush_handlers, listen and --force-handlers.',
    cta: 'Open this playbook in Ansible101 to see each task in run order with the handlers it notifies.',
    example: {
      path: '/playbook',
      yaml: `- hosts: web
  tasks:
    - name: Write nginx config
      ansible.builtin.template:
        src: nginx.conf.j2
        dest: /etc/nginx/nginx.conf
      notify: Reload nginx

    - name: Write site config
      ansible.builtin.template:
        src: site.conf.j2
        dest: /etc/nginx/conf.d/site.conf
      notify: Reload nginx

    - name: Apply config changes now
      ansible.builtin.meta: flush_handlers

    - name: Check the site answers
      ansible.builtin.uri:
        url: http://localhost/

  handlers:
    - name: Reload nginx
      ansible.builtin.service:
        name: nginx
        state: reloaded
`,
    },
    body: `
<p>A handler is a task that only runs when another task tells it to, with ${c('notify')}, <strong>and</strong> that task reported a change. However many tasks notify it, it runs once, at the end of the section of the play.</p>

<h2>The rules</h2>
<ul>
<li><strong>Only on change.</strong> A task that comes back <code>ok</code> doesn't notify anything. A <code>command</code> with <code>changed_when: false</code> never does.</li>
<li><strong>Once per host,</strong> however many tasks notify it.</li>
<li><strong>At the end of a section,</strong> not straight away. Handlers run after <code>pre_tasks</code>, after the roles and <code>tasks</code>, and after <code>post_tasks</code>.</li>
<li><strong>In the order they are written</strong> under <code>handlers:</code>, not the order they were notified.</li>
<li><strong>Per host.</strong> A handler runs on the hosts whose task changed, not on every host in the play.</li>
</ul>

<h2>Why a handler didn't run</h2>
<h3>The task didn't change anything</h3>
<p>Run with <code>-v</code> and look at the task's status. If it's <code>ok</code>, the file or package was already as asked, and the handler correctly had nothing to do. If you change a template and re-run after a failure, the second run sees no change, so the handler is never notified: see the next point.</p>

<h3>A later task failed on that host</h3>
<p>When a task fails, that host stops, and the handlers it was waiting for are dropped. The config was written but the service never restarted. Two fixes:</p>
${pre(`
# Run pending handlers even after a failure, for one run
ansible-playbook site.yml --force-handlers

# Or always, for this play
- hosts: web
  force_handlers: true
`)}
<p>Or flush them right after the tasks that matter, before anything risky runs (below).</p>

<h3>The name doesn't match</h3>
<p><code>notify</code> must match the handler's <code>name</code> exactly, including case. <code>notify: restart nginx</code> doesn't find <code>Restart nginx</code>, and the play stops with <a href="/errors/handler-not-found">The requested handler was not found</a>. Use <code>listen</code> to give a handler a stable topic name that several handlers can share:</p>
${pre(`
handlers:
  - name: Restart nginx
    ansible.builtin.service: { name: nginx, state: restarted }
    listen: web config changed

  - name: Clear the page cache
    ansible.builtin.file: { path: /var/cache/app, state: absent }
    listen: web config changed

tasks:
  - ansible.builtin.template: { src: site.conf.j2, dest: /etc/nginx/conf.d/site.conf }
    notify: web config changed
`)}

<h3>The play ended before the end of its section</h3>
<p>Handlers wait for the end of <code>pre_tasks</code>, <code>tasks</code> or <code>post_tasks</code>. A <code>meta: end_play</code> before that point means they never get their turn. Flush first if they must run.</p>

<h2>Running handlers now: flush_handlers</h2>
<p>${c('meta: flush_handlers')} runs every handler notified so far, at that point in the play. Use it when a later task needs the restart to have happened, such as a health check:</p>
${pre(`
- name: Write config
  ansible.builtin.template:
    src: app.conf.j2
    dest: /etc/app/app.conf
  notify: Restart app

- ansible.builtin.meta: flush_handlers

- name: Wait for the app to answer
  ansible.builtin.uri:
    url: http://localhost:8080/health
  register: health
  until: health.status == 200
  retries: 10
  delay: 3
`)}
<p>A handler notified again after a flush runs again at the next flush or at the end of the section.</p>

<h2>Handler or when: result is changed?</h2>
<p>A handler collects notifications from many tasks and runs once. For a follow-up that belongs to exactly one task and must happen straight after it, register the result and use <a href="/tests/changed"><code>when: result is changed</code></a> on the next task instead.</p>
`,
  },

  {
    slug: 'ansible-loops',
    title: 'Ansible loops: loop, with_items, dictionaries, nested loops and loop_control',
    description: 'How to loop in Ansible: loop vs with_items, looping over a dictionary with dict2items, nested loops with product and subelements, loop_control (label, index_var, loop_var, extended), register in a loop, and until retries.',
    cta: 'Open this playbook in Ansible101 to see each looped task and the variables its items come from.',
    example: {
      path: '/playbook',
      yaml: `- hosts: all
  gather_facts: false
  vars:
    packages: [nginx, redis]
    ports:
      http: 80
      https: 443
    users:
      - name: alice
        groups: [admin, web]
      - name: bob
        groups: [web]
  tasks:
    - name: Install packages
      ansible.builtin.debug:
        msg: "install {{ item }}"
      loop: "{{ packages }}"

    - name: Open ports
      ansible.builtin.debug:
        msg: "{{ item.key }} on {{ item.value }}"
      loop: "{{ ports | dict2items }}"

    - name: Add users to groups
      ansible.builtin.debug:
        msg: "{{ item.0.name }} -> {{ item.1 }}"
      loop: "{{ users | subelements('groups') }}"
      loop_control:
        label: "{{ item.0.name }} {{ item.1 }}"
`,
    },
    body: `
<p>${c('loop:')} runs a task once per item in a list, with the current item in ${c('item')}. It takes a list and nothing else, so most looping questions come down to turning your data into the right list first.</p>
${pre(`
- name: Install packages
  ansible.builtin.apt:
    name: "{{ item }}"
  loop:
    - nginx
    - redis
`)}
<p>Many modules take a list directly, which is faster than a loop because it's one call: <code>apt: name: [nginx, redis]</code>. Loop when the module can't.</p>

<h2>loop or with_items?</h2>
<p><code>loop</code> is the current form. The <code>with_*</code> keywords still work, but they each do a little extra, which is where surprises come from. The one people hit most: <code>with_items</code> flattens one level of nesting and <code>loop</code> doesn't.</p>
${pre(`
with_items: [[1, 2], [3]]   # items: 1, 2, 3
loop: [[1, 2], [3]]         # items: [1, 2], [3]
loop: "{{ [[1, 2], [3]] | flatten(levels=1) }}"   # same as with_items
`)}
<table>
<thead><tr><th>Old</th><th>With loop</th></tr></thead>
<tbody>
<tr><td>with_items</td><td>${c('loop: "{{ x | flatten(levels=1) }}"')}, or just ${c('loop: "{{ x }}"')} for a flat list</td></tr>
<tr><td>with_dict</td><td>${c('loop: "{{ d | dict2items }}"')}</td></tr>
<tr><td>with_nested</td><td>${c('loop: "{{ a | product(b) | list }}"')}</td></tr>
<tr><td>with_subelements</td><td>${c("loop: \"{{ users | subelements('groups') }}\"")}</td></tr>
<tr><td>with_sequence</td><td>${c('loop: "{{ range(1, 6) | list }}"')}</td></tr>
<tr><td>with_fileglob</td><td>${c("loop: \"{{ query('fileglob', 'files/*.conf') }}\"")}</td></tr>
</tbody>
</table>

<h2>Looping over a dictionary</h2>
<p>A dictionary isn't a list, so <code>loop: "{{ ports }}"</code> fails with <a href="/errors/loop-requires-a-list">Invalid data passed to 'loop', it requires a list</a>. Turn it into a list of key and value pairs with <a href="/filters/dict2items">dict2items</a>:</p>
${pre(`
vars:
  ports:
    http: 80
    https: 443
tasks:
  - ansible.builtin.debug:
      msg: "{{ item.key }} listens on {{ item.value }}"
    loop: "{{ ports | dict2items }}"
`)}

<h2>Nested loops</h2>
<p>Every combination of two lists: <a href="/filters/product">product</a>. Each item's own sub-list, such as each user's groups: <a href="/filters/subelements">subelements</a>.</p>
${pre(`
# Every user on every host
loop: "{{ users | product(groups['web']) | list }}"
# item.0 is the user, item.1 the host

# Each user with each of their own groups
loop: "{{ users | subelements('groups') }}"
# item.0 is the user, item.1 one of their groups
`)}
<p>For anything deeper, put the inner loop in its own file and loop over <code>include_tasks</code>, giving the outer loop its own variable name so the two don't clash:</p>
${pre(`
- ansible.builtin.include_tasks: user.yml
  loop: "{{ users }}"
  loop_control:
    loop_var: user      # user.yml can loop with item as usual
`)}

<h2>loop_control</h2>
<table>
<thead><tr><th>Option</th><th>What it does</th></tr></thead>
<tbody>
<tr><td>label</td><td>What to print for each item instead of the whole item. Keeps the output readable, and keeps secrets out of it.</td></tr>
<tr><td>loop_var</td><td>Use another name than <code>item</code>.</td></tr>
<tr><td>index_var</td><td>A variable holding the position, starting at 0.</td></tr>
<tr><td>extended</td><td>Adds <code>ansible_loop</code> with <code>index</code> (from 1), <code>first</code>, <code>last</code>, <code>length</code>, <code>previtem</code> and <code>nextitem</code>.</td></tr>
<tr><td>pause</td><td>Seconds to wait between items.</td></tr>
</tbody>
</table>
${pre(`
- ansible.builtin.debug:
    msg: "{{ ansible_loop.index }} of {{ ansible_loop.length }}: {{ item.name }}"
  loop: "{{ users }}"
  loop_control:
    extended: true
    label: "{{ item.name }}"
`)}

<h2>register inside a loop</h2>
<p>A looped task registers one result for the whole loop. The per-item results are in a list under <code>results</code>, each with the <code>item</code> it ran for. Reading <code>out.stdout</code> directly gives <a href="/errors/dict-object-has-no-attribute">'dict object' has no attribute 'stdout'</a>.</p>
${pre(`
- ansible.builtin.command: "systemctl is-active {{ item }}"
  loop: [nginx, redis]
  register: out
  changed_when: false
  failed_when: false

- ansible.builtin.debug:
    msg: "{{ out.results | map(attribute='stdout') | list }}"

- ansible.builtin.debug:
    msg: "{{ item.item }} is {{ item.stdout }}"
  loop: "{{ out.results }}"
  loop_control:
    label: "{{ item.item }}"
`)}

<h2>Retrying until something works</h2>
<p><code>until</code> is a different kind of loop: it repeats one task until a condition is true, or gives up after <code>retries</code> tries with <code>delay</code> seconds between them.</p>
${pre(`
- name: Wait for the app
  ansible.builtin.uri:
    url: http://localhost:8080/health
  register: health
  until: health.status == 200
  retries: 20
  delay: 3
`)}
<p>The registered result has an <code>attempts</code> count. If the condition never comes true, the task fails with the last result.</p>
`,
  },

  {
    slug: 'ansible-error-handling',
    title: 'Ansible error handling: block, rescue, always, ignore_errors and failed_when',
    description: 'How to handle failures in Ansible: block with rescue and always, ignore_errors, failed_when and changed_when for commands, any_errors_fatal and max_fail_percentage, with what each does to the rest of the play.',
    cta: 'Open this playbook in Ansible101 to see the block, its rescue and always tasks in run order.',
    example: {
      path: '/playbook',
      yaml: `- hosts: web
  tasks:
    - name: Deploy the new release
      block:
        - name: Switch the symlink
          ansible.builtin.file:
            src: /opt/app/releases/{{ release }}
            dest: /opt/app/current
            state: link

        - name: Restart the app
          ansible.builtin.service:
            name: app
            state: restarted
      rescue:
        - name: Switch back
          ansible.builtin.file:
            src: /opt/app/releases/{{ previous_release }}
            dest: /opt/app/current
            state: link
      always:
        - name: Tell the team
          ansible.builtin.debug:
            msg: "Deploy of {{ release }} finished on {{ inventory_hostname }}"
`,
    },
    body: `
<p>By default a failed task stops that host: no more tasks run on it, the other hosts carry on, and the recap counts it under <code>failed</code>. Everything below changes either what counts as a failure, or what happens after one.</p>

<h2>Deciding what counts as a failure</h2>
<h3>failed_when</h3>
<p>Replaces the module's own idea of failure with a condition. Most useful on <code>command</code> and <code>shell</code>, which only look at the return code:</p>
${pre(`
- name: Run the migration
  ansible.builtin.command: /opt/app/bin/migrate
  register: migrate
  failed_when: migrate.rc != 0 or 'ERROR' in migrate.stdout
`)}
<p>Several conditions in a list must all be true for the task to fail. <code>failed_when: false</code> means it never fails.</p>

<h3>changed_when</h3>
<p><code>command</code> and <code>shell</code> always report <code>changed</code>, which makes handlers fire every run. Say when they really changed something:</p>
${pre(`
- ansible.builtin.command: systemctl is-active nginx
  register: state
  changed_when: false          # a read-only check

- ansible.builtin.command: /opt/app/bin/migrate
  register: migrate
  changed_when: "'No migrations to apply' not in migrate.stdout"
`)}

<h2>Carrying on after a failure</h2>
<h3>ignore_errors</h3>
<p>The task still fails, and shows as failed with <code>...ignoring</code> after it, but the host carries on. The recap counts it under <code>ignored</code>. Register the result and check it later with <a href="/tests/failed"><code>is failed</code></a>:</p>
${pre(`
- name: Try the fast path
  ansible.builtin.command: /opt/app/bin/quick-sync
  register: quick
  ignore_errors: true

- name: Fall back
  ansible.builtin.command: /opt/app/bin/full-sync
  when: quick is failed
`)}
<p><code>ignore_errors</code> covers anything that fails the task, including an undefined variable in its options. It doesn't cover a host that can't be reached (use <code>ignore_unreachable: true</code>) or a syntax error, which stops the playbook before any task runs.</p>

<h3>block, rescue and always</h3>
<p>For more than one task, group them. If any task in the <code>block</code> fails, the rest of the block is skipped and the <code>rescue</code> tasks run. <code>always</code> runs whatever happened.</p>
${pre(`
- name: Deploy
  block:
    - ansible.builtin.command: /opt/app/bin/deploy {{ release }}
    - ansible.builtin.command: /opt/app/bin/smoke-test
  rescue:
    - ansible.builtin.debug:
        msg: "{{ ansible_failed_task.name }} failed: {{ ansible_failed_result.msg }}"
    - ansible.builtin.command: /opt/app/bin/rollback
  always:
    - ansible.builtin.file:
        path: /tmp/deploy.lock
        state: absent
`)}
<ul>
<li>If the rescue tasks succeed, the host counts as <strong>rescued</strong>, not failed, and the play carries on with the next task.</li>
<li>In <code>rescue</code>, <code>ansible_failed_task</code> is the task that failed and <code>ansible_failed_result</code> is its result.</li>
<li>To still fail the host after cleaning up, end the rescue with <code>ansible.builtin.fail</code>.</li>
<li><code>when</code>, <code>become</code>, <code>tags</code> and other keywords on a block apply to every task inside it.</li>
</ul>

<h2>Stopping everything</h2>
<table>
<thead><tr><th>Setting</th><th>Effect</th></tr></thead>
<tbody>
<tr><td>${c('any_errors_fatal: true')}</td><td>One host failing stops the play on all hosts. For changes that must be all or nothing.</td></tr>
<tr><td>${c('max_fail_percentage: 20')}</td><td>Stop when more than this share of hosts in a batch has failed. Used with <code>serial</code> for rolling updates.</td></tr>
<tr><td>${c('ansible.builtin.fail')}</td><td>Fail on purpose, with a message, usually with <code>when:</code>.</td></tr>
<tr><td>${c('ansible.builtin.assert')}</td><td>Fail unless conditions hold, with a readable message. See <a href="/errors/assertion-failed">Assertion failed</a>.</td></tr>
</tbody>
</table>

<h2>Which one to use</h2>
<ul>
<li>A command whose return code doesn't mean what Ansible thinks: <strong>failed_when</strong> and <strong>changed_when</strong>.</li>
<li>One task that may fail, with a fallback: <strong>ignore_errors</strong> plus <code>when: result is failed</code>.</li>
<li>Several steps that need undoing or cleaning up: <strong>block</strong>, <strong>rescue</strong>, <strong>always</strong>.</li>
<li>Bad input that should stop the run before anything changes: <strong>assert</strong> at the top of the play.</li>
</ul>
`,
  },

  {
    slug: 'ansible-register-variables',
    title: 'Ansible register: what a registered result contains and how to use it',
    description: 'What register saves in Ansible: stdout, stdout_lines, rc, changed and failed for commands, results for loops, json for uri, and what\'s missing when the task was skipped. How to print it and use it in when and set_fact.',
    cta: 'Open this playbook in Ansible101 to see where each registered variable is set and which tasks read it.',
    example: {
      path: '/playbook',
      yaml: `- hosts: all
  tasks:
    - name: Get the app version
      ansible.builtin.command: /opt/app/bin/app --version
      register: version_out
      changed_when: false

    - name: Show the whole result
      ansible.builtin.debug:
        var: version_out

    - name: Upgrade old versions
      ansible.builtin.debug:
        msg: "upgrading from {{ version_out.stdout }}"
      when: version_out.stdout is version('2.0', '<')
`,
    },
    body: `
<p>${c('register: name')} saves the task's result in a variable on that host. The result is a dictionary, and what's in it depends on the module. The quickest way to find out is to print it once:</p>
${pre(`
- ansible.builtin.command: uptime
  register: up
  changed_when: false

- ansible.builtin.debug:
    var: up
`)}

<h2>What's in a result</h2>
<p>Every result has <code>changed</code> and usually <code>failed</code>. On top of that, the common shapes:</p>
<table>
<thead><tr><th>Module</th><th>Useful keys</th></tr></thead>
<tbody>
<tr><td>command, shell</td><td><code>stdout</code>, <code>stdout_lines</code>, <code>stderr</code>, <code>stderr_lines</code>, <code>rc</code>, <code>cmd</code>, <code>start</code>, <code>end</code>, <code>delta</code></td></tr>
<tr><td>uri</td><td><code>status</code>, <code>json</code> (when the response is JSON), <code>content</code> (with <code>return_content: true</code>), response headers</td></tr>
<tr><td>stat</td><td><code>stat.exists</code>, <code>stat.isdir</code>, <code>stat.mode</code>, <code>stat.checksum</code> and more</td></tr>
<tr><td>slurp</td><td><code>content</code>, base64-encoded: use <a href="/filters/b64decode">b64decode</a></td></tr>
<tr><td>find</td><td><code>files</code> (a list, each with <code>path</code>), <code>matched</code></td></tr>
<tr><td>any task with a loop</td><td><code>results</code>: one result per item, each with its <code>item</code></td></tr>
<tr><td>a skipped task</td><td>only <code>changed</code>, <code>skipped</code> and <code>skip_reason</code></td></tr>
</tbody>
</table>

<h2>Using it</h2>
${pre(`
# In a condition
when: up.rc == 0
when: "'active' in svc.stdout"
when: conf.stat.exists

# One line at a time
loop: "{{ ls_out.stdout_lines }}"

# Parse JSON output
- ansible.builtin.set_fact:
    app_version: "{{ (info.stdout | from_json).version }}"

# From a loop: every item's output
"{{ out.results | map(attribute='stdout') | list }}"
`)}
<p>See <a href="/filters/from_json">from_json</a>, <a href="/filters/map">map</a> and <a href="/tests/search">search</a> for the usual next steps.</p>

<h2>The things that catch people out</h2>
<h3>A skipped task still registers</h3>
<p>If <code>when:</code> skipped the task, the variable exists but has no <code>stdout</code> or <code>rc</code>. Reading them fails with <a href="/errors/dict-object-has-no-attribute">'dict object' has no attribute 'stdout'</a>. Test <a href="/tests/skipped"><code>is skipped</code></a> first, or give the later task the same <code>when:</code>.</p>

<h3>A loop changes the shape</h3>
<p>With a loop, the per-item data is under <code>results</code>, so <code>out.stdout</code> doesn't exist. See <a href="/errors/list-object-has-no-attribute">'list object' has no attribute</a> for the related mistake.</p>

<h3>A failed task stops before you can read it</h3>
<p>If the task fails, the host stops and nothing reads the result. Add <code>ignore_errors: true</code> or <code>failed_when:</code> to keep going, then check <a href="/tests/failed"><code>is failed</code></a>. See <a href="/guides/ansible-error-handling">error handling</a>.</p>

<h3>stdout is text</h3>
<p>Even when it looks like a number. Compare with <code>| int</code>, or with the <code>version</code> test for versions: <code>'10' &lt; '9'</code> is true as text.</p>

<h2>How long it lasts</h2>
<p>A registered variable belongs to the host, for the rest of the run, including later plays that run on the same host. Other hosts read it with <code>hostvars['web01'].up</code>. See <a href="/guides/ansible-pass-variables-between-plays">passing variables between plays</a>.</p>
`,
  },
]
