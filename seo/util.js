export const esc = (s) => String(s)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')

export const pre = (s) => `<pre><code>${esc(s.replace(/^\n/, '').replace(/\n\s*$/, ''))}</code></pre>`
export const c = (s) => `<code>${esc(s)}</code>`
