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
import { SVG_DEFS } from './diagrams.js'
import { buildReference, referenceIndexes } from './reference.js'
import { INDEX_SCRIPT, FILTER_GROUPS, ERROR_GROUPS, GUIDE_TOPICS } from './indexes.js'
import { buildModulePages } from './modules-pages.js'
import { FILTERS } from './filters.js'
import { ERRORS } from './errors.js'
import { MODULES, MODULE_GROUPS } from './modules.js'
import { handover, ARROW_LEFT, ARROW_RIGHT } from './util.js'
import { linkReferences } from './autolink.js'
import { VERSION_CSS, versionHeadScript, VERSION_SCRIPT } from './versioned.js'
import { fitTitle, fitDescription, GUIDE_META, fileDates, longDate } from './meta.js'

const SITE = 'https://ansible101.com'

const ORG = { '@type': 'Organization', name: 'Ansible101', url: `${SITE}/`, logo: `${SITE}/icons/icon-512.png` }

// The home page says what the site is, so search results can show its name.
const HOME_LD = [
  {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Ansible101',
    alternateName: ['Ansible 101'],
    url: `${SITE}/`,
    description: 'See what an Ansible playbook will do before you run it, plus reference pages for Ansible filters, modules and errors with output from real Ansible.',
    publisher: ORG,
  },
  {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Ansible101',
    url: `${SITE}/`,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Any (runs in the browser)',
    browserRequirements: 'Requires JavaScript',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    description: 'Paste an Ansible playbook to see the order tasks run in, which ones get skipped, and where each variable gets its value. Nothing is uploaded.',
  },
]

const ldScript = (ld) => `<script type="application/ld+json">${JSON.stringify(ld).replaceAll('<', '\\u003c')}</script>`

/** schema.org TechArticle for a reference page or guide. */
function articleLd({ title, description, path: p, image = 'og.jpg', dates }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: title.replace(/ \| Ansible101$/, ''),
    description,
    url: `${SITE}${p}`,
    mainEntityOfPage: `${SITE}${p}`,
    image: `${SITE}/${image}`,
    inLanguage: 'en',
    ...(dates ? { datePublished: dates.published, dateModified: dates.modified } : {}),
    author: ORG,
    publisher: ORG,
    isPartOf: { '@type': 'WebSite', name: 'Ansible101', url: `${SITE}/` },
  }
}

function crumbLd(crumbs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [['Ansible101', '/'], ...crumbs].map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${u}` })),
  }
}

// Each section reads in the order of its list page, so a page can say where
// it sits and what comes next, the way the app's location band does.
let SEQUENCES = null
function sequenceOf(p) {
  if (!SEQUENCES) {
    const byName = new Map(FILTERS.map((f) => [f.name, f]))
    const bySlug = new Map(ERRORS.map((e) => [e.slug, e]))
    const guides = new Map(GUIDES.map((g) => [g.slug, g]))
    const lists = [
      { unit: 'filters and tests', items: FILTER_GROUPS.flatMap((g) => g.names).map((n) => byName.get(n)).map((f) => [`/${f.kind === 'test' ? 'tests' : 'filters'}/${f.name}`, f.name]) },
      { unit: 'errors', items: ERROR_GROUPS.flatMap((g) => g.slugs).map((s) => bySlug.get(s)).map((e) => [`/errors/${e.slug}`, e.title]) },
      { unit: 'modules', items: MODULE_GROUPS.flatMap((g) => MODULES.filter((m) => m.group === g.id)).map((m) => [`/modules/${m.name}`, m.name]) },
      { unit: 'guides', items: GUIDE_TOPICS.flatMap((t) => t.slugs).map((s) => guides.get(s)).map((g) => [`/guides/${g.slug}`, g.title]) },
    ]
    SEQUENCES = new Map()
    for (const l of lists) {
      l.items.forEach(([u], i) => SEQUENCES.set(u, { n: i + 1, total: l.items.length, unit: l.unit, prev: l.items[i - 1], next: l.items[i + 1] }))
    }
  }
  return SEQUENCES.get(p) ?? null
}

/**
 * The sign-blue location band on a detail page: where you are, your
 * position in the section, and what comes next.
 */
function locationBand(crumbs, seq) {
  const trail = [['Ansible101', '/'], ...crumbs]
  const nav = `<nav class="trail" aria-label="Breadcrumb">${trail.map(([t, u], i) => (i === trail.length - 1
    ? `<span aria-current="page">${esc(t)}</span>`
    : `<a href="${u}"${i === 0 ? ' class="root"' : ''}>${esc(t)}</a><span class="sep${i === 0 ? ' root' : ''}" aria-hidden="true">/</span>`)).join('')}</nav>`
  if (!seq) return `<div class="band"><div class="in">${nav}</div></div>`
  const prev = seq.prev
    ? `<a class="stepbtn" href="${seq.prev[0]}" rel="prev" aria-label="Previous: ${esc(seq.prev[1])}">${ARROW_LEFT}</a>`
    : `<span class="stepbtn off" aria-hidden="true">${ARROW_LEFT}</span>`
  const next = seq.next
    ? `<a class="nextlink" href="${seq.next[0]}" rel="next" aria-label="Next: ${esc(seq.next[1])}"><span class="nlabel" aria-hidden="true"><span>Next</span> ${esc(seq.next[1])}</span><span class="stepbtn">${ARROW_RIGHT}</span></a>`
    : `<span class="stepbtn off" aria-hidden="true">${ARROW_RIGHT}</span>`
  return `<div class="band"><div class="in">
${nav}
<p class="num"><b>${seq.n}</b><span>of ${seq.total}<span class="unit"> ${esc(seq.unit)}</span></span></p>
<nav class="steps" aria-label="Previous and next">${prev}${next}</nav>
</div></div>`
}

const GUIDE_FILES = ['seo/guides.js', 'seo/guides-more.js', 'seo/guides-extra.js']
function guideDates(slug) {
  const file = GUIDE_FILES.find((f) => fs.readFileSync(f, 'utf8').includes(`slug: '${slug}'`))
  return file ? fileDates(file) : null
}

const APP_ROUTES = [
  {
    file: 'index.html', path: '/',
    title: 'Ansible101: see what a playbook will do',
    heading: "Ansible101: see what an Ansible playbook will do before you run it",
    text: [
      "Paste a playbook, or open a whole project, to see the order its tasks run in, which ones a <code>when:</code> would skip, and which file and line each variable gets its value from. It also explains single tasks, steps through Jinja2 expressions and tests <code>--limit</code> patterns.",
      "Everything happens in your browser. Nothing you paste or open is uploaded, and nothing runs against real hosts.",
    ],
    links: [["/guides/ansible-playbook-execution-order", "The order Ansible runs things"], ["/guides/ansible-variable-precedence", "Variable precedence"], ["/errors/", "Common errors and fixes"]],
    description: 'Paste an Ansible playbook to see the order tasks run in, which ones get skipped, and where each variable gets its value. Runs in your browser.',
  },
  {
    file: 'playbook.html', path: '/playbook',
    title: 'Ansible playbook viewer: run order, skipped tasks, variables',
    heading: "Ansible playbook viewer",
    text: [
      "Paste a playbook or open a project folder or .zip to see every task in the order it runs, across roles, includes and imported playbooks. Pick a host to see which tasks a <code>when:</code> would skip and where each variable gets its value, by file and line.",
      "It is a static reading of your YAML: facts and registered results are values you set. Nothing is uploaded.",
    ],
    links: [["/guides/ansible-playbook-execution-order", "The order Ansible runs things"], ["/guides/ansible-when-task-skipped", "Why a task is skipped"], ["/guides/ansible-variable-precedence", "Variable precedence"]],
    description: 'Paste a playbook or open a whole project to see every task in run order, which ones a when would skip, and where each variable gets its value, by file and line.',
  },
  {
    file: 'snippet.html', path: '/snippet',
    title: 'Explain an Ansible task in plain English | Ansible101',
    heading: "Explain an Ansible task in plain English",
    text: [
      "Paste one task to read what it does in plain English, with its Jinja2 values filled in from facts you choose, when it runs, and which handlers it notifies.",
    ],
    links: [["/modules/", "Module examples with real output"], ["/guides/ansible-register-variables", "What a registered variable contains"], ["/guides/ansible-error-handling", "Error handling"]],
    description: 'Paste one Ansible task to get a plain-English explanation of what it does, with its Jinja2 values rendered from mock facts.',
  },
  {
    file: 'jinja.html', path: '/jinja',
    title: 'Jinja2 tester for Ansible filters | Ansible101',
    heading: "Jinja2 tester for Ansible filters",
    text: [
      "Type a Jinja2 expression and see the value after every filter in the chain, so you can tell which step went wrong. It knows Ansible's own filters, such as <code>default</code>, <code>combine</code>, <code>selectattr</code>, <code>dict2items</code> and <code>regex_replace</code>.",
    ],
    links: [["/filters/", "Every filter, with real output"], ["/tests/", "Tests used with is"], ["/guides/ansible-jinja2-filters", "Guide to Jinja2 filters"]],
    description: 'Type a Jinja2 expression and see the value after every filter in the chain, using Ansible filters such as default, combine, selectattr and regex_replace.',
  },
  {
    file: 'limits.html', path: '/limits',
    title: 'Ansible --limit and host pattern tester | Ansible101',
    heading: "Ansible --limit and host pattern tester",
    text: [
      "Paste an inventory in INI or YAML, or the JSON from <code>ansible-inventory --list</code>, then type a pattern such as <code>web:&amp;production</code> or <code>all:!staging</code> to see which hosts it matches.",
    ],
    links: [["/guides/ansible-limit-host-patterns", "Host patterns explained"], ["/errors/could-not-match-supplied-host-pattern", "Could not match supplied host pattern"], ["/errors/unable-to-parse-inventory", "Unable to parse inventory"]],
    description: 'Paste an inventory and test --limit patterns like web:&production or all:!staging. Matching hosts are shown as you type.',
  },
  {
    file: 'upgrade.html', path: '/upgrade',
    title: 'Ansible 2.19 upgrade check: find what breaks before you upgrade',
    heading: "Ansible 2.19 upgrade check",
    text: [
      "Open a project to list every place ansible-core 2.19 and later stop or act differently: conditions that aren't true or false, <code>{{ }}</code> inside <code>when:</code>, <code>range()</code> without <code>list</code> and more, each with its file, line and fix.",
    ],
    links: [["/guides/ansible-core-2-19-upgrade", "What breaks in ansible-core 2.19"], ["/errors/conditional-jinja2-delimiters", "Jinja2 delimiters in conditionals"]],
    description: 'Every place ansible-core 2.19 and later stop or act differently in a project: non-boolean conditions, {{ }} in when, range() and more, with file, line and fix.',
  },
  {
    file: 'about.html', path: '/about',
    title: 'About Ansible101: how it works and privacy',
    heading: "About Ansible101",
    text: [
      "Ansible101 reads a playbook and shows what it will do: the order tasks run in, which ones a <code>when:</code> would skip, where each variable's value comes from, and what a Jinja2 expression evaluates to. Nothing runs against real hosts, and nothing you paste or open is uploaded.",
    ],
    links: [["/guides/", "Guides"], ["/filters/", "Filters and tests"], ["/errors/", "Common errors"]],
    description: 'Ansible101 reads Ansible YAML in your browser and shows what it will do: run order, skipped tasks and variable values. Nothing you paste is uploaded.',
  },
]

// What an app page shows until the app has loaded, and all that a crawler
// without JavaScript sees. React replaces it on its first render.
const SHELL_CSS = `<style>
.pre{min-height:100vh;color:#1A1A19;font:16px/1.6 'Atkinson Hyperlegible',system-ui,sans-serif}
[data-theme=dark] .pre{color:#EDEDE9}
.pre nav{display:flex;flex-wrap:wrap;gap:4px 20px;padding:12px 24px;background:#121212}
.pre nav a{color:#D6D6D0;text-decoration:none}
.pre nav a:first-child{color:#fff;font-weight:700}
.pre main{max-width:38em;padding:32px 24px}
.pre h1{margin:0 0 12px;font-size:28px;font-weight:700;line-height:1.2}
.pre p{margin:0 0 12px}
.pre ul{margin:0;padding-left:20px;list-style:disc}
.pre main a{color:inherit;text-decoration:underline;text-underline-offset:2px}
</style>`
const SHELL_NAV = [['/', 'Ansible101'], ['/playbook', 'Playbook'], ['/snippet', 'One task'], ['/jinja', 'Jinja2'], ['/limits', 'Inventory'], ['/guides/', 'Guides'], ['/filters/', 'Filters'], ['/tests/', 'Tests'], ['/modules/', 'Modules'], ['/errors/', 'Errors']]

function shellContent({ heading, text, links }) {
  const a = ([u, t]) => `<a href="${u}">${esc(t)}</a>`
  return `<div class="pre"><nav aria-label="Sections">${SHELL_NAV.map(a).join('')}</nav><main><h1>${esc(heading)}</h1>${text.map((t) => `<p>${t}</p>`).join('')}<ul>${links.map((l) => `<li>${a(l)}</li>`).join('')}</ul></main></div>`
}

function setMeta(html, { title, description, path: p, ...content }) {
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
  swap(/<\/head>/, `  ${SHELL_CSS}\n  </head>`)
  swap(/<div id="root"><\/div>/, `<div id="root">${shellContent(content)}</div>`)
  if (p === '/') swap(/<\/head>/, `  ${ldScript(HOME_LD)}\n  </head>`)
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
:root{--ground:#EDEDE9;--panel:#fff;--panel2:#F6F6F3;--ink:#121212;--ink2:#42423E;--ink3:#686862;--line:#D6D6D0;--line2:#B2B2AB;--sign:#121212;--signink:#fff;--signink2:#B2B2AC;--signal:#0057B8;--signalhover:#00489C;--signalink:#004AA0;--signalsoft:#DCE8F8;--failed:#BE1E1E;color-scheme:light}
:root[data-theme=dark]{--ground:#141413;--panel:#1E1E1D;--panel2:#252523;--ink:#ECECE7;--ink2:#C4C4BE;--ink3:#969690;--line:#3A3A37;--line2:#565652;--sign:#060606;--signink:#fff;--signink2:#A0A09A;--signal:#1E6CD2;--signalhover:#2E7CE2;--signalink:#84B4F6;--signalsoft:#162C4E;--failed:#B82424;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:var(--ground);color:var(--ink);font:16px/1.65 'Atkinson Hyperlegible',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
body{font-variant-numeric:tabular-nums}
main :is(p,ul,ol,figcaption):not(.gnote):not(.none):not(.lede){max-width:35em}
p,li,figcaption{text-wrap:pretty}
::selection{background:rgb(0 87 184 / .28)}
:root[data-theme=dark] ::selection{background:rgb(30 108 210 / .45)}
*{scrollbar-width:thin;scrollbar-color:var(--line2) transparent}
input,textarea{caret-color:var(--signal)}
a{color:var(--signalink);text-underline-offset:3px}
a:focus-visible{outline:2px solid var(--signal);outline-offset:2px}
.bar{display:flex;align-items:center;gap:16px;height:48px;padding:0 16px;background:var(--sign);color:var(--signink)}
.bar a{color:var(--signink2);text-decoration:none;font-size:14px}
.bar a:hover{color:var(--signink)}
.bar .name{color:var(--signink);font-weight:700;font-size:17px}
.bar .open{margin-left:auto;display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 10px;color:var(--signink);border:2px solid rgb(178 178 172 / .6);border-radius:2px;font-weight:700}
.bar .open:hover{border-color:var(--signink);color:var(--signink)}
.bar .open:focus-visible{outline:2px solid var(--signink);outline-offset:2px}
main{max-width:760px;margin:0 auto;padding:40px 16px 64px}
.layout{max-width:1080px;margin:0 auto;padding:40px 16px 64px;display:grid;grid-template-columns:minmax(0,760px);justify-content:center;column-gap:48px}
.layout main{padding:0;margin:0;max-width:none;min-width:0}
html{scroll-padding-top:16px}
@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}
.toc{margin:0 0 28px;font-size:14px}
.toc details{background:var(--panel);border:1px solid var(--line);border-radius:2px}
.toc summary{cursor:pointer;padding:10px 14px;font-weight:700}
.toc ol{list-style:none;margin:0;padding:0 14px 12px}
.toc li{margin:0}
.toc a{display:block;padding:5px 0 5px 10px;border-left:2px solid var(--line);color:var(--ink2);text-decoration:none;line-height:1.35}
.toc a:hover{color:var(--ink);border-left-color:var(--ink3)}
.toc a.on{color:var(--ink);border-left-color:var(--signal);font-weight:700}
.toc .tochead{display:none;font-size:12.5px;font-weight:700;color:var(--ink3);margin:0 0 8px}
@media (min-width:1080px){
  .layout.has-toc{grid-template-columns:220px minmax(0,760px)}
  .toc{position:sticky;top:24px;align-self:start;max-height:calc(100vh - 48px);overflow:auto;margin:0}
  .toc details{background:none;border:0}
  .toc summary{display:none}
  .toc ol{padding:0}
  .toc .tochead{display:block}
}
figure{margin:22px 0 26px}
figcaption{font-size:13.5px;color:var(--ink3);margin-top:8px;line-height:1.5}
.shot img{display:block;width:100%;height:auto;border:1px solid var(--line);border-radius:2px;background:var(--panel2)}
.diagram .dscroll{background:var(--panel);border:1px solid var(--line);border-radius:2px;padding:16px;overflow-x:auto}
.diagram svg{display:block;width:100%;min-width:560px;height:auto}
.d text{fill:var(--ink);font-size:13px;font-family:'Atkinson Hyperlegible',system-ui,sans-serif}
.d .mono text,.d text.mono{font-family:'JetBrains Mono',ui-monospace,Consolas,monospace;font-size:12px}
.d rect{fill:var(--panel2);stroke:var(--line2);stroke-width:1.5}
.d .hi rect{fill:var(--signalsoft);stroke:var(--signal)}
.d .sign rect{fill:var(--sign);stroke:var(--sign)}
.d .sign text{fill:var(--signink)}
.d .skip rect{fill:none;stroke-dasharray:5 4}
.d .skip text{fill:var(--ink3)}
.d .muted text{fill:var(--ink3)}
.d .arr{stroke:var(--ink3);stroke-width:1.5;fill:none}
.d text.lbl{fill:var(--ink3);font-size:12px}
#a101-arrow path{fill:var(--ink3)}
h1{font-size:32px;line-height:1.2;margin:0 0 16px;text-wrap:balance}
h2{font-size:22px;line-height:1.3;margin:40px 0 8px}
h3{font-size:17px;margin:28px 0 4px}
p,ul,ol{margin:0 0 14px}
li{margin:4px 0}
main .lede,.lede{font-size:18px;color:var(--ink2);max-width:31em}
code{font-family:'JetBrains Mono',ui-monospace,Consolas,monospace;font-size:.88em;background:var(--panel2);padding:1px 4px;border-radius:2px}
pre{background:var(--panel);border:1px solid var(--line);border-radius:2px;padding:12px 14px;overflow-x:auto;margin:0 0 16px}
pre code{background:none;padding:0;font-size:13.5px;line-height:1.55}
code,pre,.d text{font-variant-ligatures:none;font-feature-settings:"liga" 0,"calt" 0}
table{width:100%;border-collapse:collapse;margin:8px 0 16px;font-size:14.5px;background:var(--panel);border:1px solid var(--line)}
th,td{text-align:left;vertical-align:top;padding:7px 10px;border-bottom:1px solid var(--line)}
th{font-size:13px;color:var(--ink3);font-weight:700;background:var(--panel2)}
td:first-child{color:var(--ink3);white-space:nowrap}
@media (max-width:640px){table{display:block;overflow-x:auto}h1{font-size:26px}}
.handover{display:flex;flex-wrap:wrap;align-items:center;gap:12px 24px;margin:32px 0 24px;padding:16px;background:var(--panel);border:1px solid var(--line);border-radius:2px}
.handover p{flex:1 1 320px;margin:0;color:var(--ink2)}
.go-btn{display:inline-flex;align-items:center;gap:12px;height:40px;padding:0 6px 0 14px;background:var(--sign);color:var(--signink);border:2px solid var(--sign);border-radius:2px;font-weight:700;text-decoration:none;white-space:nowrap}
:root[data-theme=dark] .go-btn{border-color:var(--line2)}
.go-btn:hover{background:#000;color:var(--signink)}
.go-btn:focus-visible{outline:2px solid var(--signal);outline-offset:2px}
.go-pic{display:grid;place-items:center;width:26px;height:26px;background:var(--signink);color:var(--sign);border-radius:2px}
.go-btn:hover .go-pic svg{transform:translateX(2px)}
@media (prefers-reduced-motion:no-preference){.go-pic svg{transition:transform .16s cubic-bezier(.16,1,.3,1)}}
.verdict{font-size:14px;font-weight:700;margin:-6px 0 10px}
.verdict.ok{color:var(--ink2)}
.verdict.warn{color:var(--ink)}
.list a{font-weight:700;font-size:18px}
.list p{color:var(--ink2);margin:2px 0 22px}
.list.ref a{font-size:17px}
.list.ref code{font-size:15px;background:none;padding:0}
.lbl{font-size:13px;font-weight:700;color:var(--ink3);margin:14px 0 4px}
.note{font-size:14px;color:var(--ink3)}
.trylink{font-size:14px;margin:-6px 0 18px}
.vswitch{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:0 0 22px;padding:10px 12px;background:var(--panel);border:1px solid var(--line);border-radius:2px;font-size:14px}
.vswitch label{font-weight:700}
.vswitch select{height:32px;padding:0 28px 0 10px;font:700 14px/1 'Atkinson Hyperlegible',system-ui,sans-serif;font-variant-numeric:tabular-nums;color:var(--ink);background:var(--panel) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23686862' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") right 8px center/14px no-repeat;border:2px solid var(--line2);border-radius:2px;appearance:none;cursor:pointer}
.vswitch select:hover{border-color:var(--ink3)}
.vswitch select:focus-visible{outline:none;border-color:var(--signal)}
.vswitch .vwhy{color:var(--ink2);flex:1 1 220px}
.vnote{font-size:14px;color:var(--ink3);margin:-4px 0 18px}
.vdiff{font-size:14px;color:var(--ink2);margin:0 0 8px}
.vr>.lbl:first-child{margin-top:14px}
.runex{margin:0 0 8px}
.runopen{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;font-size:14px;margin:-6px 0 18px}
.btn2{display:inline-flex;align-items:center;height:36px;font:inherit;font-weight:700;font-size:14px;color:var(--ink);background:var(--panel);border:2px solid var(--ink);border-radius:2px;padding:0 12px;cursor:pointer}
.btn2:hover{background:var(--panel2)}
.btn2:focus-visible,.linkbtn:focus-visible{outline:2px solid var(--signal);outline-offset:2px}
.btn2[disabled]{opacity:.7;cursor:progress}
.runner{margin:4px 0 22px;background:var(--panel);border:1px solid var(--line);border-radius:2px}
.runner header{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--line)}
.runner header .pic{min-width:22px;height:22px}
.runner header .pic svg{width:13px;height:13px}
.runner header h4{margin:0;font-size:14px}
.runner header .linkbtn{margin-left:auto}
.runner .rbody{padding:4px 12px 12px}
.runner textarea{display:block;width:100%;resize:vertical;margin:0 0 10px;padding:9px 11px;font:13.5px/1.55 'JetBrains Mono',ui-monospace,Consolas,monospace;font-variant-ligatures:none;color:var(--ink);background:var(--panel);border:2px solid var(--line2);border-radius:2px;caret-color:var(--signal)}
.runner textarea:focus{outline:none;border-color:var(--signal)}
.runner pre{margin-bottom:10px;background:var(--panel2)}
.runner pre.bad code{color:var(--failed)}
.runwarn{font-size:14px;color:var(--ink2);margin:0 0 10px}
.runbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin:12px 0 0}
.linkbtn{font:inherit;font-size:14px;color:var(--signalink);background:none;border:0;padding:0;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.bar .open svg{flex:none}
@media (max-width:520px){.bar .opt{display:none}}
.bar a[aria-current]{color:var(--signink);box-shadow:inset 0 -2px 0 var(--signal);padding:13px 0}
[hidden]{display:none!important}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
/* list pages */
.band{background:var(--signal);color:#fff}
.band .in{max-width:1180px;margin:0 auto;padding:0 16px;min-height:64px;display:flex;align-items:center;gap:16px}
.band nav[aria-label=Breadcrumb]{font-weight:700;font-size:15px;min-width:0;flex:1 1 auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.band nav[aria-label=Breadcrumb] a{color:#fff;text-decoration:none;opacity:.85}
.band nav[aria-label=Breadcrumb] a:hover{opacity:1;text-decoration:underline}
.band a:focus-visible{outline:2px solid #fff;outline-offset:2px}
.band nav span[aria-hidden]{opacity:.8}
.band .sep{margin:0 .4em}
.band .steps{display:flex;align-items:center;gap:6px;flex:none}
.stepbtn{display:grid;place-items:center;width:36px;height:36px;flex:none;background:var(--sign);color:var(--signink);border-radius:2px}
.stepbtn.off{opacity:.35}
a.stepbtn:hover,.nextlink:hover .stepbtn{background:#000}
.nextlink{display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:700;font-size:14px;min-width:0}
.nlabel{max-width:240px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nlabel span{font-weight:400;margin-right:4px}
.nextlink:hover .nlabel{text-decoration:underline;text-underline-offset:3px}
@media (max-width:860px){.nlabel{display:none}}
@media (max-width:640px){.band .root{display:none}.band .num .unit{display:none}.band .in{gap:10px}.band .num b{font-size:30px}}
.band .num{margin:0 0 0 auto;display:flex;align-items:baseline;gap:8px;white-space:nowrap}
.band .num b{font-size:40px;line-height:1;font-variant-numeric:tabular-nums}
.band .num span{font-size:13px;font-weight:700}
.ixhead{max-width:1180px;margin:0 auto;padding:44px 16px 4px}
.ixhead h1{font-size:52px;line-height:1;letter-spacing:-.02em;margin:0 0 16px}
.ixhead .lede{margin:0}
.ixhead .hnote{margin:16px 0 0;font-size:15px;color:var(--ink2)}
.layout.wide{max-width:1180px;grid-template-columns:minmax(0,1fr);padding-top:32px}
@media (min-width:1000px){.layout.wide.has-toc{grid-template-columns:232px minmax(0,1fr);column-gap:40px}}
body:has(.layout.wide) footer{max-width:1180px}
.rail{font-size:14px;margin:0 0 24px}
@media (min-width:1000px){.rail{position:sticky;top:20px;align-self:start;max-height:calc(100vh - 40px);overflow:auto;margin:0}}
.search{position:relative;display:block;margin:0 0 20px}
.search svg{position:absolute;left:11px;top:12px;width:16px;height:16px;stroke:var(--ink3);pointer-events:none}
.search input{width:100%;height:40px;padding:0 34px 0 35px;background:var(--panel);color:var(--ink);border:1px solid var(--line2);border-radius:2px;font:inherit;font-size:15px}
.search input::placeholder{color:var(--ink3)}
.search input:focus{outline:2px solid var(--signal);outline-offset:-1px;border-color:var(--signal)}
.search kbd{position:absolute;right:9px;top:10px;font:12px/18px 'JetBrains Mono',monospace;padding:0 6px;border:1px solid var(--line2);border-radius:2px;color:var(--ink3);background:var(--panel2)}
.search input:focus~kbd,.search input:not(:placeholder-shown)~kbd{display:none}
@media (hover:none){.search kbd{display:none}}
.railhead{font-size:12.5px;font-weight:700;color:var(--ink3);margin:0 0 6px}
.cats{list-style:none;margin:0;padding:0}
.cats li{margin:0}
.cats a{display:flex;justify-content:space-between;gap:10px;padding:6px 0 6px 11px;border-left:2px solid var(--line);color:var(--ink2);text-decoration:none;line-height:1.35}
.cats a:hover{color:var(--ink);border-left-color:var(--ink3)}
.cats .c{color:var(--ink3);font-variant-numeric:tabular-nums}
@media (max-width:999px){.railhead{display:none}.cats{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px}.cats a{border:1px solid var(--line);background:var(--panel);padding:5px 10px;white-space:nowrap;border-radius:2px}}
.grp{margin:0 0 32px;scroll-margin-top:16px}
.grp>h2{display:flex;align-items:center;gap:12px;margin:0;min-height:46px;padding:0 14px 0 9px;background:var(--sign);color:var(--signink);font-size:16px;border-radius:2px 2px 0 0}
.grp>h2 .n{margin-left:auto;color:var(--signink2);font-size:13px;font-variant-numeric:tabular-nums}
.pic{display:inline-flex;align-items:center;justify-content:center;flex:none;min-width:28px;height:28px;padding:0 4px;background:var(--sign);color:var(--signink);border-radius:2px;font:700 12px/1 'JetBrains Mono',monospace;font-variant-ligatures:none}
.grp>h2 .pic{background:var(--signink);color:var(--sign)}
.pic svg{width:16px;height:16px;display:block}
a.row.grow{display:block}
.grow .ttl{display:block;font-weight:700;font-size:16px;line-height:1.35;margin:0 0 3px}
.grow .sm{display:block;max-width:46em}
.grow .meta{display:block;margin-top:5px;font-size:12.5px;color:var(--ink3)}
.grow .meta code{font-size:12px;margin-right:6px}
a.row:hover .ttl{color:var(--signalink);text-decoration:underline;text-underline-offset:3px}
.gnote{margin:0;padding:9px 14px;font-size:14px;color:var(--ink3);background:var(--panel2);border:1px solid var(--line);border-top:0}
.rows{background:var(--panel);border:1px solid var(--line);border-top:0}
a.row{display:grid;gap:6px 24px;align-items:center;padding:13px 14px;border-top:1px solid var(--line);color:var(--ink);text-decoration:none}
.rows>a.row:first-child{border-top:0}
a.row:hover{background:var(--panel2)}
a.row:focus-visible{outline:2px solid var(--signal);outline-offset:-2px}
a.row .sm{font-size:14px;line-height:1.45;color:var(--ink2)}
.frow{grid-template-columns:200px minmax(0,1fr) minmax(0,330px)}
.frow .nm{font:700 15px/1.3 'JetBrains Mono',monospace;color:var(--ink);overflow-wrap:anywhere}
a.row:hover .nm,a.row:hover .ttl{color:var(--signalink);text-decoration:underline;text-underline-offset:3px}
.tag{display:inline-block;margin-left:8px;font:700 11px/16px 'Atkinson Hyperlegible',sans-serif;padding:0 5px;border:1px solid var(--line2);border-radius:2px;color:var(--ink3);vertical-align:2px}
.ex{display:block;min-width:0;font:12.5px/1.55 'JetBrains Mono',monospace;background:var(--panel2);border:1px solid var(--line);border-radius:2px;padding:6px 10px;font-variant-ligatures:none}
.ex span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ex .out{color:var(--ink2)}
.ex.prose .in{font-family:'Atkinson Hyperlegible',system-ui,sans-serif;font-size:13.5px}
.ex .out::before{content:'\\2192  ';color:var(--ink3)}
.erow{grid-template-columns:minmax(0,1fr) minmax(0,440px);align-items:start}
.erow .body{display:block;min-width:0}
.erow .ttl{display:block;font-weight:700;font-size:16px;line-height:1.35;margin:0 0 4px}
.erow .sm{display:block}
.chip{display:inline-block;margin:0 0 7px;font-size:12px;font-weight:700;line-height:18px;padding:0 7px;border:2px solid;border-radius:2px}
.chip.pre{color:var(--ink2);border-color:var(--line2)}
.chip.run{color:#fff;background:var(--failed);border-color:var(--failed)}
.chip.warn,.chip.warnrun{color:var(--ink2);border-color:var(--line2);border-style:dashed}
.chip.unreach{color:#fff;background:var(--ink2);border-color:var(--ink2)}
.term b.warn{color:#FFB074}
.term{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;background:var(--sign);color:#D6D6D0;border-radius:2px;padding:9px 11px;font:12px/1.55 'JetBrains Mono',monospace;overflow-wrap:anywhere;font-variant-ligatures:none}
.term b{color:#FF8A80;font-weight:400}
.none{padding:20px;background:var(--panel);border:1px solid var(--line);color:var(--ink2)}
@media (max-width:860px){.frow,.erow{grid-template-columns:minmax(0,1fr)}.frow .ex{max-width:100%}}
@media (max-width:640px){.ixhead h1{font-size:36px}.ixhead{padding-top:28px}.band .num b{font-size:30px}}
footer nav{margin:0 0 8px}
footer nav a{margin-right:14px}
footer{max-width:760px;margin:0 auto;padding:24px 16px 48px;border-top:1px solid var(--line);font-size:13px;color:var(--ink3)}
footer a{color:var(--ink3)}
footer p{margin:0 0 4px;max-width:46em}
`

// Built file name of src/runner/entry.js, set once the bundle is written.
let runnerFile = null

const THEME_SCRIPT =`<script>try{var t=JSON.parse(localStorage.getItem('ansible101:theme')||'"system"');if(t==='system')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){}</script>`

const slugify = (s) => s.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Give every <h2> an id and build the "On this page" list from them. */
function withToc(html) {
  const seen = new Set()
  const items = []
  const out = html.replace(/<h2>([\s\S]*?)<\/h2>/g, (_, inner) => {
    let id = slugify(inner) || 'section'
    while (seen.has(id)) id += '-2'
    seen.add(id)
    items.push({ id, text: inner.replace(/<[^>]+>/g, '') })
    return `<h2 id="${id}">${inner}</h2>`
  })
  if (items.length < 2) return { html: out, toc: '' }
  const toc = `<nav class="toc" aria-label="On this page"><details open><summary>On this page</summary>
<p class="tochead">On this page</p>
<ol>
${items.map((i) => `<li><a href="#${i.id}">${i.text}</a></li>`).join('\n')}
</ol></details></nav>`
  return { html: out, toc }
}

// Marks the section being read in the contents list. Optional: the list
// works as plain links without it.
const TOC_SCRIPT = `<script>(function(){var l=document.querySelectorAll('.toc a');if(!l.length||!('IntersectionObserver' in window))return;var m={};l.forEach(function(a){m[a.getAttribute('href').slice(1)]=a});var o=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){l.forEach(function(a){a.classList.remove('on')});var a=m[e.target.id];if(a)a.classList.add('on')}})},{rootMargin:'0px 0px -70% 0px'});document.querySelectorAll('main h2[id]').forEach(function(h){o.observe(h)})})()</script>`

function guidePage({ title, description, path: p, body, fonts, jsonLd, toc = '', image = 'og.jpg', crumbs = null, hero = '', aside = '', wide = false, dates = null, noindex = false }) {
  const url = `${SITE}${p}`
  const section = p.match(/^\/(guides|filters|tests|errors|modules)/)?.[1]
  const here = (s) => (section === s || (s === 'filters' && section === 'tests') ? ' aria-current="page"' : '')
  const side = aside || toc
  const layoutCls = ['layout', side ? 'has-toc' : '', wide ? 'wide' : ''].filter(Boolean).join(' ')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
${noindex ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${url}" />`}
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=3" />
<meta name="theme-color" content="#121212" />
<link rel="manifest" href="/manifest.webmanifest" />
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="Ansible101" />
${dates ? `<meta property="article:modified_time" content="${dates.modified}" />\n` : ''}<meta property="og:url" content="${url}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:image" content="${SITE}/${image}" />
<meta name="twitter:card" content="summary_large_image" />
${[...fonts.matchAll(/url\((\/assets\/atkinson-hyperlegible-latin-[47]00-normal[^)]*\.woff2)\)/g)].map((m) => `<link rel="preload" href="${m[1]}" as="font" type="font/woff2" crossorigin />`).join('\n')}
${THEME_SCRIPT}
${body.includes('data-v=') || body.includes('data-core-switch') || body.includes('data-agree') ? versionHeadScript(body.match(/data-core-default="([\d.]+)"/)?.[1]) : ''}
<style>${fonts}${GUIDE_CSS}${VERSION_CSS}</style>
${jsonLd ? ldScript(jsonLd) : ''}
</head>
<body>
<header class="bar">
  <a class="name" href="/">Ansible101</a>
  <a href="/guides/"${here('guides')}>Guides</a>
  <a class="opt" href="/filters/"${here('filters')}>Filters</a>
  <a class="opt" href="/modules/"${here('modules')}>Modules</a>
  <a class="opt" href="/errors/"${here('errors')}>Errors</a>
  <a class="open" href="/">Open the app${ARROW_RIGHT}</a>
</header>
${hero ? '' : SVG_DEFS}
${hero || (crumbs ? locationBand(crumbs, sequenceOf(p)) : '')}
<div class="${layoutCls}">
${side}
<main>
<!--email_off-->${body}<!--/email_off-->
</main>
</div>
${toc ? TOC_SCRIPT : ''}${aside ? INDEX_SCRIPT : ''}${body.includes('data-core-switch') ? VERSION_SCRIPT : ''}${runnerFile && body.includes('data-run-open') ? `<script type="module" src="/${runnerFile}"></script>` : ''}
<footer>
  <nav aria-label="Sections"><a href="/guides/">Guides</a><a href="/modules/">Modules</a><a href="/filters/">Filters</a><a href="/tests/">Tests</a><a href="/errors/">Errors</a><a href="/playbook">Playbook viewer</a><a href="/snippet">Task explainer</a><a href="/jinja">Jinja2 tester</a><a href="/limits">--limit tester</a><a href="/upgrade">2.19 upgrade check</a><a href="/about">About</a></nav>
  <p>Ansible101 reads Ansible YAML in your browser and shows what it will do. Nothing is uploaded.
  <a href="https://github.com/aogunwoolu/ansible101">Source on GitHub</a>.</p>
  <p>Ansible® is a trademark of Red Hat, LLC. Ansible101 is not affiliated with Red Hat.</p>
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
    generateBundle(_, bundle) {
      const chunk = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry && c.name === 'runner')
      if (!chunk) throw new Error('seo: the runner entry (src/runner/entry.js) was not built')
      runnerFile = chunk.fileName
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
      const lastmod = new Map()
      for (const slug of Object.keys(GUIDE_META)) {
        if (!GUIDES.some((g) => g.slug === slug)) throw new Error(`seo: seo/meta.js has search text for guide ${slug}, which doesn't exist`)
      }
      for (const g of GUIDES) {
        const p = `/guides/${g.slug}`
        const { html: guideBody, toc } = withToc(linkReferences(g.body))
        const firstShot = guideBody.match(/src="\/(guides\/img\/[^"]+\.jpg)"/)
        const dates = guideDates(g.slug)
        if (dates) lastmod.set(p, dates.modified)
        const meta = GUIDE_META[g.slug] ?? {}
        const title = fitTitle(meta.title ?? g.title)
        const description = fitDescription(meta.description ?? g.description)
        const image = firstShot ? firstShot[1] : undefined
        const crumbs = [['Guides', '/guides/'], [g.title, p]]
        const body = `<article>
<h1>${esc(g.title)}</h1>
<p class="lede">${esc(g.description)}</p>
${dates ? `<p class="note">Updated <time datetime="${dates.modified}">${longDate(dates.modified)}</time></p>\n` : ''}${guideBody}
${handover(esc(g.cta), exampleUrl(g.example), 'Try it in Ansible101')}
<p><a href="/guides/">More guides</a></p>
</article>`
        write(`guides/${g.slug}.html`, guidePage({
          title,
          description,
          path: p,
          body,
          fonts,
          toc,
          image,
          crumbs,
          dates,
          jsonLd: [{ ...articleLd({ title: g.title, description, path: p, image, dates }) }, crumbLd(crumbs)],
        }))
      }

      // List pages: /guides, /filters, /tests, /errors.
      const indexPages = referenceIndexes({ guides: GUIDES })
      for (const pg of indexPages) write(pg.file, guidePage({ ...pg, fonts, wide: true }))

      // Filter/test and error reference.
      const modulePages = buildModulePages({ exampleUrl })
      for (const pg of modulePages.filter((x) => x.hero)) write(pg.file, guidePage({ ...pg, fonts }))
      const refPages = [...buildReference({ guides: GUIDES, exampleUrl }), ...indexPages.filter((pg) => pg.path !== '/guides/'), ...modulePages]
      for (const pg of refPages) {
        if (pg.dates) lastmod.set(pg.path, pg.dates.modified)
        if (pg.hero) continue
        const article = articleLd({ title: pg.title, description: pg.description, path: pg.path, dates: pg.dates })
        write(pg.file, guidePage({ ...pg, fonts, jsonLd: pg.crumbs ? [article, crumbLd(pg.crumbs)] : article }))
      }

      // Anything that isn't a page gets a real 404, not the app with a 200.
      // Cloudflare Pages serves this file for unknown paths once it exists.
      write('404.html', guidePage({
        title: 'Page not found | Ansible101',
        description: 'This page does not exist.',
        path: '/404',
        noindex: true,
        fonts,
        body: `<h1>Page not found</h1>
<p class="lede">There is no page at this address. It may have moved, or the link may have a typo.</p>
<ul>
<li><a href="/">Open the playbook viewer</a></li>
<li><a href="/guides/">Guides</a>: short answers to common Ansible questions</li>
<li><a href="/filters/">Filters and tests</a>: every example run in real Ansible</li>
<li><a href="/modules/">Modules</a>: examples run twice to show what changes</li>
<li><a href="/errors/">Common errors</a>: the exact message, a playbook that causes it, and the fix</li>
</ul>`,
      }))

      const urls = [
        ...APP_ROUTES.map((r) => r.path),
        '/guides/',
        ...GUIDES.map((g) => `/guides/${g.slug}`),
        ...refPages.map((pg) => pg.path),
      ]
      if (new Set(urls).size !== urls.length) throw new Error('seo: the sitemap lists a URL twice')
      write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u}</loc>${lastmod.has(u) ? `<lastmod>${lastmod.get(u)}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`)
      write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`)

      // Service worker: keeps what the app has already loaded so it opens
      // offline and can be installed. It only caches responses passing
      // through; it never fetches on its own. Each build gets a new cache.
      const buildId = Date.now().toString(36)
      write('sw.js', `const CACHE = 'a101-${buildId}'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
const keep = (req, res) => {
  if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) }
  return res
}
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin) return
  if (req.mode === 'navigate') {
    // Fresh page when online; the saved copy, or the app shell, when not.
    e.respondWith(fetch(req).then((res) => keep(req, res)).catch(async () =>
      (await caches.match(req, { ignoreSearch: true })) || (await caches.match('/')) || Response.error()))
    return
  }
  if (url.pathname.startsWith('/assets/')) {
    // File names carry a content hash, so a saved copy is always right.
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => keep(req, res))))
    return
  }
  e.respondWith(fetch(req).then((res) => keep(req, res)).catch(() => caches.match(req).then((hit) => hit || Response.error())))
})
`)
    },
  }
}
