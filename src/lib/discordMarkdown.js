/**
 * Renders the subset of markdown Discord supports, for the feedback preview:
 * # / ## / ### headings, -# subtext, **bold**, *italic* / _italic_,
 * __underline__, ~~strike~~, ||spoiler||, `code`, ``` fenced blocks ```,
 * > quotes, - / * / 1. lists, [text](url) links and bare URLs.
 *
 * Everything is HTML-escaped first and only known elements are built, so a
 * pasted <script> can't run. Links must be http(s).
 */

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function inline(text) {
  // Pull out inline code first so its contents aren't formatted.
  const codes = []
  let s = text.replace(/`([^`\n]+)`/g, (_m, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000` })
  s = esc(s)
  const links = []
  s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => { links.push([label, url]); return `\u0001${links.length - 1}\u0001` })
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,:;"')\]])/g, (_m, pre, url) => { links.push([url, url]); return `${pre}\u0001${links.length - 1}\u0001` })
  s = s
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<u>$1</u>')
    .replace(/(^|[^*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_(?!\s)(.+?)(?<!\s)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/\|\|(.+?)\|\|/g, '<span class="md-spoiler">$1</span>')
  s = s.replace(/\u0001(\d+)\u0001/g, (_m, i) => {
    const [label, url] = links[Number(i)]
    return `<a href="${esc(url)}" target="_blank" rel="noreferrer noopener">${label === url ? esc(url) : label}</a>`
  })
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i) => `<code>${esc(codes[Number(i)])}</code>`)
}

export function renderDiscordMarkdown(source) {
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n')
  const out = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]

    const fence = line.match(/^```(\w*)\s*$/)
    if (fence) {
      const body = []
      i += 1
      while (i < lines.length && !/^```\s*$/.test(lines[i])) { body.push(lines[i]); i += 1 }
      i += 1
      out.push(`<pre><code${fence[1] ? ` data-lang="${esc(fence[1])}"` : ''}>${esc(body.join('\n'))}</code></pre>`)
      continue
    }

    const h = line.match(/^(#{1,3})\s+(.*)$/)
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i += 1; continue }

    const sub = line.match(/^-#\s+(.*)$/)
    if (sub) { out.push(`<p class="md-sub">${inline(sub[1])}</p>`); i += 1; continue }

    if (/^>\s?/.test(line)) {
      const body = []
      while (i < lines.length && /^>\s?/.test(lines[i])) { body.push(lines[i].replace(/^>\s?/, '')); i += 1 }
      out.push(`<blockquote>${body.map(inline).join('<br>')}</blockquote>`)
      continue
    }

    if (/^\s*([-*])\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line)
      const items = []
      while (i < lines.length && (ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/).test(lines[i])) {
        items.push(lines[i].replace(ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/, ''))
        i += 1
      }
      const tag = ordered ? 'ol' : 'ul'
      out.push(`<${tag}>${items.map((it) => `<li>${inline(it)}</li>`).join('')}</${tag}>`)
      continue
    }

    if (!line.trim()) { i += 1; continue }

    const para = []
    while (i < lines.length && lines[i].trim() && !/^(```|#{1,3}\s|-#\s|>|\s*[-*]\s|\s*\d+\.\s)/.test(lines[i])) { para.push(lines[i]); i += 1 }
    out.push(`<p>${para.map(inline).join('<br>')}</p>`)
  }
  return out.join('\n')
}
