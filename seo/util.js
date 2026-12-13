export const esc = (s) => String(s)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')

export const pre = (s) => `<pre><code>${esc(s.replace(/^\n/, '').replace(/\n\s*$/, ''))}</code></pre>`
export const c = (s) => `<code>${esc(s)}</code>`

/** Shorten text that repeats the same chunk many times in a row, saying so. */
export function collapseRepeats(s) {
  return s.replace(/([\s\S]{40,400}?)\1{2,}/g, (all, chunk) => {
    const n = all.length / chunk.length
    return `${chunk}[… the same text ${n - 1} more times …] `
  })
}

/** Stable id for a reference example, so stored results follow edits. */
export function exampleKey(ex) {
  const s = JSON.stringify([ex.expr, ex.vars])
  let h = 5381
  for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return `ex-${h.toString(36)}`
}
