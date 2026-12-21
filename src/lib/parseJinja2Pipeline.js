/**
 * Splits a Jinja2 expression like
 *   {{ groups['all'] | map('upper') | sort | join(', ') }}
 * into its input and filter steps, and evaluates each prefix so the UI can
 * show the value after every filter.
 */
import { describeFilter } from './filterTranslations'
import { evaluateStrict, renderStrict, undefinedName, filterNames, TAKES_UNDEFINED } from './jinja2Engine'
import { REFERENCE_FILTERS } from './referenceNames'
import { closestName, explainJinja } from './explainErrors'

const SINGLE_EXPR_RE = /^\s*\{\{-?([\s\S]*?)-?\}\}\s*$/

/** Split on top-level `|`, ignoring pipes inside brackets and quotes. */
function splitTopLevel(expr, sep) {
  const parts = []
  let current = ''
  let depth = 0
  let quote = null
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i]
    if (quote) {
      current += ch
      if (ch === '\\') { current += expr[i + 1] ?? ''; i += 1 }
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") { quote = ch; current += ch; continue }
    if ('([{'.includes(ch)) depth += 1
    if (')]}'.includes(ch)) depth -= 1
    if (ch === sep && depth === 0 && !(sep === '|' && expr[i + 1] === '|')) {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

function parseFilterToken(token) {
  const paren = token.indexOf('(')
  if (paren === -1) return { name: token.trim(), args: [] }
  const name = token.slice(0, paren).trim()
  const inner = token.slice(paren + 1, token.lastIndexOf(')'))
  return { name, args: splitTopLevel(inner, ',') }
}

/**
 * Returns steps: { type: 'input'|'filter'|'template', token, label, desc, expr }.
 * Anything that isn't a single `{{ … }}` expression (plain text around it,
 * several expressions, `{% %}` blocks) becomes one 'template' step.
 */
export function parseJinja2Pipeline(raw) {
  const src = String(raw ?? '').trim()
  if (!src) return []
  const single = src.match(SINGLE_EXPR_RE)
  const isBare = !/\{\{|\{%/.test(src)
  if (!single && !isBare) {
    return [{ type: 'template', token: src, label: 'Template', desc: 'Rendered as a whole template.', template: src }]
  }

  const segments = splitTopLevel(single ? single[1].trim() : src, '|')
  if (segments.length === 0) return []

  const steps = [{
    type: 'input',
    token: segments[0],
    label: 'Input',
    desc: `The value of ${segments[0]}.`,
    expr: segments[0],
  }]
  for (let i = 1; i < segments.length; i += 1) {
    const { name, args } = parseFilterToken(segments[i])
    const { label, desc } = describeFilter(name, args)
    steps.push({ type: 'filter', name, token: segments[i], label, desc, expr: segments.slice(0, i + 1).join(' | ') })
  }
  return steps
}

/** Why a step failed: a filter Ansible101 can't run, a mistyped one, or a syntax error. */
function failure(error) {
  const name = error.match(/filter not found:\s*(\S+)/)?.[1]
  if (!name) { const { text, url } = explainJinja(error); return { error: text ?? error, detail: text ? error : null, helpUrl: url } }
  // Real filters this engine doesn't have (json_query, a collection's own) work in Ansible.
  if (name.includes('.') || REFERENCE_FILTERS.has(name)) return { unsupported: true, error: `Ansible101 can’t run ${name} here, so the value stops being known. Ansible can run it.` }
  const near = closestName(name, new Set([...filterNames(), ...REFERENCE_FILTERS]))
  return { error: `There’s no filter called ${name}${near ? `. Did you mean ${near}?` : ', unless a collection or filter plugin of yours has it.'}` }
}

/**
 * Each step with its value. The first that can't give one ends the chain, as in
 * Ansible: it gets error or undefinedStop, and the rest get notRun.
 */
export function evaluatePipeline(steps, context) {
  let stopped = false
  return steps.map((step, i) => {
    if (stopped) return { ...step, notRun: true }
    const template = step.type === 'template'
    const r = template ? renderStrict(step.template, context) : evaluateStrict(step.expr, context)
    if (r.error) { stopped = true; return { ...step, ...failure(r.error) } }
    // default() and the like are there to take an undefined value.
    if (r.undef && (r.stopped || !TAKES_UNDEFINED.has(steps[i + 1]?.name))) {
      stopped = true
      return { ...step, undefinedStop: true, undefinedName: undefinedName(template ? (step.template.match(/\{\{([\s\S]*?)\}\}/g) ?? []).map((x) => x.slice(2, -2)).join(' + ') : step.expr, context) }
    }
    return { ...step, result: template ? r.result : r.value }
  })
}
