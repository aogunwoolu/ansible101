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

/** The inventory file's own host order per group, when the parser kept it. */
export const HOST_ORDER = Symbol.for('ansible101.hostOrder')

/** Split a pattern on commas, or else on colons outside [ ] (web[0:2]:db). */
export function splitPattern(pattern) {
  if (pattern.includes(',')) return pattern.split(',')
  const out = []
  let depth = 0
  let from = 0
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i]
    if (ch === '[') depth += 1
    else if (ch === ']') depth = Math.max(0, depth - 1)
    else if (ch === ':' && !depth) { out.push(pattern.slice(from, i)); from = i + 1 }
  }
  out.push(pattern.slice(from))
  return out
}

/**
 * Expand a single term (no modifiers) to a Set of hostnames.
 */
function expandTerm(term, inventory, allHosts) {
  const t = term.trim()
  // A subscript picks hosts by position in the inventory: web[0], web[-1],
  // web[1:3] (the end is included, as in Ansible's inventory manager), web[1:].
  const sub = !t.startsWith('~') && t.match(/^(.+)\[(?:(-?\d+)|(\d*):(\d*))\]$/)
  if (sub) {
    const [, base, idx, start, end] = sub
    const matched = expandTerm(base, inventory, allHosts)
    const order = inventory[HOST_ORDER]
    const ordered = [...new Set([...(order?.[base] ?? []), ...(order?.all ?? []), ...allHosts])]
    const hosts = ordered.filter((h) => matched.has(h))
    if (idx !== undefined) {
      const i = Number(idx) < 0 ? hosts.length + Number(idx) : Number(idx)
      return new Set(hosts[i] === undefined ? [] : [hosts[i]])
    }
    const from = start ? Number(start) : 0
    const to = end ? Number(end) : hosts.length - 1
    return new Set(hosts.slice(from, to + 1))
  }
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
  const parts = splitPattern(pattern)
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
