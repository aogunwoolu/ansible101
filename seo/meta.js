/**
 * Search-result text: <title>, meta description and dates.
 *
 * Google shows about 60 characters of a title and 155-160 of a description,
 * so both are built to fit: the words people search for first ("Ansible
 * ternary filter"), then what the page gives them, then the site name only
 * if there is room. Descriptions lead with what the thing does and, for
 * filters and tests, a real example and the value Ansible returned for it.
 */
import { execSync } from 'node:child_process'

export const TITLE_MAX = 62
export const DESC_MAX = 160
const BRAND = ' | Ansible101'

/**
 * The first candidate that fits, with the site name added if there's room.
 * Candidates are in order of preference, so better words beat the brand:
 * Google usually shows the site name above the title anyway.
 */
export function fitTitle(...candidates) {
  for (const c of candidates) {
    if (`${c}${BRAND}`.length <= TITLE_MAX) return `${c}${BRAND}`
    if (c.length <= TITLE_MAX) return c
  }
  return candidates[candidates.length - 1]
}

/**
 * Make one piece of text fit: end at the last whole sentence that fits if
 * that leaves enough to read, otherwise at the last clause or word, with "…".
 */
export function shorten(text) {
  if (text.length <= DESC_MAX) return text
  const head = text.slice(0, DESC_MAX)
  const sentence = head.lastIndexOf('. ')
  if (sentence >= 90) return head.slice(0, sentence + 1)
  const cut = head.slice(0, DESC_MAX - 1)
  const at = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf(': '), cut.lastIndexOf('; '))
  const end = at >= 110 ? at : cut.lastIndexOf(' ')
  return `${cut.slice(0, end).replace(/[\s,:;]+$/, '')}…`
}

/**
 * Add sentences while they fit in a meta description. The first always goes
 * in. An array is a set of alternatives: the first one that fits is used.
 */
export function fitDescription(first, ...more) {
  let out = shorten(first.trim())
  if (out.endsWith('…')) return out
  for (const item of more) {
    for (const s of [item].flat()) {
      if (!s) continue
      const next = `${out} ${s.trim()}`
      if (next.length <= DESC_MAX) { out = next; break }
    }
  }
  return out
}

// What each filter or test is for, in the words people search with. Shown
// after "Ansible <name> filter:" in the title. Anything not listed gets
// "examples with real output".
export const FILTER_HOOKS = {
  default: 'fallback values and default(omit)',
  mandatory: 'fail when a variable is missing',
  ternary: 'inline if/else, with examples',
  bool: 'turn yes/no strings into true/false',
  selectattr: 'filter a list of dictionaries',
  rejectattr: 'drop items by attribute',
  map: 'pull one field from every item',
  select: 'keep items that pass a test',
  reject: 'drop items that pass a test',
  extract: 'look values up by key',
  first: 'the first item of a list',
  last: 'the last item of a list',
  combine: 'merge dictionaries, with examples',
  dict2items: 'loop over a dictionary',
  items2dict: 'turn a list into a dictionary',
  json_query: 'JMESPath queries, with examples',
  flatten: 'flatten nested lists',
  unique: 'remove duplicates from a list',
  union: 'merge two lists without duplicates',
  intersect: 'items that are in both lists',
  difference: 'items in one list but not the other',
  zip: 'pair up items from two lists',
  product: 'every combination of two lists',
  subelements: 'loop over a nested list',
  batch: 'split a list into chunks',
  sort: 'sort a list or by attribute',
  length: 'count items in a list',
  regex_replace: 'search and replace with regex',
  regex_search: 'find a match or capture group',
  regex_findall: 'every regex match as a list',
  split: 'turn a string into a list',
  join: 'turn a list into a string',
  replace: 'replace text in a string',
  trim: 'strip whitespace from a string',
  quote: 'shell-quote a value safely',
  regex_escape: 'escape a string for a regex',
  hash: 'sha1, md5 and other hashes',
  b64decode: 'decode a base64 string',
  b64encode: 'encode a string as base64',
  from_json: 'parse JSON from command output',
  to_json: 'turn data into a JSON string',
  to_nice_json: 'pretty-print JSON',
  from_yaml: 'parse a YAML string',
  to_yaml: 'turn data into YAML',
  to_nice_yaml: 'readable YAML output',
  basename: 'file name from a path',
  dirname: 'directory part of a path',
  splitext: 'split off a file extension',
  path_join: 'build a path from parts',
  ipaddr: 'check and take apart IP addresses',
  to_datetime: 'parse dates and work out durations',
  strftime: 'format a timestamp as a date',
  int: 'convert a string to a number',
  float: 'convert a string to a decimal',
  human_readable: 'bytes to KB, MB and GB',
  human_to_bytes: '10G or 512M to bytes',
  type_debug: "show a variable's real type",
  // tests, used as "Ansible is <name> test: ..."
  defined: 'check a variable exists',
  version: 'compare version numbers',
  match: 'regex match from the start',
  search: 'regex match anywhere',
  contains: 'check a list has an item',
  in: 'check a value is in a list',
  subset: 'check one list is inside another',
  superset: 'check a list holds another',
  number: 'check a value is a number',
  truthy: 'check a value counts as true',
  falsy: 'check a value counts as false',
  failed: 'did a registered task fail',
  succeeded: 'did a registered task succeed',
  changed: 'did a registered task change anything',
  skipped: 'was a registered task skipped',
}

// What each module does, for its title. Search Console shows people look
// modules up by full name (ansible.builtin.slurp) as often as by short name,
// so the title carries the full name when it fits, then what it's for.
export const MODULE_HOOKS = {
  copy: 'copy files or write content',
  template: 'render Jinja2 files',
  file: 'create, delete, chmod, symlink',
  lineinfile: 'add, replace, remove a line',
  blockinfile: 'manage a block of lines',
  replace: 'regex replace in a file',
  stat: 'check if a file exists',
  find: 'find files by name or age',
  slurp: 'read a remote file, b64decode',
  fetch: 'copy files from remote hosts',
  unarchive: 'extract tar.gz and zip',
  ini_file: 'edit INI files',
  command: 'run a command, creates, argv',
  shell: 'pipes, creates, multi-line',
  script: 'run a local script remotely',
  uri: 'call APIs, read JSON',
  get_url: 'download a file',
  wait_for: 'wait for a port or file',
  wait_for_connection: 'wait until a host is up',
  git: 'clone or update a repo',
  set_fact: 'set variables in a play',
  debug: 'print a variable or message',
  assert: 'check conditions, fail_msg',
  fail: 'stop the play with a message',
  include_vars: 'load variables from a file',
}

// Search descriptions for modules whose first summary sentence leaves out what
// people came for. The others use that sentence (see modules-pages.js).
export const MODULE_DESCRIPTIONS = {
  shell: "Run pipes, redirects and multi-line scripts with Ansible's shell module, and see when command is safer. Examples with creates, pipefail and real output.",
  slurp: "Read a file from a remote host into a variable with Ansible's slurp module. It returns base64: use content | b64decode, then from_json for JSON.",
  stat: "Check if a file or directory exists with Ansible's stat module: register the result, then use when: result.stat.exists. With real output.",
  unarchive: "Extract a .tar.gz or .zip with Ansible's unarchive module. Use remote_src: true for archives already on the host or at a URL, and creates to skip reruns.",
}
for (const [name, d] of Object.entries(MODULE_DESCRIPTIONS)) {
  if (!MODULE_HOOKS[name]) throw new Error(`seo: seo/meta.js has a description for module ${name}, which doesn't exist`)
  if (d.length > DESC_MAX) throw new Error(`seo: the description for module ${name} is ${d.length} characters, over ${DESC_MAX}`)
}

/** Titles for a module page, best first; fitTitle picks the first that fits. */
export function moduleTitles(name, fqcn) {
  const hook = MODULE_HOOKS[name]
  if (!hook) throw new Error(`seo: module ${name} has no entry in MODULE_HOOKS (seo/meta.js)`)
  const long = `Ansible ${name} module (${fqcn})`
  // Outside ansible.builtin the full name doesn't say "Ansible", so keep the word.
  if (!fqcn.startsWith('ansible.')) return [`${long}: ${hook}`, long, `Ansible ${name} module: ${hook}`]
  return [`${long}: ${hook}`, `${fqcn} module: ${hook}`, long, `Ansible ${name} module: ${hook}`]
}

// Error messages too long to fit in a title. Each keeps the words people
// paste into a search box. The page heading is still the full message.
export const ERROR_TITLES = {
  'conditional-jinja2-delimiters': 'Ansible: conditionals should not include jinja2 delimiters',
  'found-a-duplicate-dict-key': 'Ansible: found a duplicate dict key (fix)',
  'handler-not-found': 'Ansible: The requested handler was not found (fix)',
  'missing-quotes-around-template': 'Ansible: "might be an issue with missing quotes" (fix)',
  'str-object-has-no-attribute': "Ansible: 'str object' has no attribute (AnsibleUnsafeText)",
  'template-error-expected-token': "Ansible: expected token 'end of print statement' (fix)",
  'unexpected-end-of-template': 'Ansible: Unexpected end of template (Jinja2 fix)',
  'vault-decryption-failed': 'Ansible Vault: Decryption failed, no vault secrets found',
}

// Guides whose own title or description is too long for a search result.
// The page keeps its full title as the heading and its full description as
// the opening paragraph; these are only what search engines show.
export const GUIDE_META = {
  'ansible-cheat-sheet': {
    title: 'Ansible cheat sheet: ansible-playbook options and commands',
    description: 'The ansible-playbook options you actually use (--limit, --tags, --check, --diff, -e, -b) and everyday ansible-vault, ansible-doc and galaxy commands.',
  },
  'ansible-check-mode-diff': {
    title: 'Ansible --check and --diff: dry runs and their limits',
    description: "How --check and --diff work, why command and shell tasks skip in check mode, check_mode: false, ansible_check_mode, and what a dry run can't tell you.",
  },
  'ansible-core-2-19-upgrade': {
    title: 'Upgrading to ansible-core 2.19: what breaks and the fixes',
    description: 'What breaks in ansible-core 2.19: conditionals must be booleans, no templates in when, stricter undefined checks. The exact error messages and the fixes.',
  },
  'ansible-default-omit': {
    title: 'Ansible default(omit): skip optional module arguments',
    description: "How default(omit) leaves a module option out, how it differs from default(''), omit with ternary, and why omit belongs on module options only.",
  },
  'ansible-delegate-to': {
    title: "Ansible delegate_to: which host's variables it uses",
    description: "delegate_to runs a task on another host but templates with the original host's variables. Why ansible_host looks wrong, where facts go, common patterns.",
  },
  'ansible-error-handling': {
    title: 'Ansible error handling: block/rescue, failed_when, ignore_errors',
    description: 'Handle failures in Ansible with block, rescue and always, ignore_errors, failed_when and changed_when, any_errors_fatal and max_fail_percentage.',
  },
  'ansible-facts': {
    title: 'Ansible facts: gather_facts, ansible_facts and setup',
    description: "What Ansible facts are, how to see them with setup, ansible_facts['x'] vs ansible_x, gather_subset, fact caching, other hosts' facts and custom facts.",
  },
  'ansible-handlers': {
    title: "Ansible handlers: notify, flush_handlers, and why one didn't run",
    description: "When Ansible handlers run and why one doesn't: no change, a later failure, a name mismatch or the play ending. With flush_handlers, listen and --force-handlers.",
  },
  'ansible-jinja2-filters': {
    title: 'Ansible Jinja2 filters: examples and how to test them',
    description: 'The Jinja2 filters you use most in Ansible: default, omit, bool, ternary, combine, selectattr, map, dict2items and regex_replace, with inputs and outputs.',
  },
  'ansible-limit-host-patterns': {
    description: 'How Ansible host patterns work: unions, :& intersections, :! exclusions, wildcards and regex, how --limit combines with hosts, and how to test before you run.',
  },
  'ansible-loops': {
    title: 'Ansible loops: loop, with_items, dicts, nested and loop_control',
    description: 'Loop in Ansible: loop vs with_items, dictionaries with dict2items, nested loops with product and subelements, loop_control, register in a loop, until retries.',
  },
  'ansible-magic-variables': {
    title: 'Ansible magic variables: inventory_hostname, hostvars, groups',
    description: 'The variables Ansible sets for you: inventory_hostname vs ansible_host, hostvars, groups, group_names, ansible_play_hosts, playbook_dir and role_path.',
  },
  'ansible-pass-variables-between-plays': {
    title: 'Pass variables between plays, tasks and roles in Ansible',
    description: "Use a value from one play in the next, get a variable out of a block, pass results between tasks, and why a role can't change a variable it was given.",
  },
  'ansible-playbook-execution-order': {
    description: 'The order Ansible runs things: plays, pre_tasks, role dependencies, roles, tasks, post_tasks and handlers, import vs include, and how to list it first.',
  },
  'ansible-register-variables': {
    title: 'Ansible register: what a registered variable contains',
    description: "What register saves: stdout, stdout_lines, rc, changed and failed, results for loops, json for uri, and what's missing when the task was skipped.",
  },
  'ansible-rolling-updates-serial': {
    title: 'Ansible rolling updates: serial, max_fail_percentage, run_once',
    description: 'Update a few hosts at a time: serial as numbers, percentages and lists, max_fail_percentage, why run_once runs per batch, throttle, and load balancers.',
  },
  'ansible-tags': {
    title: 'Ansible tags: --tags, --skip-tags, always and never',
    description: "Run part of a playbook with --tags and --skip-tags, the special always and never tags, and why tags on import_tasks reach every task but include_tasks don't.",
  },
  'ansible-template-module-jinja2': {
    title: 'Ansible templates: the template module and Jinja2 whitespace',
    description: 'Write Jinja2 templates for the template module: where .j2 files go, if and for blocks, trim_blocks and lstrip_blocks whitespace, ansible_managed and validate.',
  },
  'ansible-vault': {
    title: 'Ansible Vault: encrypt files and strings, vault IDs, passwords',
    description: 'Encrypt a file or one value with encrypt_string, view and edit encrypted files, pass the vault password at run time or from a file, and use vault IDs.',
  },
  'ansible-when-task-skipped': {
    title: 'Ansible when conditionals: why a task is skipped',
    description: 'Why an Ansible task is skipped or a when condition misbehaves: facts, strings from -e, undefined variables, import vs include, blocks, loops and register.',
  },
}

// ── dates from git ─────────────────────────────────────────────────────────
// A page's dates are those of the data file that defines it: when that file
// was added and when it last changed. A shallow clone has no real history, so
// it gives no dates rather than wrong ones.

let gitOk = null
const cache = new Map()
function git(args) {
  try { return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return '' }
}

export function fileDates(...files) {
  if (gitOk === null) gitOk = git('rev-parse --is-shallow-repository') === 'false'
  if (!gitOk) return null
  const key = files.join('|')
  if (!cache.has(key)) {
    const list = files.map((f) => `"${f}"`).join(' ')
    const modified = git(`log -1 --format=%cs -- ${list}`)
    const published = git(`log --diff-filter=A --format=%cs -- ${list}`).split('\n').filter(Boolean).pop()
    cache.set(key, modified ? { published: published || modified, modified } : null)
  }
  return cache.get(key)
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const longDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}
