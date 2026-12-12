/**
 * Parse ansible-playbook (or AWX job) stdout and match it to the run model.
 *
 * Understands the default callback:
 *   PLAY [name] ****
 *   TASK [role : name] ****
 *   ok: [host]   changed: [host] => (item=x)   skipping: [host]
 *   fatal: [host]: FAILED! => {...}   fatal: [host]: UNREACHABLE! => ...
 *   RUNNING HANDLER [role : name] ****
 *   PLAY RECAP ****
 *   host : ok=3 changed=1 unreachable=0 failed=0 skipped=1 rescued=0 ignored=0
 * Timestamps, ANSI colour codes and AWX line prefixes are stripped.
 */

const RANK = { failed: 5, unreachable: 4, changed: 3, ok: 2, skipped: 1, rescued: 2, ignored: 2 }

const strip = (line) => line
  // eslint-disable-next-line no-control-regex
  .replace(/\x1b\[[0-9;]*m/g, '')
  .replace(/^\s*\d{4}-\d{2}-\d{2}[ T][\d:.,]+\s*[|-]?\s*/, '')
  .replace(/^\s*\d+\s*\|\s*/, '')
  .trimEnd()

function worse(a, b) {
  if (!a) return b
  return (RANK[b] ?? 0) > (RANK[a] ?? 0) ? b : a
}

export function parseRunLog(text) {
  const tasks = []
  const recap = {}
  const hosts = new Set()
  let play = null
  let current = null
  let inRecap = false

  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = strip(rawLine)
    if (!line) continue

    let m = line.match(/^PLAY \[(.*)\]\s*\**$/)
    if (m) { play = m[1]; inRecap = false; current = null; continue }
    if (/^PLAY RECAP\b/.test(line)) { inRecap = true; current = null; continue }

    m = line.match(/^(TASK|RUNNING HANDLER) \[(.*)\]\s*\**$/)
    if (m) {
      inRecap = false
      const full = m[2]
      const split = full.match(/^(.+?) : (.+)$/)
      current = {
        play,
        handler: m[1] !== 'TASK',
        role: split ? split[1].trim() : null,
        name: (split ? split[2] : full).trim(),
        results: {},
        items: {},
      }
      tasks.push(current)
      continue
    }

    if (inRecap) {
      m = line.match(/^(\S+)\s*:\s*(ok=.*)$/)
      if (m) {
        const counts = {}
        for (const kv of m[2].trim().split(/\s+/)) {
          const [k, v] = kv.split('=')
          counts[k] = Number(v)
        }
        recap[m[1]] = counts
        hosts.add(m[1])
      }
      continue
    }

    if (!current) continue
    m = line.match(/^(ok|changed|skipping|fatal|failed|unreachable|included|rescued|ignored):\s*\[([^\]]+)\]/)
    if (!m) {
      if (/^\.\.\.ignoring$/.test(line.trim()) && current.lastFailed) {
        current.results[current.lastFailed] = 'ignored'
      }
      continue
    }
    let status = m[1]
    const hostPart = m[2].split(' -> ')[0].trim()
    if (status === 'skipping') status = 'skipped'
    if (status === 'fatal') status = /UNREACHABLE/.test(line) ? 'unreachable' : 'failed'
    if (status === 'included') status = 'ok'
    hosts.add(hostPart)
    const item = line.match(/=> \(item=(.*?)\)/)?.[1]
    if (item) current.items[hostPart] = [...(current.items[hostPart] ?? []), { item, status }]
    current.results[hostPart] = worse(current.results[hostPart], status)
    if (status === 'failed') current.lastFailed = hostPart
  }

  return { tasks, recap, hosts: [...hosts], playCount: new Set(tasks.map((t) => t.play)).size }
}

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

/**
 * Match parsed log tasks to run-model items by name (and role when the log
 * names one). Repeated names are matched in order. Returns
 * { byKey: { itemKey: { host: status } }, unmatched: [logTask], notRun: [item] }.
 */
export function matchRunLog(log, model, forEachTask) {
  const items = []
  for (const p of model.plays) if (p.children) forEachTask(p.children, (t, isGroup) => { if (!isGroup) items.push(t) })
  const used = new Set()
  const byKey = {}
  const unmatched = []

  for (const lt of log.tasks) {
    const want = norm(lt.name)
    const role = lt.role ? norm(lt.role.split('.').pop()) : null
    const candidates = items.filter((it) => !used.has(it.key)
      && (it.kind === 'handler') === lt.handler
      && (norm(it.label) === want || norm(it.task?.name) === want))
    const hit = (role && candidates.find((it) => norm(it.sourceFile).includes(`roles/${role}/`)
      || norm(it.role) === role)) || candidates[0]
    // Fact gathering and flush_handlers are implicit; they have no task in the YAML.
    if (!hit && (want === 'gathering facts' || want.startsWith('meta:'))) continue
    if (!hit) { unmatched.push(lt); continue }
    used.add(hit.key)
    byKey[hit.key] = { ...(byKey[hit.key] ?? {}), ...lt.results }
    if (Object.keys(lt.items).length) byKey[hit.key].__items = lt.items
  }

  const notRun = items.filter((it) => it.kind !== 'missing' && !used.has(it.key))
  return { byKey, unmatched, notRun }
}

export const STATUS_LABEL = {
  ok: 'ok',
  changed: 'changed',
  failed: 'failed',
  unreachable: 'unreachable',
  skipped: 'skipped',
  ignored: 'failed, ignored',
  rescued: 'rescued',
}
