/**
 * The ansible-core versions the reference pages show results for, newest
 * first. The first is what a page shows until the reader picks another.
 * Each is installed by scripts/ansible-versions.sh and recorded by
 * `npm run verify:all`.
 */
export const CORE_VERSIONS = ['2.22', '2.21', '2.20', '2.19', '2.18', '2.17']
export const DEFAULT_CORE = CORE_VERSIONS[0]

/** Minor version of "ansible [core 2.19.15]" or "2.19.15": "2.19". */
export const minorOf = (s) => (String(s).match(/(\d+\.\d+)(?:\.\d+)?/) ?? [])[1] ?? String(s)
/** Full version of "ansible [core 2.19.15]": "2.19.15". */
export const fullOf = (s) => (String(s).match(/core ([\d.]+)/) ?? [])[1] ?? String(s)

/**
 * Results files hold one set of results per version:
 *   { versions: { "2.22": { ansible: "ansible [core 2.22.1]", results: {...} }, ... } }
 * Files in the older single-version shape ({ ansible, results }) still load.
 */
export function normalizeResults(data) {
  if (data.versions) return data
  return { versions: { [minorOf(data.ansible)]: { ansible: data.ansible, results: data.results } } }
}
