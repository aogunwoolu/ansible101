/**
 * Build-time pages for search engines and link previews.
 *
 * The app is a client-side SPA, so every URL used to serve the same empty
 * shell with the same title. After `vite build` this plugin writes:
 *   - playbook.html, snippet.html, … : the app shell with its own title,
 *     description and canonical URL (Cloudflare Pages serves /playbook from
 *     playbook.html)
 *   - guides/*.html : static articles that work without JavaScript, each
 *     linking into the app with a worked example already loaded
 *   - sitemap.xml and robots.txt
 */
import fs from 'node:fs'
import path from 'node:path'
import { encodeState } from '../src/lib/shareUrl.js'
import { GUIDES, esc } from './guides.js'

const SITE = 'https://ansible101.com'

const APP_ROUTES = [
  {
    file: 'index.html', path: '/',
    title: 'Ansible101: see what a playbook will do',
    description: 'Paste an Ansible playbook to see the order tasks run in, which ones get skipped, and where each variable gets its value. Runs in your browser.',
  },
  {
    file: 'playbook.html', path: '/playbook',
    title: 'Ansible playbook viewer: run order, skipped tasks and variables | Ansible101',
    description: 'Paste a playbook or open a whole project to see every task in run order, which ones a when would skip, and where each variable gets its value, down to the file and line.',
  },
  {
    file: 'snippet.html', path: '/snippet',
    title: 'Explain an Ansible task in plain English | Ansible101',
    description: 'Paste one Ansible task to get a plain-English explanation of what it does, with its Jinja2 values rendered from mock facts.',
  },
  {
    file: 'jinja.html', path: '/jinja',
    title: 'Jinja2 tester for Ansible filters | Ansible101',
    description: 'Type a Jinja2 expression and see the value after every filter in the chain, using Ansible filters such as default, combine, selectattr and regex_replace.',
  },
  {
    file: 'limits.html', path: '/limits',
    title: 'Ansible --limit and host pattern tester | Ansible101',
    description: 'Paste an inventory and test --limit patterns like web:&production or all:!staging. Matching hosts are shown as you type.',
  },
  {
    file: 'about.html', path: '/about',
    title: 'About Ansible101',
    description: 'Ansible101 reads Ansible YAML in your browser and shows what it will do. Nothing is uploaded.',
  },
]

function setMeta(html, { title, description, path: p }) {
  const url = `${SITE}${p}`
  const swap = (re, tag) => {
    if (!re.test(html)) throw new Error(`seo: index.html is missing ${re}`)
    html = html.replace(re, tag)
  }
  swap(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
  swap(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(description)}" />`)
  swap(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />\n    <link rel="canonical" href="${url}" />`)
  swap(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${esc(title)}" />`)
  swap(/<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${esc(description)}" />`)
  return html
}

function exampleUrl(ex) {
  const hash = encodeState(ex.yaml ?? '', ex.facts ?? null, ex.extraFiles ?? [], {
    mode: ex.mode, limits: ex.limits, mainPath: ex.mainPath,
  })
  if (!hash) throw new Error('seo: could not encode a guide example')
  return `${ex.path}#${hash}`
}

function fontFaces(assetsDir) {
  let files = []
  try { files = fs.readdirSync(assetsDir) } catch { return '' }
  const find = (re) => files.find((f) => re.test(f))
  const faces = [
    ['Atkinson Hyperlegible', 400, find(/^atkinson-hyperlegible-latin-400-normal.*\.woff2$/)],
    ['Atkinson Hyperlegible', 700, find(/^atkinson-hyperlegible-latin-700-normal.*\.woff2$/)],
    ['JetBrains Mono', 400, find(/^jetbrains-mono-latin-400-normal.*\.woff2$/)],
  ]
  return faces.filter(([, , f]) => f)
    .map(([family, weight, f]) => `@font-face{font-family:'${family}';font-weight:${weight};font-style:normal;font-display:swap;src:url(/assets/${f}) format('woff2')}`)
    .join('\n')
}

const GUIDE_CSS = `
:root{--ground:#EDEDE9;--panel:#fff;--panel2:#F6F6F3;--ink:#121212;--ink2:#42423E;--ink3:#686862;--line:#D6D6D0;--sign:#121212;--signink:#fff;--signink2:#B2B2AC;--signal:#0057B8;--signalhover:#00489C;--signalink:#004AA0;--signalsoft:#DCE8F8;color-scheme:light}
:root[data-theme=dark]{--ground:#141413;--panel:#1E1E1D;--panel2:#252523;--ink:#ECECE7;--ink2:#C4C4BE;--ink3:#969690;--line:#3A3A37;--sign:#060606;--signink:#fff;--signink2:#A0A09A;--signal:#1E6CD2;--signalhover:#2E7CE2;--signalink:#84B4F6;--signalsoft:#162C4E;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:var(--ground);color:var(--ink);font:16px/1.65 'Atkinson Hyperlegible',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
a{color:var(--signalink);text-underline-offset:3px}
a:focus-visible{outline:2px solid var(--signal);outline-offset:2px}
.bar{display:flex;align-items:center;gap:16px;height:48px;padding:0 16px;background:var(--sign);color:var(--signink)}
.bar a{color:var(--signink2);text-decoration:none;font-size:14px}
.bar a:hover{color:var(--signink)}
.bar .name{color:var(--signink);font-weight:700;font-size:17px}
.bar .open{margin-left:auto;color:var(--signink);background:var(--signal);padding:6px 12px;border-radius:2px;font-weight:700}
.bar .open:hover{background:var(--signalhover);color:var(--signink)}
main{max-width:760px;margin:0 auto;padding:40px 16px 64px}
h1{font-size:32px;line-height:1.2;margin:0 0 16px;text-wrap:balance}
h2{font-size:22px;line-height:1.3;margin:40px 0 8px}
h3{font-size:17px;margin:28px 0 4px}
p,ul,ol{margin:0 0 14px}
li{margin:4px 0}
.lede{font-size:18px;color:var(--ink2)}
code{font-family:'JetBrains Mono',ui-monospace,Consolas,monospace;font-size:.88em;background:var(--panel2);padding:1px 4px;border-radius:2px}
pre{background:var(--panel);border:1px solid var(--line);border-radius:2px;padding:12px 14px;overflow-x:auto;margin:0 0 16px}
pre code{background:none;padding:0;font-size:13.5px;line-height:1.55}
table{width:100%;border-collapse:collapse;margin:8px 0 16px;font-size:14.5px;background:var(--panel);border:1px solid var(--line)}
th,td{text-align:left;vertical-align:top;padding:7px 10px;border-bottom:1px solid var(--line)}
th{font-size:13px;color:var(--ink3);font-weight:700;background:var(--panel2)}
td:first-child{color:var(--ink3);white-space:nowrap}
@media (max-width:640px){table{display:block;overflow-x:auto}h1{font-size:26px}}
.try{margin:28px 0;padding:16px;background:var(--signalsoft);border-left:4px solid var(--signal);border-radius:2px}
.try p{margin:0 0 12px}
.btn{display:inline-block;background:var(--signal);color:#fff;font-weight:700;text-decoration:none;padding:9px 14px;border-radius:2px}
.btn:hover{background:var(--signalhover)}
.list a{font-weight:700;font-size:18px}
.list p{color:var(--ink2);margin:2px 0 22px}
footer{max-width:760px;margin:0 auto;padding:24px 16px 48px;border-top:1px solid var(--line);font-size:13px;color:var(--ink3)}
footer a{color:var(--ink3)}
`

const THEME_SCRIPT = `<script>try{var t=JSON.parse(localStorage.getItem('ansible101:theme')||'"system"');if(t==='system')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){}</script>`

function guidePage({ title, description, path: p, body, fonts, jsonLd }) {
  const url = `${SITE}${p}`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<link rel="canonical" href="${url}" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=3" />
<meta name="theme-color" content="#121212" />
<meta property="og:type" content="article" />
<meta property="og:url" content="${url}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:image" content="${SITE}/003.jpg" />
<meta name="twitter:card" content="summary_large_image" />
${THEME_SCRIPT}
<style>${fonts}${GUIDE_CSS}</style>
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replaceAll('<', '\\u003c')}</script>` : ''}
</head>
<body>
<header class="bar">
  <a class="name" href="/">Ansible101</a>
  <a href="/guides">Guides</a>
  <a class="open" href="/">Open the app</a>
</header>
<main>
${body}
</main>
<footer>
  Ansible101 reads Ansible YAML in your browser and shows what it will do. Nothing is uploaded.
  <a href="https://github.com/aogunwoolu/ansible101">Source on GitHub</a>.<br />
  Ansible® is a trademark of Red Hat, LLC. Ansible101 is not affiliated with Red Hat.
</footer>
</body>
</html>
`
}

export default function seoPages() {
  let outDir
  return {
    name: 'ansible101-seo',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const write = (rel, content) => {
        const file = path.join(outDir, rel)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, content)
      }

      // App routes: same shell, own metadata.
      const shell = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8')
      for (const route of APP_ROUTES) write(route.file, setMeta(shell, route))

      // Guides.
      const fonts = fontFaces(path.join(outDir, 'assets'))
      for (const g of GUIDES) {
        const p = `/guides/${g.slug}`
        const body = `<article>
<h1>${esc(g.title)}</h1>
<p class="lede">${esc(g.description)}</p>
${g.body}
<div class="try">
  <p>${esc(g.cta)}</p>
  <a class="btn" href="${esc(exampleUrl(g.example))}">Try it in Ansible101</a>
</div>
<p><a href="/guides">More guides</a></p>
</article>`
        write(`guides/${g.slug}.html`, guidePage({
          title: `${g.title} | Ansible101`,
          description: g.description,
          path: p,
          body,
          fonts,
          jsonLd: { '@context': 'https://schema.org', '@type': 'TechArticle', headline: g.title, description: g.description, url: `${SITE}${p}`, isPartOf: { '@type': 'WebSite', name: 'Ansible101', url: SITE } },
        }))
      }

      write('guides/index.html', guidePage({
        title: 'Ansible guides | Ansible101',
        description: 'Short, specific answers to common Ansible questions: variable precedence, --limit patterns, skipped tasks, Jinja2 filters and run order.',
        path: '/guides',
        fonts,
        body: `<h1>Ansible guides</h1>
<p class="lede">Short answers to the questions that come up when a playbook doesn't do what you expected. Each one links to a worked example you can change.</p>
<div class="list">
${GUIDES.map((g) => `<a href="/guides/${g.slug}">${esc(g.title)}</a>\n<p>${esc(g.description)}</p>`).join('\n')}
</div>`,
      }))

      const urls = [
        ...APP_ROUTES.map((r) => r.path),
        '/guides',
        ...GUIDES.map((g) => `/guides/${g.slug}`),
      ]
      write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}
</urlset>
`)
      write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`)
    },
  }
}
