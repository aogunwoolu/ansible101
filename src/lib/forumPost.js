/**
 * "Copy for forum": the shared work as Markdown, to paste into a forum post, an
 * issue or a question. The code, what Ansible101 makes of it, and the share
 * link behind a few words, so nobody has to look at the link itself.
 *
 * It is built only from what the link carries, after the chosen secrets have
 * been replaced, so the post never says more than the link does and the
 * results match what the reader sees when they open it.
 */
import yaml from 'js-yaml'
import { loadYaml } from './yamlSchema'
import { parseJinja2Pipeline, evaluatePipeline } from './parseJinja2Pipeline'
import { renderStrict, conditionValue, undefinedName, OMIT } from './jinja2Engine'
import { withAnsibleFacts } from './planFacts'
import { getModuleArgs, getLoopSource, forEachTask } from './runModel'
import { matchHostPattern } from './ansibleLimit'
import { findSecrets, replaceSecrets } from './shareKit'
import { DEFAULT_FACTS } from './defaultFacts'

const MAX_LINES = 80
const MAX_TASKS = 40
const RESULT = '**Result in Ansible101** (worked out from the code, not a real run)'

/** A fenced block. The fence is longer than any run of backticks inside. */
function fence(text, lang = '') {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((m) => m.length))
  const ticks = '`'.repeat(Math.max(3, longest + 1))
  return `${ticks}${lang}\n${text.replace(/\s+$/, '')}\n${ticks}`
}

/** Code in a sentence, whatever it contains. */
function code(text) {
  const t = String(text).replace(/\s+/g, ' ').trim()
  return t.includes('`') ? `\`\` ${t} \`\`` : `\`${t}\``
}

/** Plain text in Markdown: names with *, _ or < in them stay as written. */
const plain = (text) => String(text).replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>|~]/g, '\\$&')

function clip(text, more) {
  const lines = text.replace(/\s+$/, '').split('\n')
  if (lines.length <= MAX_LINES) return { text: lines.join('\n'), note: null }
  return { text: lines.slice(0, MAX_LINES).join('\n'), note: `${lines.length - MAX_LINES} more lines ${more}.` }
}

const join = (parts) => `${parts.filter(Boolean).join('\n\n')}\n`

// ── variables ──────────────────────────────────────────────────────────────

const namesIn = (expr) => new Set(
  [...String(expr).replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""').matchAll(/(?<![\w.])([A-Za-z_]\w*)/g)].map((m) => m[1]),
)
const expressionsIn = (text) => (String(text).match(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g) ?? []).join(' ')

/** The facts an expression reads, and those their own templates read. */
function factsUsed(expr, facts) {
  const used = {}
  const queue = [...namesIn(expr)]
  while (queue.length) {
    const name = queue.pop()
    if (!Object.hasOwn(facts, name) || Object.hasOwn(used, name)) continue
    used[name] = facts[name]
    queue.push(...namesIn(expressionsIn(JSON.stringify(facts[name]) ?? '')))
  }
  return used
}

function variablesBlock(used) {
  if (!Object.keys(used).length) return []
  const shown = clip(yaml.dump(used, { lineWidth: 100, noRefs: true, flowLevel: 2 }), 'in the link')
  return ['**Variables**', fence(shown.text, 'yaml'), shown.note]
}

// ── one post per mode ──────────────────────────────────────────────────────

function formatValue(v) {
  if (typeof v === 'string' && v.includes('\n')) return v
  const flat = JSON.stringify(v ?? null)
  return flat.length <= 72 ? flat : JSON.stringify(v, null, 2)
}

function jinjaPost(source, facts) {
  const steps = evaluatePipeline(parseJinja2Pipeline(source), withAnsibleFacts(facts))
  const stop = steps.find((s) => s.error || s.undefinedStop)
  const last = steps[steps.length - 1]
  let result = []
  if (stop) {
    const why = stop.undefinedStop
      ? (stop.undefinedName ? `${code(stop.undefinedName)} isn't set` : "it reads a key or item that isn't there")
      : plain(stop.error)
    result = [RESULT, `Stops at ${code(stop.token)}: ${/[.?!]$/.test(why) ? why : `${why}.`}`]
  } else if (last) {
    result = last.result === OMIT
      ? [RESULT, "Omitted: the option isn't sent to the module."]
      : [RESULT, fence(formatValue(last.result))]
  }
  const shown = clip(source, 'in the link')
  const expr = /\{\{|\{%/.test(source) ? expressionsIn(source) : source
  return [fence(shown.text, 'jinja'), shown.note, ...variablesBlock(factsUsed(expr, facts)), ...result]
}

function taskOf(source) {
  try {
    const doc = loadYaml(source)
    const t = Array.isArray(doc) ? doc[0] : doc
    return t && typeof t === 'object' ? t : null
  } catch { return null }
}

function taskPost(source, facts) {
  const shown = clip(source, 'in the link')
  const code0 = [fence(shown.text, 'yaml'), shown.note]
  const task = taskOf(source)
  if (!task) return code0
  const values = withAnsibleFacts(facts)
  const { args } = getModuleArgs(task)
  const entries = args && typeof args === 'object' && !Array.isArray(args) ? Object.entries(args) : args == null ? [] : [['command', args]]
  const loopVar = getLoopSource(task) ? task.loop_control?.loop_var ?? 'item' : null
  const rendered = {}
  const notes = []
  for (const [name, value] of entries) {
    if (typeof value !== 'string' || !/\{\{|\{%/.test(value)) continue
    const r = renderStrict(value, values)
    if (r.undef) {
      const missing = undefinedName(expressionsIn(value).replace(/\{\{|\}\}|\{%|%\}/g, ' + '), values)
      if (loopVar && missing === loopVar) notes.push(`- ${code(name)} is different for each item of the loop.`)
      else notes.push(`- ${code(name)} ${missing ? `needs ${code(missing)}, which isn't set` : "reads a key or item that isn't there"}.`)
    } else if (r.error) notes.push(`- ${code(name)} can't be worked out here: ${plain(r.error)}`)
    else if (r.omitted) notes.push(`- ${code(name)} is omitted.`)
    else rendered[name] = r.value ?? r.result
  }
  if (task.when !== undefined) {
    const c = conditionValue(task.when, values)
    const when = code(`when: ${[].concat(task.when).join(' and ')}`)
    notes.push(c.value === null
      ? `- ${when} ${c.name ? `depends on ${code(c.name)}, which isn't set` : "can't be worked out here"}.`
      : `- ${when} is ${c.value ? 'true, so the task runs' : 'false, so the task is skipped'}.`)
  }
  const expr = `${expressionsIn(JSON.stringify(task))} ${[].concat(task.when ?? []).join(' ')}`
  const has = Object.keys(rendered).length
  return [
    ...code0,
    ...variablesBlock(factsUsed(expr, facts)),
    ...(has || notes.length ? [RESULT] : []),
    has ? fence(yaml.dump(rendered, { lineWidth: 100, noRefs: true }), 'yaml') : null,
    notes.length ? notes.join('\n') : null,
  ]
}

/** Task names come from every file, so anything that looks like a secret in them goes too. */
function redact(text) {
  const files = [{ name: 'run order', content: text }]
  return replaceSecrets(files, findSecrets(files))[0].content
}

function runOrder(model) {
  const lines = []
  let left = 0
  for (const play of model?.plays ?? []) {
    const tasks = []
    forEachTask(play.children ?? [], (t, isGroup) => { if (!isGroup && t.kind !== 'handler') tasks.push(t) }, false)
    if (!tasks.length) continue
    if (lines.length >= MAX_TASKS) { left += tasks.length; continue }
    lines.push(`${lines.length ? '\n' : ''}${plain(play.label)}${play.offHost ? ` (doesn't run on ${code(play.offHost)})` : ''}:\n`)
    for (const t of tasks) {
      if (lines.length >= MAX_TASKS) { left += 1; continue }
      const why = play.offHost ? ''
        : t.kind === 'missing' ? ' (file not included)'
          : t.skipped ? (t.cond && !t.cond.value ? ` (skipped: ${code(`when: ${t.cond.label}`)} is false)` : ' (skipped)')
            : t.cond?.unknown ? ` (depends on ${t.cond.needs ? code(t.cond.needs) : code(`when: ${t.cond.label}`)})` : ''
      lines.push(`${t.n}. ${plain(t.label)}${why}`)
    }
  }
  if (!lines.length) return null
  if (left) lines.push(`\n${left} more in the link.`)
  return redact(lines.join('\n'))
}

function playbookPost({ source, mainPath, fileCount, model, host }) {
  const shown = clip(source, 'in the link')
  const others = fileCount ? `${fileCount} other file${fileCount === 1 ? '' : 's'} in the link.` : null
  const order = runOrder(model)
  return [
    `**${plain(mainPath ?? 'playbook.yml')}**`,
    fence(shown.text, 'yaml'),
    [shown.note, others].filter(Boolean).join(' '),
    ...(order ? [`**Run order in Ansible101${host ? ` for ${plain(host)}` : ''}** (worked out from the code, not a real run)`, order] : []),
  ]
}

function limitsPost(limits) {
  const inventory = limits?.inventory ?? {}
  const groups = Object.entries(inventory).filter(([, hosts]) => Array.isArray(hosts) && hosts.length)
  const named = groups.some(([g]) => g !== 'all') ? groups.filter(([g]) => g !== 'all') : groups
  const shown = clip(named.map(([g, hosts]) => `${g}: ${hosts.join(', ')}`).join('\n'), 'in the link')
  const limit = (limits?.limit ?? '').trim()
  const hits = limit ? [...matchHostPattern(limit, inventory)] : []
  return [
    ...(named.length ? ['**Groups**', fence(shown.text), shown.note] : []),
    ...(limit ? [
      '**Pattern**', fence(`--limit '${limit}'`),
      '**Matches in Ansible101**', hits.length ? fence(hits.join('\n')) : 'No hosts.',
    ] : []),
  ]
}

/**
 * The whole post. mode: playbook | snippet | jinja2 | limits. facts: null for
 * the defaults, as in a link. Everything passed in has had its secrets replaced.
 */
export function forumPost({ mode, source = '', facts = null, url, mainPath, fileCount = 0, model = null, host = null, limits = null }) {
  const values = facts ?? DEFAULT_FACTS
  const body = mode === 'limits' ? limitsPost(limits)
    : mode === 'jinja2' ? jinjaPost(source, values)
      : mode === 'snippet' ? taskPost(source, values)
        : playbookPost({ source, mainPath, fileCount, model, host })
  return join([...body, `[Open in Ansible101](${url})`])
}
