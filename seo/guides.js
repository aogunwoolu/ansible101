/**
 * Static guide pages, written for the questions people actually search for.
 * Each one answers the question on the page and links into the app with a
 * worked example already loaded. Keep the voice of the app: plain, specific,
 * no marketing.
 *
 * `body` is HTML. Use esc() for anything that contains < > & or quotes.
 * `example` is turned into a share link at build time (see plugin.js).
 */
import { SAMPLE_PROJECT } from '../src/lib/sampleProject.js'
import { esc, pre, c } from './util.js'
import {
  shot, precedenceLadder, limitPipeline, importVsInclude, jinjaPipeline, runOrder,
} from './diagrams.js'
import { MORE_GUIDES } from './guides-more.js'
import { EXTRA_GUIDES } from './guides-extra.js'

export { esc }

const [siteYml, ...projectFiles] = SAMPLE_PROJECT

const PRECEDENCE_ROWS = [
  ['command line values', 'Options such as -u or -b. These are not variables, but they lose to everything below.'],
  ['role defaults', 'roles/x/defaults/main.yml. Meant to be overridden.'],
  ['inventory file or script group vars', '[web:vars] in an INI inventory, or vars: under a group in YAML.'],
  ['inventory group_vars/all', 'group_vars/all next to the inventory.'],
  ['playbook group_vars/all', 'group_vars/all next to the playbook.'],
  ['inventory group_vars/*', 'group_vars/web.yml next to the inventory.'],
  ['playbook group_vars/*', 'group_vars/web.yml next to the playbook.'],
  ['inventory file or script host vars', 'Variables on the host line in the inventory.'],
  ['inventory host_vars/*', 'host_vars/web01.yml next to the inventory.'],
  ['playbook host_vars/*', 'host_vars/web01.yml next to the playbook.'],
  ['host facts and cached set_fact', 'Gathered facts, and set_fact with cacheable: true.'],
  ['play vars', 'vars: on the play.'],
  ['play vars_prompt', 'Answers to vars_prompt.'],
  ['play vars_files', 'Files listed in vars_files.'],
  ['role vars', 'roles/x/vars/main.yml. Hard to override on purpose.'],
  ['block vars', 'vars: on a block, for tasks in that block.'],
  ['task vars', 'vars: on a task, for that task only.'],
  ['include_vars', 'Loaded by the include_vars module.'],
  ['set_fact and registered vars', 'set_fact and register, from that point in the run on.'],
  ['role params', 'Parameters passed to a role, e.g. include_role with vars:.'],
  ['include params', 'vars: on include_tasks and similar.'],
  ['extra vars (-e)', 'Always win. -e key=value gives strings.'],
]

const BASE_GUIDES = [
  {
    slug: 'ansible-variable-precedence',
    title: 'Ansible variable precedence: which value wins',
    description: 'All 22 levels of Ansible variable precedence in order, the cases that catch people out, and how to see which file a variable on a given host really comes from.',
    cta: 'Open this project in Ansible101 and pick the Variables view to see every value for each host, with the file and line that set it.',
    example: { path: '/playbook', yaml: siteYml.content, extraFiles: projectFiles, mainPath: siteYml.name },
    body: `
<p>When the same variable is set in more than one place, Ansible picks the value from the source with the highest precedence. There are 22 levels. A higher number wins. Within one level, the value read last wins.</p>
${precedenceLadder()}

<h2>The 22 levels, weakest first</h2>
<table>
  <thead><tr><th>#</th><th>Source</th><th>Where it is</th></tr></thead>
  <tbody>
${PRECEDENCE_ROWS.map(([src, where], i) => `    <tr><td>${i + 1}</td><td>${esc(src)}</td><td>${esc(where)}</td></tr>`).join('\n')}
  </tbody>
</table>
<p>This follows the order in the <a href="https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_variables.html#understanding-variable-precedence">Ansible documentation</a>.</p>

<h2>A worked example</h2>
<p>Take a small project with a role, an inventory with <code>group_vars</code> and <code>host_vars</code>, and a play:</p>
${pre(`
roles/nginx/defaults/main.yml       http_port: 80
inventory/group_vars/all.yml        http_port: 80
inventory/group_vars/web.yml        http_port: 8080
inventory/host_vars/web02.example.com.yml   http_port: 9090
`)}
<ul>
  <li><strong>web01</strong> gets <code>8080</code>. The group file for <code>web</code> (level 6) beats <code>group_vars/all</code> (level 4) and the role default (level 2).</li>
  <li><strong>web02</strong> gets <code>9090</code>. Its <code>host_vars</code> file (level 9) beats every group file.</li>
</ul>
<p>The same play sets <code>nginx_worker_processes: 4</code> under <code>vars:</code>, while <code>group_vars/web.yml</code> sets it to <code>2</code>. Every web host gets <code>4</code>: play vars (level 12) beat everything that comes from the inventory.</p>
${shot('precedence.jpg', 'Ansible101 Variables view for web02.example.com: http_port is 9090 from host_vars at level 9, beating 8080 from group_vars/web, 80 from group_vars/all and 80 from the role defaults.', 'The same project in Ansible101, for <code>web02</code>. Every place <code>http_port</code> is set, strongest first, with the file and line.')}

<h2>The cases that catch people out</h2>
<h3>Play vars quietly beat host_vars</h3>
<p>A value under a play's <code>vars:</code> overrides <code>group_vars</code> and <code>host_vars</code> for every host in the play. If a per-host value is being ignored, look for the same name in the play first.</p>

<h3>Role vars are not defaults</h3>
<p><code>roles/x/vars/main.yml</code> sits at level 15, above play vars and inventory. Only block and task vars, <code>include_vars</code>, <code>set_fact</code>, role and include params, and <code>-e</code> can override it. Anything you expect users of the role to change belongs in <code>defaults/main.yml</code>.</p>

<h3>Child groups beat parent groups</h3>
<p>Group variables are merged from the least specific group to the most specific: <code>all</code>, then parent groups, then child groups. A child's value wins over its parent's. Groups at the same depth are merged in alphabetical order, so the later name wins. <code>ansible_group_priority</code> changes that order, and it only works when set in the inventory source itself, not in <code>group_vars</code>.</p>

<h3>Next to the playbook beats next to the inventory</h3>
<p>For the same kind of file, a <code>group_vars</code> or <code>host_vars</code> directory beside the playbook wins over the one beside the inventory.</p>

<h3>set_fact sticks for the rest of the run</h3>
<p>Once <code>set_fact</code> or <code>register</code> sets a name, that value (level 19) beats play, role, block and task vars on later tasks for that host.</p>

<h3>-e always wins, and gives strings</h3>
<p><code>-e debug=false</code> sets the string <code>"false"</code>, not a boolean. Use <code>-e '{"debug": false}'</code> or filter with <code>| bool</code> where you test it.</p>

<h2>Checking which value a host gets</h2>
<p>To see inventory variables only, for one host:</p>
${pre('ansible-inventory -i inventory/ --host web02.example.com')}
<p>To see the final value inside a play, add a task:</p>
${pre(`
- ansible.builtin.debug:
    var: http_port
`)}
<p>Neither tells you which file the value came from. Ansible101 reads the project and shows, for each host, the winning value, its level, the file and line, and every value it beat.</p>
`,
  },

  {
    slug: 'ansible-limit-host-patterns',
    title: 'Ansible --limit and host patterns, with examples',
    description: 'How Ansible host patterns work: unions, intersections with :&, exclusions with :!, wildcards and regex, how --limit combines with a play\'s hosts, and how to check before you run.',
    cta: 'Open this inventory in Ansible101 and type patterns into the --limit box. Matching hosts go green as you type.',
    example: {
      path: '/limits',
      mode: 'limits',
      limits: {
        inventory: {
          all: ['web-01', 'web-02', 'db-01', 'db-02', 'cache-01'],
          web: ['web-01', 'web-02'],
          db: ['db-01', 'db-02'],
          cache: ['cache-01'],
          production: ['web-01', 'db-01', 'cache-01'],
          staging: ['web-02', 'db-02'],
        },
        hostvars: {},
        limit: 'web:!staging',
      },
    },
    body: `
<p>A host pattern picks hosts from the inventory. It goes in a play's <code>hosts:</code>, after <code>ansible</code> on the command line, and after <code>--limit</code>.</p>

<h2>Pattern syntax</h2>
<table>
  <thead><tr><th>Pattern</th><th>Matches</th></tr></thead>
  <tbody>
    <tr><td>${c('all')} or ${c('*')}</td><td>Every host in the inventory</td></tr>
    <tr><td>${c('web')}</td><td>Every host in the group <code>web</code>, including hosts in its child groups</td></tr>
    <tr><td>${c('web01.example.com')}</td><td>That one host</td></tr>
    <tr><td>${c('web:db')} or ${c('web,db')}</td><td>Hosts in <code>web</code> or <code>db</code> (union)</td></tr>
    <tr><td>${c('web:&production')}</td><td>Hosts in both <code>web</code> and <code>production</code> (intersection)</td></tr>
    <tr><td>${c('web:!staging')}</td><td>Hosts in <code>web</code> that are not in <code>staging</code> (exclusion)</td></tr>
    <tr><td>${c('web*.example.com')}</td><td>Wildcard match on host or group names</td></tr>
    <tr><td>${c('~web0[12]\\..*')}</td><td>A leading <code>~</code> makes the rest a regular expression</td></tr>
    <tr><td>${c('web[0]')}, ${c('web[0:2]')}, ${c('web[-1]')}</td><td>Hosts by position inside a group. (The Ansible101 tester does not handle these yet.)</td></tr>
  </tbody>
</table>

<h2>The order you write terms in does not matter</h2>
<p>Ansible applies all the plain terms first, then every <code>&amp;</code> term, then every <code>!</code> term. So these three are the same:</p>
${pre(`
web:db:&production:!db-02
!db-02:web:&production:db
&production:web:db:!db-02
`)}
<p>All of them mean: hosts in <code>web</code> or <code>db</code>, keep only those in <code>production</code>, then drop <code>db-02</code>. A pattern made only of <code>&amp;</code> and <code>!</code> terms starts from <code>all</code>.</p>
${limitPipeline()}
${shot('limit-tester.jpg', 'Ansible101 --limit tester with the pattern web:db:&production:!db-01. Only web-01 is highlighted; every other host is struck through.', 'The <code>--limit</code> tester. Matching hosts are highlighted as you type, the rest are struck through.')}

<h2>How --limit combines with the play</h2>
<p><code>--limit</code> narrows the play's own <code>hosts:</code>. A host runs only if it matches both. A limit can never add a host the play doesn't target. If the two don't overlap, the play is skipped with "no hosts matched".</p>
${pre(`
# site.yml has   hosts: web
ansible-playbook site.yml --limit production
# runs on hosts in web AND production
`)}
<p><code>--limit @hosts.txt</code> reads the limit from a file, one host per line.</p>

<h2>Quote patterns in the shell</h2>
<p>In bash, <code>!</code> triggers history expansion and <code>&amp;</code> sends a command to the background. Put patterns in single quotes:</p>
${pre("ansible-playbook site.yml --limit 'web:&production:!web-02'")}

<h2>Check before you run</h2>
${pre(`
ansible-playbook site.yml --limit 'web:!staging' --list-hosts
ansible 'web:&production' -i inventory/ --list-hosts
`)}
<p>Both print the matching hosts without connecting to anything.</p>
`,
  },

  {
    slug: 'ansible-when-task-skipped',
    title: 'Why is my Ansible task skipped? How when works',
    description: 'The common reasons an Ansible task is skipped or a when condition does not do what you expect: facts, strings from -e, undefined variables, import vs include, blocks, loops and registered results.',
    cta: 'Open this playbook in Ansible101. Tasks a when would skip are struck through, and you can change the mock facts to see a different host.',
    example: {
      path: '/playbook',
      yaml: `- name: Patch hosts
  hosts: all
  vars:
    upgrade: "false"
  tasks:
    - name: Update apt cache
      ansible.builtin.apt:
        update_cache: true
      when: ansible_os_family == "Debian"

    - name: Update dnf cache
      ansible.builtin.dnf:
        update_cache: true
      when: ansible_os_family == "RedHat"

    - name: Upgrade everything
      ansible.builtin.package:
        name: "*"
        state: latest
      when: upgrade | bool

    - name: Only big machines
      when:
        - ansible_memtotal_mb >= 8192
        - ansible_processor_cores >= 4
      ansible.builtin.debug:
        msg: "Enough memory and cores"
`,
    },
    body: `
<p>A task shows <code>skipping:</code> when its <code>when</code> condition is false for that host. Conditions are checked per host, so one task can run on some hosts and be skipped on others.</p>
${shot('skipped-tasks.jpg', 'Ansible101 graph of a play with four tasks. Update apt cache will run; Update dnf cache, Upgrade everything and Only big machines will skip on a Debian host.', 'The example playbook on a mocked Debian host: one task runs, three are skipped. Change the mock facts to see another host.')}

<h2>1. The facts are not what you think</h2>
<p>Most conditions test facts such as <code>ansible_os_family</code> or <code>ansible_distribution</code>. A Rocky Linux host has <code>ansible_os_family == "RedHat"</code>, not <code>"Rocky"</code>. Print the fact to be sure:</p>
${pre('ansible web01 -m ansible.builtin.setup -a "filter=ansible_os_family"')}
<p>With <code>gather_facts: false</code> there are no facts at all, and a condition on one fails with an undefined variable error.</p>

<h2>2. A string from -e is always true</h2>
<p><code>-e upgrade=false</code> sets the string <code>"false"</code>. A non-empty string is truthy, so <code>when: upgrade</code> runs the task. ansible-core 2.19 and later refuse a condition that isn't a real boolean, so you get an error there instead. The fix is the same in both:</p>
${pre('when: upgrade | bool')}

<h2>3. An undefined variable is an error, not a skip</h2>
<p>If <code>when: install_extras</code> and nothing defines it, the play fails. Test for it, or give it a default:</p>
${pre(`
when: install_extras is defined and install_extras | bool
when: install_extras | default(false) | bool
`)}

<h2>4. Don't put {{ }} in when</h2>
<p><code>when</code> is already a Jinja2 expression. Write <code>when: port == 443</code>, not <code>when: "{{ port }} == 443"</code>.</p>

<h2>5. A list means and</h2>
<p>Each item in a <code>when</code> list must be true. For "or", write one expression: <code>when: a or b</code>.</p>

<h2>6. import and include treat when differently</h2>
<ul>
  <li><code>import_tasks</code> and <code>import_role</code> copy the condition onto every task inside. Each task checks it again, so a task that changes the variable affects the ones after it.</li>
  <li><code>include_tasks</code> and <code>include_role</code> check the condition once, for the include itself. If it's false, nothing inside is loaded.</li>
  <li><code>when</code> on a role under <code>roles:</code> behaves like import: every task in the role gets it.</li>
  <li><code>when</code> on a <code>block</code> is added to every task in the block.</li>
</ul>
${importVsInclude()}

<h2>7. With a loop, when is checked per item</h2>
<p>On a task with <code>loop</code>, the condition runs for each item and can use <code>item</code>. Some items run and others are skipped. To skip the whole task, put the condition on a block around it.</p>

<h2>8. A skipped task still registers its variable</h2>
<p>If a task with <code>register: result</code> is skipped, <code>result</code> is still set, to something like <code>{"skipped": true, "changed": false}</code>. A later <code>when: result.stdout == "ok"</code> then fails because there is no <code>stdout</code>. Check <code>result is skipped</code> or use <code>result.stdout | default('')</code>.</p>
`,
  },

  {
    slug: 'ansible-jinja2-filters',
    title: 'Ansible Jinja2 filters with examples, and how to test them',
    description: 'The Jinja2 filters you use most in Ansible: default, omit, bool, ternary, combine, selectattr and map, dict2items, regex_replace and extract, with inputs and outputs, and a way to see the value after each step.',
    cta: 'Open this expression in Ansible101. It shows the value after every filter in the chain, so you can see where it goes wrong.',
    example: {
      path: '/jinja',
      yaml: "{{ users | selectattr('active') | map(attribute='name') | map('upper') | sort | join(', ') }}",
      facts: {
        users: [
          { name: 'alice', active: true, shell: '/bin/bash' },
          { name: 'bob', active: false, shell: '/bin/zsh' },
          { name: 'carol', active: true, shell: '/bin/bash' },
        ],
        inventory_hostname: 'web-01',
      },
    },
    body: `
<p>A filter takes the value on its left and returns a new one: <code>{{ value | filter(args) }}</code>. Filters chain left to right, so most bugs are one step in the middle returning something you didn't expect.</p>
${jinjaPipeline()}

<h2>Defaults and missing values</h2>
${pre(`
{{ packages | default([]) }}           # [] if packages is undefined
{{ name | default('web', true) }}      # also replaces '' and other falsy values
{{ mode | default(omit) }}             # leave the module argument out entirely
{{ db_password | mandatory }}          # fail with a clear error if undefined
`)}
<p>Without the second argument, <code>default</code> only acts on undefined variables. An empty string passes straight through.</p>

<h2>Booleans and choices</h2>
${pre(`
{{ "yes" | bool }}                     # true
{{ is_prod | ternary('warn', 'debug') }}
`)}

<h2>Lists of dictionaries</h2>
<p>Given</p>
${pre(`
users:
  - { name: alice, active: true }
  - { name: bob,   active: false }
  - { name: carol, active: true }
`)}
${pre(`
{{ users | selectattr('active') | map(attribute='name') | list }}
# ['alice', 'carol']

{{ users | rejectattr('active') | map(attribute='name') | first }}
# 'bob'

{{ users | selectattr('name', 'equalto', 'carol') | first }}
# {'name': 'carol', 'active': true}
`)}
<p><code>map</code> and <code>selectattr</code> return a generator. Add <code>| list</code> when you need an actual list, for example to print it or pass it to a module.</p>

<h2>Dictionaries</h2>
${pre(`
{{ defaults | combine(overrides) }}                 # shallow merge, right wins
{{ defaults | combine(overrides, recursive=true) }} # merge nested dicts too
{{ ports | dict2items }}       # {'http': 80} -> [{'key': 'http', 'value': 80}]
{{ pairs | items2dict }}       # and back
`)}
<p>Loop over a dictionary with <code>loop: "{{ ports | dict2items }}"</code> and use <code>item.key</code> and <code>item.value</code>.</p>

<h2>Strings and regex</h2>
${pre(`
{{ 'web-01.example.com' | regex_replace('\\\\..*$', '') }}   # 'web-01'
{{ version_string | regex_search('\\\\d+\\\\.\\\\d+') }}       # first match or none
{{ 'a,b,c' | split(',') }}                               # ['a', 'b', 'c']
`)}

<h2>Values from other hosts</h2>
${pre(`
{{ groups['web'] | map('extract', hostvars, 'ansible_host') | list }}
`)}
<p>This gives the <code>ansible_host</code> of every host in <code>web</code>, which is handy for load balancer and cluster configs.</p>

<h2>Filters and tests are different</h2>
<p>A filter uses <code>|</code> and returns a value. A test uses <code>is</code> and returns true or false: <code>x is defined</code>, <code>result is failed</code>, <code>name is match('web')</code>. Writing <code>| defined</code> is an error.</p>

<h2>Testing an expression</h2>
<p>Inside a play, a debug task prints the result:</p>
${pre(`
- ansible.builtin.debug:
    msg: "{{ users | selectattr('active') | map(attribute='name') | list }}"
`)}
<p>That shows only the end result. Ansible101's Jinja2 mode shows the value after each filter, using variables you type in, without a host or a play.</p>
${shot('jinja-steps.jpg', "Ansible101 Jinja2 view. The expression users | selectattr('active') | map(attribute='name') | map('upper') | sort | join(', ') is shown step by step, with the value after map(attribute='name') being ['alice', 'carol'] and after map('upper') being ['ALICE', 'CAROL'].", 'The Jinja2 view: the value after every filter, with its type and length.')}
`,
  },

  {
    slug: 'ansible-playbook-execution-order',
    title: 'Ansible playbook execution order: roles, tasks and handlers',
    description: 'The order Ansible runs things in: plays, pre_tasks, role dependencies, roles, tasks, post_tasks and handlers, plus import vs include and how to list the order without running anything.',
    cta: 'Open this playbook in Ansible101 to see every task in run order, with role dependencies expanded and the file and line each task lives in.',
    example: { path: '/playbook', yaml: siteYml.content, extraFiles: projectFiles, mainPath: siteYml.name },
    body: `
<p>Ansible runs plays in the order they appear in the playbook. Inside each play, sections run in a fixed order, whatever order you write them in.</p>

<h2>Inside a play</h2>
<ol>
  <li><strong>Facts</strong> are gathered, unless <code>gather_facts: false</code>.</li>
  <li><strong>pre_tasks</strong>, then any handlers they notified.</li>
  <li><strong>roles</strong>, in the order listed. Each role's dependencies from <code>meta/main.yml</code> run before the role itself.</li>
  <li><strong>tasks</strong>.</li>
  <li>Handlers notified by roles and tasks.</li>
  <li><strong>post_tasks</strong>, then any handlers they notified.</li>
</ol>
<p>So a play with <code>tasks:</code> written above <code>roles:</code> still runs the roles first.</p>
${runOrder()}

<h2>Role dependencies</h2>
<p>If <code>nginx</code> lists <code>common</code> under <code>dependencies</code>, <code>common</code> runs first. A role runs only once per play, even if several roles depend on it, unless it's given different parameters or sets <code>allow_duplicates: true</code>.</p>

<h2>Handlers</h2>
<ul>
  <li>A handler runs only if a task that notifies it reports <code>changed</code>.</li>
  <li>It runs once per flush, however many tasks notified it.</li>
  <li>Handlers run in the order they're defined in <code>handlers:</code>, not the order they were notified.</li>
  <li><code>- meta: flush_handlers</code> runs pending handlers at that point.</li>
  <li>If the play fails on a host, its pending handlers don't run, unless you use <code>--force-handlers</code>.</li>
</ul>

<h2>import vs include</h2>
<p><code>import_tasks</code>, <code>import_role</code> and <code>import_playbook</code> are read when the playbook is loaded, so their tasks appear in <code>--list-tasks</code> and tags apply to them. <code>include_tasks</code> and <code>include_role</code> are read when Ansible reaches them during the run. Their contents can depend on variables and loops, but they don't show up in <code>--list-tasks</code>.</p>

<h2>Across hosts</h2>
<p>With the default <code>linear</code> strategy, each task runs on every host in the play before the next task starts. <code>serial: 2</code> runs the whole play on two hosts at a time instead.</p>

<h2>Listing the order without running</h2>
${pre(`
ansible-playbook site.yml --list-tasks
ansible-playbook site.yml --list-hosts
ansible-playbook site.yml --check --diff
`)}
<p><code>--list-tasks</code> prints task names in order, but not which file each comes from or which ones a <code>when</code> would skip. <code>--check</code> connects to the hosts.</p>
${shot('run-order.jpg', 'Ansible101 Run order view of a play with the nginx role. The common role dependency runs first, then nginx, then the play tasks, each with its file and line.', 'Run order in Ansible101: role dependencies expanded, each task with its file and line.')}
`,
  },
]

// Index order: most-asked first.
const ORDER = [
  'ansible-variable-precedence',
  'ansible-pass-variables-between-plays',
  'ansible-when-task-skipped',
  'ansible-core-2-19-upgrade',
  'ansible-limit-host-patterns',
  'ansible-delegate-to',
  'ansible-default-omit',
  'ansible-jinja2-filters',
  'ansible-playbook-execution-order',
]
export const GUIDES = [...BASE_GUIDES, ...MORE_GUIDES, ...EXTRA_GUIDES]
  .sort((a, b) => ORDER.indexOf(a.slug) - ORDER.indexOf(b.slug))
