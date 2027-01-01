/**
 * What goes into a share: which files, which secrets to swap for a
 * placeholder, and "just this task". Everything here runs in the browser.
 */
import yaml from 'js-yaml'
import { loadYaml } from './yamlSchema.js'

// ── which files ────────────────────────────────────────────────────────────

const DOC_FILE = /(^|\/)(readme|changelog|license|licence|contributing|authors|notice)(\.[a-z]+)?$|\.(md|rst|txt|adoc)$|(^|\/)\.git(ignore|attributes)?(\/|$)|(^|\/)\.github\//i
const ROLE_BASE = /^(.*?(?:^|\/)roles\/[^/]+)\//

/**
 * Split the project into what the playbook needs and what it doesn't.
 * Kept: anything the run touches, the roles it uses (with their defaults,
 * vars, templates and files), inventories, group_vars and host_vars, vars
 * files and config. Left out: other playbooks nothing imports, roles
 * nothing uses, and documentation. When unsure, a file is kept.
 */
export function filesToShare(extraFiles, model, { inventoryPaths = [], extraVarsPaths = [] } = {}) {
  const used = new Set()
  const usedRoleDirs = new Set()
  const usedRoleNames = new Set()
  if (model) {
    for (const { item } of model.index.values()) {
      for (const p of [item.path, item.sourceFile]) {
        if (!p) continue
        used.add(p)
        const base = p.match(ROLE_BASE)?.[1]
        if (base) usedRoleDirs.add(base)
      }
      // A role with only defaults or vars has no task file; its name is on
      // the item, possibly fully qualified (acme.web.nginx).
      const name = /^role (.+)$/.exec(item.label ?? '')?.[1]
      if (name) usedRoleNames.add(name.split('.').pop())
    }
  }
  const keepAlways = new Set([...inventoryPaths, ...extraVarsPaths])
  const roleOf = (name) => name.match(ROLE_BASE)?.[1]
  const roleUsed = (base) => usedRoleDirs.has(base) || usedRoleNames.has(base.split('/').pop())

  const keep = []
  const left = []
  for (const f of extraFiles) {
    const name = f.name
    const size = (f.content ?? '').length
    if (used.has(name) || keepAlways.has(name)) { keep.push(f); continue }
    if (DOC_FILE.test(name)) { left.push({ file: f, size, reason: 'documentation' }); continue }
    const base = roleOf(name)
    if (base) {
      if (roleUsed(base)) keep.push(f)
      else left.push({ file: f, size, reason: `role ${base.split('/').pop()} isn't used` })
      continue
    }
    // A playbook nothing imports.
    if (/\.ya?ml$/i.test(name) && !name.includes('/') && looksLikePlaybook(f.content)) {
      left.push({ file: f, size, reason: 'another playbook' })
      continue
    }
    keep.push(f)
  }
  return { keep, left }
}

function looksLikePlaybook(text) {
  try {
    const doc = loadYaml(text ?? '')
    return Array.isArray(doc) && doc.some((p) => p && typeof p === 'object' && ('hosts' in p || 'import_playbook' in p || 'ansible.builtin.import_playbook' in p))
  } catch {
    return false
  }
}

// ── secrets ────────────────────────────────────────────────────────────────

export const PLACEHOLDER = 'REPLACED_BEFORE_SHARING'

// Names that usually hold a secret. Paths and file names (key_file,
// ssh_key_path) and booleans don't count.
const SECRET_NAME = /(pass(word|wd|phrase)?|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|credential|auth[_-]?key|become_pass)/i
const NOT_SECRET_NAME = /(_(path|file|dir|name|user|username|length|policy|enabled|url)$|^.*_?no_log$)/i
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g
const TOKENS = [
  [/\bAKIA[0-9A-Z]{16}\b/g, 'AWS access key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/g, 'GitHub token'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, 'Slack token'],
  [/\bglpat-[A-Za-z0-9_-]{20,}\b/g, 'GitLab token'],
]

const isTemplate = (v) => /\{\{|\{%|lookup\(|^!vault|\$ANSIBLE_VAULT/.test(v)
const mask = (v) => (v.length <= 4 ? '••••' : `${v.slice(0, 2)}${'•'.repeat(Math.min(8, v.length - 2))}`)

/**
 * Likely secrets in the files about to be shared, each with where it is and
 * a masked preview. Values that are templates or already vault-encrypted
 * aren't secrets in the file, so they're not flagged.
 */
export function findSecrets(files) {
  const found = []
  for (const f of files) {
    const text = f.content ?? ''
    const lines = text.split('\n')
    const isIni = /(^|\/)(hosts|inventory)[^/]*$|\.ini$|\.cfg$/i.test(f.name) && !/\.ya?ml$/i.test(f.name)
    lines.forEach((line, i) => {
      // YAML: key: value
      const m = !isIni && line.match(/^(\s*(?:-\s+)?)(["']?)([\w.-]+)\2(\s*:\s+)(.+?)\s*$/)
      if (m) {
        const [, , , key, , raw] = m
        const value = raw.replace(/\s+#.*$/, '').replace(/^["']|["']$/g, '')
        if (SECRET_NAME.test(key) && !NOT_SECRET_NAME.test(key) && value && !isTemplate(raw) && !/^(true|false|yes|no|null|~|\||>-?|\[\]|\{\})$/i.test(value)) {
          found.push({ id: `${f.name}:${i}:${key}`, file: f.name, line: i + 1, key, kind: 'value', preview: mask(value) })
        }
      }
      // INI and inline: key=value
      for (const kv of line.matchAll(/(?:^|\s)([\w.-]*(?:pass(?:word)?|secret|token)[\w.-]*)=("[^"]*"|'[^']*'|\S+)/gi)) {
        const [, key, raw] = kv
        if (NOT_SECRET_NAME.test(key) || isTemplate(raw)) continue
        found.push({ id: `${f.name}:${i}:${key}=`, file: f.name, line: i + 1, key, kind: 'inline', preview: mask(raw.replace(/^["']|["']$/g, '')) })
      }
      for (const [re, label] of TOKENS) {
        for (const t of line.matchAll(re)) found.push({ id: `${f.name}:${i}:${t.index}`, file: f.name, line: i + 1, key: label, kind: 'token', token: t[0], preview: mask(t[0]) })
      }
    })
    for (const k of text.matchAll(PRIVATE_KEY)) {
      found.push({ id: `${f.name}:pk:${k.index}`, file: f.name, line: text.slice(0, k.index).split('\n').length, key: 'private key', kind: 'pem', block: k[0], preview: '-----BEGIN … PRIVATE KEY-----' })
    }
  }
  // One finding per place.
  return [...new Map(found.map((x) => [x.id, x])).values()]
}

/** The files with the chosen findings swapped for a placeholder. */
export function replaceSecrets(files, findings) {
  const byFile = new Map()
  for (const s of findings) byFile.set(s.file, [...(byFile.get(s.file) ?? []), s])
  return files.map((f) => {
    const mine = byFile.get(f.name)
    if (!mine) return f
    let text = f.content ?? ''
    const lines = text.split('\n')
    for (const s of mine) {
      const i = s.line - 1
      if (lines[i] === undefined) continue
      if (s.kind === 'value') lines[i] = lines[i].replace(/^(\s*(?:-\s+)?["']?[\w.-]+["']?\s*:\s+)(.+?)(\s+#.*)?$/, `$1"${PLACEHOLDER}"$3`)
      else if (s.kind === 'inline') lines[i] = lines[i].replace(new RegExp(`(${s.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}=)("[^"]*"|'[^']*'|\\S+)`, 'g'), `$1${PLACEHOLDER}`)
      else if (s.kind === 'token') lines[i] = lines[i].split(s.token).join(PLACEHOLDER)
    }
    // Private keys last: swapping one changes how many lines there are, and the
    // findings above go by line. It keeps its indent, so YAML still parses.
    text = lines.join('\n')
    for (const s of mine.filter((x) => x.kind === 'pem')) {
      const at = text.indexOf(s.block)
      if (at === -1) continue
      const indent = text.slice(text.lastIndexOf('\n', at - 1) + 1, at).match(/^\s*/)[0]
      const swapped = ['-----BEGIN PRIVATE KEY-----', PLACEHOLDER, '-----END PRIVATE KEY-----'].join(`\n${indent}`)
      text = text.slice(0, at) + swapped + text.slice(at + s.block.length)
    }
    return { ...f, content: text }
  })
}

// ── just this task ───────────────────────────────────────────────────────────

/** The selected task as YAML for the One task view, or null for things that aren't tasks. */
export function taskYaml(item) {
  if (!item?.task || typeof item.task !== 'object' || item.kind === 'play' || item.kind === 'role') return null
  try {
    return yaml.dump([item.task], { lineWidth: 120, noRefs: true })
  } catch {
    return null
  }
}

export const kb = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`)
