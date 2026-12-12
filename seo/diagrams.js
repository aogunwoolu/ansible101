/**
 * Diagrams and figures for the guides. Diagrams are inline SVG styled by
 * the page's CSS variables (see .d rules in plugin.js), so they follow the
 * light and dark themes. Keep them simple: boxes, arrows, short labels.
 */
import { esc } from './util.js'

const lines = (text, x, y, lh = 17) => {
  const ls = String(text).split('\n')
  const y0 = y - ((ls.length - 1) * lh) / 2
  return ls.map((l, i) => `<tspan x="${x}" y="${y0 + i * lh}">${esc(l)}</tspan>`).join('')
}

export const box = (x, y, w, h, text, cls = '', align = 'middle') => {
  const tx = align === 'start' ? x + 12 : align === 'end' ? x + w - 12 : x + w / 2
  return `<g class="${cls}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/><text x="${tx}" y="${y + h / 2}" text-anchor="${align}" dominant-baseline="central">${lines(text, tx, y + h / 2)}</text></g>`
}

export const arrow = (x1, y1, x2, y2) => `<line class="arr" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#a101-arrow)"/>`
export const line = (x1, y1, x2, y2) => `<line class="arr" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`
export const label = (x, y, text, cls = 'lbl', anchor = 'middle') => `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}" dominant-baseline="central">${lines(text, x, y, 15)}</text>`

export const diagram = (w, h, body, caption) => `<figure class="diagram"><div class="dscroll"><svg class="d" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(caption)}">${body}</svg></div><figcaption>${esc(caption)}</figcaption></figure>`

/** Shared <defs>, written once per page. */
export const SVG_DEFS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><marker id="a101-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z"/></marker></defs></svg>'

/** App screenshot. Files live in public/guides/img. */
export const shot = (file, alt, caption) => `<figure class="shot"><img src="/guides/img/${file}" width="1536" height="695" alt="${esc(alt)}" loading="lazy" decoding="async" /><figcaption>${caption}</figcaption></figure>`

// ── the diagrams ────────────────────────────────────────────────────────

export function precedenceLadder() {
  const bands = [
    ['Role defaults', '2'],
    ['Inventory: group_vars, host_vars', '3 to 10'],
    ['Facts', '11'],
    ['Play: vars, vars_prompt, vars_files', '12 to 14'],
    ['Role vars', '15'],
    ['Block and task vars', '16 to 17'],
    ['include_vars, set_fact, register', '18 to 19'],
    ['Role and include params', '20 to 21'],
    ['Extra vars (-e)', '22'],
  ]
  let body = ''
  bands.forEach(([name, lvl], i) => {
    const y = 16 + i * 38
    const w = 300 + i * 40
    body += box(70, y, w, 30, name, i === bands.length - 1 ? 'hi' : '', 'start')
    body += label(70 + w - 12, y + 15, lvl, 'lbl', 'end')
  })
  body += arrow(36, 20, 36, 16 + 8 * 38 + 26)
  body += label(36, 8, 'loses', 'lbl')
  body += label(36, 16 + 9 * 38 + 6, 'wins', 'lbl')
  return diagram(720, 16 + 9 * 38 + 20, body, 'Variable sources grouped by precedence. Each band beats every band above it.')
}

export function limitPipeline() {
  let body = ''
  body += box(0, 16, 210, 60, '1. Plain terms: union\nweb:db', '')
  body += box(255, 16, 210, 60, '2. & terms: keep only\n&production', '')
  body += box(510, 16, 210, 60, '3. ! terms: remove\n!db-02', 'hi')
  body += arrow(210, 46, 253, 46)
  body += arrow(465, 46, 508, 46)
  body += label(105, 112, 'web-01  web-02\ndb-01  db-02', 'mono')
  body += label(360, 112, 'web-01  db-01', 'mono')
  body += label(615, 112, 'web-01', 'mono')
  return diagram(720, 150, body, 'How Ansible evaluates web:db:&production:!db-02, whatever order the terms are written in.')
}

export function importVsInclude() {
  let body = ''
  body += label(180, 14, 'import_tasks', 'lbl')
  body += box(20, 32, 320, 50, 'import_tasks: checks.yml\nwhen: run_checks', 'sign')
  body += line(40, 82, 40, 226)
  ;['Task A', 'Task B', 'Task C'].forEach((t, i) => {
    const y = 102 + i * 46
    body += arrow(40, y + 17, 64, y + 17)
    body += box(66, y, 274, 34, `${t}    when: run_checks`, '', 'start')
  })
  body += label(540, 14, 'include_tasks', 'lbl')
  body += box(380, 32, 320, 50, 'include_tasks: checks.yml\nwhen: run_checks', 'sign')
  body += arrow(540, 82, 540, 100)
  body += box(400, 102, 280, 34, 'when is checked once, for the include', 'hi')
  body += arrow(480, 136, 480, 156)
  body += arrow(600, 136, 600, 202)
  body += box(400, 158, 160, 34, 'true: tasks run', '')
  body += box(520, 204, 180, 34, 'false: nothing loads', 'skip')
  return diagram(720, 250, body, 'import copies the when onto every task inside. include checks it once.')
}

export function jinjaPipeline() {
  const vals = ['users   (a list of 3 dicts)', 'a list of 2 dicts (active only)', "['alice', 'carol']", "'alice, carol'"]
  const filters = ["| selectattr('active')", "| map(attribute='name')", "| join(', ')"]
  let body = ''
  vals.forEach((v, i) => {
    const y = 10 + i * 78
    body += box(150, y, 330, 40, v, i === vals.length - 1 ? 'hi mono' : 'mono')
    if (i < filters.length) {
      body += arrow(315, y + 40, 315, y + 76)
      body += label(335, y + 58, filters[i], 'mono', 'start')
    }
  })
  return diagram(720, 10 + 3 * 78 + 50, body, "Each filter takes the value on its left and returns a new one.")
}

export function runOrder() {
  const steps = [
    ['Gather facts', ''],
    ['pre_tasks', ''],
    ['Handlers notified so far', 'hi'],
    ['roles (each role\'s dependencies first)', ''],
    ['tasks', ''],
    ['Handlers notified so far', 'hi'],
    ['post_tasks', ''],
    ['Handlers notified so far', 'hi'],
  ]
  let body = ''
  steps.forEach(([t, cls], i) => {
    const y = 10 + i * 48
    body += box(190, y, 340, 32, t, cls)
    if (i < steps.length - 1) body += arrow(360, y + 32, 360, y + 46)
  })
  return diagram(720, 10 + 8 * 48, body, 'The fixed order of sections inside one play, whatever order you write them in.')
}

export function variableScope() {
  let body = ''
  body += label(330, 14, 'Play 1  (hosts: web01)', 'lbl')
  body += label(570, 14, 'Play 2  (hosts: db01)', 'lbl')
  const rows = [
    ['vars: on play 1', ['app_env = prod', ''], ['undefined', 'skip']],
    ['set_fact token\non web01 in play 1', ['token = abc', ''], ['token: undefined\n(db01 has no token)', 'skip']],
    ['Read through\nhostvars', ["hostvars['web01'].token", 'mono'], ["hostvars['web01'].token\n= abc", 'hi mono']],
  ]
  rows.forEach(([name, a, b], i) => {
    const y = 34 + i * 66
    body += label(10, y + 26, name, '', 'start')
    body += box(230, y, 200, 52, a[0], a[1])
    body += box(470, y, 200, 52, b[0], b[1])
  })
  return diagram(720, 34 + 3 * 66, body, 'Play vars end with the play. set_fact and register stay on the host for the rest of the run, and other hosts read them through hostvars.')
}

export function delegation() {
  let body = ''
  body += box(20, 20, 280, 56, 'Task for web01\ninventory_hostname = web01', '')
  body += box(420, 20, 280, 56, 'Runs on lb01\n(delegate_to: lb01)', 'hi')
  body += arrow(300, 48, 418, 48)
  body += label(360, 36, 'delegate_to', 'lbl')
  body += line(160, 76, 160, 106)
  body += line(560, 76, 560, 106)
  body += box(20, 108, 280, 92, "Templated with web01's variables\n{{ inventory_hostname }} → web01\n{{ ansible_host }} → web01's address", '', 'start')
  body += box(420, 108, 280, 92, "Connects with lb01's settings\nansible_host, ansible_user and\nansible_port of lb01", '', 'start')
  return diagram(720, 214, body, "delegate_to changes where the task runs, not whose variables it sees.")
}

export function omitFlow() {
  let body = ''
  body += box(160, 10, 400, 46, 'uid: "{{ app_uid | default(omit) }}"', 'mono')
  body += arrow(300, 56, 175, 118)
  body += arrow(420, 56, 545, 118)
  body += label(176, 82, 'app_uid undefined', 'lbl')
  body += label(546, 82, 'app_uid = 1500', 'lbl')
  body += box(20, 120, 310, 84, 'The module gets name and shell.\nuid is not sent at all, so the\nmodule uses its own default.', '')
  body += box(390, 120, 310, 84, 'The module gets name, shell\nand uid: 1500.', 'hi')
  return diagram(720, 218, body, 'default(omit) leaves the option out entirely when the variable is undefined.')
}

export function trustFlow() {
  let body = ''
  body += label(150, 12, 'Strings that contain {{ }}', 'lbl')
  body += box(20, 30, 260, 40, 'Playbooks, roles, vars files', '')
  body += box(20, 84, 260, 40, 'Most built-in inventory plugins', '')
  body += box(20, 150, 260, 40, 'Module results', 'muted')
  body += box(440, 56, 260, 40, 'Rendered as templates', 'hi')
  body += box(440, 150, 260, 40, 'Returned as-is', '')
  body += arrow(280, 50, 438, 72)
  body += arrow(280, 104, 438, 80)
  body += arrow(280, 170, 438, 170)
  return diagram(720, 204, body, 'From ansible-core 2.19, only templates from trusted sources are rendered.')
}
