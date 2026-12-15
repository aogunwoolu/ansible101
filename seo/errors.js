/**
 * Error reference: one page per common Ansible error at /errors/<slug>.
 *
 * Each error has a minimal project that reproduces it. `npm run
 * verify:errors` runs every one with real ansible-playbook and stores the
 * output in error-results.json; the build quotes that output, so the message
 * on the page is exactly what Ansible prints, and fails if a reproducer
 * stops producing its error.
 *
 * Fields:
 *   slug, title (the message as people search it), summary (meta description)
 *   expect   text the real output must contain
 *   files    { 'name': 'content' } written to an empty directory
 *   args     ansible-playbook arguments (default: -i inventory.ini site.yml)
 *   body     HTML: cause and fixes
 *   example  optional "Try it" link into the app (same shape as guides)
 *   related  other error slugs and guide/filter links
 */
import { pre } from './util.js'
import { MORE_ERRORS } from './errors-more.js'

const INV = 'localhost ansible_connection=local\n'

const BASE_ERRORS = [
  {
    slug: 'undefined-variable',
    title: "The task includes an option with an undefined variable",
    summary: "Why Ansible says a task includes an option with an undefined variable, how to find which variable and why it isn't set for that host, and the fixes.",
    expect: 'The task includes an option with an undefined variable',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Write the config
      ansible.builtin.debug:
        msg: "Listening on {{ app_port }}"
`,
    },
    body: `
<p>A template in the task used a variable that has no value for this host. The end of the message names it: here, <code>'app_port' is undefined</code>. The line it points at is the start of the task, not the exact option.</p>

<h2>Find out why it is undefined</h2>
<ul>
<li><strong>Typo or wrong name.</strong> Compare the name with where you set it. <code>app_port</code> and <code>appPort</code> are different variables.</li>
<li><strong>Set for a different host or group.</strong> A value in <code>group_vars/web.yml</code> only exists for hosts in <code>web</code>. Run <code>ansible-inventory --host HOSTNAME</code> to see what a host actually gets.</li>
<li><strong>The file isn't where Ansible looks.</strong> <code>group_vars/</code> and <code>host_vars/</code> are read next to the inventory file and next to the playbook. Anywhere else is ignored.</li>
<li><strong>Set in another play's <code>vars:</code>.</strong> Play variables end with the play. See <a href="/guides/ansible-pass-variables-between-plays">passing variables between plays</a>.</li>
<li><strong>A registered result from a skipped task.</strong> <code>result.stdout</code> doesn't exist when the task was skipped.</li>
<li><strong>A key missing from a dictionary.</strong> That gives a different message: <a href="/errors/dict-object-has-no-attribute">'dict object' has no attribute</a>.</li>
</ul>

<h2>Fixes</h2>
${pre(`
# Give it a value where every host that runs the task will see it
# group_vars/all.yml
app_port: 8080

# Or a fallback in the template
msg: "Listening on {{ app_port | default(8080) }}"

# Or skip the task when it isn't set
when: app_port is defined
`)}
<p>Ansible101's Variables view lists, for each host, every variable a playbook uses and where its value comes from, and flags the ones that are never set.</p>
`,
    example: {
      path: '/playbook',
      yaml: `- hosts: all
  gather_facts: false
  tasks:
    - name: Write the config
      ansible.builtin.debug:
        msg: "Listening on {{ app_port }}"
`,
    },
    related: ['dict-object-has-no-attribute', '/filters/default', '/guides/ansible-variable-precedence'],
  },
  {
    slug: 'dict-object-has-no-attribute',
    title: "'dict object' has no attribute",
    summary: "What Ansible's 'dict object' has no attribute error means, how to see which key is missing, and how to guard against it with default, is defined and selectattr.",
    expect: "'dict object' has no attribute 'tls'",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    config:
      port: 443
  tasks:
    - name: Show TLS setting
      ansible.builtin.debug:
        msg: "TLS is {{ config.tls }}"
`,
    },
    body: `
<p>The variable exists and is a dictionary, but the key you asked for isn't in it. The message names the key: <code>'dict object' has no attribute 'tls'</code>.</p>

<h2>Common causes</h2>
<ul>
<li><strong>The key really is missing</strong> for this host: a <code>group_vars</code> file defines the dictionary without it, or a later file replaced the whole dictionary. Ansible replaces dictionaries, it doesn't merge them. See <a href="/guides/ansible-variable-precedence">variable precedence</a>.</li>
<li><strong>A registered result is shaped differently</strong> than you expect. A skipped task has no <code>stdout</code>; a loop puts results under <code>results</code>. Print it with <code>debug: var=result</code>.</li>
<li><strong>A fact that wasn't gathered</strong>, such as <code>ansible_facts.default_ipv4</code> with <code>gather_facts: false</code>, or on a host without that interface.</li>
<li><strong>Reading another host's facts</strong> with <code>hostvars['web01'].ansible_host</code> when that host isn't in the play.</li>
<li><strong>Inside <code>selectattr</code> or <code>map</code></strong>, when some items in the list don't have the key.</li>
</ul>

<h2>Fixes</h2>
${pre(`
{{ config.tls | default(false) }}                       # fallback
{{ config.tls if config.tls is defined else false }}   # explicit
when: config.tls is defined                             # skip the task

# Lists where some items lack the key
{{ disks | selectattr('mount', 'defined') | map(attribute='mount') | list }}
`)}
<p>If a whole level might be missing or <code>None</code>, guard that level too: <code>{{ (config.db | default({})).port | default(5432) }}</code>.</p>
`,
    example: {
      path: '/jinja',
      yaml: "{{ config.tls | default(false) }}",
      facts: { config: { port: 443 } },
    },
    related: ['undefined-variable', 'list-object-has-no-attribute', '/filters/default', '/filters/selectattr'],
  },
  {
    slug: 'list-object-has-no-attribute',
    title: "'list object' has no attribute",
    summary: "Why Ansible says 'list object' has no attribute: you used a list as if it were one item. Usually register with a loop, or a filter that returns a list.",
    expect: "'list object' has no attribute 'stdout'",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Check two services
      ansible.builtin.command: "echo {{ item }} active"
      loop: [nginx, redis]
      register: checks
      changed_when: false

    - name: Show the output
      ansible.builtin.debug:
        msg: "{{ checks.results.stdout }}"
`,
    },
    body: `
<p>You read an attribute from a list. Lists don't have attributes; their items do.</p>

<h2>register with a loop</h2>
<p>The most common case. When a task has a <code>loop</code>, <code>register</code> stores one result per item under <code>results</code>:</p>
${pre(`
checks:
  changed: false
  results:
    - item: nginx
      stdout: nginx active
    - item: redis
      stdout: redis active
`)}
<p>So read from each item:</p>
${pre(`
{{ checks.results | map(attribute='stdout') | list }}   # every stdout
{{ checks.results[0].stdout }}                          # the first one

- ansible.builtin.debug:
    msg: "{{ item.item }}: {{ item.stdout }}"
  loop: "{{ checks.results }}"
`)}

<h2>Filters that return a list</h2>
<p><code>selectattr</code>, <code>map</code>, <code>regex_search</code> with groups and <code>regex_findall</code> return lists. Add <code>| first</code> to get one item: <code>{{ (users | selectattr('name', 'equalto', 'bob') | first).uid }}</code>.</p>
`,
    related: ['dict-object-has-no-attribute', '/filters/map', '/filters/first'],
  },
  {
    slug: 'conflicting-action-statements',
    title: 'conflicting action statements',
    summary: 'Fix the Ansible error "conflicting action statements": a task names two modules, usually because of bad indentation or a misspelled keyword.',
    expect: 'conflicting action statements',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Install and start nginx
      ansible.builtin.apt:
        name: nginx
      ansible.builtin.service:
        name: nginx
        state: started
`,
    },
    body: `
<p>Each task runs exactly one module. Ansible found two keys in one task that both look like modules, and the message names them.</p>

<h2>Common causes</h2>
<ul>
<li><strong>Two modules in one task</strong>, as above. Split them into two tasks.</li>
<li><strong>Missing <code>- </code></strong> before the second task, so it merged into the first.</li>
<li><strong>A misspelled task keyword</strong>, such as <code>whn:</code> or <code>notfy:</code>. Ansible doesn't recognise it, assumes it is a module, and then finds two.</li>
<li><strong>Wrong indentation</strong> of module options, so an option like <code>shell:</code> ends up at task level.</li>
</ul>

<h2>Fix</h2>
${pre(`
- name: Install nginx
  ansible.builtin.apt:
    name: nginx

- name: Start nginx
  ansible.builtin.service:
    name: nginx
    state: started
`)}
`,
    related: ['not-a-valid-attribute-for-a-play', 'couldnt-resolve-module-action'],
  },
  {
    slug: 'couldnt-resolve-module-action',
    title: "couldn't resolve module/action",
    summary: "Fix couldn't resolve module/action in Ansible: a misspelled module, a collection that isn't installed, or a module from a newer Ansible version.",
    expect: "couldn't resolve module/action",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Create the app user
      ansible.builtin.usr:
        name: app
`,
    },
    body: `
<p>Ansible couldn't find a module with that name. It doesn't say why, so check these in order.</p>

<h2>Causes and fixes</h2>
<ul>
<li><strong>A typo.</strong> <code>ansible.builtin.usr</code> instead of <code>ansible.builtin.user</code>. Check with <code>ansible-doc ansible.builtin.user</code>.</li>
<li><strong>The collection isn't installed.</strong> Modules outside <code>ansible.builtin</code> come from collections: <code>community.general.ufw</code> needs <code>ansible-galaxy collection install community.general</code>. Installing <code>ansible-core</code> instead of the full <code>ansible</code> package gives you no collections.</li>
<li><strong>Installed somewhere Ansible doesn't look.</strong> Compare <code>ansible-galaxy collection list</code> with <code>COLLECTIONS_PATHS</code> in <code>ansible --version</code> and <code>ansible-config dump</code>. A virtualenv or a different user is a common culprit.</li>
<li><strong>Missing a <code>requirements.yml</code> install</strong> in CI or AWX. Add the collection to <code>collections/requirements.yml</code>.</li>
<li><strong>Indentation</strong> that turned a module option into a task key. The "module" in the message is then something like <code>name</code> or <code>state</code>.</li>
</ul>
`,
    related: ['conflicting-action-statements', 'unsupported-parameters'],
  },
  {
    slug: 'not-a-valid-attribute-for-a-play',
    title: 'is not a valid attribute for a Play',
    summary: "Fix Ansible's 'X is not a valid attribute for a Play' error: a misspelled play keyword such as task:, or tasks written at the top level of a play file.",
    expect: 'is not a valid attribute for a Play',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  task:
    - name: Ping
      ansible.builtin.ping:
`,
    },
    body: `
<p>A play only accepts certain keys: <code>hosts</code>, <code>tasks</code>, <code>vars</code>, <code>roles</code>, <code>become</code>, <code>pre_tasks</code>, <code>handlers</code> and so on. The message names the one it doesn't know.</p>

<h2>Common causes</h2>
<ul>
<li><strong>A misspelled keyword</strong>: <code>task:</code>, <code>role:</code>, <code>handler:</code>, <code>var:</code>, <code>gather_fact:</code>.</li>
<li><strong>A task file run as a playbook.</strong> Files in <code>roles/x/tasks/</code> and files for <code>include_tasks</code> are lists of tasks. If you run one with <code>ansible-playbook</code>, each task is read as a play, and the module name is reported as an invalid play attribute.</li>
<li><strong>A module at play level</strong>, because the <code>tasks:</code> line is missing.</li>
</ul>

<h2>Fix</h2>
${pre(`
- hosts: all
  tasks:            # not task:
    - name: Ping
      ansible.builtin.ping:
`)}
<p>To run a task file on its own, wrap it in a play: <code>- hosts: all</code> with <code>tasks: - ansible.builtin.include_tasks: file.yml</code>.</p>
`,
    related: ['conflicting-action-statements', '/guides/ansible-playbook-execution-order'],
  },
  {
    slug: 'unsupported-parameters',
    title: 'Unsupported parameters for module',
    summary: 'Fix "Unsupported parameters for (module) module": an option name that is misspelled, belongs to another module, or was renamed, with how to list valid ones.',
    expect: 'Unsupported parameters for',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Create an empty file
      ansible.builtin.file:
        path: /tmp/a101-hello.txt
        state: touch
        permissions: "0644"
`,
    },
    body: `
<p>The module doesn't have an option with that name. The message lists the unknown ones and then every option the module does support, with aliases in brackets, so the right name is usually in that list. Here it is <code>mode</code>.</p>

<h2>Common causes</h2>
<ul>
<li><strong>A misspelled or guessed name</strong>: <code>permissions</code> instead of <code>mode</code>, <code>destination</code> instead of <code>dest</code>.</li>
<li><strong>A task keyword indented as a module option</strong>: <code>when</code>, <code>register</code>, <code>loop</code> or <code>become</code> one level too deep.</li>
<li><strong>A newer option on an older Ansible</strong>. Check the option's "added in" version on the module's docs page, against <code>ansible --version</code>.</li>
</ul>
<p>List a module's options with <code>ansible-doc ansible.builtin.copy</code>.</p>
`,
    related: ['missing-required-arguments', 'couldnt-resolve-module-action'],
  },
  {
    slug: 'missing-required-arguments',
    title: 'missing required arguments',
    summary: 'Fix "missing required arguments" in Ansible: which module option is required, and the indentation mistakes that make a set option look missing.',
    expect: 'missing required arguments',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Add a line
      ansible.builtin.lineinfile:
        line: "PermitRootLogin no"
`,
    },
    body: `
<p>The module needs an option you didn't give. The message names it, here <code>path</code>.</p>
<h2>Common causes</h2>
<ul>
<li><strong>It really is missing.</strong> Add it. <code>ansible-doc MODULE</code> marks required options with <code>=</code> (or in red).</li>
<li><strong>It is set but indented wrong</strong>, so it belongs to the task instead of the module.</li>
<li><strong>It is set from a variable that came out as <code>omit</code></strong>, through <code>default(omit)</code>. That removes the option entirely. See <a href="/guides/ansible-default-omit">default(omit)</a>.</li>
</ul>
`,
    related: ['unsupported-parameters', '/guides/ansible-default-omit'],
  },
  {
    slug: 'missing-quotes-around-template',
    title: 'We could be wrong, but this one looks like it might be an issue with missing quotes',
    summary: 'Why a value starting with {{ must be quoted in Ansible YAML, what the "missing quotes" hint after a YAML syntax error means, and how to quote templates correctly.',
    expect: 'missing quotes',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    app_dir: /srv/app
  tasks:
    - name: Show the directory
      ansible.builtin.debug:
        msg: {{ app_dir }}/current
`,
    },
    body: `
<p>In YAML, <code>{</code> at the start of a value begins a dictionary. So <code>msg: {{ app_dir }}/current</code> isn't a template to YAML; it is a broken dictionary, and the file doesn't load. The YAML error above the hint varies (often <a href="/errors/did-not-find-expected-key">did not find expected key</a>); the hint at the end is the useful part.</p>
<h2>Fix: quote any value that starts with {{</h2>
${pre(`
msg: "{{ app_dir }}/current"
`)}
<p>Quotes are only required when the value <em>starts</em> with <code>{{</code>. <code>msg: Path is {{ app_dir }}</code> works unquoted, but quoting every templated value is a simple rule that avoids the problem.</p>
<p>If the value itself contains double quotes, use single quotes outside: <code>msg: '{{ "a" if x else "b" }}'</code>, or a block scalar (<code>msg: &gt;-</code> on one line, the template on the next).</p>
`,
    related: ['mapping-values-not-allowed', 'template-error-expected-token'],
  },
  {
    slug: 'mapping-values-not-allowed',
    title: 'mapping values are not allowed in this context',
    summary: 'Fix the YAML error "mapping values are not allowed in this context" in Ansible: a colon followed by a space inside an unquoted value, or bad indentation.',
    expect: 'mapping values are not allowed in this context',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Show a message
      ansible.builtin.debug:
        msg: Note: this runs everywhere
`,
    },
    body: `
<p>This is a YAML parsing error, before Ansible looks at the content. YAML reads <code>key: value</code> wherever it sees a colon followed by a space, so a second <code>: </code> on the same line starts a mapping where one isn't allowed.</p>
<h2>Common causes</h2>
<ul>
<li><strong>A colon and space inside an unquoted value</strong>, as in <code>msg: Note: this runs</code>. Quote the value: <code>msg: "Note: this runs everywhere"</code>.</li>
<li><strong>Shell commands</strong> with <code>: </code> in them, such as <code>command: echo a: b</code>. Quote the whole value, or use a block scalar (<code>command: &gt;-</code> with the command on the next line).</li>
<li><strong>A key indented under a scalar value</strong>, for example module options at the wrong depth.</li>
</ul>
<p>The error points at the line and column, with a caret under the character; the real mistake is usually on that line or just above it.</p>
`,
    related: ['missing-quotes-around-template', 'did-not-find-expected-key'],
  },
  {
    slug: 'did-not-find-expected-key',
    title: 'did not find expected key',
    summary: 'Fix the YAML error "did not find expected key" in an Ansible playbook: text after a closing quote, as in "{{ dir }}"/app, or inconsistent indentation.',
    expect: 'did not find expected key',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    app_dir: /srv/app
  tasks:
    - name: Show the path
      ansible.builtin.debug:
        msg: "{{ app_dir }}"/current
`,
    },
    body: `
<p>A YAML parsing error. The parser was inside a mapping and found something that isn't a key where it expected one. The column in the message points at the first character it couldn't place.</p>
<h2>Common causes</h2>
<ul>
<li><strong>Text after a closing quote</strong>, as in <code>msg: "{{ app_dir }}"/current</code>. In YAML a quoted value ends at its closing quote; nothing may follow. Put the whole value inside the quotes: <code>msg: "{{ app_dir }}/current"</code>.</li>
<li><strong>A line indented one space more or less</strong> than its siblings.</li>
<li><strong>Tabs.</strong> YAML doesn't allow tab indentation; set your editor to insert spaces.</li>
</ul>
<p><code>ansible-playbook --syntax-check site.yml</code> or <code>yamllint</code> finds these without running anything.</p>
`,
    related: ['missing-quotes-around-template', 'did-not-find-expected-indicator', 'mapping-values-not-allowed'],
  },
  {
    slug: 'did-not-find-expected-indicator',
    title: "did not find expected '-' indicator",
    summary: "Fix the YAML error did not find expected '-' indicator in an Ansible playbook: a line inside a list that is indented less than the list item it belongs to.",
    expect: "did not find expected '-' indicator",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Show a message
      ansible.builtin.debug:
        msg: hello
     when: true
`,
    },
    body: `
<p>YAML was reading a list and found a line that is neither a new item (<code>- </code>) nor indented far enough to belong to the current one. Here <code>when:</code> is one space short of the task's other keys.</p>
<h2>Fix</h2>
<p>Line every key of a task up with the first key after the dash:</p>
${pre(`
    - name: Show a message
      ansible.builtin.debug:
        msg: hello
      when: true
`)}
<p>Editors that show indentation guides, or <code>yamllint</code>, make these easy to spot. Tabs cause the same error.</p>
`,
    related: ['did-not-find-expected-key', 'mapping-values-not-allowed'],
  },
  {
    slug: 'template-error-expected-token',
    title: "template error while templating string: expected token 'end of print statement'",
    summary: "Fix Ansible's 'template error while templating string' Jinja2 syntax errors such as expected token 'end of print statement', with the usual causes.",
    expect: 'template error while templating string',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    users: [alice, bob]
  tasks:
    - name: Count users
      ansible.builtin.debug:
        msg: "{{ users | length() users }}"
`,
    },
    body: `
<p>The Jinja2 inside <code>{{ }}</code> isn't valid syntax. Jinja read a complete expression and then found more text where it expected <code>}}</code>.</p>
<h2>Common causes</h2>
<ul>
<li><strong>Two expressions with nothing joining them.</strong> Join strings with <code>~</code>: <code>{{ name ~ '-' ~ env }}</code>.</li>
<li><strong>Python syntax Jinja doesn't have</strong>: f-strings, <code>x if y</code> without <code>else</code> inside a filter argument, <code>lambda</code>, list comprehensions. Use filters instead: <code>map</code>, <code>select</code>, <code>selectattr</code>.</li>
<li><strong>A variable name with a hyphen</strong>: <code>{{ my-var }}</code> is <code>my</code> minus <code>var</code>. Use <code>vars['my-var']</code> or rename it.</li>
<li><strong>Unbalanced quotes or brackets</strong> inside the expression.</li>
<li><strong>Nested braces</strong>: <code>{{ hostvars[{{ host }}] }}</code>. Inside <code>{{ }}</code> you are already in Jinja; write <code>{{ hostvars[host] }}</code>.</li>
</ul>
<p>Paste the expression into Ansible101's Jinja2 view to see where it breaks, with your own values.</p>
`,
    example: {
      path: '/jinja',
      yaml: '{{ users | length }}',
      facts: { users: ['alice', 'bob'] },
    },
    related: ['missing-quotes-around-template', '/guides/ansible-jinja2-filters'],
  },
  {
    slug: 'loop-requires-a-list',
    title: "Invalid data passed to 'loop', it requires a list",
    summary: "Fix Ansible's Invalid data passed to 'loop', it requires a list: loop over a dictionary with dict2items, a string with split, or a single item wrapped in a list.",
    expect: "Invalid data passed to 'loop', it requires a list",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    ports:
      http: 80
      https: 443
  tasks:
    - name: Open ports
      ansible.builtin.debug:
        msg: "{{ item }}"
      loop: "{{ ports }}"
`,
    },
    body: `
<p><code>loop</code> only accepts a list. The older <code>with_*</code> keywords converted values for you; <code>loop</code> doesn't.</p>
<h2>Fixes by type</h2>
${pre(`
# A dictionary: loop over its items
loop: "{{ ports | dict2items }}"         # item.key, item.value

# A comma-separated string
loop: "{{ hosts_csv | split(',') }}"

# Command output, one item per line
loop: "{{ result.stdout_lines }}"

# A single value that is sometimes a list
loop: "{{ [packages] | flatten }}"
`)}
`,
    example: {
      path: '/jinja',
      yaml: '{{ ports | dict2items }}',
      facts: { ports: { http: 80, https: 443 } },
    },
    related: ['/filters/dict2items', '/filters/split', '/filters/flatten'],
  },
  {
    slug: 'could-not-find-or-access',
    title: "Could not find or access file",
    summary: "Fix Ansible's Could not find or access 'file': where copy, template and include look for files relative to the playbook and role, and what remote_src changes.",
    expect: 'Could not find or access',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Install the config
      ansible.builtin.copy:
        src: app.conf
        dest: /tmp/a101-app.conf
`,
    },
    body: `
<p>A module that reads a file on the control node (<code>copy</code>, <code>template</code>, <code>include_vars</code>, <code>script</code>, a <code>file</code> lookup) couldn't find it. The full message lists every directory it searched, which is the quickest way to see what went wrong.</p>
<h2>Where Ansible looks</h2>
<ul>
<li>In a role: <code>roles/NAME/files/</code> for <code>copy</code> and <code>script</code>, <code>roles/NAME/templates/</code> for <code>template</code>, then other places inside the role.</li>
<li>In a playbook: <code>files/</code> or <code>templates/</code> next to the playbook, then the playbook's own directory.</li>
<li>A path starting with <code>/</code> is used as it is.</li>
</ul>
<h2>Common causes</h2>
<ul>
<li><strong>The file is on the remote host, not the control node.</strong> Add <code>remote_src: true</code> to <code>copy</code> or <code>unarchive</code>.</li>
<li><strong>The file is in <code>templates/</code> but used with <code>copy</code></strong>, or the other way round.</li>
<li><strong>Running from a different directory</strong> with a relative path that assumed the current directory. Relative paths are resolved against the playbook or role, not where you ran the command.</li>
</ul>
`,
    related: ['undefined-variable', '/modules/copy', '/modules/template'],
  },
  {
    slug: 'could-not-match-supplied-host-pattern',
    title: 'Could not match supplied host pattern, ignoring',
    summary: 'Why Ansible warns Could not match supplied host pattern and runs nothing: the --limit or hosts: pattern names a group or host that is not in the inventory.',
    expect: 'Could not match supplied host pattern',
    files: {
      'inventory.ini': `[web]
web-01 ansible_connection=local
web-02 ansible_connection=local
`,
      'site.yml': `- hosts: webservers
  gather_facts: false
  tasks:
    - ansible.builtin.ping:
`,
    },
    body: `
<p>The play's <code>hosts:</code> or your <code>--limit</code> names something that isn't in the inventory, so it matches nothing. Ansible only warns, then reports <em>skipping: no hosts matched</em>, which is easy to miss in CI.</p>
<h2>Common causes</h2>
<ul>
<li><strong>The group has a different name</strong>: <code>webservers</code> in the play, <code>web</code> in the inventory.</li>
<li><strong>The wrong inventory</strong>: no <code>-i</code>, so Ansible used <code>/etc/ansible/hosts</code>, or <code>ansible.cfg</code> points somewhere else. Check with <code>ansible-inventory --graph</code>.</li>
<li><strong>The inventory didn't parse</strong>. Look for <em>Unable to parse ... as an inventory source</em> above this warning.</li>
<li><strong>Pattern syntax</strong>: <code>web,db</code>, <code>web:&amp;prod</code> and <code>all:!staging</code> combine groups. See the <a href="/guides/ansible-limit-host-patterns">host patterns guide</a>.</li>
</ul>
<p>Paste your inventory into Ansible101's limit tester to see what a pattern matches as you type.</p>
`,
    example: {
      path: '/limits',
      mode: 'limits',
      yaml: '[web]\nweb-01\nweb-02\n\n[db]\ndb-01\n',
      limits: 'webservers',
    },
    related: ['/guides/ansible-limit-host-patterns'],
  },
  {
    slug: 'unable-to-parse-inventory',
    title: 'Unable to parse as an inventory source',
    summary: 'Fix Ansible warnings Unable to parse ... as an inventory source and provided hosts list is empty: a wrong path, a syntax error, or a disabled inventory plugin.',
    expect: 'Unable to parse',
    files: {
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - ansible.builtin.ping:
`,
    },
    args: ['-i', 'inventroy.ini', 'site.yml'],
    body: `
<p>Ansible couldn't read the inventory, so it carries on with only the implicit <code>localhost</code>, and a play for <code>all</code> or any group matches no hosts. Because these are warnings, the run still ends without an error, which is easy to miss in CI.</p>
<h2>Common causes</h2>
<ul>
<li><strong>The path doesn't exist</strong>, as with the typo above. Paths are relative to where you run the command.</li>
<li><strong>A syntax error</strong> in an INI or YAML inventory. Run <code>ansible-inventory -i FILE --list -vvv</code> to see why each plugin rejected it.</li>
<li><strong>A dynamic inventory file with the wrong name.</strong> Plugin configs must end in the name the plugin expects, such as <code>aws_ec2.yml</code> or <code>*.gcp.yml</code>, and the plugin must be enabled.</li>
<li><strong>A script inventory that isn't executable</strong> or prints invalid JSON.</li>
</ul>
`,
    example: {
      path: '/limits',
      mode: 'limits',
      yaml: '[web]\nweb-01\nweb-02\n\n[db]\ndb-01\n',
      limits: 'all',
    },
    related: ['could-not-match-supplied-host-pattern'],
  },
  {
    slug: 'non-zero-return-code',
    title: 'non-zero return code',
    summary: 'What Ansible means by non-zero return code from command or shell, how to read the real error in stderr, and how to allow expected exit codes with failed_when.',
    expect: 'non-zero return code',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Check for the app
      ansible.builtin.command: ls /opt/a101-not-here
`,
    },
    body: `
<p>The command ran and exited with a code other than 0, so Ansible marks the task failed. The message itself says nothing useful: the real error is in <code>stderr</code> in the same output.</p>
<h2>When the exit code is expected</h2>
<p>Many commands use non-zero codes for normal answers: <code>grep</code> returns 1 for "no match", <code>systemctl is-active</code> returns 3 for "inactive". Tell Ansible which codes are fine:</p>
${pre(`
- name: Is the app installed?
  ansible.builtin.command: ls /opt/app
  register: app_dir
  failed_when: app_dir.rc not in [0, 2]
  changed_when: false

- name: Install it
  ansible.builtin.include_tasks: install.yml
  when: app_dir.rc == 2
`)}
<p><code>ignore_errors: true</code> also works but still prints a red failure, which hides real problems in long runs.</p>
<h2>When it isn't</h2>
<ul>
<li>Run with <code>-v</code> to see full <code>stdout</code> and <code>stderr</code>.</li>
<li><strong>Works in your terminal but not in Ansible?</strong> <code>command</code> doesn't use a shell: no pipes, <code>&gt;</code>, <code>&amp;&amp;</code>, <code>~</code> or <code>$VAR</code>. Use <code>shell</code> for those. Ansible also doesn't load your <code>.bashrc</code>, so <code>PATH</code> may differ.</li>
<li>For file checks, <code>ansible.builtin.stat</code> is cleaner than <code>ls</code>.</li>
</ul>
`,
    related: ['/guides/ansible-when-task-skipped', '/modules/command', '/modules/shell'],
  },
  {
    slug: 'unexpected-templating-type-error',
    title: 'Unexpected templating type error occurred',
    summary: "Fix Ansible's Unexpected templating type error: mixing strings and numbers, or lists and strings, in Jinja2. How to convert with int, string and list.",
    expect: 'Unexpected templating type error occurred',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    base_port: "8000"
  tasks:
    - name: Pick a port
      ansible.builtin.debug:
        msg: "{{ base_port + 1 }}"
`,
    },
    body: `
<p>Jinja tried an operation on values of types that don't support it. The end of the message names the Python error, such as <code>can only concatenate str (not "int") to str</code>.</p>
<h2>Common causes</h2>
<ul>
<li><strong>A number stored as a string.</strong> Quoted YAML values, <code>-e key=value</code> extra vars, facts and command output are strings. Convert first: <code>{{ base_port | int + 1 }}</code>.</li>
<li><strong>Joining text with <code>+</code></strong> when one side is a number. Use <code>~</code>, which converts both: <code>{{ 'port-' ~ 8000 }}</code>.</li>
<li><strong>Adding a list and a string</strong>: <code>{{ packages + 'git' }}</code>. Wrap the string: <code>{{ packages + ['git'] }}</code>.</li>
</ul>
<p>Use <code>{{ x | type_debug }}</code> to see what type a value actually has.</p>
`,
    example: {
      path: '/jinja',
      yaml: '{{ base_port | int + 1 }}',
      facts: { base_port: '8000' },
    },
    related: ['/filters/int', '/filters/type_debug'],
  },
  {
    slug: 'conditional-check-failed',
    title: "The conditional check failed",
    summary: "Fix Ansible's The conditional check '...' failed: a when: that reads an undefined variable or a missing key, with safe patterns for registered results.",
    expect: 'The conditional check',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Restart if the config changed
      ansible.builtin.debug:
        msg: restarting
      when: config_result.changed
`,
    },
    body: `
<p>Ansible couldn't evaluate a <code>when:</code> (or <code>failed_when:</code>, <code>changed_when:</code>, <code>until:</code>). The part after <em>The error was</em> says why, most often that a variable is undefined.</p>
<h2>Common causes</h2>
<ul>
<li><strong>A registered variable from a task that didn't run</strong>, or ran on a different host, or that is spelled differently.</li>
<li><strong>A key missing from a registered result</strong>, for example <code>stdout</code> on a skipped task.</li>
<li><strong>An optional variable</strong> with no default.</li>
</ul>
<h2>Safe patterns</h2>
${pre(`
when: config_result is defined and config_result is changed
when: config_result is changed            # 'is changed' is false for skipped results
when: run_migrations | default(false) | bool
when: (result.stdout | default('')) is search('ready')
`)}
<p>Don't wrap <code>when:</code> in <code>{{ }}</code>. It is already an expression.</p>
`,
    example: {
      path: '/playbook',
      yaml: `- hosts: all
  gather_facts: false
  tasks:
    - name: Restart if the config changed
      ansible.builtin.debug:
        msg: restarting
      when: config_result.changed
`,
    },
    related: ['undefined-variable', '/guides/ansible-when-task-skipped', '/filters/bool'],
  },
  {
    slug: 'role-not-found',
    title: "the role was not found",
    summary: "Fix Ansible's the role 'x' was not found: where Ansible looks for roles, roles_path, collections, and installing roles from requirements.yml.",
    expect: 'was not found in',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  roles:
    - webserver
`,
    },
    body: `
<p>Ansible looked for the role in every role path and didn't find a directory with that name. The message lists the paths it searched.</p>
<h2>Where Ansible looks</h2>
<ul>
<li><code>roles/</code> next to the playbook.</li>
<li>The paths in <code>roles_path</code> (in <code>ansible.cfg</code> or <code>ANSIBLE_ROLES_PATH</code>); by default <code>~/.ansible/roles</code>, <code>/usr/share/ansible/roles</code> and <code>/etc/ansible/roles</code>.</li>
<li>Next to the playbook itself.</li>
<li>Inside collections, when the name is a full one like <code>namespace.collection.role</code>.</li>
</ul>
<h2>Common causes</h2>
<ul>
<li><strong>A role from Galaxy that isn't installed</strong> here (in CI, AWX, a new machine). Run <code>ansible-galaxy install -r requirements.yml</code>.</li>
<li><strong>The playbook moved</strong> into a subdirectory, so <code>roles/</code> is no longer next to it. Set <code>roles_path = ../roles</code> in <code>ansible.cfg</code>, or move the playbook back.</li>
<li><strong>A role from a collection used without its full name.</strong></li>
</ul>
`,
    related: ['couldnt-resolve-module-action', '/guides/ansible-playbook-execution-order'],
  },
]

export const ERRORS = [...BASE_ERRORS, ...MORE_ERRORS]
