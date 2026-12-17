/**
 * Small playbooks for the 2.19 upgrade check, each run in real ansible-core
 * 2.18 and 2.19 by scripts/verify-upgrade.mjs. `breaks` says whether 2.19
 * stops on it (the script confirms it); `rule` is the finding the checker
 * must report for it, or null when it must report nothing.
 */
const play = (vars, tasks) => `- hosts: localhost
  gather_facts: false
  vars:
${Object.entries(vars).map(([k, v]) => `    ${k}: ${JSON.stringify(v)}`).join('\n') || '    _none: 0'}
  tasks:
${tasks}
`
const debug = (extra) => `    - name: case
      ansible.builtin.debug:
        msg: ran
${extra}`

// Conditionals real projects use all the time. 2.19 runs all of them, and
// the check must not flag any.
const COMMON = `- hosts: localhost
  gather_facts: false
  vars:
    enabled: true
    app_state: present
    users:
      - { name: alice, active: true }
      - { name: bob, active: false }
    config: { port: 80 }
  tasks:
    - name: Run a command
      ansible.builtin.command: echo changed
      register: result
      changed_when: "'changed' in result.stdout"
      failed_when: result.rc != 0 and 'exists' not in result.stderr
    - ansible.builtin.debug: { msg: a }
      when: result is changed
    - ansible.builtin.debug: { msg: b }
      when: result is succeeded and enabled
    - ansible.builtin.debug: { msg: c }
      when: "'web' in group_names or inventory_hostname == 'localhost'"
    - ansible.builtin.debug: { msg: d }
      when: not (enabled and app_state == 'absent')
    - ansible.builtin.debug: { msg: e }
      when:
        - enabled
        - app_state | default('present') == 'present'
        - config.port is defined
    - ansible.builtin.debug: { msg: "{{ item.name }}" }
      loop: "{{ users }}"
      when: item.active
    - ansible.builtin.debug: { msg: f }
      when: >-
        result.stdout_lines | length > 0
        and result.rc == 0
    - ansible.builtin.debug: { msg: g }
      when: missing_flag | default(false) | bool
    - ansible.builtin.debug: { msg: h }
      when: users | selectattr('active') | list | length == 1
    - ansible.builtin.debug: { msg: "{{ item.key }}" }
      loop: "{{ config | dict2items }}"
      when: item.value | int > 0
    - ansible.builtin.command: echo retry
      register: polled
      until: polled is succeeded
      retries: 2
      delay: 0
      changed_when: false
    - ansible.builtin.assert:
        that:
          - enabled
          - users | length == 2
          - result.stdout is search('changed')
`

export const UPGRADE_CASES = [
  { id: 'common-patterns', rule: null, breaks: false, yaml: COMMON },
  { id: 'loop-item-string', rule: 'non-boolean', breaks: true, yaml: play({ users: [{ name: 'alice', active: 'yes' }] }, `    - ansible.builtin.debug:
        msg: "{{ item.name }}"
      loop: "{{ users }}"
      when: item.active
`) },
  { id: 'loop-item-bool', rule: null, breaks: false, yaml: play({ users: [{ name: 'alice', active: true }] }, `    - ansible.builtin.debug:
        msg: "{{ item.name }}"
      loop: "{{ users }}"
      when: item.active
`) },
  { id: 'string-var', rule: 'non-boolean', breaks: true, yaml: play({ app_name: 'web' }, debug('      when: app_name')) },
  { id: 'bool-var', rule: null, breaks: false, yaml: play({ enabled: true }, debug('      when: enabled')) },
  { id: 'quoted-yes', rule: 'non-boolean', breaks: true, yaml: play({ enabled: 'yes' }, debug('      when: enabled')) },
  { id: 'quoted-subexpression', rule: 'non-boolean', breaks: true, yaml: play({ x: 'abc' }, `    - ansible.builtin.assert:
        that: x is defined and 'x | length > 0'
`) },
  { id: 'tilde-precedence', rule: 'non-boolean', breaks: true, yaml: play({}, `    - ansible.builtin.assert:
        that: inventory_hostname is contains "local" ~ "host"
`) },
  { id: 'embedded-template', rule: 'embedded-template', breaks: true, yaml: play({ value: 1 }, debug('      when: 1 + {{ value }} == 2')) },
  { id: 'embedded-in-that', rule: 'embedded-template', breaks: true, yaml: play({ out: ['hi mom'] }, `    - ansible.builtin.assert:
        that: "'hi mom' in {{ out }}"
`) },
  { id: 'whole-template', rule: null, breaks: false, yaml: play({ enabled: true }, debug('      when: "{{ enabled }}"')) },
  { id: 'range-loop', rule: 'range', breaks: true, yaml: play({}, `    - ansible.builtin.debug:
        msg: "{{ item }}"
      loop: "{{ range(0, 2) }}"
`) },
  { id: 'range-list', rule: null, breaks: false, yaml: play({}, `    - ansible.builtin.debug:
        msg: "{{ item }}"
      loop: "{{ range(0, 2) | list }}"
`) },
  { id: 'stat-exists', rule: 'stat-exists', breaks: true, yaml: play({}, `    - ansible.builtin.stat:
        path: /etc/hostname
      register: st
    - ansible.builtin.debug:
        msg: ran
      failed_when: st.exists is false
`) },
  { id: 'stat-stat-exists', rule: null, breaks: false, yaml: play({}, `    - ansible.builtin.stat:
        path: /etc/hostname
      register: st
    - ansible.builtin.debug:
        msg: ran
      when: st.stat.exists
`) },
  { id: 'rc-int', rule: 'non-boolean', breaks: true, yaml: play({}, `    - ansible.builtin.command: "true"
      register: r
      changed_when: false
    - ansible.builtin.debug:
        msg: ran
      when: not r.rc
    - ansible.builtin.debug:
        msg: ran
      when: r.rc
`) },
  { id: 'stdout-string', rule: 'non-boolean', breaks: true, yaml: play({}, `    - ansible.builtin.command: echo hi
      register: r
      changed_when: false
    - ansible.builtin.debug:
        msg: ran
      when: r.stdout
`) },
  { id: 'length-int', rule: 'non-boolean', breaks: true, yaml: play({ pkgs: ['a'] }, debug('      when: pkgs | length')) },
  { id: 'and-returns-operand', rule: 'non-boolean', breaks: true, yaml: play({ enabled: true, app_name: 'web' }, debug('      when: enabled and app_name')) },
  { id: 'not-string', rule: null, breaks: false, yaml: play({ app_name: 'web' }, debug('      when: not app_name')) },
  { id: 'comparison', rule: null, breaks: false, yaml: play({ app_name: 'web' }, debug('      when: app_name == "web"')) },
  { id: 'length-compare', rule: null, breaks: false, yaml: play({ pkgs: ['a'] }, debug('      when: pkgs | length > 0')) },
  { id: 'bool-filter', rule: null, breaks: false, yaml: play({ enabled: 'yes' }, debug('      when: enabled | bool')) },
  { id: 'list-of-conditions', rule: null, breaks: false, yaml: play({ a: true, b: true }, debug('      when:\n        - a\n        - b')) },
  { id: 'async-finished', rule: 'async-finished', breaks: true, yaml: play({ job: { finished: 1, started: 1 } }, debug('      when: job.finished')) },
  { id: 'is-defined', rule: null, breaks: false, yaml: play({}, debug('      when: missing_var is defined')) },
  { id: 'default-false', rule: null, breaks: false, yaml: play({}, debug('      when: missing_var | default(false)')) },
  { id: 'default-string', rule: 'non-boolean', breaks: true, yaml: play({}, debug('      when: missing_var | default("")')) },
  { id: 'if-no-else', rule: 'if-without-else', breaks: false, changes: true, yaml: play({ label: '{% if false %}x{% endif %}' }, `    - ansible.builtin.debug:
        msg: "{{ label }}"
`) },
  { id: 'replace-on-list', rule: 'string-filter-on-list', breaks: false, changes: true, yaml: play({}, `    - ansible.builtin.debug:
        msg: "{{ ['test1', 'test2'] | replace('test', 'prod') }}"
`) },
]
