export const esc = (s) => String(s)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')

export const pre = (s) => `<pre><code>${esc(s.replace(/^\n/, '').replace(/\n\s*$/, ''))}</code></pre>`
export const c = (s) => `<code>${esc(s)}</code>`

// Lucide arrows, drawn the way the app draws its icons.
const svg = (paths) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
export const ARROW_RIGHT = svg('<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>')
export const ARROW_LEFT = svg('<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>')

/** DESIGN.md's arrow-inset button: the one primary action on a surface. */
export const goButton = (href, label) => `<a class="go-btn" href="${esc(href)}">${esc(label)}<span class="go-pic">${ARROW_RIGHT}</span></a>`

/** Where a page hands over to the app: one sentence and the arrow-inset button. */
export const handover = (text, href, label) => `<div class="handover">
<p>${text}</p>
${goButton(href, label)}
</div>`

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
