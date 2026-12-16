/**
 * Turns one example block into an editor: variables (YAML) and expression
 * become text boxes, the value is worked out as you type with Ansible101's
 * engine, and the "Open in Ansible101" link always carries the current edit.
 */
import yaml from 'js-yaml'
import { renderJinja2 } from '../lib/jinja2Engine.js'
import { encodeState } from '../lib/shareUrl.js'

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
  const agrees = block.dataset.agree !== '0'

  const box = el('div', { class: 'runner' })
  const varsId = `run-vars-${uid}`
  const exprId = `run-expr-${uid}`
  const outId = `run-out-${uid}`

  box.append(el('label', { class: 'lbl', for: varsId }, 'Variables (YAML)'))
  const varsIn = el('textarea', { id: varsId, rows: String(Math.max(2, vars0.split('\n').length + 1)), spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' })
  varsIn.value = vars0
  box.append(varsIn)

  box.append(el('label', { class: 'lbl', for: exprId }, 'Expression'))
  const exprIn = el('textarea', { id: exprId, rows: String(Math.max(1, expr0.split('\n').length)), spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' })
  exprIn.value = expr0
  box.append(exprIn)

  box.append(el('p', { class: 'lbl', id: `${outId}-l` }, 'Result in Ansible101'))
  const out = el('pre', { id: outId, 'aria-live': 'polite', 'aria-labelledby': `${outId}-l` })
  const outCode = el('code')
  out.append(outCode)
  box.append(out)

  const warn = el('p', { class: 'runwarn' })
  warn.hidden = true
  box.append(warn)

  const actions = el('p', { class: 'runbar' })
  const open = el('a', { class: 'btn', href: appLink?.getAttribute('href') ?? '/jinja' }, 'Open in Ansible101')
  const reset = el('button', { type: 'button', class: 'linkbtn' }, 'Reset')
  actions.append(open, reset)
  box.append(actions)

  function run() {
    let facts = {}
    const varsText = varsIn.value
    if (varsText.trim()) {
      try {
        facts = yaml.load(varsText)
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
    warn.hidden = agrees || edited
    const hash = encodeState(expr, Object.keys(facts).length ? facts : null, [], {})
    if (hash) open.href = `/jinja#${hash}`
  }

  warn.textContent = 'For this example Ansible101 gives a different answer from Ansible. The result above, from ansible-core, is the one to trust.'

  let timer = 0
  const later = () => { clearTimeout(timer); timer = setTimeout(run, 150) }
  varsIn.addEventListener('input', later)
  exprIn.addEventListener('input', later)
  reset.addEventListener('click', () => { varsIn.value = vars0; exprIn.value = expr0; run(); exprIn.focus() })

  // The editor takes the place of the static variables and expression; the
  // result Ansible returned stays below it for comparison.
  for (const sel of ['[data-run-vars]', '[data-run-expr]']) {
    const shown = block.querySelector(sel)
    if (!shown) continue
    const label = shown.previousElementSibling
    if (label?.classList.contains('lbl')) label.hidden = true
    shown.hidden = true
  }
  const coreLabel = block.querySelector('[data-run-core]')
  if (coreLabel) coreLabel.textContent = `${coreLabel.textContent}, for the original example`
  block.querySelector('h3')?.after(box)
  btn.closest('.runopen')?.remove()
  run()
  exprIn.focus()
  exprIn.setSelectionRange(exprIn.value.length, exprIn.value.length)
}
