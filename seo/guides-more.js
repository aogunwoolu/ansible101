/**
 * Guides picked from the most-viewed help threads on forum.ansible.com
 * (December 2026): passing variables between plays, the 2.19 upgrade,
 * delegate_to, and default(omit).
 */
import { pre, c } from './util.js'
import { shot, variableScope, delegation, omitFlow, trustFlow } from './diagrams.js'

export const MORE_GUIDES = [
  {
    slug: 'ansible-pass-variables-between-plays',
    title: 'Passing variables between plays, tasks, blocks and roles in Ansible',
    description: 'How to use a value from one play in the next, get a variable out of a block, pass results between tasks, and why a role can\'t change a variable it was given. With the scope rules behind each.',
    cta: 'Open this two-play playbook in Ansible101 to see where each variable is set and which tasks use it.',
    example: {
      path: '/playbook',
      yaml: `- name: Get a token
  hosts: localhost
  gather_facts: false
  vars:
    api_url: https://api.example.com
  tasks:
    - name: Ask the API for a token
      ansible.builtin.uri:
        url: "{{ api_url }}/token"
        method: POST
      register: token_result

    - name: Keep just the token
      ansible.builtin.set_fact:
        api_token: "{{ token_result.json.token }}"

- name: Use it on the web servers
  hosts: web
  tasks:
    - name: Write the token
      ansible.builtin.copy:
        content: "{{ hostvars['localhost'].api_token }}"
        dest: /etc/app/token
        mode: "0600"
`,
    },
    body: `
<p>Most "my variable disappeared" problems come from one rule: <strong>variables in Ansible belong either to a scope (a play, block, task or role) or to a host</strong>. Scoped variables end when their scope ends. Host variables last for the whole run.</p>

<h2>Where each kind of variable lives</h2>
<table>
  <thead><tr><th>Set with</th><th>Lasts</th></tr></thead>
  <tbody>
    <tr><td>${c('vars:')} on a play</td><td>That play only</td></tr>
    <tr><td>${c('vars_files:')}, ${c('vars_prompt:')}</td><td>That play only</td></tr>
    <tr><td>${c('vars:')} on a block</td><td>Tasks inside that block</td></tr>
    <tr><td>${c('vars:')} on a task</td><td>That task</td></tr>
    <tr><td>${c('set_fact')}</td><td>That host, for the rest of the run, across plays</td></tr>
    <tr><td>${c('register')}</td><td>That host, for the rest of the run, across plays</td></tr>
    <tr><td>Inventory ${c('group_vars')} and ${c('host_vars')}</td><td>That host, every play</td></tr>
    <tr><td>${c('-e')} extra vars</td><td>Everything, and nothing can override them</td></tr>
  </tbody>
</table>
${variableScope()}

<h2>Using a value from one play in the next</h2>
<p>Play vars don't carry over. Store the value on a host with <code>set_fact</code> or <code>register</code>, then read it in the later play.</p>
<p>If the later play runs on the <strong>same hosts</strong>, just use the name:</p>
${pre(`
- hosts: web
  tasks:
    - ansible.builtin.set_fact:
        release: "2026.12.1"

- hosts: web
  tasks:
    - ansible.builtin.debug:
        msg: "Deploying {{ release }}"   # same host, still set
`)}
<p>If it runs on <strong>different hosts</strong>, read it through <code>hostvars</code>, naming the host that holds it:</p>
${pre(`
- hosts: localhost
  gather_facts: false
  tasks:
    - ansible.builtin.set_fact:
        api_token: "{{ lookup('ansible.builtin.env', 'API_TOKEN') }}"

- hosts: web
  tasks:
    - ansible.builtin.copy:
        content: "{{ hostvars['localhost'].api_token }}"
        dest: /etc/app/token
        mode: "0600"
`)}
<p>Running the first play on <code>localhost</code> gives every later play one fixed place to read from. Reading <code>hostvars['web01'].x</code> only works if <code>web01</code> actually ran the task that set it.</p>

<h2>Passing results between tasks</h2>
<p><code>register</code> saves a task's whole result on the host. Later tasks read fields from it:</p>
${pre(`
- name: Check the service
  ansible.builtin.command: systemctl is-active app
  register: app_state
  changed_when: false
  failed_when: false

- name: Restart if it is down
  ansible.builtin.service:
    name: app
    state: restarted
  when: app_state.stdout != "active"
`)}
<p>To pass several values, use one <code>set_fact</code> with several keys, or build a dictionary:</p>
${pre(`
- ansible.builtin.set_fact:
    db_host: "{{ db_result.json.host }}"
    db_port: "{{ db_result.json.port }}"
    db: "{{ {'host': db_result.json.host, 'port': db_result.json.port} }}"
`)}

<h2>Getting a variable out of a block</h2>
<p><code>vars:</code> on a block are only visible inside the block. But <code>set_fact</code> and <code>register</code> inside a block are not block-scoped. They set a host variable, so the value is still there after the block ends:</p>
${pre(`
- block:
    - ansible.builtin.command: cat /etc/app/version
      register: version_file
    - ansible.builtin.set_fact:
        app_version: "{{ version_file.stdout }}"
  rescue:
    - ansible.builtin.set_fact:
        app_version: unknown

- ansible.builtin.debug:
    var: app_version   # set by either branch above
`)}

<h2>Why a role can't change a variable you passed it</h2>
<p>Parameters passed to a role, for example with <code>include_role</code> and <code>vars:</code>, sit at precedence level 20. <code>set_fact</code> is level 19. So inside the role, <code>set_fact</code> on the same name looks like it does nothing: the parameter still wins.</p>
${pre(`
- ansible.builtin.include_role:
    name: app
  vars:
    app_port: 8080

# roles/app/tasks/main.yml
- ansible.builtin.set_fact:
    app_port: 9090        # loses to the role parameter
- ansible.builtin.debug:
    var: app_port         # still 8080
`)}
<p>Work on a copy under a different name instead, such as <code>_app_port: "{{ app_port }}"</code>, or have callers set the value through the role's defaults rather than parameters. Extra vars (<code>-e</code>, level 22) beat <code>set_fact</code> in the same way.</p>

<h2>Role variables that show up when the role didn't run</h2>
<p>Roles listed under <code>roles:</code> or loaded with <code>import_role</code> are read when the playbook is parsed. Their <code>defaults</code> and <code>vars</code> become visible to the whole play, even if a <code>when</code> skips every task in the role.</p>
<p><code>include_role</code> is loaded only when it runs, and by default its variables stay inside the role. Add <code>public: true</code> to share them with the rest of the play.</p>

<h2>Keeping a value between runs</h2>
<p>Everything above lasts one run. <code>set_fact</code> with <code>cacheable: true</code> also writes the value to the fact cache, so a later run can read it if fact caching is turned on. In that later run it comes back as a fact, at level 11, which is weaker than a normal <code>set_fact</code> (level 19): play vars, role vars and anything set in the play will beat it.</p>
${shot('pass-variables.jpg', "Ansible101 Run order view of a two-play playbook: Ask the API for a token and Keep just the token on localhost, then Write the token on web. The selected task's panel lists hostvars as built in to Ansible.", 'The example in Ansible101: both plays in run order. The panel shows what the selected task reads and where it comes from.')}
`,
  },

  {
    slug: 'ansible-core-2-19-upgrade',
    title: 'Upgrading to ansible-core 2.19: what breaks and how to fix it',
    description: 'The changes in ansible-core 2.19 that break existing playbooks: conditionals must be booleans, no templates inside when, values keep their type, untrusted templates are not rendered, stricter undefined checks. With the error messages and fixes.',
    cta: 'Paste an expression into Ansible101\'s Jinja2 view to see the type each filter returns, such as a list where you expected a string.',
    example: {
      path: '/jinja',
      yaml: "{{ ['test1', 'test2'] | map('replace', 'test', 'prod') | list }}",
    },
    body: `
<p>ansible-core 2.19 replaced how templates are evaluated. Most playbooks keep working, but some patterns that used to pass quietly now fail with an error. This guide follows the official <a href="https://docs.ansible.com/ansible/latest/porting_guides/porting_guide_core_2.19.html">2.19 porting guide</a>. Where it doesn't cover something, this guide doesn't guess.</p>
<p>To find these in your own project, open it in <a href="/upgrade">Ansible101's 2.19 check</a>. It lists every place below that applies, with the file, line and fix, and every rule in it is checked against real runs of ansible-core 2.18 and 2.19. It reads your files in the browser; nothing is uploaded.</p>

<h2>Conditionals must return a boolean</h2>
<p>A <code>when</code>, <code>that</code>, <code>failed_when</code> or <code>until</code> that returns anything other than true or false is now an error. Before 2.19 a non-empty string simply counted as true.</p>
${pre(`
- ansible.builtin.assert:
    that: inventory_hostname
# Conditional result was 'localhost' of type 'str', which evaluates to True.
# Conditionals must have a boolean result.
`)}
<p>Say what you mean instead:</p>
${pre(`
that: inventory_hostname | length > 0
when: upgrade | bool
when: result.stdout != ""
`)}
<p>Other forms that now fail:</p>
<table>
  <thead><tr><th>Broken</th><th>Fixed</th></tr></thead>
  <tbody>
    <tr><td>${c("x is defined and 'x | length > 0'")}</td><td>${c('x is defined and x | length > 0')} (the quotes made a string)</td></tr>
    <tr><td>${c('that: 1 == 2,')}</td><td>${c('that: 1 == 2')} (a trailing comma gives "chunk after expression")</td></tr>
    <tr><td>${c('x is contains "local" ~ "host"')}</td><td>${c('x is contains("local" ~ "host")')}</td></tr>
    <tr><td>${c('- result.msg == "key: value"')}</td><td>${c(`- 'result.msg == "key: value"'`)} (unquoted, YAML reads the colon as a mapping)</td></tr>
  </tbody>
</table>
<p>The <code>async_status</code> fields <code>started</code> and <code>finished</code> are integers and can't be used as booleans any more. Use the tests: <code>until: job_result is finished</code>.</p>
<h3>allow_broken_conditionals: a temporary way out</h3>
<p>While you fix these, the <code>ALLOW_BROKEN_CONDITIONALS</code> setting turns the error back into a deprecation warning. Set it for one run with the environment variable, or for the project in <code>ansible.cfg</code>:</p>
${pre(`
ANSIBLE_ALLOW_BROKEN_CONDITIONALS=true ansible-playbook site.yml

# ansible.cfg
[defaults]
allow_broken_conditionals = True
`)}
<p>With it on, a conditional that is a literal <code>None</code> or an empty string counts as true, as it did before. Treat it as temporary: the warning is there because these conditionals were usually always true, which hid real mistakes.</p>

<h2>No {{ }} inside when, that or failed_when</h2>
<p>These keywords are already expressions. Putting a template inside one is now an error:</p>
${pre(`
that: 1 + {{ value }} == 2
# Syntax error in expression. Template delimiters are not supported in expressions

that: 1 + value == 2
`)}
<p>Building the expression itself from a variable, such as <code>inventory_hostname {{ comparison }} 'localhost'</code>, is no longer supported at all.</p>

<h2>Values keep their type</h2>
<p>Templates are now always evaluated in Jinja's native mode, and the old final pass that turned strings back into lists, numbers and so on is gone. Values that used to be quietly converted now arrive as their real type.</p>
<p>A filter given a list used to work on the list's text. Now you have to map it over the items:</p>
${pre(`
msg: "{{ ['test1', 'test2'] | replace('test', 'prod') }}"
# before 2.19: the string "['prod1', 'prod2']"

msg: "{{ ['test1', 'test2'] | map('replace', 'test', 'prod') }}"
`)}
<p>An <code>if</code> with no <code>else</code> now gives <code>None</code> instead of an empty string. Add the else:</p>
${pre(`
value: |-
  {% if foo is defined %}foo is defined{% else %}{{ "" }}{% endif %}
`)}
<p>Since 2.19.1, module options that expect a string accept <code>None</code> and treat it as an empty string, which softens this case.</p>
<p><code>range()</code> now stays a range object, which can't be stored in a variable. <code>loop: "{{ range(0, 2) }}"</code> fails with "Type 'range' is unsupported for variable storage". Use <code>range(0, 2) | list</code>.</p>
<p>When you need a string, convert explicitly with <code>| string</code>. When you need a number, use <code>| int</code>.</p>
${shot('jinja-types.jpg', "Ansible101 Jinja2 view of ['test1', 'test2'] | map('replace', 'test', 'prod') | list, showing the result is a list of two strings, prod1 and prod2.", 'Ansible101 shows the type at each step, so a list that should have been a string, or the other way round, is easy to spot.')}

<h2>Templates from untrusted sources are not rendered</h2>
<p>Only strings that come from a trusted source are rendered as templates. Playbooks, roles, variable files and most built-in inventory plugins are trusted. Strings from untrusted sources, such as module results, can still be used as values, but if they contain <code>{{ }}</code> it is not evaluated.</p>
${trustFlow()}
<p>This fails silently by default: the string comes back unchanged. To find where it happens, the porting guide gives an experimental environment variable:</p>
${pre('_ANSIBLE_TEMPLAR_UNTRUSTED_TEMPLATE_BEHAVIOR=warning ansible-playbook site.yml')}
<p>It also accepts <code>error</code>. The default is <code>ignore</code>.</p>

<h2>Undefined values are caught more often</h2>
<ul>
  <li>A test on a missing key is now an error. The guide's example: <code>failed_when: result.exists is false</code> fails, because the key is <code>result.stat.exists</code>.</li>
  <li>An undefined variable in a <code>vars_files</code> path skips that file with the warning "skipping vars_file item due to an undefined variable". <code>inventory_dir</code> is a host variable, so it can't be used in <code>vars_files</code>.</li>
</ul>

<h2>Other changes that bite</h2>
<ul>
  <li><strong>become timeouts</strong> are now an unreachable error, not a task error. <code>ignore_errors</code> no longer catches them; use <code>ignore_unreachable</code>.</li>
  <li><strong><code>play_hosts</code></strong> is deprecated and warns when used. Use <code>ansible_play_batch</code>.</li>
  <li><strong>The <code>bool</code> filter</strong> warns on values it doesn't recognise. That becomes an error in ansible-core 2.23. It also returns false for <code>None</code> now.</li>
  <li><strong>Loops</strong> drop items that template to <code>omit</code> instead of leaking the placeholder string.</li>
  <li><strong>SSH passwords</strong> now go through <code>SSH_ASKPASS</code> instead of <code>sshpass</code>. To switch back, set <code>ansible_ssh_password_mechanism: sshpass</code>, or <code>password_mechanism = sshpass</code> under <code>[ssh_connection]</code>.</li>
</ul>

<h2>Upgrading safely</h2>
<ol>
  <li>Run your playbooks against a staging environment with 2.19 first. That's the porting guide's own advice.</li>
  <li>Search your repo for templates inside conditionals: <code>when:</code>, <code>that:</code>, <code>failed_when:</code>, <code>changed_when:</code> and <code>until:</code> lines containing <code>{{</code>.</li>
  <li>Turn on <code>ALLOW_BROKEN_CONDITIONALS</code> if you need the run to finish while you fix non-boolean conditions, then turn it off.</li>
  <li>Set <code>_ANSIBLE_TEMPLAR_UNTRUSTED_TEMPLATE_BEHAVIOR=warning</code> once to find templates that silently stopped rendering.</li>
  <li>Replace <code>play_hosts</code>, and check every <code>| bool</code> gets a real yes/no value.</li>
</ol>

<h2>Looking ahead to 2.20</h2>
<p>The <a href="https://docs.ansible.com/ansible/latest/porting_guides/porting_guide_core_2.20.html">2.20 porting guide</a> drops Python 3.11 on the control node and Python 3.8 on managed nodes, requires <code>include_vars</code>'s <code>extensions</code> to be a list, and removes <code>smart</code> as a transport. It also deprecates injecting facts as top-level variables (<code>INJECT_FACTS_AS_VARS</code>), which is planned to default to off in 2.24. Start writing <code>ansible_facts['os_family']</code> instead of <code>ansible_os_family</code>.</p>
`,
  },

  {
    slug: 'ansible-delegate-to',
    title: 'Ansible delegate_to: whose variables a delegated task uses',
    description: 'What delegate_to changes and what it doesn\'t: the task runs on another host but templates with the original host\'s variables. Why ansible_host looks wrong, where facts go, and the common patterns.',
    cta: 'Open this rolling-deploy playbook in Ansible101 to see each delegated task in run order.',
    example: {
      path: '/playbook',
      yaml: `- name: Rolling deploy
  hosts: web
  serial: 1
  tasks:
    - name: Take this host out of the load balancer
      community.general.haproxy:
        state: disabled
        host: "{{ inventory_hostname }}"
        backend: app
      delegate_to: lb01

    - name: Unpack the new release
      ansible.builtin.unarchive:
        src: release.tar.gz
        dest: /opt/app

    - name: Put it back in the load balancer
      community.general.haproxy:
        state: enabled
        host: "{{ inventory_hostname }}"
        backend: app
      delegate_to: lb01

    - name: Note the deploy on the control node
      ansible.builtin.lineinfile:
        path: ./deploys.log
        line: "{{ inventory_hostname }} deployed"
        create: true
      delegate_to: localhost
`,
    },
    body: `
<p><code>delegate_to</code> runs a task on a different host from the one the play is working on. The task is still <em>about</em> the original host: it is templated with that host's variables, and its results belong to that host.</p>
${delegation()}

<h2>What changes and what doesn't</h2>
<table>
  <thead><tr><th></th><th>With delegate_to: lb01, while working on web01</th></tr></thead>
  <tbody>
    <tr><td>Where the task runs</td><td>lb01</td></tr>
    <tr><td>How Ansible connects</td><td>lb01's connection settings (its address, user and port)</td></tr>
    <tr><td>${c('inventory_hostname')}</td><td>web01</td></tr>
    <tr><td>Variables in the task's arguments</td><td>web01's</td></tr>
    <tr><td>${c('register')} result</td><td>Stored on web01</td></tr>
    <tr><td>Facts gathered or set</td><td>Stored on web01, unless ${c('delegate_facts: true')}</td></tr>
  </tbody>
</table>

<h2>Why ansible_host shows the wrong host</h2>
<p>This catches everyone. In a delegated task, <code>{{ ansible_host }}</code> in the arguments is the address of the <strong>original</strong> host, because arguments are templated with its variables. Ansible still connects to the delegated host correctly; only your template sees the original host's value.</p>
<p>To use the delegated host's variables, read them through <code>hostvars</code>:</p>
${pre(`
- name: Allow the app server through the firewall on the database
  ansible.posix.firewalld:
    rich_rule: "rule family=ipv4 source address={{ ansible_host }} accept"
    state: enabled
    permanent: true
  delegate_to: "{{ groups['db'][0] }}"
  # ansible_host here is the app server's address, which is what we want

- name: Point the app at the database
  ansible.builtin.lineinfile:
    path: /etc/app.conf
    line: "db_host={{ hostvars[groups['db'][0]].ansible_host }}"
`)}

<h2>Where facts end up</h2>
<p>Facts gathered by a delegated <code>setup</code> task, or set by a delegated <code>set_fact</code>, are stored on the original host. To store them on the delegated host, add <code>delegate_facts: true</code>:</p>
${pre(`
- name: Gather facts about the database servers too
  ansible.builtin.setup:
  delegate_to: "{{ item }}"
  delegate_facts: true
  loop: "{{ groups['db'] }}"
`)}

<h2>Common patterns</h2>
<h3>Take a host out of a load balancer during a rolling deploy</h3>
<p>With <code>serial: 1</code>, each web server is drained on the load balancer, updated, and put back, one at a time. The example at the end of this page does exactly this.</p>

<h3>Run something on the control node</h3>
<p><code>delegate_to: localhost</code> runs the task where you ran <code>ansible-playbook</code>. Watch out for <code>become</code>: it applies on the control node too.</p>

<h3>Do something once for the whole play</h3>
<p>Add <code>run_once: true</code> to run the task a single time, on the first host in the batch. Combined with <code>delegate_to</code>, it's a common way to call an API or send one notification.</p>
${shot('delegate-to.jpg', 'Ansible101 graph of a rolling deploy with four tasks. The selected haproxy task is explained as running on lb01 instead of each host, but with each host\'s variables.', 'The rolling deploy in Ansible101. Delegated tasks say where they run and whose variables they use.')}
`,
  },

  {
    slug: 'ansible-default-omit',
    title: 'Ansible default(omit): leaving out optional module arguments',
    description: 'How default(omit) works, how it differs from default(\'\'), using omit with ternary, the second argument to default, and why omit belongs on module options rather than inside your own data.',
    cta: 'Open this task in Ansible101 to see which arguments are sent with the mock values, then remove one from the mock facts.',
    example: {
      path: '/snippet',
      yaml: `- name: Create the app user
  ansible.builtin.user:
    name: "{{ app_user }}"
    uid: "{{ app_uid | default(omit) }}"
    shell: "{{ app_shell | default('/bin/bash') }}"
    groups: "{{ app_groups | default(omit) }}"
`,
      facts: { app_user: 'deploy', app_groups: ['www-data'], inventory_hostname: 'web-01', ansible_os_family: 'Debian' },
    },
    body: `
<p><code>omit</code> is a special variable. When a module option's value is <code>omit</code>, Ansible doesn't send that option at all, as if you had never written the line. Combined with <code>default</code>, it makes an option optional.</p>
${omitFlow()}

<h2>default(omit) vs default('')</h2>
${pre(`
- ansible.builtin.user:
    name: deploy
    uid: "{{ app_uid | default(omit) }}"   # not sent: the module picks a uid
    comment: "{{ app_comment | default('') }}"   # sent as an empty comment
`)}
<p>An empty string is still a value, and some modules act on it: it can clear a setting or fail validation. <code>omit</code> means "use the module's own default", which is usually what you want for optional settings.</p>

<h2>Only when undefined, or also when empty?</h2>
<p>By default, <code>default</code> only acts on undefined variables. A variable set to <code>''</code> or <code>[]</code> passes straight through. Add <code>true</code> as the second argument to treat empty and false values as missing too:</p>
${pre(`
groups: "{{ app_groups | default(omit, true) }}"   # also omitted when app_groups is []
`)}

<h2>Omit based on a condition</h2>
<p>Use <code>ternary</code> to send an option only in some cases:</p>
${pre(`
- ansible.builtin.service:
    name: app
    state: started
    enabled: "{{ (env == 'production') | ternary(true, omit) }}"
`)}
<p>Or an inline <code>if</code>:</p>
${pre(`
    password: "{{ new_password if rotate_password | bool else omit }}"
`)}

<h2>Where omit works</h2>
<p><code>omit</code> is meant for module options: the keys directly under the module name. Don't rely on it inside your own data, such as a value nested in a dictionary you pass as one option, or in <code>set_fact</code>. Build the data so the key isn't there in the first place:</p>
${pre(`
- ansible.builtin.set_fact:
    container_env: >-
      {{ {'APP_ENV': app_env}
         | combine({'DEBUG': '1'} if debug | default(false) | bool else {}) }}
`)}
<p>One loop case did change: since ansible-core 2.19, loop items that template to <code>omit</code> are dropped instead of leaking the placeholder string.</p>

<h2>Other ways to make an option optional</h2>
<ul>
  <li><code>| mandatory</code> does the opposite: it fails with a clear error if the variable is undefined. Use it for options that must be set.</li>
  <li><code>module_defaults</code> at the play or block level sets default option values for every use of a module.</li>
</ul>
${shot('default-omit.jpg', "Ansible101 One task view of a user task. Rendered arguments: name = deploy, uid = omitted: not sent to the module, shell = /bin/bash, groups = ['www-data'].", 'The example task in Ansible101. <code>app_uid</code> is undefined in the mock values, so <code>uid</code> is shown as not sent.')}
`,
  },
]
