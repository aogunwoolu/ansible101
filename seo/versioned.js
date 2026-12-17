/**
 * Results recorded in several ansible-core versions, and how a page shows
 * them. Versions with the same result are grouped, so a result that never
 * changed is shown once; one that did gets a variant per group, and the
 * page's version switch shows the variant for the version picked.
 *
 * Without JavaScript every variant shows, each labelled with its versions.
 * A small script in <head> (plugin.js) sets data-core on <html> from the
 * reader's last choice before the page paints, and CSS hides the rest.
 */
import { CORE_VERSIONS, DEFAULT_CORE, normalizeResults, fullOf } from './versions.js'
import { esc } from './util.js'

/** The versions a results file has, newest first, in seo/versions.js order. */
export function versionsIn(data) {
  const have = Object.keys(normalizeResults(data).versions)
  for (const v of CORE_VERSIONS) if (!have.includes(v)) throw new Error(`seo: no results for ansible-core ${v}. Run npm run verify:all`)
  return CORE_VERSIONS
}

/**
 * A recorded run with the parts that change on every run blanked out:
 * clock times, durations, temp directory names, inode numbers, fresh git
 * commit ids, Python's patch version. Used only to decide whether two
 * versions printed the same thing; pages still show the real output.
 */
export const stableOutput = (s) => String(s)
  .replace(/"(start|end|date|last[-_]modified)": "[^"]*"/gi, '"$1": "…"')
  .replace(/"version": "\d+"/g, '"version": "…"')
  .replace(/\/tmp[a-z0-9_]{8}\//g, '/tmp…/')
  .replace(/"(delta)": "[^"]*"/g, '"$1": "…"')
  .replace(/"(atime|mtime|ctime|inode|dev|elapsed|dest_size|nlink)": [\d.]+/g, '"$1": 0')
  .replace(/ansible-(tmp|local)-[\w.-]+/g, 'ansible-$1-…')
  .replace(/\b[0-9a-f]{40}\b/g, '<sha>')
  .replace(/Python\/3\.\d+\.\d+/g, 'Python/3')
  .replace(/\b\d+(\.\d+)? seconds?\b/g, 'N seconds')

/** Compare module runs ({ first, second }) and error outputs with stableOutput. */
export const sameRun = (r) => (typeof r === 'string' ? stableOutput(r) : JSON.stringify({ first: stableOutput(r.first), second: stableOutput(r.second) }))

/** One version's { ansible, results }. */
export const resultsFor = (data, minor = DEFAULT_CORE) => normalizeResults(data).versions[minor]

/** Full version strings, for notes: "2.17.14, 2.18.20 …" */
export const fullVersions = (data) => CORE_VERSIONS.map((v) => fullOf(normalizeResults(data).versions[v].ansible))

/**
 * "2.17 to 2.22", "2.17 and 2.18", "2.20", or "2.17, 2.19 and 2.21" when
 * the versions aren't next to each other.
 */
export function rangeLabel(minors) {
  const idx = minors.map((v) => CORE_VERSIONS.indexOf(v)).sort((a, b) => b - a)
  const asc = idx.map((i) => CORE_VERSIONS[i])
  if (asc.length === 1) return asc[0]
  const contiguous = idx.every((n, i) => i === 0 || idx[i - 1] - n === 1)
  if (contiguous) return asc.length === 2 ? `${asc[0]} and ${asc[1]}` : `${asc[0]} to ${asc[asc.length - 1]}`
  return `${asc.slice(0, -1).join(', ')} and ${asc[asc.length - 1]}`
}

/**
 * Group the versions whose result for `key` is the same. `same` turns a
 * result into the string compared (default: JSON). Returns groups newest
 * first: [{ versions: ['2.22', '2.21'], result }].
 */
export function groupResults(data, key, same = (r) => JSON.stringify(r)) {
  const all = normalizeResults(data).versions
  const groups = []
  for (const v of CORE_VERSIONS) {
    const r = all[v]?.results[key]
    if (r === undefined) throw new Error(`seo: no ansible-core ${v} result for ${key}. Run npm run verify:all`)
    const k = same(r)
    const g = groups.find((x) => x.k === k)
    if (g) g.versions.push(v)
    else groups.push({ k, versions: [v], result: r })
  }
  return groups
}

/**
 * Render grouped results. One group: render(group) as is. Several: each in
 * a variant the switch can pick, with `label(group)` naming its versions.
 */
export function variants(groups, render) {
  if (groups.length === 1) return render(groups[0], false)
  return `<div class="vset">\n${groups.map((g) => `<div class="vr" data-v="${g.versions.join(' ')}">\n${render(g, true)}\n</div>`).join('\n')}\n</div>`
}

/**
 * The switch under a page's heading. When nothing on the page changes
 * between versions, a sentence says so instead of offering a choice that
 * would show the same thing.
 */
export function versionSwitch({ differs, what, prefer = null }) {
  const span = rangeLabel(CORE_VERSIONS)
  if (!differs) return `<p class="vnote">Same ${esc(what)} in every ansible-core version from ${span}.</p>`
  return `<div class="vswitch" data-core-switch${prefer && prefer !== DEFAULT_CORE ? ` data-core-default="${prefer}"` : ''}>
<label for="core-pick">Results from ansible-core</label>
<select id="core-pick" data-core-pick>
${CORE_VERSIONS.map((v, i) => `<option value="${v}">${v}${i === 0 ? ' (newest)' : ''}</option>`).join('\n')}
</select>
<span class="vwhy">${esc(differs)}</span>
</div>`
}

/** CSS that shows only the picked version's variants once the script has run. */
export const VERSION_CSS = CORE_VERSIONS.map((v) => `html[data-core="${v}"] .vr:not([data-v~="${v}"])`).join(',\n') + '{display:none}'

/**
 * In <head>: the reader's last pick before the page paints, or else the
 * page's own default (an error page opens on the newest version that
 * prints its message), or else the newest version.
 */
export const versionHeadScript = (pageDefault = DEFAULT_CORE) => `<script>(function(){var d=${JSON.stringify(pageDefault)},ok=${JSON.stringify(CORE_VERSIONS)},c=d;try{var s=localStorage.getItem('ansible101:core');if(ok.indexOf(s)>=0)c=s}catch(e){}document.documentElement.dataset.core=c})()</script>`

/** At the end of <body>: the switch sets the version for this page and the next. */
export const VERSION_SCRIPT = `<script>(function(){var h=document.documentElement,p=[].slice.call(document.querySelectorAll('[data-core-pick]'));p.forEach(function(s){s.value=h.dataset.core;s.addEventListener('change',function(){h.dataset.core=s.value;p.forEach(function(o){o.value=s.value});try{localStorage.setItem('ansible101:core',s.value)}catch(e){}document.dispatchEvent(new CustomEvent('a101:core'))})})})()</script>`
