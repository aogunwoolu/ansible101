/**
 * Filters and tests that have a reference page at ansible101.com/filters/<name>
 * or /tests/<name>. The build checks this against seo/filters.js.
 */
export const REFERENCE_FILTERS = new Set([
  'b64decode', 'b64encode', 'basename', 'batch', 'bool', 'combine', 'default', 'dict2items', 'difference',
  'dirname', 'extract', 'first', 'flatten', 'from_json', 'from_yaml', 'int', 'intersect', 'items2dict', 'join',
  'last', 'length', 'mandatory', 'map', 'max', 'min', 'product', 'quote', 'regex_escape', 'regex_findall',
  'regex_replace', 'regex_search', 'reject', 'rejectattr', 'replace', 'select', 'selectattr', 'sort', 'split',
  'splitext', 'subelements', 'sum', 'symmetric_difference', 'ternary', 'to_json', 'to_nice_json',
  'to_nice_yaml', 'to_yaml', 'type_debug', 'union', 'unique', 'zip',
  'lower', 'upper', 'capitalize', 'title', 'trim', 'round', 'float', 'string', 'human_readable',
  'human_to_bytes', 'reverse', 'zip_longest', 'list',
])

export const REFERENCE_TESTS = new Set([
  'contains', 'defined', 'match', 'search', 'subset', 'truthy', 'version',
  'failed', 'succeeded', 'changed', 'skipped', 'equalto', 'in', 'superset', 'number', 'mapping',
  'sequence', 'falsy', 'regex',
])

const ALIASES = { d: 'default', count: 'length' }

/** URL of the reference page for a filter, or null if there isn't one. */
export function filterReferenceUrl(name) {
  const n = ALIASES[name] ?? String(name).replace(/^ansible\.builtin\./, '')
  return REFERENCE_FILTERS.has(n) ? `/filters/${n}` : null
}
