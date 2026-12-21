/**
 * Parser messages in plain words: what is probably wrong, and the page on this
 * site about the same error. The parser's own message is always shown too.
 */

/** { hint, url } for a js-yaml message; lineText is the line it points at. */
export function explainYaml(message = '', lineText = '') {
  const m = String(message)
  if (/:\s+\{\{/.test(lineText) && /flow|mapping|indentation|colon|separator/i.test(m)) {
    return { hint: 'A value that starts with {{ needs quotes around the whole of it: "{{ name }}".', url: '/errors/missing-quotes-around-template' }
  }
  if (/tab characters?/i.test(m)) return { hint: 'YAML doesn’t allow tabs for indentation. Use spaces.', url: '/errors/found-tab-character' }
  if (/duplicated mapping key/i.test(m)) return { hint: 'The same key is there twice at this level. Ansible warns and uses the last one; keep the one you mean.', url: '/errors/found-a-duplicate-dict-key' }
  if (/escape sequence/i.test(m)) return { hint: 'A backslash in "double quotes" starts an escape. Use single quotes, or write it twice.', url: '/errors/found-unknown-escape-character' }
  if (/quoted scalar/i.test(m)) return { hint: 'A quote is opened and never closed.', url: null }
  if (/mapping values|implicit mapping|multiline key|colon is missed|explicit mapping/i.test(m)) return { hint: 'Look for a missing space after a colon, or text with “: ” in it that needs quotes.', url: '/errors/mapping-values-not-allowed' }
  if (/indentation of a sequence entry/i.test(m)) return { hint: 'This “-” doesn’t line up with the other items in its list.', url: '/errors/did-not-find-expected-indicator' }
  if (/indentation of a mapping entry/i.test(m)) return { hint: 'This line, or the one above it, doesn’t line up with the keys next to it, or a value on it needs quotes.', url: '/errors/did-not-find-expected-key' }
  if (/flow collection|flow sequence|flow mapping/i.test(m)) return { hint: 'A [ ] or { } list is missing a comma or its closing bracket.', url: '/errors/did-not-find-expected-indicator' }
  if (/unknown tag/i.test(m)) return { hint: 'Ansible101 knows !vault and !unsafe. Anything else starting with ! isn’t read.', url: null }
  if (/document separator|end of the stream/i.test(m)) return { hint: 'A line here isn’t part of what comes before it. Check its indentation.', url: '/errors/did-not-find-expected-key' }
  return { hint: null, url: null }
}

/** { text, url } for a template engine message. */
export function explainJinja(message = '') {
  const m = String(message)
  if (/parseAggregate|expected comma/i.test(m)) return { text: 'Two values sit next to each other with nothing between them: a comma, an operator or a closing bracket is missing.', url: '/errors/template-error-expected-token' }
  if (/expected (variable|block) end|unexpected end|unclosed/i.test(m)) return { text: 'The expression doesn’t end where it should. Look for a bracket or quote that is never closed.', url: '/errors/unexpected-end-of-template' }
  const token = m.match(/unexpected token:\s*(\S+)/i)?.[1]
  if (token) return { text: `“${token}” isn’t expected there. Check what comes just before it.`, url: '/errors/template-error-expected-token' }
  return { text: null, url: null }
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i]
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

/** The known name closest to a mistyped one, or null when nothing is close. */
export function closestName(name, known) {
  let best = null
  for (const k of known) {
    const d = distance(name, k)
    if (d <= Math.min(2, Math.floor(name.length / 2)) && (!best || d < best.d)) best = { k, d }
  }
  return best?.k ?? null
}
