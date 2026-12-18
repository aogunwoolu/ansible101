/**
 * requirements.yml: the roles and collections a project asks ansible-galaxy to
 * install, compared with what the playbooks use and what's in the project.
 *
 * Read from requirements.yml anywhere (roles/requirements.yml and
 * collections/requirements.yml are common), in either form:
 *   - a list of roles (the older format)
 *   - { roles: [...], collections: [...] }
 * Entries are a name ("geerlingguy.nginx"), "name,version", or an object with
 * name / src / version / scm (roles) or name / version / source / type
 * (collections).
 */
import { loadYaml } from './yamlSchema.js'
import { forEachTask } from './runModel.js'

const REQ_RE = /(^|\/)requirements\.ya?ml$/i
// Part of ansible-core itself: never installed, never listed.
const BUILTIN = new Set(['ansible.builtin', 'ansible.legacy'])

const cache = new WeakMap()

function lineOf(text, needle) {
  const i = text.split('\n').findIndex((l) => l.includes(needle))
  return i >= 0 ? i + 1 : null
}

/** The role name ansible-galaxy installs an entry as. */
function roleName(entry) {
  if (entry.name) return String(entry.name)
  const src = String(entry.src ?? '')
  if (/:\/\/|^git\+|^git@|\.tar\.gz$|\.zip$/.test(src)) return src.replace(/\.git$|\.tar\.gz$|\.zip$/, '').split(/[/:]/).pop().split(',')[0]
  return src.split(',')[0]
}

export function findRequirements(files) {
  if (cache.has(files)) return cache.get(files)
  const out = { files: [], roles: [], collections: [] }
  for (const [path, text] of Object.entries(files)) {
    if (!REQ_RE.test(path) || typeof text !== 'string' || path.includes('ansible_collections/')) continue
    let doc
    try { doc = loadYaml(text) } catch { continue }
    if (!doc || (typeof doc !== 'object')) continue
    out.files.push(path)
    const roles = Array.isArray(doc) ? doc : (Array.isArray(doc.roles) ? doc.roles : [])
    const colls = Array.isArray(doc) ? [] : (Array.isArray(doc.collections) ? doc.collections : [])
    for (const r of roles) {
      const e = typeof r === 'string' ? { src: r, version: r.split(',')[1] } : (r && typeof r === 'object' ? r : null)
      if (!e) continue
      const name = roleName(e)
      if (!name) continue
      out.roles.push({ name, src: e.src ? String(e.src).split(',')[0] : null, version: e.version != null ? String(e.version) : null, scm: e.scm ?? null, file: path, line: lineOf(text, name) })
    }
    for (const c of colls) {
      const e = typeof c === 'string' ? { name: c } : (c && typeof c === 'object' ? c : null)
      if (!e?.name) continue
      const name = String(e.name)
      // A git/URL/file source names the collection by its galaxy.yml; keep the text.
      out.collections.push({ name, version: e.version != null ? String(e.version) : null, source: e.source ?? null, type: e.type ?? null, file: path, line: lineOf(text, name) })
    }
  }
  cache.set(files, out)
  return out
}

/** "ns.coll" for an FQCN-shaped name, or null. */
const collectionOf = (name) => {
  const m = /^([a-z0-9_]+)\.([a-z0-9_]+)\.[a-z0-9_]+$/i.exec(String(name ?? ''))
  return m ? `${m[1]}.${m[2]}` : null
}

/**
 * Everything a run uses from outside ansible-core, and where.
 * Returns { roles: Map<name, {key, file, line, found}>, collections: Map<ns.coll, {what, key, file, line}> }.
 */
export function usedDependencies(model, files) {
  const roles = new Map()
  const collections = new Map()
  const useColl = (coll, what, at) => {
    if (!coll || BUILTIN.has(coll) || collections.has(coll)) return
    collections.set(coll, { what, key: at?.key ?? null, file: at?.sourceFile ?? at?.file ?? null, line: at?.line ?? null })
  }
  if (model) {
    for (const p of model.plays) {
      if (p.kind !== 'play') continue
      for (const c of [].concat(p.play?.collections ?? [])) if (typeof c === 'string' && !BUILTIN.has(c)) useColl(c, 'collections: keyword', p)
      forEachTask(p.children ?? [], (it, isGroup) => {
        if (isGroup && it.groupKind === 'role' && it.roleName) {
          if (!roles.has(it.roleName)) roles.set(it.roleName, { key: it.key, file: it.sourceFile, line: it.line, found: true })
          useColl(collectionOf(it.roleName), `role ${it.roleName}`, it)
        }
        if (it.kind === 'missing' && it.missingKind === 'role' && it.roleName && !it.dynamic) {
          if (!roles.has(it.roleName)) roles.set(it.roleName, { key: it.key, file: it.sourceFile, line: it.line, found: false })
          useColl(collectionOf(it.roleName), `role ${it.roleName}`, it)
        }
        if (it.module) useColl(collectionOf(it.module), `module ${it.module}`, it)
      })
    }
  }
  // Filters, tests and lookups by full name, anywhere in the YAML.
  for (const [path, text] of Object.entries(files)) {
    if (typeof text !== 'string' || !/\.ya?ml$|\.j2$/i.test(path) || path.includes('ansible_collections/')) continue
    for (const m of text.matchAll(/(?:\|\s*|\bis\s+(?:not\s+)?|\b(?:lookup|query|q)\(\s*['"])([a-z0-9_]+\.[a-z0-9_]+)\.[a-z0-9_]+/gi)) {
      useColl(m[1], m[0].trim().startsWith('|') ? 'filter' : /lookup|query|q\(/.test(m[0]) ? 'lookup' : 'test', { file: path, line: text.slice(0, m.index).split('\n').length })
    }
  }
  return { roles, collections }
}

/** Collections vendored into the project (collections/ansible_collections/ns/coll/...). */
export function vendoredCollections(files) {
  const out = new Set()
  for (const p of Object.keys(files)) {
    const m = p.match(/ansible_collections\/([^/]+)\/([^/]+)\//)
    if (m) out.add(`${m[1]}.${m[2]}`)
  }
  return out
}

/** The requirements entry for a role name (galaxy "ns.role", or the short name). */
export function requirementForRole(reqs, name) {
  const short = String(name).split('.').pop()
  return reqs.roles.find((r) => r.name === name) ?? reqs.roles.find((r) => r.name.split('.').pop() === short && !name.includes('.')) ?? null
}
