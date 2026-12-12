/**
 * Splits a Jinja2 expression like
 *   {{ groups['all'] | map('upper') | sort | join(', ') }}
 * into its input and filter steps, and evaluates each prefix so the UI can
 * show the value after every filter.
 */
import { describeFilter } from './filterTranslations'
import { evaluateExpression, renderJinja2 } from './jinja2Engine'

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

export function evaluatePipeline(steps, context) {
  return steps.map((step) => {
    if (step.type === 'template') {
      const { result, error } = renderJinja2(step.template, context)
      return { ...step, result, error }
    }
    const { value, error } = evaluateExpression(step.expr, context)
    return { ...step, result: value, error }
  })
}
