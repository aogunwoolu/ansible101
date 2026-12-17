/**
 * Turns one example block into an editor: variables (YAML) and expression
 * become text boxes, the value is worked out as you type with Ansible101's
 * engine, and the "Open in Ansible101" button always carries the current
 * edit. Built as the app's Panel: a pictogram header, then the fields.
 */
import { loadYaml } from '../lib/yamlSchema'
import { renderJinja2 } from '../lib/jinja2Engine.js'
import { encodeState } from '../lib/shareUrl.js'

// Lucide icons, as the app draws them.
const svg = (paths, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
const PLAY = '<polygon points="6 3 20 12 6 21 6 3"/>'
const ARROW_RIGHT = '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>'

/** The same layout the page uses for the results recorded from Ansible. */
function formatValue(v) {
  if (typeof v === 'string' && v.includes('\n')) return v.replace(/\n$/, '')
  const flat = JSON.stringify(v ?? null)
  return flat.length <= 72
    ? flat.replaceAll('","', '", "').replaceAll('":', '": ').replaceAll(',"', ', "').replaceAll('],[', '], [')
    : JSON.stringify(v, null, 2)
}

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  if (text !== undefined) node.textContent = text
  return node
}

let uid = 0

export function openRunner(block, btn) {
  uid += 1
  const vars0 = block.querySelector('[data-run-vars]')?.textContent ?? ''
  const expr0 = block.querySelector('[data-run-expr]')?.textContent ?? ''
  const appLink = block.querySelector('[data-run-app]')
  // The ansible-core versions whose result Ansible101's engine matches.
  const agreeWith = (block.dataset.agree ?? '').split(' ').filter(Boolean)
  const core = () => document.documentElement.dataset.core
  const agrees = () => !core() || agreeWith.includes(core())
  const id = (s) => `run-${s}-${uid}`

  const box = el('section', { class: 'runner', 'aria-labelledby': id('title') })

  const header = el('header')
  const pic = el('span', { class: 'pic', 'aria-hidden': 'true' })
  pic.innerHTML = svg(PLAY, 13)
  const title = el('h4', { id: id('title') }, 'Your version')
  const reset = el('button', { type: 'button', class: 'linkbtn' }, 'Reset')
  header.append(pic, title, reset)
  box.append(header)

  const body = el('div', { class: 'rbody' })
  body.append(el('label', { class: 'lbl', for: id('vars') }, 'Variables (YAML)'))
  const varsIn = el('textarea', { id: id('vars'), rows: String(Math.max(2, vars0.split('\n').length + 1)), spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' })
  varsIn.value = vars0
  body.append(varsIn)

  body.append(el('label', { class: 'lbl', for: id('expr') }, 'Expression'))
  const exprIn = el('textarea', { id: id('expr'), rows: String(Math.max(1, expr0.split('\n').length)), spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' })
  exprIn.value = expr0
  body.append(exprIn)

  body.append(el('p', { class: 'lbl', id: id('out-l') }, 'Result in Ansible101'))
  const out = el('pre', { 'aria-live': 'polite', 'aria-labelledby': id('out-l') })
  const outCode = el('code')
  out.append(outCode)
  body.append(out)

  const warn = el('p', { class: 'runwarn' })
  const warnText = () => `For this example Ansible101 gives a different answer from ansible-core ${core()}. The result from ansible-core, below, is the one to trust.`
  warn.hidden = true
  body.append(warn)

  const bar = el('p', { class: 'runbar' })
  const open = el('a', { class: 'go-btn', href: appLink?.getAttribute('href') ?? '/jinja' }, 'Open in Ansible101')
  const goPic = el('span', { class: 'go-pic' })
  goPic.innerHTML = svg(ARROW_RIGHT)
  open.append(goPic)
  bar.append(open)
  body.append(bar)
  box.append(body)

  function run() {
    let facts = {}
    const varsText = varsIn.value
    if (varsText.trim()) {
      try {
        facts = loadYaml(varsText)
        if (facts === null || typeof facts !== 'object' || Array.isArray(facts)) throw new Error('not a mapping')
      } catch {
        out.classList.add('bad')
        outCode.textContent = 'The variables must be YAML key: value pairs, such as\nusers: [alice, bob]'
        return
      }
    }
    const expr = exprIn.value.trim()
    const r = renderJinja2(expr, facts)
    if (r.error) {
      out.classList.add('bad')
      outCode.textContent = `Error: ${r.error}`
    } else if (r.value === undefined) {
      out.classList.add('bad')
      outCode.textContent = 'Undefined. Ansible stops here with an "is undefined" error.'
    } else {
      out.classList.remove('bad')
      outCode.textContent = r.omitted ? r.result : formatValue(r.value)
    }
    const edited = expr !== expr0.trim() || varsText.trim() !== vars0.trim()
    warn.hidden = agrees() || edited
    warn.textContent = warnText()
    const hash = encodeState(expr, Object.keys(facts).length ? facts : null, [], {})
    if (hash) open.href = `/jinja#${hash}`
  }

  let timer = 0
  const later = () => { clearTimeout(timer); timer = setTimeout(run, 150) }
  varsIn.addEventListener('input', later)
  exprIn.addEventListener('input', later)
  reset.addEventListener('click', () => { varsIn.value = vars0; exprIn.value = expr0; run(); exprIn.focus() })
  document.addEventListener('a101:core', run)

  // The editor takes the place of the static variables and expression; the
  // result Ansible returned stays below it for comparison.
  for (const sel of ['[data-run-vars]', '[data-run-expr]']) {
    const shown = block.querySelector(sel)
    if (!shown) continue
    const label = shown.previousElementSibling
    if (label?.classList.contains('lbl')) label.hidden = true
    shown.hidden = true
  }
  for (const coreLabel of block.querySelectorAll('[data-run-core]')) coreLabel.textContent = `${coreLabel.textContent}, for the original example`
  block.querySelector('h3')?.after(box)
  btn.closest('.runopen')?.remove()
  run()
  exprIn.focus()
  exprIn.setSelectionRange(exprIn.value.length, exprIn.value.length)
}
