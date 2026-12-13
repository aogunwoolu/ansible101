/**
 * More error pages. Same fields and rules as errors.js: `npm run
 * verify:errors` runs each project with real ansible-playbook and the page
 * quotes what it printed.
 */
import { pre } from './util.js'

const INV = 'localhost ansible_connection=local\n'

// Encrypted with ansible-vault, password "secret". Decrypts to hunter2.
const VAULTED = `db_password: !vault |
          $ANSIBLE_VAULT;1.1;AES256
          65393134373034303363636235363962613535623636363232386264633163323633613939343530
          3562616437323866336132663766353662396662626534360a643237356333396332383638633837
          63393331313163353563623963613063656332366331633462376239626566313236663734633137
          6635666264386536330a623437353030656332613434386634336562373630393064623763363631
          6462
`
const VAULT_PLAY = `- hosts: all
  gather_facts: false
  vars_files:
    - secrets.yml
  tasks:
    - name: Use the password
      ansible.builtin.debug:
        msg: "Connecting with {{ db_password }}"
`

export const MORE_ERRORS = [
  {
    slug: 'host-unreachable',
    title: 'UNREACHABLE! Failed to connect to the host via ssh',
    summary: 'What UNREACHABLE and "Failed to connect to the host via ssh" mean in Ansible, how to read the reason after ssh:, and how to fix connection refused, timed out, permission denied and host key errors.',
    expect: 'Failed to connect to the host via ssh',
    files: {
      'inventory.ini': 'web01 ansible_host=127.0.0.1 ansible_port=1 ansible_user=deploy\n',
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - ansible.builtin.ping:
`,
    },
    body: `
<p>UNREACHABLE means Ansible couldn't open a connection to the host, so no module ran there. It is not a task failure: the host is taken out of the rest of the play and counted under <code>unreachable</code> in the recap. The reason is the text after <code>ssh:</code>, which is what the <code>ssh</code> command itself printed.</p>

<h2>Read the reason</h2>
<table>
<thead><tr><th>ssh says</th><th>Usually means</th></tr></thead>
<tbody>
<tr><td>Connection refused</td><td>The host answered but nothing listens on that port. sshd isn't running, or <code>ansible_port</code> is wrong.</td></tr>
<tr><td>Connection timed out</td><td>Nothing answered: wrong IP, the host is down, or a firewall or security group drops port 22.</td></tr>
<tr><td>Permission denied (publickey,password)</td><td>The connection worked but login didn't: wrong <code>ansible_user</code>, the key isn't loaded or isn't in that user's <code>authorized_keys</code>.</td></tr>
<tr><td>Could not resolve hostname</td><td>DNS can't find the name. Check for a typo, or set <code>ansible_host</code> to the IP.</td></tr>
<tr><td>Host key verification failed</td><td>The host's key isn't in <code>known_hosts</code>, or it changed since you last connected (a rebuilt machine).</td></tr>
</tbody>
</table>

<h2>Find out what Ansible is actually doing</h2>
${pre(`
# Which address, port and user does Ansible use for this host?
ansible-inventory -i inventory.ini --host web01

# Try the same connection by hand
ssh -p 22 deploy@203.0.113.10

# See the exact ssh command Ansible runs
ansible -i inventory.ini web01 -m ping -vvv
`)}
<p>If the manual <code>ssh</code> works and Ansible doesn't, compare the user, port and key in the <code>-vvv</code> output with what you typed. A different <code>ansible_user</code> in <code>group_vars</code> or a <code>remote_user</code> in <code>ansible.cfg</code> is a common surprise.</p>

<h2>Fixes</h2>
<ul>
<li><strong>Refused:</strong> start sshd on the host, or set <code>ansible_port</code> to the port it listens on.</li>
<li><strong>Timed out:</strong> check <code>ansible_host</code>, that the machine is up, and that port 22 is open from where you run Ansible.</li>
<li><strong>Permission denied:</strong> set <code>ansible_user</code>, point <code>ansible_ssh_private_key_file</code> at the right key, or copy your key with <code>ssh-copy-id</code>.</li>
<li><strong>Host key:</strong> connect once by hand to accept it, or remove the old entry with <code>ssh-keygen -R HOST</code> after checking the machine really was rebuilt.</li>
</ul>
<p>To keep going past hosts that are down, put <code>ignore_unreachable: true</code> on a task or play. Without it, an unreachable host simply drops out and the other hosts carry on.</p>
`,
    related: ['sshpass-required', 'could-not-match-supplied-host-pattern', '/guides/ansible-limit-host-patterns'],
  },
  {
    slug: 'sshpass-required',
    title: "you must install the sshpass program",
    summary: "Why Ansible says to use the 'ssh' connection type with passwords you must install the sshpass program, and the two fixes: install sshpass, or switch to SSH keys.",
    expect: 'you must install the sshpass program',
    files: {
      'inventory.ini': 'web01 ansible_host=127.0.0.1 ansible_port=1 ansible_user=deploy ansible_password=secret\n',
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - ansible.builtin.ping:
`,
    },
    body: `
<p>A password was given for an SSH connection, through <code>ansible_password</code> (also spelled <code>ansible_ssh_pass</code>) or <code>-k</code>/<code>--ask-pass</code>. OpenSSH won't read a password from another program, so Ansible types it in with the <code>sshpass</code> tool, which isn't installed on the machine running Ansible.</p>

<h2>Fix 1: install sshpass on the control node</h2>
${pre(`
sudo apt install sshpass      # Debian, Ubuntu
sudo dnf install sshpass      # Fedora, RHEL (EPEL on older RHEL)
`)}
<p>It is needed where you run <code>ansible-playbook</code>, not on the managed hosts. If you run Ansible in a container or CI image, install it there.</p>
<p>Once it is installed you may hit the next check: <em>Using a SSH password instead of a key is not possible because Host Key checking is enabled and sshpass does not support this.</em> Connect to the host once by hand so its key lands in <code>known_hosts</code>.</p>

<h2>Fix 2: use SSH keys instead</h2>
${pre(`
ssh-keygen -t ed25519           # if you don't have a key yet
ssh-copy-id deploy@web01        # once per host
`)}
<p>Then remove <code>ansible_password</code> from the inventory. Keys are faster, don't leave a password in a file, and don't need <code>sshpass</code>.</p>
<p>If you must keep a password, don't store it in plain text: encrypt it with <code>ansible-vault encrypt_string</code>, or type it at run time with <code>--ask-pass</code>.</p>
`,
    related: ['host-unreachable', 'vault-no-secrets'],
  },
  {
    slug: 'item-is-undefined',
    title: "'item' is undefined",
    summary: "Why Ansible says 'item' is undefined: the task has no loop, the loop is indented under the module, or loop_var renamed it. How to find which, and fix it.",
    expect: "'item' is undefined",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Install packages
      ansible.builtin.debug:
        msg: "Installing {{ item }}"
`,
    },
    body: `
<p><code>item</code> only exists inside a task that has a <code>loop:</code> (or an older <code>with_items:</code> and friends). This task uses <code>{{ item }}</code> but Ansible doesn't see a loop on it.</p>

<h2>Common causes</h2>
<ul>
<li><strong>No loop at all.</strong> The loop was deleted or never added.</li>
<li><strong>The loop is indented under the module.</strong> Then it's a module option, not a task keyword. <code>loop:</code> must line up with <code>name:</code> and the module name.</li>
<li><strong><code>loop_control: loop_var</code> renamed it.</strong> With <code>loop_var: pkg</code> the variable is <code>pkg</code>, and <code>item</code> doesn't exist.</li>
<li><strong>Used in a different task.</strong> <code>item</code> doesn't outlive the loop. To use loop results later, <code>register</code> the task and read <code>result.results</code>.</li>
</ul>

<h2>Fix</h2>
${pre(`
- name: Install packages
  ansible.builtin.debug:
    msg: "Installing {{ item }}"
  loop:                # same indentation as name:
    - nginx
    - redis
`)}
<p>When an <code>include_tasks</code> runs in a loop and the included file has its own loops, give the outer loop its own name with <code>loop_control: { loop_var: outer_item }</code> so the two don't clash.</p>
`,
    example: {
      path: '/playbook',
      yaml: `- hosts: all
  gather_facts: false
  tasks:
    - name: Install packages
      ansible.builtin.debug:
        msg: "Installing {{ item }}"
      loop:
        - nginx
        - redis
`,
    },
    related: ['undefined-variable', 'loop-requires-a-list', 'list-object-has-no-attribute'],
  },
  {
    slug: 'found-tab-character',
    title: 'found a tab character that violate indentation',
    summary: "Fix the YAML error 'found a tab character that violate indentation' (or found character '\\t' that cannot start any token) in an Ansible playbook: YAML doesn't allow tabs for indentation.",
    expect: 'found a tab character that violate indentation',
    files: {
      'inventory.ini': INV,
      'site.yml': '- hosts: all\n  gather_facts: false\n  tasks:\n    - name: Say hello\n\tansible.builtin.debug:\n\t  msg: hello\n',
    },
    body: `
<p>YAML only allows spaces for indentation. A tab at the start of a line stops the file from loading, so nothing runs. Ansible points at the line and adds a hint once it spots the tab. Depending on where the tab is, the parser may word it as <em>found character '\\t' that cannot start any token</em> instead; the cause and fix are the same.</p>

<h2>Find the tabs</h2>
${pre(`
grep -nP '\\t' site.yml           # line numbers of every tab
cat -A site.yml | grep '\\^I'      # tabs show as ^I
`)}

<h2>Fix</h2>
<p>Replace each tab with spaces so the line lines up with its siblings. Ansible files conventionally use two spaces per level. Check the result by eye: replacing tabs blindly can produce the right characters at the wrong depth.</p>
<p>To stop it happening again, have your editor insert spaces in YAML files. An <code>.editorconfig</code> in the repository does this for most editors:</p>
${pre(`
[*.{yml,yaml}]
indent_style = space
indent_size = 2
`)}
<p><code>ansible-lint</code> and <code>yamllint</code> both catch tabs before you run anything. Ansible101 also reports YAML errors as you type.</p>
`,
    related: ['mapping-values-not-allowed', 'did-not-find-expected-key', 'did-not-find-expected-indicator'],
  },
  {
    slug: 'destination-directory-does-not-exist',
    title: 'Destination directory does not exist',
    summary: "Why Ansible's copy and template modules fail with Destination directory ... does not exist, and how to create the directory first with the file module.",
    expect: 'Destination directory /opt/myapp/conf does not exist',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Write the config
      ansible.builtin.copy:
        content: "port=8080\\n"
        dest: /opt/myapp/conf/app.conf
`,
    },
    body: `
<p><code>copy</code> and <code>template</code> write a file, but they don't create the directories above it. The path in the message is the directory that's missing on the managed host, not on your machine.</p>

<h2>Fix: create the directory first</h2>
${pre(`
- name: Create the config directory
  ansible.builtin.file:
    path: /opt/myapp/conf
    state: directory
    owner: myapp
    mode: '0755'

- name: Write the config
  ansible.builtin.copy:
    content: "port=8080\\n"
    dest: /opt/myapp/conf/app.conf
`)}
<p><code>state: directory</code> creates every missing parent, like <code>mkdir -p</code>, and does nothing if the directory is already there. Set <code>owner</code> and <code>mode</code> here rather than relying on defaults.</p>

<h2>Other things to check</h2>
<ul>
<li><strong>A typo in <code>dest</code>.</strong> The directory may exist under a slightly different name.</li>
<li><strong>The directory is made by a package</strong> that a later task installs. Move the install earlier.</li>
<li><strong>Copying a whole directory:</strong> with <code>src: files/conf/</code> (trailing slash) the contents go into <code>dest</code>, which then needs to exist; without the slash the directory itself is copied into <code>dest</code>.</li>
</ul>
`,
    related: ['could-not-find-or-access', '/guides/ansible-playbook-execution-order'],
  },
  {
    slug: 'hosts-field-required',
    title: "the field 'hosts' is required but was not set",
    summary: "Why ansible-playbook says the field 'hosts' is required but was not set: a play without hosts, a misspelt or mis-indented hosts line, or a tasks file run as a playbook.",
    expect: "the field 'hosts' is required but was not set",
    files: {
      'inventory.ini': INV,
      'site.yml': `- name: Configure web servers
  gather_facts: false
  tasks:
    - ansible.builtin.debug:
        msg: hello
`,
    },
    body: `
<p>Every play in a playbook needs <code>hosts:</code> to say which machines it runs on. Ansible checks this when it loads the file, so nothing runs.</p>

<h2>Common causes</h2>
<ul>
<li><strong>It's missing or misspelt.</strong> <code>host:</code> and <code>Hosts:</code> don't count.</li>
<li><strong>It's at the wrong indentation,</strong> so it belongs to something else. <code>hosts:</code> lines up with the play's <code>name:</code> and <code>tasks:</code>.</li>
<li><strong>A second play starts by accident.</strong> A stray <code>-</code> at the play's indentation level starts a new play, which has no hosts.</li>
<li><strong>A tasks file run with ansible-playbook.</strong> Files under <code>tasks/</code> are lists of tasks, not plays. Run them from a play with <code>import_tasks</code> or <code>include_tasks</code>, or through a role.</li>
</ul>

<h2>Fix</h2>
${pre(`
- name: Configure web servers
  hosts: web
  gather_facts: false
  tasks:
    - ansible.builtin.debug:
        msg: hello
`)}
<p><code>hosts:</code> takes a pattern: a group, a host, <code>all</code>, or combinations such as <code>web:&amp;production</code>. See <a href="/guides/ansible-limit-host-patterns">host patterns</a>.</p>
`,
    related: ['not-a-valid-attribute-for-a-play', 'could-not-match-supplied-host-pattern', '/guides/ansible-limit-host-patterns'],
  },
  {
    slug: 'no-module-action-detected',
    title: 'no module/action detected in task',
    summary: "Why Ansible says no module/action detected in task: the task has keywords like name and when but no module, often because the module line is missing, commented out or mis-indented.",
    expect: 'no module/action detected in task',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Install nginx
      when: ansible_os_family == "Debian"
`,
    },
    body: `
<p>A task needs exactly one module (or action) to run, such as <code>ansible.builtin.apt</code> or <code>ansible.builtin.debug</code>. This task has only keywords, like <code>name</code> and <code>when</code>, so Ansible doesn't know what to do with it. The line in the message is the start of the task.</p>

<h2>Common causes</h2>
<ul>
<li><strong>The module line is missing or commented out.</strong> Commenting out a module but keeping <code>name</code> and <code>when</code> leaves an empty task.</li>
<li><strong>A <code>block:</code>, <code>include_tasks:</code> or <code>import_tasks:</code> keyword is missing or misspelt,</strong> so the nested tasks hang off nothing.</li>
<li><strong>The module is indented too deep</strong> and has become part of another key's value.</li>
</ul>

<h2>Fix</h2>
${pre(`
- name: Install nginx
  ansible.builtin.apt:
    name: nginx
  when: ansible_os_family == "Debian"
`)}
<p>If the task should do nothing for now, delete it, or use <code>ansible.builtin.meta: noop</code> as a placeholder.</p>
`,
    related: ['conflicting-action-statements', 'couldnt-resolve-module-action', 'did-not-find-expected-indicator'],
  },
  {
    slug: 'invalid-variable-name-in-register',
    title: "Invalid variable name in 'register' specified",
    summary: "Why Ansible rejects a register name like uptime-result: variable names may only contain letters, numbers and underscores and can't start with a number.",
    expect: "Invalid variable name in 'register' specified: 'uptime-result'",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Check uptime
      ansible.builtin.command: uptime
      register: uptime-result
`,
    },
    body: `
<p>A registered result becomes a variable, so its name has to be a valid variable name: letters, numbers and underscores, not starting with a number. A hyphen is the usual culprit, because Jinja2 would read <code>uptime-result</code> as <code>uptime</code> minus <code>result</code>.</p>

<h2>Fix</h2>
${pre(`
- name: Check uptime
  ansible.builtin.command: uptime
  register: uptime_result
  changed_when: false
`)}
<p>Names that are Python keywords, such as <code>class</code> or <code>for</code>, are rejected too.</p>
<p>The same rules apply to variables created with <code>set_fact</code>, which fails with <em>The variable name '...' is not valid</em>, and to inventory group names, where Ansible only warns: see <a href="/errors/invalid-characters-in-group-names">invalid characters in group names</a>.</p>
`,
    related: ['invalid-characters-in-group-names', 'undefined-variable'],
  },
  {
    slug: 'recursive-loop-detected',
    title: 'recursive loop detected in template string',
    summary: 'Why Ansible reports a recursive loop detected in template string (maximum recursion depth exceeded): a variable is defined using itself. How to set defaults and append to values without it.',
    expect: 'recursive loop detected in template string',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    app_port: "{{ app_port | default(8080) }}"
  tasks:
    - name: Show the port
      ansible.builtin.debug:
        msg: "{{ app_port }}"
`,
    },
    body: `
<p>Ansible variables are templates that are worked out when they're used, not when they're defined. <code>app_port: "{{ app_port | default(8080) }}"</code> says "app_port is whatever app_port is", so working it out means working it out again, forever. Python gives up at its recursion limit, which is why the same line repeats so many times before the real message at the end.</p>

<h2>Common versions of this</h2>
${pre(`
app_port: "{{ app_port | default(8080) }}"        # setting a default
path: "{{ path }}:/opt/app/bin"                    # appending to a value
packages: "{{ packages + ['git'] }}"               # adding to a list
`)}

<h2>Fixes</h2>
<ul>
<li><strong>For a default, put it where defaults go.</strong> A role's <code>defaults/main.yml</code> or <code>group_vars/all.yml</code> with <code>app_port: 8080</code>; anything with higher precedence overrides it. See <a href="/guides/ansible-variable-precedence">variable precedence</a>.</li>
<li><strong>Or use two names.</strong> <code>app_port_default: 8080</code> and <code>{{ app_port | default(app_port_default) }}</code> where you use it.</li>
<li><strong>To build on an existing value, use <code>set_fact</code>.</strong> It works the template out once, right away, so it can safely refer to the old value:</li>
</ul>
${pre(`
- name: Add git to the package list
  ansible.builtin.set_fact:
    packages: "{{ packages + ['git'] }}"
`)}
`,
    related: ['undefined-variable', '/filters/default', '/guides/ansible-variable-precedence'],
  },
  {
    slug: 'vars-must-be-a-dictionary',
    title: 'Vars in a Play must be specified as a dictionary',
    summary: "Fix Ansible's Vars in a Play must be specified as a dictionary: vars: takes name: value pairs, not a list. vars_files is the one that takes a list.",
    expect: 'Vars in a Play must be specified as a dictionary',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    - app_port
    - app_user
  tasks:
    - ansible.builtin.debug:
        msg: "{{ app_port }}"
`,
    },
    body: `
<p><code>vars:</code> expects a mapping of names to values. Here it's a list of bare names, with no values, so the playbook doesn't load. (A list of <code>- name: value</code> items is accepted by ansible-core 2.17, but the plain mapping below is the form to use.)</p>

<h2>Fix</h2>
${pre(`
  vars:
    app_port: 8080
    app_user: deploy
`)}
<p>The keywords that do take lists are easy to mix up with it:</p>
<ul>
<li><code>vars_files:</code> is a list of file names.</li>
<li><code>vars_prompt:</code> is a list of prompts.</li>
<li><code>roles:</code> and <code>tasks:</code> are lists.</li>
</ul>
<p>Task-level and block-level <code>vars:</code> follow the same rule as play vars: name and value pairs.</p>
`,
    related: ['not-a-valid-attribute-for-a-play', 'mapping-values-not-allowed', '/guides/ansible-variable-precedence'],
  },
  {
    slug: 'none-has-no-attribute',
    title: "'None' has no attribute",
    summary: "Why Ansible says 'None' has no attribute: a YAML key with nothing after the colon is null, not an empty dictionary. How to spot it and guard with default and or.",
    expect: "'None' has no attribute 'port'",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    database:
      # port: 5432
  tasks:
    - name: Show the port
      ansible.builtin.debug:
        msg: "{{ database.port }}"
`,
    },
    body: `
<p>In YAML a key with nothing after it is <code>null</code>, which is <code>None</code> in Ansible. Here every line under <code>database:</code> is commented out, so <code>database</code> is <code>None</code>, and <code>None</code> has no attributes. It looks like <a href="/errors/dict-object-has-no-attribute">'dict object' has no attribute</a>, but the variable isn't a dictionary at all.</p>

<h2>Where None comes from</h2>
<ul>
<li><strong>An empty key</strong>, often because its children were commented out, as above.</li>
<li><strong>A filter that found nothing.</strong> <code>regex_search</code> returns <code>None</code> when there's no match, so <code>(out | regex_search('v(\\\\d+)', '\\\\1'))[0]</code> fails on output that doesn't match.</li>
<li><strong>An empty vars file.</strong> A <code>group_vars</code> file that only has comments defines nothing, but a key in it left blank is <code>None</code>.</li>
</ul>

<h2>Fixes</h2>
${pre(`
# Say what you mean in YAML: an empty dictionary
database: {}

# Guard the lookup: or replaces None, then default fills the key
msg: "{{ (database or {}).port | default(5432) }}"

# default() only replaces None when you pass true as the second argument
msg: "{{ (database | default({}, true)).port | default(5432) }}"
`)}
<p>Plain <code>default(...)</code> doesn't help on its own here: <code>database</code> is defined, it's just <code>None</code>.</p>
`,
    example: {
      path: '/jinja',
      yaml: '{{ (database or {}).port | default(5432) }}',
      facts: { database: null },
    },
    related: ['dict-object-has-no-attribute', 'undefined-variable', '/filters/default', '/filters/regex_search'],
  },
  {
    slug: 'assertion-failed',
    title: 'Assertion failed',
    summary: "What Ansible's Assertion failed means, how to read assertion and evaluated_to in the output, and how to write asserts with fail_msg that say what's wrong.",
    expect: 'Assertion failed',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    workers: 0
  tasks:
    - name: Check settings
      ansible.builtin.assert:
        that:
          - workers > 0
`,
    },
    body: `
<p>An <code>assert</code> task checks each condition in <code>that:</code> in order, and fails on the first one that isn't true. <code>assertion</code> is the condition that failed and <code>evaluated_to</code> is what it came out as. <em>Assertion failed</em> is just the default message.</p>

<h2>Make the failure say what's wrong</h2>
${pre(`
- name: Check settings
  ansible.builtin.assert:
    that:
      - workers is number
      - workers > 0
    fail_msg: "workers must be a number above 0, got {{ workers }}"
    success_msg: "workers = {{ workers }}"
    quiet: true
`)}
<ul>
<li><code>fail_msg</code> replaces <em>Assertion failed</em>. It can use variables.</li>
<li>Conditions are raw Jinja2, without <code>{{ }}</code>, like <code>when:</code>.</li>
<li>Put the type check first. <code>workers &gt; 0</code> with <code>workers: "4"</code> from <code>-e</code> compares a string with a number and gives a different error.</li>
<li><code>quiet: true</code> hides the output when everything passes.</li>
</ul>
<p>Asserts at the start of a play catch bad input before anything changes on the hosts, which is easier to recover from than a failure halfway through.</p>
`,
    related: ['conditional-check-failed', '/tests/number', '/filters/mandatory'],
  },
  {
    slug: 'playbook-could-not-be-found',
    title: 'the playbook could not be found',
    summary: 'Why ansible-playbook says ERROR! the playbook: ... could not be found: the path is relative to your current directory. How to check the name, extension and directory.',
    expect: 'the playbook: deploy.yml could not be found',
    args: ['-i', 'inventory.ini', 'deploy.yml'],
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - ansible.builtin.debug:
        msg: hello
`,
    },
    body: `
<p><code>ansible-playbook</code> looks for the file relative to the directory you run it from, not relative to <code>ansible.cfg</code> or the inventory. Here the project has <code>site.yml</code> but the command asked for <code>deploy.yml</code>.</p>

<h2>Check</h2>
<ul>
<li><strong>The directory.</strong> Run <code>pwd</code> and <code>ls</code>. In CI, the job may start in the repository root while the playbooks live in a subdirectory.</li>
<li><strong>The extension.</strong> <code>.yml</code> and <code>.yaml</code> are different files.</li>
<li><strong>The spelling and case.</strong> <code>Site.yml</code> and <code>site.yml</code> are different files on Linux.</li>
</ul>

<h2>Fix</h2>
${pre(`
cd ~/ansible && ansible-playbook -i inventory.ini site.yml
# or
ansible-playbook -i ~/ansible/inventory.ini ~/ansible/site.yml
`)}
<p>Files the playbook refers to, such as <code>vars_files</code>, templates and roles, are found relative to the playbook's own directory, so running it by a full path from elsewhere works.</p>
`,
    related: ['could-not-find-or-access', 'role-not-found', 'unable-to-parse-inventory'],
  },
  {
    slug: 'vault-no-secrets',
    title: 'Attempting to decrypt but no vault secrets found',
    summary: 'Why Ansible says Attempting to decrypt but no vault secrets found: the playbook uses vault-encrypted data but no vault password was given. The ways to pass one.',
    expect: 'Attempting to decrypt but no vault secrets found',
    files: {
      'inventory.ini': INV,
      'secrets.yml': VAULTED,
      'site.yml': VAULT_PLAY,
    },
    body: `
<p>Something the play reads is encrypted with Ansible Vault, here the <code>db_password</code> in <code>secrets.yml</code>, and Ansible wasn't given a password to decrypt it. Encrypted values are only decrypted when used, so the play can get as far as the first task that needs one.</p>

<h2>Give Ansible the password</h2>
${pre(`
# Type it in
ansible-playbook site.yml --ask-vault-pass

# From a file (keep it out of git, chmod 600)
ansible-playbook site.yml --vault-password-file ~/.vault_pass

# Or set it once
export ANSIBLE_VAULT_PASSWORD_FILE=~/.vault_pass
`)}
<p>Or in <code>ansible.cfg</code>:</p>
${pre(`
[defaults]
vault_password_file = ~/.vault_pass
`)}
<p>A password file can also be a script that prints the password, which is how you read it from a password manager or a CI secret.</p>
<p>With more than one vault password, label them with vault IDs: <code>--vault-id dev@prompt --vault-id prod@~/.vault_prod</code>.</p>
`,
    related: ['vault-decryption-failed', 'sshpass-required'],
  },
  {
    slug: 'vault-decryption-failed',
    title: 'Decryption failed (no vault secrets were found that could decrypt)',
    summary: 'Why Ansible Vault says Decryption failed (no vault secrets were found that could decrypt): the password is wrong, or the data was encrypted with a different one.',
    expect: 'Decryption failed',
    args: ['-i', 'inventory.ini', '--vault-password-file', 'vault-pass.txt', 'site.yml'],
    files: {
      'inventory.ini': INV,
      'vault-pass.txt': 'not-the-password\n',
      'secrets.yml': VAULTED,
      'site.yml': VAULT_PLAY,
    },
    body: `
<p>Ansible was given a vault password, but it isn't the one this data was encrypted with. Unlike <a href="/errors/vault-no-secrets">no vault secrets found</a>, the password is there, it's just wrong for this file or value.</p>

<h2>Common causes</h2>
<ul>
<li><strong>A typo,</strong> or a password file with something extra in it. A password file is read as-is apart from surrounding whitespace, so check for stray characters.</li>
<li><strong>Different passwords for different environments.</strong> The file was encrypted with the production password and you passed the staging one.</li>
<li><strong>Vault IDs that don't line up.</strong> Data encrypted with <code>--vault-id prod@...</code> needs the <code>prod</code> password among the ones you pass.</li>
</ul>

<h2>Check which password works</h2>
${pre(`
ansible-vault view secrets.yml --ask-vault-pass
head -1 secrets.yml     # $ANSIBLE_VAULT;1.2;AES256;prod  shows the vault ID, if one was used
`)}
<p>For a value encrypted inline with <code>encrypt_string</code>, the header is on the line after <code>!vault |</code>.</p>
<p>To move a file to a new password: <code>ansible-vault rekey secrets.yml</code>.</p>
`,
    related: ['vault-no-secrets'],
  },
  {
    slug: 'handler-not-found',
    title: "The requested handler was not found in either the main handlers list nor in the listening handlers list",
    summary: "Why Ansible says the requested handler was not found: notify must match a handler's name or listen topic exactly, including case. How to find the mismatch.",
    expect: "The requested handler 'Restart nginx' was not found",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Write the config
      ansible.builtin.command: echo changed
      notify: Restart nginx
  handlers:
    - name: restart nginx
      ansible.builtin.debug:
        msg: restarting
`,
    },
    body: `
<p>A task notified a handler by a name that no handler has. Here the task says <code>Restart nginx</code> and the handler is called <code>restart nginx</code>: the match is exact, so case counts. Ansible only checks when the notification happens, so the error appears on the first run where that task reports a change, which can be long after the typo was made.</p>

<h2>Common causes</h2>
<ul>
<li><strong>Case or spelling.</strong> Compare the two strings character by character, including trailing spaces.</li>
<li><strong>A variable in the handler's name.</strong> Handler names are worked out before the tasks run, so they can't depend on facts or <code>set_fact</code> values. Keep handler names plain.</li>
<li><strong>The handler lives in a role that isn't part of this play,</strong> or in a file that isn't imported.</li>
<li><strong>It was renamed</strong> and some <code>notify:</code> lines weren't updated.</li>
</ul>

<h2>Fix</h2>
<p>Make the names identical, or give the handler a <code>listen</code> topic and notify that. Topics let several handlers react to one notification, and let you rename handlers without touching every task:</p>
${pre(`
handlers:
  - name: Restart nginx
    ansible.builtin.service:
      name: nginx
      state: restarted
    listen: nginx config changed

tasks:
  - name: Write the config
    ansible.builtin.template:
      src: nginx.conf.j2
      dest: /etc/nginx/nginx.conf
    notify: nginx config changed
`)}
<p>See <a href="/guides/ansible-handlers">the handlers guide</a> for when handlers run and the other reasons one doesn't.</p>
`,
    related: ['couldnt-resolve-module-action', '/tests/changed'],
  },
  {
    slug: 'invalid-characters-in-group-names',
    title: 'Invalid characters were found in group names but not replaced',
    summary: "What Ansible's warning Invalid characters were found in group names but not replaced means, why hyphens in group names cause trouble in templates, and how to fix it.",
    expect: 'Invalid characters were found in group names',
    files: {
      'inventory.ini': '[web-servers]\nlocalhost ansible_connection=local\n',
      'site.yml': `- hosts: web-servers
  gather_facts: false
  tasks:
    - name: Count the web servers
      ansible.builtin.debug:
        msg: "{{ groups['web-servers'] | length }} web servers"
`,
    },
    body: `
<p>A group name in the inventory has a character that isn't allowed in a variable name, most often a hyphen, a dot or a space. This is only a warning: the group still works in <code>hosts:</code> and <code>--limit</code>, and the play above runs. Add <code>-vvvv</code> to see which groups and characters it means.</p>

<h2>Why it matters</h2>
<p>Group names are used as variable names in places, and a hyphen reads as a minus sign in Jinja2. <code>{{ groups.web-servers }}</code> means <code>groups.web</code> minus <code>servers</code>. The bracket form <code>{{ groups['web-servers'] }}</code> works, but it's easy to forget.</p>

<h2>Fixes</h2>
<ul>
<li><strong>Rename the group</strong> with underscores: <code>[web_servers]</code>. Update <code>hosts:</code> lines, <code>group_vars/</code> file names and <code>--limit</code> patterns to match.</li>
<li><strong>Or let Ansible rename them</strong> by setting this in <code>ansible.cfg</code>. Invalid characters become underscores, so everything that refers to the group must use the new name:</li>
</ul>
${pre(`
[defaults]
force_valid_group_names = always
`)}
<p>The other values are <code>never</code> (the default: warn, don't replace), <code>ignore</code> (don't replace, don't warn) and <code>silently</code> (replace without a warning).</p>
`,
    related: ['invalid-variable-name-in-register', 'unable-to-parse-inventory', 'could-not-match-supplied-host-pattern'],
  },
]
