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
    slug: 'conditional-jinja2-delimiters',
    title: 'conditional statements should not include jinja2 templating delimiters',
    summary: "Why Ansible warns that conditional statements should not include jinja2 templating delimiters such as {{ }}: when: is already a template. Remove the braces; in ansible-core 2.19 it matters more.",
    expect: 'conditional statements should not include jinja2 templating',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    run_migrations: true
  tasks:
    - name: Run migrations
      ansible.builtin.debug:
        msg: migrating
      when: "{{ run_migrations }}"
`,
    },
    body: `
<p><code>when:</code>, <code>failed_when:</code>, <code>changed_when:</code> and <code>until:</code> are already Jinja2 expressions. Ansible evaluates them as if they were inside <code>{{ }}</code>, so adding the braces yourself templates the value twice. Ansible 2.17 warns and carries on.</p>

<h2>Fix</h2>
${pre(`
when: run_migrations
when: run_migrations | bool          # if it can come from -e as a string
when: env == 'prod' and not skip_db
`)}
<p>The same goes for the items under <code>assert</code>'s <code>that:</code>.</p>

<h2>Why it's worth fixing</h2>
<ul>
<li><strong>Double templating can change the meaning.</strong> The value is templated into text first, and that text is then evaluated as an expression. A string value that happens to look like an expression gets evaluated.</li>
<li><strong>It's a security problem with outside data.</strong> If the value comes from a command or an API, someone who controls that text controls the condition.</li>
<li><strong>ansible-core 2.19 stops accepting it.</strong> Templates in conditionals are no longer evaluated as before. See the <a href="/guides/ansible-core-2-19-upgrade">2.19 upgrade guide</a>.</li>
</ul>
<p>If you need a variable to hold a whole condition, that is the one case the braces seemed to solve. Write the expression out in the <code>when:</code> instead, or compute a boolean with <code>set_fact</code> first.</p>
`,
    related: ['conditional-check-failed', '/filters/bool', '/guides/ansible-when-task-skipped', '/guides/ansible-core-2-19-upgrade'],
  },
  {
    slug: 'file-lookup-not-found',
    title: "The 'file' lookup had an issue accessing the file",
    summary: "Why Ansible's file lookup can't find a file: lookups run on the control node and search relative to the playbook or role, not the remote host. How to see the paths searched.",
    expect: "The 'file' lookup had an issue accessing the file 'files/motd.txt'",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Show the message of the day
      ansible.builtin.debug:
        msg: "{{ lookup('ansible.builtin.file', 'files/motd.txt') }}"
`,
    },
    body: `
<p>Lookups run on the machine running Ansible, not on the managed host. <code>lookup('file', ...)</code> reads a local file, searched for relative to the playbook (or the role, inside a role). The file wasn't in any of the places Ansible looked.</p>

<h2>See where it looked</h2>
${pre('ansible-playbook site.yml -vvvvv')}
<p>The output lists every path tried. Inside a role, a bare name like <code>motd.txt</code> is looked for in the role's <code>files/</code> directory first; outside a role, relative to the playbook's directory and its <code>files/</code> directory.</p>

<h2>Common causes</h2>
<ul>
<li><strong>The file is on the remote host.</strong> Lookups can't read it. Use <code>ansible.builtin.slurp</code> and <a href="/filters/b64decode">b64decode</a>, or <code>command: cat</code> with <code>register</code>.</li>
<li><strong>The path is relative to the wrong place.</strong> Running <code>ansible-playbook</code> from another directory doesn't change where lookups search, but moving the playbook does.</li>
<li><strong>A typo or the wrong case</strong> in the file name.</li>
</ul>

<h2>Fixes</h2>
${pre(`
# Path from the playbook's directory
msg: "{{ lookup('ansible.builtin.file', playbook_dir ~ '/files/motd.txt') }}"

# Don't fail if it's missing
msg: "{{ lookup('ansible.builtin.file', 'motd.txt', errors='ignore') | default('none', true) }}"

# A file on the managed host
- ansible.builtin.slurp:
    src: /etc/motd
  register: motd
- ansible.builtin.debug:
    msg: "{{ motd.content | b64decode }}"
`)}
`,
    related: ['could-not-find-or-access', 'playbook-could-not-be-found', '/filters/b64decode', '/modules/slurp'],
  },
  {
    slug: 'sudo-password-required',
    title: 'sudo: a password is required (MODULE FAILURE)',
    summary: "Why an Ansible task with become: true fails with sudo: a password is required, Missing sudo password or MODULE FAILURE, and how to pass the become password safely.",
    expect: 'sudo: a password is required',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Check who we run as
      ansible.builtin.command: whoami
      become: true
`,
    },
    body: `
<p>The task uses <code>become: true</code>, so Ansible runs it through <code>sudo</code>. The user Ansible logs in as needs a password for sudo, and none was given. Here it shows up as <em>MODULE FAILURE</em> with the real reason in <code>module_stderr</code>; over SSH the same problem is often reported as <em>Missing sudo password</em>.</p>

<h2>Give Ansible the password</h2>
${pre(`
# Type it at the start of the run
ansible-playbook site.yml --ask-become-pass     # short form: -K
`)}
<p>Or set <code>ansible_become_password</code> for the hosts that need it, encrypted with Vault so it isn't in plain text:</p>
${pre(`
# group_vars/web/vault.yml, encrypted with ansible-vault
ansible_become_password: "the password"
`)}
<p>Then run with <code>--ask-vault-pass</code>. See <a href="/errors/vault-no-secrets">no vault secrets found</a> for the ways to pass that one.</p>

<h2>Or don't need one</h2>
<p>For a dedicated automation user, allow passwordless sudo on the managed hosts, for example in <code>/etc/sudoers.d/ansible</code>, edited with <code>visudo -f</code>:</p>
${pre('deploy ALL=(ALL) NOPASSWD: ALL')}
<p>Narrow it to the commands you need if your security policy requires it, though Ansible's modules run through Python, so command-level limits are hard to get right.</p>

<h2>Check the basics</h2>
<ul>
<li><strong>Is the user allowed to sudo at all?</strong> Log in as them and run <code>sudo -v</code>.</li>
<li><strong>The password is the login user's,</strong> not root's (unless <code>become_method</code> is <code>su</code>).</li>
<li><strong>Does the task need root?</strong> Put <code>become: true</code> only on the tasks that do, not the whole play.</li>
</ul>
`,
    related: ['host-unreachable', 'sshpass-required', 'vault-no-secrets'],
  },
  {
    slug: 'str-object-has-no-attribute',
    title: "'AnsibleUnsafeText object' has no attribute ('str object' has no attribute)",
    summary: "Why Ansible says 'AnsibleUnsafeText object', 'AnsibleUnicode object' or 'str object' has no attribute: the value is text, usually JSON in stdout that was never parsed. Fix it with from_json.",
    expect: "'ansible.utils.unsafe_proxy.AnsibleUnsafeText object' has no attribute 'version'",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Ask the app for its status
      ansible.builtin.command:
        argv: [echo, '{"version": "1.2.0", "healthy": true}']
      register: info
      changed_when: false

    - name: Show the version
      ansible.builtin.debug:
        msg: "{{ info.stdout.version }}"
`,
    },
    body: `
<p>The value before the dot is a string, and strings don't have your keys. Most often it is command output that contains JSON: <code>stdout</code> is always text, even when the text is JSON.</p>
<p>The class name in the message depends on where the string came from. Task results such as <code>stdout</code> are <em>AnsibleUnsafeText</em>, Ansible's marker for text that must not be templated again. A string written in a YAML file is reported as <em>'ansible.parsing.yaml.objects.AnsibleUnicode object' has no attribute</em> instead. Elsewhere it can be plain <em>'str object'</em>. All three are strings, and the cause and fixes are the same.</p>

<h2>Fix: parse it first</h2>
${pre(`
msg: "{{ (info.stdout | from_json).version }}"

# Parse once, use many times
- ansible.builtin.set_fact:
    app_info: "{{ info.stdout | from_json }}"
- ansible.builtin.debug:
    msg: "{{ app_info.version }}, healthy: {{ app_info.healthy }}"
`)}
<p>The brackets matter: <code>info.stdout | from_json.version</code> applies the filter to the wrong thing.</p>

<h2>Other causes</h2>
<ul>
<li><strong>YAML output:</strong> use <a href="/filters/from_yaml">from_yaml</a>.</li>
<li><strong>The uri module</strong> already parses JSON responses into <code>result.json</code>. Use that, not <code>result.content</code>.</li>
<li><strong>A variable set from <code>-e key=value</code></strong> is a string. Pass structured data as JSON: <code>-e '{"app": {"version": "1.2"}}'</code>.</li>
<li><strong>Looping over a string</strong>, so <code>item</code> is one character or one name rather than a dictionary.</li>
</ul>
`,
    example: {
      path: '/jinja',
      yaml: '{{ (info.stdout | from_json).version }}',
      facts: { info: { stdout: '{"version": "1.2.0", "healthy": true}' } },
    },
    related: ['dict-object-has-no-attribute', 'list-object-has-no-attribute', '/filters/from_json', '/guides/ansible-register-variables', '/modules/uri'],
  },
  {
    slug: 'found-unknown-escape-character',
    title: 'found unknown escape character',
    summary: "Fix the YAML error found unknown escape character in Ansible: a backslash inside double quotes, usually a regex like \\d or a Windows path. Use single quotes or double the backslash.",
    expect: 'found unknown escape character',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    host: "web01"
  tasks:
    - name: Strip the number
      ansible.builtin.debug:
        msg: "{{ host | regex_replace('\\d+', '') }}"
`,
    },
    body: `
<p>In a YAML string in double quotes, a backslash starts an escape sequence like <code>\\n</code> or <code>\\t</code>. <code>\\d</code> isn't one, so the file doesn't load. It comes up with regular expressions (<code>\\d</code>, <code>\\s</code>, <code>\\w</code>, <code>\\.</code>) and Windows paths (<code>C:\\Users</code>).</p>

<h2>Fixes</h2>
${pre(`
# 1. Double the backslash inside double quotes
msg: "{{ host | regex_replace('\\\\d+', '') }}"

# 2. Use a character class and avoid the backslash
msg: "{{ host | regex_replace('[0-9]+', '') }}"

# 3. Single quotes in YAML don't process escapes
#    (then use double quotes inside the expression)
msg: '{{ host | regex_replace("\\d+", "") }}'

# A Windows path
dest: 'C:\\Temp\\app.conf'
`)}
<p>Inside single-quoted YAML a backslash is just a backslash. The only special thing there is the single quote itself, written as two: <code>'it''s'</code>.</p>
<p>The <a href="/filters/regex_replace">regex_replace</a> and <a href="/filters/regex_search">regex_search</a> pages show the escaping that works, checked in Ansible.</p>
`,
    related: ['missing-quotes-around-template', 'mapping-values-not-allowed', '/filters/regex_replace', '/filters/regex_escape', '/modules/lineinfile', '/modules/replace'],
  },
  {
    slug: 'found-a-duplicate-dict-key',
    title: 'found a duplicate dict key. Using last defined value only',
    summary: "Why Ansible warns found a duplicate dict key ... Using last defined value only: the same key appears twice in one mapping, and the first value is silently dropped.",
    expect: 'found a duplicate dict key (name)',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Install nginx
      name: Install the web server
      ansible.builtin.debug:
        msg: installing
`,
    },
    body: `
<p>The same key appears twice in one mapping. YAML keeps only the last one, so the first value is thrown away. Here the task has two <code>name:</code> lines and runs as <code>Install the web server</code>. The play still runs, which is why this is easy to ignore, but the dropped value is often something you meant to keep.</p>

<h2>Where it happens</h2>
<ul>
<li><strong>A task with two module options of the same name</strong>, after copying a line and editing only one.</li>
<li><strong>Two <code>when:</code> lines</strong> on one task: only the last condition applies. Combine them in a list, which means all must be true.</li>
<li><strong>A vars file</strong> that sets the same variable twice, sometimes hundreds of lines apart.</li>
<li><strong>Two module names in one task</strong> gives a different error: <a href="/errors/conflicting-action-statements">conflicting action statements</a>.</li>
</ul>

<h2>Fix</h2>
${pre(`
- name: Install nginx
  ansible.builtin.debug:
    msg: installing
  when:
    - ansible_os_family == "Debian"
    - install_web | bool
`)}
<p>The warning gives the file, line and column of the mapping and the key that's duplicated. <code>yamllint</code> reports these as errors, which catches them before a run.</p>
`,
    related: ['conflicting-action-statements', 'mapping-values-not-allowed'],
  },
  {
    slug: 'found-variable-using-reserved-name',
    title: 'Found variable using reserved name',
    summary: "Why Ansible warns Found variable using reserved name: port, name, environment and other playbook keywords can't safely be used as variable names. Rename them.",
    expect: 'Found variable using reserved name: port',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    port: 8080
  tasks:
    - name: Show the port
      ansible.builtin.debug:
        msg: "Listening on {{ port }}"
`,
    },
    body: `
<p>Some names are playbook keywords: <code>port</code>, <code>name</code>, <code>environment</code>, <code>serial</code>, <code>become</code>, <code>tags</code>, <code>vars</code> and others that you can put on a play, block or task. A variable with one of those names can clash with the keyword. Ansible warns and carries on, and in simple cases like this one the value still works.</p>

<h2>Why rename it anyway</h2>
<ul>
<li><strong><code>port</code> is the keyword for the connection port.</strong> Setting it as a variable is confusing at best, and it's easy to end up affecting the connection rather than your app.</li>
<li><strong><code>environment</code> is the keyword for environment variables</strong> of a task. A variable called <code>environment</code> holding <code>prod</code> invites mistakes.</li>
<li><strong>The warning repeats on every run</strong> and hides warnings that matter.</li>
</ul>

<h2>Fix</h2>
<p>Prefix variables with what they belong to. In roles, prefix with the role name; that also avoids clashes between roles.</p>
${pre(`
vars:
  app_port: 8080
  app_env: prod
  nginx_worker_processes: 4
`)}
`,
    related: ['invalid-variable-name-in-register', 'invalid-characters-in-group-names', '/guides/ansible-variable-precedence'],
  },
  {
    slug: 'unexpected-end-of-template',
    title: 'Unexpected end of template. Jinja was looking for the following tags',
    summary: "Fix Ansible's template error Unexpected end of template. Jinja was looking for the following tags: 'endif' or 'endfor': a block in a .j2 template isn't closed.",
    expect: 'Unexpected end of template',
    files: {
      'inventory.ini': INV,
      'templates/nginx.conf.j2': `server {
  listen {{ http_port }};
{% if enable_tls %}
  listen 443 ssl;
}
`,
      'site.yml': `- hosts: all
  gather_facts: false
  vars:
    http_port: 80
    enable_tls: true
  tasks:
    - name: Write the nginx config
      ansible.builtin.template:
        src: nginx.conf.j2
        dest: /tmp/nginx.conf
`,
    },
    body: `
<p>A <code>{% if %}</code>, <code>{% for %}</code> or other block in the template is opened but never closed, so Jinja2 reached the end of the file still waiting for it. The message names the tags it would have accepted and the block that's still open.</p>

<h2>Fix</h2>
${pre(`
server {
  listen {{ http_port }};
{% if enable_tls %}
  listen 443 ssl;
{% endif %}
}
`)}
<p>Every <code>{% if %}</code> needs <code>{% endif %}</code>, every <code>{% for %}</code> needs <code>{% endfor %}</code>, every <code>{% block %}</code> or <code>{% macro %}</code> its <code>end</code> tag.</p>

<h2>Finding the open block in a long template</h2>
<ul>
<li><strong>The message doesn't give a line number</strong> for the missing end tag. Count the openers and closers: <code>grep -c '{%-\\? *if ' t.j2</code> against <code>grep -c 'endif' t.j2</code>.</li>
<li><strong>Look for a typo in the end tag:</strong> <code>{% end if %}</code> or <code>{% endfi %}</code> doesn't close anything, and produces a different error about an unknown tag.</li>
<li><strong>Check for <code>{%</code> in the file's own content,</strong> for example in a config format that uses the same characters. Wrap that part in <code>{% raw %}...{% endraw %}</code>.</li>
</ul>
<p>The task output also shows the start of the template text after <code>String:</code>, which tells you which file it was when a role has several.</p>
`,
    related: ['template-error-expected-token', 'could-not-find-or-access', 'missing-quotes-around-template', '/modules/template'],
  },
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
    related: ['sshpass-required', 'could-not-match-supplied-host-pattern', '/guides/ansible-limit-host-patterns', '/modules/wait_for'],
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
    related: ['could-not-find-or-access', '/guides/ansible-playbook-execution-order', '/modules/file', '/modules/copy'],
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
    related: ['dict-object-has-no-attribute', 'undefined-variable', '/filters/default', '/filters/regex_search', '/modules/debug'],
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
    related: ['conditional-check-failed', '/tests/number', '/filters/mandatory', '/modules/assert'],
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
  {
    slug: 'value-of-state-must-be-one-of',
    title: 'value of state must be one of',
    summary: "Fix Ansible's value of state must be one of: … got: present. Each module has its own list of states; the file module has no present, for example. How to find the right one.",
    expect: 'value of state must be one of',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Create the app directory
      ansible.builtin.file:
        path: /tmp/a101-state-demo
        state: present
`,
    },
    body: `
<p>A module option only accepts certain values, and the message lists them. <code>state: present</code> works for packages and users, but the <a href="/modules/file"><code>file</code></a> module has no <code>present</code>: it wants <code>directory</code>, <code>file</code>, <code>touch</code>, <code>link</code>, <code>hard</code> or <code>absent</code>.</p>

<h2>Fix</h2>
${pre(`
- name: Create the app directory
  ansible.builtin.file:
    path: /opt/app
    state: directory
`)}
<p>Read the allowed values straight from the message, or ask <code>ansible-doc</code>:</p>
${pre('ansible-doc ansible.builtin.file   # look for "state" and its choices')}

<h2>States that trip people up</h2>
<table>
<thead><tr><th>Module</th><th>Valid states</th></tr></thead>
<tbody>
<tr><td>file</td><td>directory, file, touch, link, hard, absent</td></tr>
<tr><td>apt, dnf, package</td><td>present, absent, latest (apt also: build-dep, fixed)</td></tr>
<tr><td>service, systemd</td><td>started, stopped, restarted, reloaded</td></tr>
<tr><td>lineinfile, blockinfile</td><td>present, absent</td></tr>
</tbody>
</table>
<p>The same message appears for any option with fixed choices, such as <code>method</code> on <a href="/modules/uri"><code>uri</code></a>. The option name is in the message.</p>
`,
    related: ['unsupported-parameters', 'missing-required-arguments', '/modules/file'],
  },
  {
    slug: 'src-or-content-required',
    title: 'src (or content) is required',
    summary: "Why Ansible's copy module fails with src (or content) is required: the task has dest but nothing to copy, often because src was misspelt or indented under another key.",
    expect: 'src (or content) is required',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Install the config
      ansible.builtin.copy:
        dest: /tmp/a101-app.conf
        mode: '0644'
`,
    },
    body: `
<p><a href="/modules/copy"><code>copy</code></a> needs something to write: a file from the project in <code>src</code>, or text in <code>content</code>. The task only says where it goes.</p>

<h2>Common causes</h2>
<ul>
<li><strong>The line is missing or misspelt</strong>: <code>source:</code> or <code>scr:</code>.</li>
<li><strong>It's indented under another key</strong>, so <code>copy</code> never sees it.</li>
<li><strong>A variable for the content is empty</strong>: <code>content: "{{ config }}"</code> with <code>config</code> set to an empty string passes nothing.</li>
<li><strong>You meant <a href="/modules/template"><code>template</code></a></strong>, which takes <code>src</code> from <code>templates/</code>.</li>
</ul>

<h2>Fix</h2>
${pre(`
- name: Install the config
  ansible.builtin.copy:
    src: app.conf          # files/app.conf next to the playbook or role
    dest: /etc/app/app.conf
    mode: '0644'
`)}
`,
    related: ['could-not-find-or-access', 'missing-required-arguments', '/modules/copy'],
  },
  {
    slug: 'unable-to-change-directory',
    title: 'Unable to change directory before execution',
    summary: "Why a command or shell task fails with Unable to change directory before execution: [Errno 2] No such file or directory: the chdir path doesn't exist on the managed host.",
    expect: 'Unable to change directory before execution',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Run the migrations
      ansible.builtin.command:
        cmd: ./migrate
        chdir: /opt/app
`,
    },
    body: `
<p>The task asked to run from <code>chdir</code>, and that directory isn't there on the managed host, so Ansible stopped before running the command.</p>

<h2>Common causes</h2>
<ul>
<li><strong>An earlier step that creates it didn't run</strong> on this host: a skipped <code>git</code> clone, an <code>unarchive</code> with a different <code>dest</code>, or a deploy that failed.</li>
<li><strong>A typo or a templated path</strong> that came out wrong. Print it with <a href="/modules/debug"><code>debug</code></a>.</li>
<li><strong>Thinking of your own machine.</strong> <code>chdir</code> is on the managed host.</li>
</ul>

<h2>Fix</h2>
${pre(`
- name: Make sure the directory exists
  ansible.builtin.file:
    path: /opt/app
    state: directory

- name: Run the migrations
  ansible.builtin.command:
    cmd: ./migrate
    chdir: /opt/app
`)}
<p>If the directory should already be there, check for it with <a href="/modules/stat"><code>stat</code></a> and fail with a clear message instead.</p>
`,
    related: ['no-such-file-or-directory', 'non-zero-return-code', '/modules/command'],
  },
  {
    slug: 'no-such-file-or-directory',
    title: "[Errno 2] No such file or directory (command module)",
    summary: "Why Ansible's command module fails with [Errno 2] No such file or directory: b'kubectl': the program isn't installed or isn't on the PATH Ansible uses. How to check and fix it.",
    expect: "[Errno 2] No such file or directory: b'kubectl'",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: List the pods
      ansible.builtin.command: kubectl get pods
`,
    },
    body: `
<p><a href="/modules/command"><code>command</code></a> runs a program directly, and the first word, here <code>kubectl</code>, wasn't found. The program isn't installed on the managed host, or it's somewhere that isn't on the PATH Ansible gets.</p>

<h2>Why it works in your terminal but not in Ansible</h2>
<ul>
<li><strong>A different PATH.</strong> Ansible's SSH session doesn't read your interactive shell's startup files, so directories added in <code>~/.bashrc</code> (like <code>~/.local/bin</code> or <code>/usr/local/go/bin</code>) aren't there.</li>
<li><strong>A different user.</strong> With <code>become</code>, the program must be on root's PATH.</li>
<li><strong>A different host.</strong> It's installed on your laptop, not the server.</li>
</ul>

<h2>Fixes</h2>
${pre(`
# Use the full path
- ansible.builtin.command: /usr/local/bin/kubectl get pods

# Or set PATH for the task
- ansible.builtin.command: kubectl get pods
  environment:
    PATH: "/usr/local/bin:{{ ansible_env.PATH }}"

# Or install it first
- ansible.builtin.package:
    name: kubectl
`)}
<p>With <a href="/modules/shell"><code>shell</code></a> the same mistake gives exit code 127 and <em>not found</em> instead: see <a href="/errors/command-not-found">command not found</a>.</p>
`,
    related: ['command-not-found', 'non-zero-return-code', '/modules/command'],
  },
  {
    slug: 'command-not-found',
    title: '/bin/sh: 1: …: not found (rc 127)',
    summary: "Why an Ansible shell task fails with /bin/sh: 1: kubectl: not found and rc 127: the shell couldn't find the program. Usually PATH or the program isn't installed.",
    expect: 'kubectl: not found',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: List the pods
      ansible.builtin.shell: kubectl get pods
`,
    },
    body: `
<p>Return code 127 is the shell saying it couldn't find the command. The <code>stderr</code> names it. The causes are the same as for <a href="/errors/no-such-file-or-directory">[Errno 2] No such file or directory</a> with <code>command</code>: the program isn't installed, or it's not on the PATH Ansible's session gets.</p>

<h2>Check</h2>
${pre(`
ansible web -m ansible.builtin.shell -a 'echo $PATH; command -v kubectl'
`)}
<p>That runs in the same kind of session as your playbook, so it shows the PATH the task really sees.</p>

<h2>Fix</h2>
${pre(`
- ansible.builtin.shell: kubectl get pods
  environment:
    PATH: "/usr/local/bin:{{ ansible_env.PATH }}"
`)}
<p>Or call it by its full path. If the command doesn't need shell features (pipes, redirects), use <a href="/modules/command"><code>command</code></a> instead.</p>
`,
    related: ['no-such-file-or-directory', 'non-zero-return-code', '/modules/shell'],
  },
  {
    slug: 'destination-not-writable',
    title: 'Destination /etc not writable',
    summary: "Why Ansible's copy or template module fails with Destination /etc not writable: the login user can't write there. Add become: true, or write somewhere the user owns.",
    expect: 'Destination /etc not writable',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Write the app config
      ansible.builtin.copy:
        content: "port=8080\\n"
        dest: /etc/a101-app.conf
`,
    },
    body: `
<p>The user Ansible logs in as doesn't have permission to write into the directory. System directories like <code>/etc</code>, <code>/usr</code> and <code>/opt</code> need root.</p>

<h2>Fix: become root for the task</h2>
${pre(`
- name: Write the app config
  ansible.builtin.copy:
    content: "port=8080\\n"
    dest: /etc/app.conf
  become: true
`)}
<p>Put <code>become: true</code> on the tasks that need it, or on the play. If sudo needs a password, run with <code>-K</code>; see <a href="/errors/sudo-password-required">sudo: a password is required</a>.</p>
<p>If the file belongs to an application user, set <code>owner</code> and <code>group</code> too, so the app can read it after root writes it.</p>
`,
    related: ['permission-denied', 'sudo-password-required', '/modules/copy'],
  },
  {
    slug: 'permission-denied',
    title: '[Errno 13] Permission denied',
    summary: "Why an Ansible task fails with [Errno 13] Permission denied: the login user can't read or write the path. How become, owner and mode fix it.",
    expect: '[Errno 13] Permission denied',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Create the marker file
      ansible.builtin.file:
        path: /etc/a101-setup-done
        state: touch
`,
    },
    body: `
<p>The operating system refused the read or write: the user Ansible runs as doesn't have permission on that path. The path is at the end of the message.</p>

<h2>Common causes</h2>
<ul>
<li><strong>A system path without <code>become</code>.</strong> Add <code>become: true</code> to the task.</li>
<li><strong>A <code>become_user</code> that can't reach it</strong>, such as an app user trying to write into root's directory.</li>
<li><strong>A file the task itself made unreadable</strong> with a strict <code>mode</code> or the wrong <code>owner</code> in an earlier run.</li>
<li><strong>SELinux or AppArmor</strong>, when the Unix permissions look right. Check the audit log on the host.</li>
</ul>

<h2>Fix</h2>
${pre(`
- name: Create the marker file
  ansible.builtin.file:
    path: /var/lib/app/.setup-done
    state: touch
    owner: app
    mode: '0644'
  become: true
`)}
`,
    related: ['destination-not-writable', 'sudo-password-required', '/modules/file'],
  },
  {
    slug: 'lineinfile-destination-does-not-exist',
    title: 'Destination … does not exist ! (lineinfile)',
    summary: "Why Ansible's lineinfile fails with Destination /etc/app/extra.conf does not exist !: it edits existing files. Add create: true, or make the file first.",
    expect: 'does not exist !',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Turn off debug logging
      ansible.builtin.lineinfile:
        path: /tmp/a101-missing/extra.conf
        line: debug=false
`,
    },
    body: `
<p><a href="/modules/lineinfile"><code>lineinfile</code></a> edits a file that already exists, and this one doesn't. The <code>rc</code> of 257 in the result is Ansible's own code for this case, not a program's exit status.</p>

<h2>Fixes</h2>
${pre(`
# Create the file if it's missing (its directory must exist)
- ansible.builtin.lineinfile:
    path: /etc/app/extra.conf
    line: debug=false
    create: true
    mode: '0644'
`)}
<p>If the file is meant to be created by a package or an earlier task, the real problem is that the earlier step didn't run. Check the run order, and whether a <code>when:</code> skipped it, with Ansible101.</p>
<p>If you're writing the whole file anyway, <a href="/modules/copy"><code>copy</code></a> or <a href="/modules/template"><code>template</code></a> is simpler than building it line by line.</p>
`,
    related: ['destination-directory-does-not-exist', '/modules/lineinfile', '/modules/blockinfile'],
  },
  {
    slug: 'ansibleundefinedvariable',
    title: "AnsibleUndefinedVariable: '…' is undefined (in a template)",
    summary: "Why the template module fails with AnsibleUndefinedVariable: 'app_port' is undefined: the .j2 file uses a variable the host doesn't have. How to find it and give it a value or a default.",
    expect: "AnsibleUndefinedVariable: 'app_port' is undefined",
    files: {
      'inventory.ini': INV,
      'templates/app.conf.j2': 'port={{ app_port }}\nworkers={{ app_workers | default(2) }}\n',
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Write the app config
      ansible.builtin.template:
        src: app.conf.j2
        dest: /tmp/a101-app.conf
`,
    },
    body: `
<p>This is the template version of <a href="/errors/undefined-variable">undefined variable</a>. The <code>.j2</code> file uses <code>app_port</code>, and nothing gives that host a value. The task line points at the <a href="/modules/template"><code>template</code></a> task, not the line in the template, so search the template for the name.</p>

<h2>Fixes</h2>
${pre(`
# Set it where every host that renders the template will see it
# group_vars/all.yml
app_port: 8080

# Or give it a fallback in the template
port={{ app_port | default(8080) }}

# Or make the requirement explicit, with a readable message
port={{ app_port | mandatory('Set app_port in group_vars') }}
`)}
<p>A role's <code>defaults/main.yml</code> is the usual home for values a template needs. See <a href="/guides/ansible-variable-precedence">variable precedence</a> for where else a value can come from.</p>
`,
    related: ['undefined-variable', 'unexpected-end-of-template', '/filters/default', '/filters/mandatory', '/modules/template'],
  },
  {
    slug: 'failed-to-create-temporary-directory',
    title: 'Failed to create temporary directory',
    summary: "Why Ansible says Failed to create temporary directory. In some cases, you may have been able to authenticate and did not have permissions on the target directory, and how to fix remote_tmp.",
    expect: 'Failed to create temporary directory',
    files: {
      'inventory.ini': 'localhost ansible_connection=local ansible_remote_tmp=/proc/ansible/tmp\n',
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - ansible.builtin.ping:
`,
    },
    body: `
<p>Before running a module, Ansible makes a temporary directory on the managed host (by default under <code>~/.ansible/tmp</code>) and copies the module into it. Here that failed, so the host is marked UNREACHABLE even though the connection worked. In this example <code>ansible_remote_tmp</code> points somewhere nothing can be written.</p>

<h2>Common causes</h2>
<ul>
<li><strong>The home directory is full, read-only or missing.</strong> Check <code>df -h ~</code> and <code>ls -ld ~</code> as the login user.</li>
<li><strong><code>remote_tmp</code> is set to a path the user can't write</strong>, in <code>ansible.cfg</code> or an inventory variable.</li>
<li><strong><code>/tmp</code> mounted <code>noexec</code></strong>, if <code>remote_tmp</code> points there: the directory is made but modules can't run from it.</li>
<li><strong>Becoming another user</strong>, where that user can't use the login user's temporary files.</li>
</ul>

<h2>Fix</h2>
${pre(`
# ansible.cfg
[defaults]
remote_tmp = /tmp/.ansible/tmp
`)}
<p>Or for one group of hosts, set <code>ansible_remote_tmp</code> in their <code>group_vars</code>. The full command that failed is in the message; run it by hand on the host to see the real error.</p>
`,
    related: ['host-unreachable', 'permission-denied'],
  },
  {
    slug: 'could-not-find-the-requested-service',
    title: 'Could not find the requested service',
    summary: "Why Ansible's service or systemd module fails with Could not find the requested service myapp: host: the unit file doesn't exist yet, or has another name.",
    expect: 'Could not find the requested service myapp',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Start the app
      ansible.builtin.service:
        name: myapp
        state: started
`,
    },
    body: `
<p>There's no service by that name on the managed host. The service manager doesn't know <code>myapp</code>.</p>

<h2>Common causes</h2>
<ul>
<li><strong>The package or unit file isn't installed yet.</strong> The task that installs it is later in the play, was skipped by a <code>when:</code>, or failed on this host.</li>
<li><strong>The name differs between distributions</strong>: <code>apache2</code> on Debian and Ubuntu, <code>httpd</code> on Red Hat; <code>ssh</code> versus <code>sshd</code>.</li>
<li><strong>You installed a unit file but systemd hasn't read it.</strong> Use <code>ansible.builtin.systemd</code> with <code>daemon_reload: true</code>.</li>
</ul>

<h2>Fix</h2>
${pre(`
- name: Install the unit file
  ansible.builtin.template:
    src: myapp.service.j2
    dest: /etc/systemd/system/myapp.service
  become: true

- name: Start the app
  ansible.builtin.systemd:
    name: myapp
    state: started
    enabled: true
    daemon_reload: true
  become: true
`)}
<p>To pick the right name per OS, set it in <code>group_vars</code> or choose it from <code>ansible_facts['os_family']</code>. See <a href="/guides/ansible-facts">facts</a>.</p>
`,
    related: ['no-package-matching', '/guides/ansible-playbook-execution-order', '/guides/ansible-facts'],
  },
  {
    slug: 'no-package-matching',
    title: "No package matching '…' is available",
    summary: "Why Ansible's apt module says No package matching 'docker-ce' is available: the package isn't in any configured repository, the cache is stale, or the name is wrong.",
    expect: "No package matching 'docker-ce' is available",
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - name: Install Docker
      ansible.builtin.apt:
        name: docker-ce
`,
    },
    body: `
<p>apt looked in the package lists it has and found nothing by that name. <code>docker-ce</code> is a common example: it comes from Docker's own repository, which a fresh Ubuntu doesn't have.</p>

<h2>Common causes</h2>
<ul>
<li><strong>The repository isn't added.</strong> Add it, with its signing key, before installing.</li>
<li><strong>The package lists are old.</strong> A just-added repository needs <code>update_cache: true</code>.</li>
<li><strong>The name is different on this distribution or release</strong>, such as <code>docker.io</code> in Ubuntu's own archive.</li>
</ul>

<h2>Fix</h2>
${pre(`
- name: Add Docker's signing key
  ansible.builtin.get_url:
    url: https://download.docker.com/linux/ubuntu/gpg
    dest: /etc/apt/keyrings/docker.asc
    mode: '0644'
  become: true

- name: Add Docker's repository
  ansible.builtin.apt_repository:
    repo: "deb [signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu {{ ansible_facts['distribution_release'] }} stable"
  become: true

- name: Install Docker
  ansible.builtin.apt:
    name: docker-ce
    update_cache: true
  become: true
`)}
<p>Check the name on the host first with <code>apt-cache policy docker-ce</code>: no <em>Candidate</em> means apt can't install it.</p>
`,
    related: ['could-not-find-the-requested-service', '/modules/get_url'],
  },
  {
    slug: 'unable-to-retrieve-file-contents',
    title: 'Unable to retrieve file contents (import_tasks)',
    summary: "Why ansible-playbook stops with ERROR! Unable to retrieve file contents. Could not find or access tasks/setup.yml: an import_tasks or include path is wrong. How paths are resolved.",
    expect: 'Unable to retrieve file contents',
    files: {
      'inventory.ini': INV,
      'site.yml': `- hosts: all
  gather_facts: false
  tasks:
    - ansible.builtin.import_tasks: tasks/setup.yml
`,
    },
    body: `
<p><code>import_tasks</code> reads its file when the playbook loads, and the file isn't where the path says. Because it's an import, nothing runs. With <code>include_tasks</code> the same mistake only fails when that task is reached, with <a href="/errors/could-not-find-or-access">Could not find or access</a>.</p>

<h2>How the path is resolved</h2>
<ul>
<li>In a playbook: relative to the playbook's directory.</li>
<li>In a role: relative to the role's <code>tasks/</code> directory, so <code>import_tasks: setup.yml</code>, not <code>tasks/setup.yml</code>.</li>
<li>In a file that was itself imported: relative to that file's directory first, then the playbook's.</li>
</ul>

<h2>Fix</h2>
<p>Check the spelling, the extension (<code>.yml</code> or <code>.yaml</code>) and the directory, then use the path relative to the file doing the import. To see every file a playbook pulls in, in order, open it in Ansible101: missing files are flagged in the run order with the path it expected.</p>
`,
    related: ['could-not-find-or-access', 'role-not-found', '/guides/ansible-playbook-execution-order'],
  },
]
