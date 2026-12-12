/**
 * Keeps the last console messages and uncaught errors in memory, so someone
 * reporting a bug can choose to attach them. Nothing leaves the page unless
 * they tick "Recent console messages" in Send feedback.
 */
const MAX_ENTRIES = 200
const MAX_LENGTH = 600
const entries = []
let installed = false

function describe(arg) {
  if (arg instanceof Error) return `${arg.name}: ${arg.message}${arg.stack ? `\n${arg.stack.split('\n').slice(1, 6).join('\n')}` : ''}`
  if (typeof arg === 'string') return arg
  try { return JSON.stringify(arg) } catch { return String(arg) }
}

function push(level, args) {
  const text = args.map(describe).join(' ')
  entries.push({ t: new Date().toISOString().slice(11, 23), level, text: text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH)}…` : text })
  if (entries.length > MAX_ENTRIES) entries.shift()
}

export function installConsoleCapture() {
  if (installed || typeof window === 'undefined') return
  installed = true
  for (const level of ['error', 'warn', 'info', 'log']) {
    const original = console[level]
    console[level] = (...args) => {
      try { push(level, args) } catch { /* never break logging */ }
      original.apply(console, args)
    }
  }
  window.addEventListener('error', (e) => push('error', [e.error ?? e.message ?? 'Unknown error']))
  window.addEventListener('unhandledrejection', (e) => push('error', ['Unhandled rejection:', e.reason]))
}

export function consoleEntries() {
  return entries.slice()
}

export function formatConsole(list = entries) {
  return list.map((e) => `[${e.t}] ${e.level.toUpperCase().padEnd(5)} ${e.text}`).join('\n')
}
