/**
 * The values Run order is worked out with, for one host: its facts, then
 * everything its inventory, group_vars, roles, plays and -e give it.
 * What's only known at run time, or encrypted, is left out, so a condition that
 * reads it says "depends" instead of guessing.
 * Checked against real runs by scripts/verify-conditions.mjs.
 */
import { resolveHostVars, playTargetsHost } from './precedence.js'
import { resolveTemplate } from './jinja2Engine.js'
import { isVaulted } from './secrets.js'

/** ansible_facts['os_family'] is the same fact as ansible_os_family. */
export function withAnsibleFacts(facts = {}) {
  const short = Object.fromEntries(Object.entries(facts).filter(([k]) => k.startsWith('ansible_') && k !== 'ansible_facts').map(([k, v]) => [k.slice(8), v]))
  return { ...facts, ansible_facts: { ...short, ...facts.ansible_facts } }
}

/** Does this play run on the host? null when its hosts: is a template that can't be worked out. */
export function playReaches(play, host, groups, values = {}) {
  const pattern = [].concat(play?.hosts ?? []).join(':')
  if (!/\{\{/.test(pattern)) return playTargetsHost(play, host, groups)
  const r = resolveTemplate(pattern, values)
  return r.state === 'ok' ? playTargetsHost({ hosts: r.native }, host, groups) : null
}

/** opts: what resolveHostVars takes. */
export function planFacts(host, opts) {
  const out = withAnsibleFacts(opts.facts)
  if (!host) return out
  for (const [k, { winner }] of Object.entries(resolveHostVars(host, opts).vars)) {
    if (winner.value === undefined || isVaulted(winner.value)) delete out[k]
    else out[k] = winner.value
  }
  return out
}
