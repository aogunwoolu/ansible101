/**
 * Module reference: one page per commonly used module at /modules/<name>.
 *
 * Every example is run by `npm run verify:modules` with real ansible-playbook,
 * twice, and the pages quote both runs: the first shows what changes (with
 * --diff), the second shows whether the task is idempotent. Examples use
 * realistic paths (/etc, /srv, /opt, /var, /run); the verifier runs them under
 * a throwaway root in /tmp and maps the paths back.
 *
 * Fields:
 *   name, fqcn, group, summary (meta description), intro (HTML)
 *   params   [[name, description]] for the options people actually use
 *   examples [{ title, task (YAML of one or more tasks), files?, project?,
 *              verbose?, expect?, note? }]
 *       files    system files that exist before the run, by real path
 *       project  files next to the playbook (templates/, files/, vars/)
 *       verbose  run with -v, to show a command's output
 *       expect   'changed' | 'ok' | 'failed' for the first run (checked)
 *   notes    HTML list items
 *   related  other module names, guide/filter/error links
 */

export const MODULE_GROUPS = [
  { id: 'files', icon: 'FileText', name: 'Files and templates', note: 'Write, edit and inspect files on the managed host.' },
  { id: 'commands', icon: 'SquareTerminal', name: 'Commands', note: 'Run programs and scripts when no module does the job.' },
  { id: 'network', icon: 'Globe', name: 'Downloads, APIs and waiting', note: 'Fetch files, call HTTP APIs and wait for things to be ready.' },
  { id: 'logic', icon: 'Variable', name: 'Variables and checks', note: 'Set and load variables, print them, and stop the play when something is wrong.' },
]

const CONF = '# app.conf\nport=8080\nworkers=2\nlog_level=info\n'

export const MODULES = [
  // ───────────────────────────────────────────────────────────── files
  {
    name: 'copy', fqcn: 'ansible.builtin.copy', group: 'files',
    summary: 'Copy a file from the control node to managed hosts, or write one from a string. Examples with mode, backup and validate, each run twice in real Ansible.',
    intro: `<p><code>copy</code> puts a file on the managed host. Give it <code>src</code> to send a file from your project, or <code>content</code> to write text directly. It compares checksums first, so a second run with the same file reports <code>ok</code> and changes nothing.</p>`,
    params: [
      ['dest', 'Path on the managed host. Required. Ends with / to copy into a directory.'],
      ['src', 'File or directory on the control node, looked up in files/ next to the playbook or role.'],
      ['content', 'Text to write instead of src. Use with dest set to a file path.'],
      ['mode', "Permissions, quoted: '0644'. Unquoted 0644 is read as an octal number."],
      ['owner / group', 'Who owns the file. Changing these needs become.'],
      ['backup', 'Keep a timestamped copy of the old file when it changes.'],
      ['remote_src', 'src is already on the managed host: copy from there instead.'],
      ['validate', 'Command to check the new file before it replaces the old one; %s is its path.'],
    ],
    examples: [
      { title: 'Write a file from a string', expect: 'changed',
        files: { '/etc/app/.keep': '' },
        task: `- name: Write the app config
  ansible.builtin.copy:
    dest: /etc/app/app.conf
    content: |
      port=8080
      workers=4
    mode: '0644'` },
      { title: 'Copy a file from the project', expect: 'changed',
        project: { 'files/motd': 'Managed by Ansible. Changes here will be overwritten.\n' },
        task: `- name: Install the login message
  ansible.builtin.copy:
    src: motd
    dest: /etc/motd
    mode: '0644'` },
      { title: 'Replace a file, keeping a backup', expect: 'changed',
        files: { '/etc/app/app.conf': CONF },
        task: `- name: Update the app config
  ansible.builtin.copy:
    dest: /etc/app/app.conf
    content: |
      # app.conf
      port=9090
      workers=2
      log_level=info
    backup: true` },
    ],
    notes: [
      `<code>copy</code> doesn't create missing parent directories for <code>dest</code> unless it is copying a whole directory; create them with <a href="/modules/file"><code>file</code></a> first, or you get <a href="/errors/destination-directory-does-not-exist">Destination directory does not exist</a>.`,
      `For files with variables in them, use <a href="/modules/template"><code>template</code></a>. <code>copy</code> with <code>content: "{{ x }}"</code> works for one value but gets hard to read fast.`,
      `A trailing slash on a directory <code>src</code> copies its contents; without it, the directory itself is copied into <code>dest</code>.`,
    ],
    related: ['template', 'file', 'fetch', '/errors/could-not-find-or-access'],
  },
  {
    name: 'template', fqcn: 'ansible.builtin.template', group: 'files',
    summary: 'Render a Jinja2 template with the host\'s variables and write it to the managed host. Examples with loops, validate and the trim_blocks whitespace rules, run in real Ansible.',
    intro: `<p><code>template</code> renders a <code>.j2</code> file on the control node, using the variables of the host it runs for, and writes the result to the managed host. It reports <code>changed</code> only when the rendered text is different from what's already there.</p>`,
    params: [
      ['src', 'Template file, looked up in templates/ next to the playbook or role.'],
      ['dest', 'Where to write the result on the managed host.'],
      ['mode / owner / group', "As in copy. Quote mode: '0644'."],
      ['validate', 'Check the rendered file before installing it, e.g. nginx -t -c %s.'],
      ['backup', 'Keep a copy of the old file when it changes.'],
      ['trim_blocks', 'Remove the newline after a block tag. On by default.'],
      ['lstrip_blocks', 'Remove spaces before a block tag. Off by default; turn it on for indented templates.'],
    ],
    examples: [
      { title: 'Render a config with variables and a loop', expect: 'changed',
        files: { '/etc/nginx/conf.d/.keep': '' },
        project: { 'templates/upstream.conf.j2': 'upstream app {\n{% for b in backends %}\n    server {{ b }}:{{ app_port }};\n{% endfor %}\n}\n' },
        task: `- name: Write the upstream list
  ansible.builtin.template:
    src: upstream.conf.j2
    dest: /etc/nginx/conf.d/upstream.conf
    mode: '0644'
  vars:
    app_port: 8080
    backends: [10.0.0.11, 10.0.0.12]` },
      { title: 'Indented tags: lstrip_blocks keeps the output tidy', expect: 'changed',
        files: { '/etc/nginx/conf.d/.keep': '' },
        project: { 'templates/site.conf.j2': 'server {\n    listen 80;\n    {% if enable_tls %}\n    listen 443 ssl;\n    {% endif %}\n}\n' },
        task: `- name: Write the site
  ansible.builtin.template:
    src: site.conf.j2
    dest: /etc/nginx/conf.d/site.conf
    lstrip_blocks: true
  vars:
    enable_tls: true` },
    ],
    notes: [
      `Without <code>lstrip_blocks</code>, an indented <code>{% if %}</code> leaves its indentation in front of the next line. The <a href="/guides/ansible-template-module-jinja2">templates guide</a> shows the output side by side.`,
      `An undefined variable in the template fails the task with <em>AnsibleUndefinedVariable</em>. Give optional values a <a href="/filters/default"><code>default</code></a>.`,
      `<code>{{ ansible_managed }}</code> prints a marker saying the file is managed by Ansible; put it in a comment at the top.`,
    ],
    related: ['copy', '/guides/ansible-template-module-jinja2', '/errors/unexpected-end-of-template', '/filters/default'],
  },
  {
    name: 'file', fqcn: 'ansible.builtin.file', group: 'files',
    summary: 'Create directories, symlinks and empty files, set permissions, or delete files with Ansible\'s file module. Each example run twice in real Ansible to show what changes.',
    intro: `<p><code>file</code> manages the file itself rather than its content: whether it exists, what kind of thing it is, and its permissions. <code>state</code> says what you want: <code>directory</code>, <code>file</code>, <code>link</code>, <code>touch</code>, <code>absent</code> or <code>hard</code>.</p>`,
    params: [
      ['path', 'The file, directory or link. Required.'],
      ['state', 'directory, file (only change attributes of an existing file), link, hard, touch or absent.'],
      ['mode', "Permissions, quoted: '0755'. Also symbolic: 'u=rwx,g=rx,o=rx'."],
      ['owner / group', 'Who owns it. Needs become to change.'],
      ['recurse', 'With state: directory, apply owner, group and mode to everything inside.'],
      ['src', 'With state: link, what the link points to.'],
    ],
    examples: [
      { title: 'Create a directory, with parents', expect: 'changed',
        task: `- name: Create the release directory
  ansible.builtin.file:
    path: /opt/app/releases/1.4.2
    state: directory
    mode: '0755'` },
      { title: 'Point a symlink at the current release', expect: 'changed',
        files: { '/opt/app/releases/1.4.2/app': '#!/bin/sh\necho 1.4.2\n' },
        task: `- name: Switch to the new release
  ansible.builtin.file:
    src: /opt/app/releases/1.4.2
    dest: /opt/app/current
    state: link` },
      { title: 'Delete a file', expect: 'changed',
        files: { '/etc/app/old.conf': 'legacy=true\n' },
        task: `- name: Remove the old config
  ansible.builtin.file:
    path: /etc/app/old.conf
    state: absent` },
      { title: 'state: touch is never idempotent on its own', expect: 'changed',
        files: { '/var/lib/app/.keep': '' },
        task: `- name: Mark the host as set up
  ansible.builtin.file:
    path: /var/lib/app/.setup-done
    state: touch` },
    ],
    notes: [
      `<code>state: touch</code> updates the timestamps every run, so it always reports <code>changed</code>. Add <code>modification_time: preserve</code> and <code>access_time: preserve</code> to make it idempotent.`,
      `<code>state: directory</code> creates missing parents, like <code>mkdir -p</code>.`,
      `<code>state: file</code> doesn't create a file. It fails if the file isn't there. Use <code>touch</code> or <a href="/modules/copy"><code>copy</code></a> to create one.`,
    ],
    related: ['copy', 'stat', '/errors/destination-directory-does-not-exist'],
  },
  {
    name: 'lineinfile', fqcn: 'ansible.builtin.lineinfile', group: 'files',
    summary: 'Make sure one line is in a file, replace the line that matches a regex, or remove it. lineinfile examples with regexp, insertafter and state: absent, run in real Ansible with the diff.',
    intro: `<p><code>lineinfile</code> manages a single line in a file that something else owns. With <code>regexp</code> it replaces the last line that matches; without one it adds <code>line</code> at the end if it isn't there already. For more than one line, use <a href="/modules/blockinfile"><code>blockinfile</code></a> or manage the whole file with <a href="/modules/template"><code>template</code></a>.</p>`,
    params: [
      ['path', 'The file to edit. Required.'],
      ['line', 'The line that should be there.'],
      ['regexp', 'Find the line to replace (or remove). The last match is used.'],
      ['state', 'present (default) or absent.'],
      ['insertafter / insertbefore', 'Where to add the line if nothing matches: a regex, or EOF / BOF.'],
      ['create', 'Create the file if it doesn\'t exist. Off by default.'],
      ['backrefs', 'Use groups from regexp in line, and do nothing if regexp doesn\'t match.'],
      ['validate', 'Check the edited file first, e.g. visudo -cf %s.'],
    ],
    examples: [
      { title: 'Change a setting', expect: 'changed',
        files: { '/etc/app/app.conf': CONF },
        task: `- name: Set the worker count
  ansible.builtin.lineinfile:
    path: /etc/app/app.conf
    regexp: '^workers='
    line: workers=4` },
      { title: 'Add a line after another', expect: 'changed',
        files: { '/etc/app/app.conf': CONF },
        task: `- name: Turn on metrics after the port line
  ansible.builtin.lineinfile:
    path: /etc/app/app.conf
    line: metrics=true
    insertafter: '^port='` },
      { title: 'Remove every line that matches', expect: 'changed',
        files: { '/etc/hosts.app': '10.0.0.11 web01\n10.0.0.99 old-web\n10.0.0.12 web02\n' },
        task: `- name: Remove the old server
  ansible.builtin.lineinfile:
    path: /etc/hosts.app
    regexp: 'old-web'
    state: absent` },
      { title: 'The file must exist, unless you say create', expect: 'failed',
        task: `- name: Add a line to a missing file
  ansible.builtin.lineinfile:
    path: /etc/app/extra.conf
    line: debug=false` },
    ],
    notes: [
      `Without <code>regexp</code>, changing <code>line</code> later adds a second line instead of replacing the first. Always give a <code>regexp</code> that matches the old line too.`,
      `Inside double-quoted YAML a backslash must be doubled. Use single quotes for patterns: <code>regexp: '^\\s*workers='</code>. See <a href="/errors/found-unknown-escape-character">found unknown escape character</a>.`,
      `For <code>sudoers</code> and <code>sshd_config</code>, add <code>validate</code> so a bad edit never lands.`,
    ],
    related: ['blockinfile', 'replace', 'template', '/filters/regex_escape'],
  },
  {
    name: 'blockinfile', fqcn: 'ansible.builtin.blockinfile', group: 'files',
    summary: 'Insert, update or remove a block of lines in a file, between marker comments, with Ansible\'s blockinfile. Examples run twice in real Ansible, with the diff.',
    intro: `<p><code>blockinfile</code> manages several lines at once. It surrounds them with marker comments, so later runs can find and replace exactly that block and leave the rest of the file alone.</p>`,
    params: [
      ['path', 'The file to edit. Required.'],
      ['block', 'The lines to put between the markers. An empty block removes it.'],
      ['marker', 'The comment line; {mark} becomes BEGIN or END. Change it to keep two blocks apart.'],
      ['insertafter / insertbefore', 'Where a new block goes: a regex, or EOF / BOF.'],
      ['state', 'present or absent.'],
      ['create', 'Create the file if it\'s missing.'],
    ],
    examples: [
      { title: 'Add a block of host entries', expect: 'changed',
        files: { '/etc/hosts.app': '127.0.0.1 localhost\n' },
        task: `- name: Add the app servers
  ansible.builtin.blockinfile:
    path: /etc/hosts.app
    block: |
      10.0.0.11 web01
      10.0.0.12 web02` },
      { title: 'Two blocks in one file need different markers', expect: 'changed',
        files: { '/etc/hosts.app': '127.0.0.1 localhost\n' },
        task: `- name: Add the database servers
  ansible.builtin.blockinfile:
    path: /etc/hosts.app
    marker: "# {mark} ANSIBLE MANAGED: databases"
    block: |
      10.0.1.21 db01` },
    ],
    notes: [
      `Two <code>blockinfile</code> tasks with the default marker fight over the same block, each replacing the other's lines on every run. Give each its own <code>marker</code>.`,
      `The marker is written with <code>#</code>. For files that use another comment character, set <code>marker</code> to match, e.g. <code>"; {mark} ANSIBLE MANAGED BLOCK"</code>.`,
    ],
    related: ['lineinfile', 'template', 'replace'],
  },
  {
    name: 'replace', fqcn: 'ansible.builtin.replace', group: 'files',
    summary: 'Replace every match of a regular expression in a file with Ansible\'s replace module. Examples with backreferences and before/after, run in real Ansible with the diff.',
    intro: `<p><code>replace</code> works like <code>sed s/…/…/g</code>: every match of <code>regexp</code> in the file is replaced. Unlike <a href="/modules/lineinfile"><code>lineinfile</code></a>, it changes every occurrence, and it never adds a line that isn't there.</p>`,
    params: [
      ['path', 'The file. Required.'],
      ['regexp', 'Python regular expression to find. Required.'],
      ['replace', 'What to put instead. \\1 or \\g<name> for groups. Empty removes the match.'],
      ['after / before', 'Only change text after or before the first match of these patterns.'],
      ['backup', 'Keep a copy of the old file.'],
    ],
    examples: [
      { title: 'Rename a host everywhere in a file', expect: 'changed',
        files: { '/etc/app/app.conf': 'db_host=db-old.internal\nreplica=db-old.internal\n' },
        task: `- name: Point at the new database
  ansible.builtin.replace:
    path: /etc/app/app.conf
    regexp: 'db-old\\.internal'
    replace: db01.internal` },
      { title: 'Keep part of the match with a group', expect: 'changed',
        files: { '/etc/app/app.conf': 'timeout_ms=500\nretry_ms=200\n' },
        task: `- name: Rename the _ms settings
  ansible.builtin.replace:
    path: /etc/app/app.conf
    regexp: '^(\\w+)_ms='
    replace: '\\1_millis='` },
    ],
    notes: [
      `In single-quoted YAML, a regex backslash is written once in the file. In double quotes it must be doubled.`,
      `If the pattern matches nothing, the task reports <code>ok</code> and changes nothing. Nothing tells you the pattern was wrong, so check with <code>--check --diff</code> first.`,
    ],
    related: ['lineinfile', 'blockinfile', '/filters/regex_replace'],
  },
  {
    name: 'stat', fqcn: 'ansible.builtin.stat', group: 'files',
    summary: 'Check whether a file exists, and read its size, mode, owner and checksum, with Ansible\'s stat module. Register the result and use it in when:. Real output shown.',
    intro: `<p><code>stat</code> looks at a path and returns what it finds, without changing anything. Register the result and check <code>result.stat.exists</code> before deciding what to do.</p>`,
    params: [
      ['path', 'What to look at. Required.'],
      ['checksum_algorithm', 'sha1 (default), sha256 and others.'],
      ['get_checksum', 'Set false to skip reading the file on large files.'],
      ['follow', 'Follow symlinks.'],
    ],
    examples: [
      { title: 'Check a file and use the result', expect: 'ok', verbose: true,
        files: { '/etc/app/app.conf': CONF },
        task: `- name: Look at the config
  ansible.builtin.stat:
    path: /etc/app/app.conf
  register: conf

- name: Report it
  ansible.builtin.debug:
    msg: "exists={{ conf.stat.exists }} size={{ conf.stat.size }} mode={{ conf.stat.mode }}"` },
      { title: 'A path that isn\'t there', expect: 'ok', verbose: true,
        task: `- name: Look for a lock file
  ansible.builtin.stat:
    path: /var/lock/app.lock
  register: lock

- name: Report it
  ansible.builtin.debug:
    msg: "exists={{ lock.stat.exists }}"` },
      { title: 'Run a task only if a directory exists', expect: 'ok', verbose: true,
        files: { '/etc/app/app.conf': CONF },
        task: `- name: Look for the config directory
  ansible.builtin.stat:
    path: /etc/app
  register: conf_dir

- name: Runs, because it is there
  ansible.builtin.debug:
    msg: The directory exists
  when: conf_dir.stat.exists and conf_dir.stat.isdir

- name: Skipped, because it is there
  ansible.builtin.debug:
    msg: The directory is missing
  when: not conf_dir.stat.exists` },
    ],
    notes: [
      `When the path is missing, <code>stat</code> holds only <code>exists: false</code>. Reading <code>conf.stat.size</code> then fails, so test <code>exists</code> first.`,
      `Many modules already do this check for you: <code>command</code> has <code>creates</code> and <code>removes</code>, and <code>file</code>, <code>copy</code> and <code>template</code> are idempotent on their own.`,
    ],
    related: ['find', 'file', '/guides/ansible-register-variables'],
  },
  {
    name: 'find', fqcn: 'ansible.builtin.find', group: 'files',
    summary: 'Find files by name pattern, age or size on the managed host with Ansible\'s find module, then loop over the results. Examples with real output.',
    intro: `<p><code>find</code> searches directories on the managed host and returns the matching files in <code>result.files</code>, each with its <code>path</code>, size and times. It's the usual first step for cleaning up old files.</p>`,
    params: [
      ['paths', 'Directories to search. Required.'],
      ['patterns', 'Shell-style patterns (*.log), or regexes with use_regex: true.'],
      ['age', 'Older than this (2d, 4w) or, with a minus sign, newer.'],
      ['size', 'Bigger than this (10m), or smaller with a minus sign.'],
      ['recurse', 'Search subdirectories too.'],
      ['file_type', 'file (default), directory, link or any.'],
    ],
    examples: [
      { title: 'Find log files and list them', expect: 'ok', verbose: true,
        files: { '/var/log/app/app.log': 'x\n', '/var/log/app/app.log.1': 'x\n', '/var/log/app/notes.txt': 'x\n' },
        task: `- name: Find the app's logs
  ansible.builtin.find:
    paths: /var/log/app
    patterns: 'app.log*'
  register: logs

- name: Show them
  ansible.builtin.debug:
    msg: "{{ logs.files | map(attribute='path') | sort }}"` },
    ],
    notes: [
      `To delete what you found, loop over it: <code>file: path={{ item.path }} state=absent</code> with <code>loop: "{{ logs.files }}"</code>.`,
      `<code>patterns</code> matches the file name only, not the whole path.`,
    ],
    related: ['stat', 'file', '/filters/map'],
  },
  {
    name: 'slurp', fqcn: 'ansible.builtin.slurp', group: 'files',
    summary: 'Read a file from the managed host into a variable with Ansible\'s slurp module. The content comes back base64-encoded; decode it with b64decode. Real output shown.',
    intro: `<p><code>slurp</code> reads a file on the managed host and returns its content, base64-encoded, so binary files survive. Decode it with <a href="/filters/b64decode"><code>b64decode</code></a>. Lookups like <code>lookup('file')</code> can't do this: they read files on the control node.</p>`,
    params: [['src', 'The file to read on the managed host. Required.']],
    examples: [
      { title: 'Read a remote file and use its content', expect: 'ok', verbose: true,
        files: { '/etc/app/version': '1.4.2\n' },
        task: `- name: Read the installed version
  ansible.builtin.slurp:
    src: /etc/app/version
  register: version_file

- name: Use it
  ansible.builtin.debug:
    msg: "Installed: {{ version_file.content | b64decode | trim }}"` },
      { title: 'Read a remote JSON file: b64decode, then from_json', expect: 'ok', verbose: true,
        files: { '/etc/app/config.json': '{"port": 8080, "workers": 2}\n' },
        task: `- name: Read the JSON config
  ansible.builtin.slurp:
    src: /etc/app/config.json
  register: config_file

- name: Use one value from it
  ansible.builtin.debug:
    msg: "Port: {{ (config_file.content | b64decode | from_json).port }}"` },
    ],
    notes: [
      `The whole file is held in memory and sent back over the connection. For large files, use <a href="/modules/fetch"><code>fetch</code></a> to copy it to the control node instead.`,
    ],
    related: ['fetch', 'stat', '/filters/b64decode', '/errors/file-lookup-not-found'],
  },
  {
    name: 'fetch', fqcn: 'ansible.builtin.fetch', group: 'files',
    summary: 'Copy files from managed hosts back to the control node with Ansible\'s fetch module, one directory per host, or flat. Examples run in real Ansible.',
    intro: `<p><code>fetch</code> is <a href="/modules/copy"><code>copy</code></a> in reverse: it brings a file from the managed host to the control node. By default each file lands in a directory named after the host, so files from many hosts don't overwrite each other.</p>`,
    params: [
      ['src', 'File on the managed host. Directories aren\'t supported.'],
      ['dest', 'Directory on the control node.'],
      ['flat', 'Use dest as the file path itself, without the host/path directories.'],
      ['fail_on_missing', 'Fail if src doesn\'t exist (default true).'],
    ],
    examples: [
      { title: 'Collect a file from each host', expect: 'changed',
        files: { '/var/log/app/app.log': '2026-12-15 started\n' },
        task: `- name: Collect the app log
  ansible.builtin.fetch:
    src: /var/log/app/app.log
    dest: /srv/collected/` },
    ],
    notes: [
      `Without <code>flat</code>, the file above lands at <code>/srv/collected/localhost/var/log/app/app.log</code>: host name, then the full remote path.`,
      `With <code>flat: true</code> and many hosts, put <code>{{ inventory_hostname }}</code> in <code>dest</code> or every host writes the same file.`,
    ],
    related: ['copy', 'slurp'],
  },
  {
    name: 'unarchive', fqcn: 'ansible.builtin.unarchive', group: 'files',
    summary: 'Unpack a .tar.gz or .zip on the managed host with Ansible\'s unarchive module, from the control node or a URL. Examples with remote_src and creates, run in real Ansible.',
    intro: `<p><code>unarchive</code> extracts an archive into a directory. By default it copies the archive from the control node first; with <code>remote_src: true</code> the archive is already on the managed host, or is a URL to download.</p>`,
    params: [
      ['src', 'The archive: a local file, a file on the host (with remote_src) or a URL.'],
      ['dest', 'Directory to extract into. It must already exist.'],
      ['remote_src', 'src is on the managed host or is a URL.'],
      ['creates', 'Skip if this path already exists. The usual way to make it idempotent.'],
      ['extra_opts', 'Extra arguments for tar or unzip, e.g. [--strip-components=1].'],
    ],
    examples: [
      { title: 'Unpack a release that is already on the host', expect: 'changed',
        archive: { path: '/srv/downloads/app-1.4.2.tar.gz', files: { 'app-1.4.2/bin/app': '#!/bin/sh\necho 1.4.2\n', 'app-1.4.2/README': 'App 1.4.2\n' } },
        files: { '/opt/app/.keep': '' },
        task: `- name: Unpack the release
  ansible.builtin.unarchive:
    src: /srv/downloads/app-1.4.2.tar.gz
    dest: /opt/app/
    remote_src: true
    creates: /opt/app/app-1.4.2/bin/app` },
    ],
    notes: [
      `<code>dest</code> must exist. Create it with <a href="/modules/file"><code>file</code></a> <code>state: directory</code> first.`,
      `Without <code>creates</code>, <code>unarchive</code> compares the archive with what's on disk, which is slow for big archives. <code>creates</code> skips that.`,
      `Needs <code>tar</code> (and <code>unzip</code> for zip files) on the managed host.`,
    ],
    related: ['get_url', 'file', 'copy'],
  },
  {
    name: 'ini_file', fqcn: 'community.general.ini_file', group: 'files',
    summary: 'Set or remove a single option in an INI file, in the right [section], with ini_file. Examples with section, option, value and state: absent, run in real Ansible.',
    intro: `<p><code>ini_file</code> edits one option in an INI-style file and puts it in the right <code>[section]</code>, creating the section if needed. It lives in the <code>community.general</code> collection, which is part of the full <code>ansible</code> package.</p>`,
    params: [
      ['path', 'The INI file. Created if it doesn\'t exist.'],
      ['section', 'The [section]. Omit it for options at the top of the file.'],
      ['option', 'The key.'],
      ['value', 'The value.'],
      ['state', 'present or absent.'],
      ['no_extra_spaces', 'Write key=value instead of key = value.'],
    ],
    examples: [
      { title: 'Set an option in a section', expect: 'changed',
        files: { '/etc/app/app.ini': '[server]\nport = 8080\n\n[database]\nhost = db-old.internal\n' },
        task: `- name: Point at the new database
  community.general.ini_file:
    path: /etc/app/app.ini
    section: database
    option: host
    value: db01.internal` },
      { title: 'Add a whole new section', expect: 'changed',
        files: { '/etc/app/app.ini': '[server]\nport = 8080\n' },
        task: `- name: Turn on metrics
  community.general.ini_file:
    path: /etc/app/app.ini
    section: metrics
    option: enabled
    value: 'true'` },
    ],
    notes: [
      `Quote values like <code>'true'</code> and <code>'yes'</code> so YAML doesn't turn them into booleans first.`,
      `Comments in the file are kept; options are matched by name only.`,
    ],
    related: ['lineinfile', 'template'],
  },

  // ─────────────────────────────────────────────────────────── commands
  {
    name: 'command', fqcn: 'ansible.builtin.command', group: 'commands',
    summary: 'Run a program on the managed host with Ansible\'s command module, without a shell. Examples with creates, changed_when, argv and register, with the real output.',
    intro: `<p><code>command</code> runs a program directly, without a shell, so pipes, <code>&gt;</code> redirects, <code>$VARS</code> and <code>&amp;&amp;</code> don't work. That also makes it safer than <a href="/modules/shell"><code>shell</code></a>. It always reports <code>changed</code>, because Ansible can't know what the program did, unless you tell it with <code>changed_when</code> or <code>creates</code>.</p>`,
    params: [
      ['cmd', 'The command line, or the free-form text after command:.'],
      ['argv', 'The command as a list, so arguments with spaces need no quoting.'],
      ['chdir', 'Run in this directory.'],
      ['creates', 'Skip if this path exists.'],
      ['removes', 'Run only if this path exists.'],
      ['stdin', 'Text to send to the program.'],
    ],
    examples: [
      { title: 'Read-only commands: changed_when: false', expect: 'ok', verbose: true,
        task: `- name: Check the operating system
  ansible.builtin.command: uname -s
  register: kernel
  changed_when: false` },
      { title: 'Run once, then skip: creates', expect: 'changed',
        task: `- name: Initialise the data directory
  ansible.builtin.command:
    cmd: mkdir -p /var/lib/app/data
    creates: /var/lib/app/data` },
      { title: 'Arguments with spaces: argv', expect: 'ok', verbose: true,
        task: `- name: Print a message with spaces
  ansible.builtin.command:
    argv: [echo, "two  spaces kept"]
  changed_when: false` },
      { title: 'A failing command stops the host', expect: 'failed',
        task: `- name: Run a check that fails
  ansible.builtin.command: ls /var/lib/missing` },
    ],
    notes: [
      `A non-zero exit code fails the task: <a href="/errors/non-zero-return-code">non-zero return code</a>. Decide what counts as failure with <code>failed_when</code>; see <a href="/guides/ansible-error-handling">error handling</a>.`,
      `A program that isn't installed fails with <em>[Errno 2] No such file or directory</em>, before anything runs.`,
      `In check mode, <code>command</code> is skipped unless <code>creates</code> or <code>removes</code> lets it decide. See <a href="/guides/ansible-check-mode-diff">check mode</a>.`,
    ],
    related: ['shell', 'script', '/guides/ansible-register-variables', '/tests/changed'],
  },
  {
    name: 'shell', fqcn: 'ansible.builtin.shell', group: 'commands',
    summary: 'Run a command through /bin/sh on the managed host with Ansible\'s shell module, for pipes, redirects and environment variables. Examples with real output, and when to use command instead.',
    intro: `<p><code>shell</code> runs the command through <code>/bin/sh</code>, so pipes, redirects, globs and <code>$VARIABLES</code> work. Use it only when you need those; <a href="/modules/command"><code>command</code></a> is safer because nothing in a variable can be read as shell syntax.</p>`,
    params: [
      ['cmd', 'The shell command, or the free-form text after shell:.'],
      ['chdir', 'Run in this directory.'],
      ['creates / removes', 'As in command.'],
      ['executable', 'Another shell, e.g. /bin/bash for bash-only syntax.'],
    ],
    examples: [
      { title: 'A pipeline', expect: 'ok', verbose: true,
        files: { '/var/log/app/app.log': 'INFO start\nERROR db timeout\nINFO retry\nERROR db timeout\n' },
        task: `- name: Count errors in the log
  ansible.builtin.shell: grep -c ERROR /var/log/app/app.log
  register: errors
  changed_when: false` },
      { title: 'Bash-only syntax needs executable', expect: 'ok', verbose: true,
        task: `- name: Use a bash array
  ansible.builtin.shell: |
    set -o pipefail
    items=(web01 web02)
    echo "hosts: \${items[*]}"
  args:
    executable: /bin/bash
  changed_when: false` },
      { title: 'Several lines, run once: creates', expect: 'changed',
        task: `- name: Set up the data directory
  ansible.builtin.shell: |
    mkdir -p /var/lib/app
    echo "1.4.2" > /var/lib/app/installed
  args:
    creates: /var/lib/app/installed` },
      { title: 'shell vs command: the same line in both', expect: 'ok', verbose: true,
        task: `- name: shell runs the pipe
  ansible.builtin.shell: echo one two | wc -w
  changed_when: false

- name: command passes the pipe to echo as text
  ansible.builtin.command: echo one two | wc -w
  changed_when: false` },
    ],
    notes: [
      `Quote variables with <a href="/filters/quote"><code>| quote</code></a>: <code>shell: rm -rf {{ dir | quote }}</code>. Without it, a space or a <code>;</code> in the value changes the command.`,
      `In a pipeline only the last command's exit code counts. Add <code>set -o pipefail</code> (with bash) so an earlier failure isn't hidden.`,
      `A missing program gives exit code 127, <em>not found</em>; see <a href="/errors/non-zero-return-code">non-zero return code</a>.`,
      `Shell syntax can clash with Jinja2. <code>\${#items[@]}</code> contains <code>{#</code>, which Jinja2 reads as the start of a comment, and the task fails with <em>failed at splitting arguments, either an unbalanced jinja2 block or quotes</em>. Wrap such lines in <code>{% raw %}…{% endraw %}</code>.`,
    ],
    related: ['command', 'script', '/filters/quote'],
  },
  {
    name: 'script', fqcn: 'ansible.builtin.script', group: 'commands',
    summary: 'Copy a local script to the managed host and run it in one step with Ansible\'s script module. Examples with arguments and creates, run in real Ansible.',
    intro: `<p><code>script</code> takes a script from your project, copies it to the managed host, runs it and removes it. It's handy for an existing shell script you don't want to rewrite as tasks yet.</p>`,
    params: [
      ['cmd', 'The script path (looked up in files/) and its arguments.'],
      ['chdir', 'Run in this directory on the host.'],
      ['creates / removes', 'As in command.'],
      ['executable', 'Interpreter to run it with, e.g. python3.'],
    ],
    examples: [
      { title: 'Run a project script with an argument', expect: 'changed', verbose: true,
        project: { 'files/report.sh': '#!/bin/sh\necho "report for $1 on $(uname -s)"\n' },
        task: `- name: Run the report script
  ansible.builtin.script: report.sh nightly` },
    ],
    notes: [
      `Like <code>command</code>, it always reports <code>changed</code>. Use <code>creates</code>, or <code>changed_when</code> on its output.`,
      `Each task with <code>script</code> is opaque in reviews and <code>--check</code>. Turning it into modules over time makes runs readable.`,
    ],
    related: ['command', 'shell', 'copy'],
  },

  // ──────────────────────────────────────────────────────────── network
  {
    name: 'uri', fqcn: 'ansible.builtin.uri', group: 'network',
    summary: 'Call HTTP APIs and health checks from Ansible with the uri module: GET and POST, read JSON responses, check status codes and retry until ready. Real output shown.',
    intro: `<p><code>uri</code> makes an HTTP request from the managed host. A JSON response is parsed into <code>result.json</code>. Any status other than <code>status_code</code> (200 by default) fails the task.</p>`,
    params: [
      ['url', 'The URL. Required.'],
      ['method', 'GET (default), POST, PUT, DELETE and so on.'],
      ['body / body_format', 'Request body; body_format: json sends a dict as JSON.'],
      ['status_code', 'Status or list of statuses that count as success.'],
      ['return_content', 'Put the raw body in result.content too.'],
      ['headers', 'Request headers, e.g. Authorization.'],
      ['validate_certs', 'Check TLS certificates (default true).'],
    ],
    examples: [
      { title: 'Read a JSON status endpoint', expect: 'ok', verbose: true, serve: { '/status.json': '{"version": "1.4.2", "healthy": true}' },
        task: `- name: Ask the app for its status
  ansible.builtin.uri:
    url: http://localhost:8765/status.json
  register: status

- name: Use a field from it
  ansible.builtin.debug:
    msg: "version {{ status.json.version }}, healthy {{ status.json.healthy }}"` },
      { title: 'A 404 fails the task', expect: 'failed', serve: { '/status.json': '{}' },
        task: `- name: Call an endpoint that doesn't exist
  ansible.builtin.uri:
    url: http://localhost:8765/missing` },
      { title: 'Accept a 404 too', expect: 'ok', verbose: true, serve: { '/status.json': '{}' },
        task: `- name: Check whether the page exists
  ansible.builtin.uri:
    url: http://localhost:8765/missing
    status_code: [200, 404]
  register: page` },
    ],
    notes: [
      `To wait for a service to come up, combine it with <code>until</code>: <code>until: result.status == 200</code>, <code>retries: 20</code>, <code>delay: 3</code>. See <a href="/guides/ansible-loops">loops</a>.`,
      `The request is made from the managed host. To call an API from the machine running Ansible, add <code>delegate_to: localhost</code>.`,
    ],
    related: ['get_url', 'wait_for', '/filters/from_json', '/guides/ansible-delegate-to'],
  },
  {
    name: 'get_url', fqcn: 'ansible.builtin.get_url', group: 'network',
    summary: 'Download a file to the managed host with Ansible\'s get_url module, with checksum verification and permissions. Examples run twice in real Ansible.',
    intro: `<p><code>get_url</code> downloads a file from HTTP, HTTPS or FTP onto the managed host. With <code>checksum</code> it verifies the download and, on later runs, skips it when the file already matches.</p>`,
    params: [
      ['url', 'What to download. Required.'],
      ['dest', 'Where to save it: a file path, or a directory to keep the remote name.'],
      ['checksum', 'algorithm:value, e.g. sha256:abc…, or a URL of a checksums file.'],
      ['mode', "Permissions, quoted: '0755'."],
      ['force', 'Download again even if dest exists. Off by default.'],
      ['headers / url_username / url_password', 'For authenticated downloads.'],
    ],
    examples: [
      { title: 'Download a file', expect: 'changed', serve: { '/install.sh': '#!/bin/sh\necho installing\n' },
        files: { '/opt/app/.keep': '' },
        task: `- name: Download the installer
  ansible.builtin.get_url:
    url: http://localhost:8765/install.sh
    dest: /opt/app/install.sh
    mode: '0755'` },
    ],
    notes: [
      `Without <code>checksum</code> or <code>force</code>, an existing <code>dest</code> file isn't downloaded again, even if the remote file changed. Pin a checksum for anything you run.`,
      `For an archive you're going to unpack anyway, <a href="/modules/unarchive"><code>unarchive</code></a> can download and extract in one step.`,
    ],
    related: ['uri', 'unarchive', 'copy'],
  },
  {
    name: 'wait_for', fqcn: 'ansible.builtin.wait_for', group: 'network',
    summary: 'Wait for a port to open, a file to appear or text to show up in a log with Ansible\'s wait_for module, with a timeout. Examples run in real Ansible.',
    intro: `<p><code>wait_for</code> pauses the play until a condition is true: a TCP port accepts connections, a file exists, or a pattern appears in a file. It fails if <code>timeout</code> runs out first.</p>`,
    params: [
      ['port / host', 'Wait for a TCP port (on localhost of the managed host unless host is set).'],
      ['path', 'Wait for a file to exist.'],
      ['search_regex', 'With path, wait for this text in the file.'],
      ['state', 'started (default), stopped, present, absent or drained.'],
      ['timeout', 'Seconds before failing (default 300).'],
      ['delay', 'Seconds to wait before the first check.'],
    ],
    examples: [
      { title: 'Wait for a port', expect: 'ok', verbose: true, serve: { '/': '' },
        task: `- name: Wait for the app to listen
  ansible.builtin.wait_for:
    port: 8765
    timeout: 30` },
      { title: 'Wait for a line in a log', expect: 'ok', verbose: true,
        files: { '/var/log/app/app.log': 'loading\nReady to accept connections\n' },
        task: `- name: Wait until the app says it's ready
  ansible.builtin.wait_for:
    path: /var/log/app/app.log
    search_regex: Ready to accept connections
    timeout: 60` },
    ],
    notes: [
      `A port being open doesn't mean the app works. For HTTP services, <a href="/modules/uri"><code>uri</code></a> with <code>until</code> checks the real response.`,
      `To wait for a host that's rebooting, use <a href="/modules/wait_for_connection"><code>wait_for_connection</code></a> or the <code>reboot</code> module, which waits for you.`,
    ],
    related: ['wait_for_connection', 'uri', 'command'],
  },
  {
    name: 'wait_for_connection', fqcn: 'ansible.builtin.wait_for_connection', group: 'network',
    summary: 'Wait until Ansible can log in and run modules on a host again, after a reboot or when a new server starts, with Ansible\'s wait_for_connection module. Examples run in real Ansible.',
    intro: `<p><code>wait_for_connection</code> keeps trying to connect to the host the way Ansible normally does, then runs <code>ping</code> there. It succeeds once a real task would work, and fails if <code>timeout</code> runs out first.</p>
<p>That is a stronger check than <a href="/modules/wait_for"><code>wait_for</code></a> on port 22, which only says something is listening: SSH can accept connections before logins work.</p>`,
    params: [
      ['timeout', 'Seconds to keep trying before failing (default 600).'],
      ['delay', 'Seconds to wait before the first try (default 0).'],
      ['sleep', 'Seconds between tries (default 1).'],
      ['connect_timeout', 'Seconds to allow for each try (default 5).'],
    ],
    examples: [
      { title: 'Wait for the host to be ready', expect: 'ok', verbose: true,
        task: `- name: Wait until the host answers
  ansible.builtin.wait_for_connection:
    delay: 2
    timeout: 300` },
      { title: "A host that never comes up", expect: 'failed',
        task: `- name: Wait for a host that is down
  ansible.builtin.wait_for_connection:
    connect_timeout: 1
    timeout: 4
  vars:
    ansible_connection: ssh
    ansible_host: 192.0.2.10` },
    ],
    notes: [
      `For a new server, set <code>gather_facts: false</code> on the play. Otherwise fact gathering runs first and fails before this task gets a chance to wait. Run <code>ansible.builtin.setup</code> afterwards if you need facts.`,
      `<code>timeout</code> is only checked between tries, so the task can run past it. The failing example above asks for 4 seconds and took longer; see <code>elapsed</code> in its output.`,
      `To restart a host, use <code>ansible.builtin.reboot</code>. It waits for the host to come back, so you don't need this module as well.`,
      `After a restart you triggered some other way, set <code>delay</code>. Without it the first try can succeed before the host has gone down.`,
    ],
    related: ['wait_for', '/errors/host-unreachable', '/guides/ansible-facts'],
  },
  {
    name: 'git', fqcn: 'ansible.builtin.git', group: 'network',
    summary: 'Clone a repository or update a checkout on the managed host with Ansible\'s git module, pinned to a branch, tag or commit. Examples run twice in real Ansible.',
    intro: `<p><code>git</code> clones a repository, or updates an existing checkout, to the <code>version</code> you name. It reports <code>changed</code> only when the checked-out commit moves, and registers <code>before</code> and <code>after</code> commit IDs you can use to trigger follow-up tasks.</p>`,
    params: [
      ['repo', 'The repository URL (https, ssh or a path). Required.'],
      ['dest', 'Where to check it out. Required.'],
      ['version', 'Branch, tag or commit. Default: the default branch.'],
      ['depth', 'Shallow clone with this many commits.'],
      ['force', 'Throw away local changes in the checkout.'],
      ['accept_hostkey', 'Add the server\'s SSH key if unknown.'],
    ],
    examples: [
      { title: 'Clone a tagged release', expect: 'changed', gitRepo: '/srv/git/app.git', verbose: true,
        task: `- name: Check out release v1.0
  ansible.builtin.git:
    repo: /srv/git/app.git
    dest: /opt/app/src
    version: v1.0` },
    ],
    notes: [
      `The example clones from a local path so it runs anywhere; normally <code>repo</code> is an <code>https://</code> or <code>git@</code> URL.`,
      `Local edits in <code>dest</code> make the task fail rather than lose them. <code>force: true</code> discards them.`,
      `Over SSH, the managed host needs a key the server accepts, or use <code>ansible_ssh</code> agent forwarding.`,
    ],
    related: ['get_url', 'command'],
  },

  // ────────────────────────────────────────────────────────────── logic
  {
    name: 'set_fact', fqcn: 'ansible.builtin.set_fact', group: 'logic',
    summary: 'Set a variable during a play with Ansible\'s set_fact, from other variables or registered results. It lasts for the host for the rest of the run. Examples with real output.',
    intro: `<p><code>set_fact</code> creates or changes variables for the current host, working the value out once, right away. The value then lasts for that host for the rest of the run, across plays, and beats most other places a variable can be set.</p>`,
    params: [
      ['key: value', 'Any number of variables to set.'],
      ['cacheable', 'Also store them in the fact cache, if one is configured.'],
    ],
    examples: [
      { title: 'Build a value from others', expect: 'ok', verbose: true,
        task: `- name: Work out the release path
  ansible.builtin.set_fact:
    release_dir: "/opt/app/releases/{{ version }}"
  vars:
    version: 1.4.2

- name: Use it
  ansible.builtin.debug:
    var: release_dir` },
      { title: 'Add to a list', expect: 'ok', verbose: true,
        task: `- name: Start with two packages
  ansible.builtin.set_fact:
    packages: [nginx, git]

- name: Add one more
  ansible.builtin.set_fact:
    packages: "{{ packages + ['jq'] }}"

- name: Show the list
  ansible.builtin.debug:
    var: packages` },
    ],
    notes: [
      `Because <code>set_fact</code> evaluates once, it can safely refer to the variable it's changing. Doing the same under <code>vars:</code> gives <a href="/errors/recursive-loop-detected">recursive loop detected</a>.`,
      `Its precedence is high: it beats play, role and inventory vars. See <a href="/guides/ansible-variable-precedence">variable precedence</a>.`,
      `Other hosts read it through <code>hostvars</code>; see <a href="/guides/ansible-pass-variables-between-plays">passing variables between plays</a>.`,
    ],
    related: ['debug', 'include_vars', '/guides/ansible-variable-precedence'],
  },
  {
    name: 'debug', fqcn: 'ansible.builtin.debug', group: 'logic',
    summary: 'Print variables and messages during a playbook run with Ansible\'s debug module: msg, var and verbosity. The quickest way to see what a variable really holds.',
    intro: `<p><code>debug</code> prints something while the play runs and changes nothing. Use <code>var</code> to show a variable as Ansible sees it, or <code>msg</code> for text with templates in it.</p>`,
    params: [
      ['msg', 'Text to print. Can be a template, a list or a dictionary.'],
      ['var', 'A variable name (no braces) to print with its structure.'],
      ['verbosity', 'Only print when run with at least this many -v.'],
    ],
    examples: [
      { title: 'Print a variable with var', expect: 'ok',
        task: `- name: Show the config
  ansible.builtin.debug:
    var: app
  vars:
    app:
      port: 8080
      workers: 4` },
      { title: 'A message with templates', expect: 'ok',
        task: `- name: Say where we are
  ansible.builtin.debug:
    msg: "Deploying {{ version }} to {{ inventory_hostname }}"
  vars:
    version: 1.4.2` },
      { title: 'Only with -v: verbosity', expect: 'ok',
        task: `- name: Detail for troubleshooting
  ansible.builtin.debug:
    msg: "Only shown with -v"
    verbosity: 1` },
    ],
    notes: [
      `<code>var</code> takes the name without braces: <code>var: app</code>, not <code>var: "{{ app }}"</code>.`,
      `Printing a whole registered result with <code>var</code> is the fastest way to see its shape. See <a href="/guides/ansible-register-variables">register</a>.`,
      `To see a value without running anything, paste the expression into Ansible101's <a href="/jinja">Jinja2 tester</a>.`,
    ],
    related: ['set_fact', 'assert', '/guides/ansible-register-variables'],
  },
  {
    name: 'assert', fqcn: 'ansible.builtin.assert', group: 'logic',
    summary: 'Check conditions and stop the play with a clear message when they don\'t hold, with Ansible\'s assert module: that, fail_msg and quiet. Examples with real output.',
    intro: `<p><code>assert</code> checks a list of conditions and fails the host on the first one that isn't true. Put it at the top of a play to catch bad input before anything changes.</p>`,
    params: [
      ['that', 'Conditions, written as in when: (no braces). Required.'],
      ['fail_msg', 'Message when one fails. Can use variables.'],
      ['success_msg', 'Message when all pass.'],
      ['quiet', 'Don\'t print anything when all pass.'],
    ],
    examples: [
      { title: 'Validate input', expect: 'ok',
        task: `- name: Check the settings
  ansible.builtin.assert:
    that:
      - workers is number
      - workers > 0
    fail_msg: "workers must be a number above 0, got {{ workers }}"
    quiet: true
  vars:
    workers: 4` },
      { title: 'When a check fails', expect: 'failed',
        task: `- name: Check the settings
  ansible.builtin.assert:
    that:
      - workers > 0
    fail_msg: "workers must be above 0, got {{ workers }}"
  vars:
    workers: 0` },
    ],
    notes: [
      `Without <code>fail_msg</code> the failure only says <a href="/errors/assertion-failed">Assertion failed</a>.`,
      `Check the type before comparing: values from <code>-e</code> are strings. See the <a href="/tests/number"><code>number</code></a> test.`,
    ],
    related: ['fail', 'debug', '/errors/assertion-failed', '/tests/defined'],
  },
  {
    name: 'fail', fqcn: 'ansible.builtin.fail', group: 'logic',
    summary: 'Stop the play on purpose with a message, usually with when:, using Ansible\'s fail module. Examples with real output.',
    intro: `<p><code>fail</code> fails the host with your message. It's almost always used with <code>when:</code>, for a condition <a href="/modules/assert"><code>assert</code></a> would make awkward to express.</p>`,
    params: [['msg', 'The message to show.']],
    examples: [
      { title: 'Refuse to run against production by accident', expect: 'failed',
        task: `- name: Stop unless confirmed
  ansible.builtin.fail:
    msg: "This play changes production. Re-run with -e confirm=yes"
  when: env == 'production' and not (confirm | default(false) | bool)
  vars:
    env: production` },
    ],
    notes: [
      `A failed host stops; the others carry on unless the play has <code>any_errors_fatal: true</code>. See <a href="/guides/ansible-error-handling">error handling</a>.`,
    ],
    related: ['assert', '/guides/ansible-error-handling', '/filters/bool'],
  },
  {
    name: 'include_vars', fqcn: 'ansible.builtin.include_vars', group: 'logic',
    summary: 'Load variables from a YAML or JSON file during a play with Ansible\'s include_vars, for example per OS or per environment. Examples with real output.',
    intro: `<p><code>include_vars</code> reads variables from a file at the point the task runs. A common use is choosing the file from a fact, so each OS or environment gets its own values.</p>`,
    params: [
      ['file', 'The file, looked up in vars/ next to the playbook or role.'],
      ['dir', 'Load every file in a directory instead.'],
      ['name', 'Put everything under this one variable instead of at the top level.'],
    ],
    examples: [
      { title: 'Load a file for the environment', expect: 'ok', verbose: true,
        project: { 'vars/staging.yml': 'app_replicas: 2\napp_debug: true\n', 'vars/production.yml': 'app_replicas: 6\napp_debug: false\n' },
        task: `- name: Load the environment's settings
  ansible.builtin.include_vars:
    file: "{{ env }}.yml"
  vars:
    env: staging

- name: Show them
  ansible.builtin.debug:
    msg: "replicas={{ app_replicas }} debug={{ app_debug }}"` },
      { title: 'Keep them under one name', expect: 'ok', verbose: true,
        project: { 'vars/limits.yml': 'cpu: 2\nmemory: 4Gi\n' },
        task: `- name: Load resource limits
  ansible.builtin.include_vars:
    file: limits.yml
    name: limits

- name: Show them
  ansible.builtin.debug:
    var: limits` },
    ],
    notes: [
      `Variables from <code>include_vars</code> rank high, above play and role vars. See <a href="/guides/ansible-variable-precedence">variable precedence</a>.`,
      `For files that always apply, <code>vars_files:</code> on the play is simpler.`,
    ],
    related: ['set_fact', '/guides/ansible-variable-precedence'],
  },
]
