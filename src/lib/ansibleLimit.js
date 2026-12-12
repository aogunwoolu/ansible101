/**
 * ansibleLimit.js
 * Implements Ansible's host pattern / --limit matching logic.
 *
 * Ansible colon-separates groups in patterns and supports:
 *   group1:group2        → union  (run on hosts in either group)
 *   group1:&group2       → intersection (run on hosts in BOTH)
 *   group1:!group2       → difference (in group1 but NOT group2)
 *   web*                 → wildcard (fnmatch-style)
 *   all / *              → all known hosts
 *   hostname             → exact host
 *
 * The --limit is ANDed on top: a host runs only if it matches
 * BOTH the play's hosts pattern AND the limit pattern.
 */

/**
 * Expand a single term (no modifiers) to a Set of hostnames.
 */
function expandTerm(term, inventory, allHosts) {
  const t = term.trim()
  if (!t || t === 'all' || t === '*') return new Set(allHosts)
  if (inventory[t]) return new Set(inventory[t])
  // `~regex` and wildcards match group names as well as host names.
  let re = null
  if (t.startsWith('~')) {
    try { re = new RegExp(t.slice(1)) } catch { return new Set() }
  } else if (/[*?]/.test(t)) {
    re = new RegExp(`^${t.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`)
  }
  if (re) {
    const out = new Set(allHosts.filter((h) => re.test(h)))
    for (const [g, hosts] of Object.entries(inventory)) if (re.test(g)) hosts.forEach((h) => out.add(h))
    return out
  }
  // Exact hostname
  if (allHosts.includes(t)) return new Set([t])
  return new Set()
}

/**
 * Evaluate a full Ansible host pattern string against an inventory.
 * inventory: { groupName: string[] }
 * Returns a Set<string> of matching hostnames.
 */
export function matchHostPattern(pattern, inventory = {}) {
  const allHosts = [...new Set(Object.values(inventory).flat())]

  if (!pattern || pattern.trim() === '' || pattern.trim() === 'all' || pattern.trim() === '*') {
    return new Set(allHosts)
  }

  // Ansible splits on commas when there are any, otherwise on colons, and
  // keeps the modifier chars (& !) attached to the term. It then applies
  // plain terms first, then & terms, then ! terms, whatever the written
  // order, so `!staging:web` means the same as `web:!staging`.
  const parts = (pattern.includes(',') ? pattern.split(',') : pattern.split(':'))
    .map((p) => p.trim())
    .filter(Boolean)
  const rank = (p) => (p.startsWith('!') ? 2 : p.startsWith('&') ? 1 : 0)
  parts.sort((a, b) => rank(a) - rank(b))

  let result = null // null = uninitialised

  for (const part of parts) {

    if (part.startsWith('&')) {
      // Intersection
      const hosts = expandTerm(part.slice(1), inventory, allHosts)
      result = result === null
        ? hosts
        : new Set([...result].filter((h) => hosts.has(h)))
    } else if (part.startsWith('!')) {
      // Exclusion
      const hosts = expandTerm(part.slice(1), inventory, allHosts)
      if (result === null) result = new Set(allHosts)
      result = new Set([...result].filter((h) => !hosts.has(h)))
    } else {
      // Union
      const hosts = expandTerm(part, inventory, allHosts)
      if (result === null) result = new Set()
      hosts.forEach((h) => result.add(h))
    }
  }

  return result ?? new Set()
}

/**
 * Given a play and a --limit string, return which hosts would run.
 * Returns { playHosts: Set, limitedHosts: Set, skipped: boolean }
 */
export function applyLimit(playHostsPattern, limitPattern, inventory = {}) {
  const playHosts = matchHostPattern(playHostsPattern || 'all', inventory)
  if (!limitPattern || !limitPattern.trim()) {
    return { playHosts, limitedHosts: playHosts, skipped: playHosts.size === 0 }
  }
  const limitHosts = matchHostPattern(limitPattern, inventory)
  const limitedHosts = new Set([...playHosts].filter((h) => limitHosts.has(h)))
  return { playHosts, limitedHosts, skipped: limitedHosts.size === 0 }
}
