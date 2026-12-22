/**
 * Warnings while reading a project: things Ansible will stop on, and things
 * that run but are probably not what was meant. Each comes with the file and
 * line, the text to underline in the editor, and the run-order item it
 * belongs to.
 *
 * Severity:
 *   error    Ansible stops here when it runs this, with these files.
 *   warning  It runs, but this is probably a mistake.
 *
 * The errors (and the nested-loop warning, which Ansible prints itself) have
 * cases in warningCases.js that scripts/verify-warnings.mjs runs in real
 * ansible-core to confirm Ansible really does fail or warn.
 */
import { forEachTask } from './runModel.js'
import { resolveHostVars } from './precedence.js'
import { matchHostPattern } from './ansibleLimit.js'
import { evaluateWhen } from './jinja2Engine.js'
import { explainYaml } from './explainErrors.js'
import { isVaultFile } from './yamlSchema.js'
import { vaultConventionNames } from './precedence.js'
import { findRequirements, usedDependencies, vendoredCollections, requirementForRole } from './requirements.js'

export const WARNING_RULES = {
  'notify-missing': { severity: 'error', title: 'notify names no handler' },
  'undefined-var': { severity: 'error', title: 'Variable isn’t set for every host' },
  'never-set': { severity: 'warning', title: 'Variable isn’t set anywhere in the project' },
  'register-order': { severity: 'error', title: 'Used before it’s registered' },
  'handler-unused': { severity: 'warning', title: 'Handler nothing notifies' },
  'yaml-error': { severity: 'error', title: 'The YAML doesn’t parse' },
  'never-wins': { severity: 'warning', title: 'Set here, but never used: something else always wins' },
  'unused-var': { severity: 'warning', title: 'Variable set but never used' },
  'nested-item': { severity: 'warning', title: 'Inner loop hides the outer loop’s item' },
  'duplicate-name': { severity: 'warning', title: 'Two tasks with the same name' },
  'never-runs': { severity: 'warning', title: 'Never runs with these values' },
  'role-not-required': { severity: 'warning', title: 'Role isn’t in requirements.yml' },
  'collection-not-required': { severity: 'warning', title: 'Collection isn’t in requirements.yml' },
}

const CONDITION_KEYS = ['when', 'until', 'failed_when', 'changed_when']
const MAX_HOSTS = 25

// Names Ansible or Jinja provide, which are never "undefined" in a playbook.
const PROVIDED = new Set(`hostvars groups group_names inventory_hostname inventory_hostname_short inventory_dir inventory_file
  playbook_dir role_path role_name role_names ansible_play_hosts ansible_play_batch ansible_play_hosts_all ansible_version
  ansible_check_mode ansible_diff_mode ansible_verbosity ansible_run_tags ansible_skip_tags ansible_loop ansible_loop_var
  ansible_index_var omit environment play_hosts ansible_parent_role_names ansible_role_name ansible_collection_name
  ansible_config_file ansible_forks ansible_limit ansible_inventory_sources ansible_search_path ansible_facts ansible_local
  lookup query q now undef vars loop super self varargs kwargs caller range dict lipsum cycler joiner namespace
  true false none True False None and or not in is if else elif endif for endfor set endset recursive with without context
  item`.split(/\s+/))

/** Root variable names an expression uses, minus filters, tests, calls and attributes. */
function rootNames(expr) {
  const locals = new Set()
  for (const m of expr.matchAll(/\bfor\s+(\w+)(?:\s*,\s*(\w+))?\s+in\b/g)) { locals.add(m[1]); if (m[2]) locals.add(m[2]) }
  for (const m of expr.matchAll(/\bset\s+(\w+)\s*=/g)) locals.add(m[1])
  const clean = expr
    .replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/\|\s*[A-Za-z_][\w.]*/g, '|')
    .replace(/\bis\s+(?:not\s+)?[A-Za-z_][\w.]*/g, ' ')
  const out = new Set()
  for (const m of clean.matchAll(/(?<![\w.$])([A-Za-z_]\w*)(?!\s*\()(?!\s*=[^=])/g)) {
    const n = m[1]
    if (!locals.has(n) && !PROVIDED.has(n) && !n.startsWith('ansible_') && !/^\d/.test(n)) out.add(n)
  }
  return out
}

/** The Jinja inside a value: every {{ }} / {% %} body, or the whole thing for a condition. */
function expressionsIn(value, bare) {
  if (typeof value !== 'string') return []
  if (bare) return [value.replace(/^\s*\{\{-?|-?\}\}\s*$/g, '')]
  return [...value.matchAll(/\{\{-?([\s\S]*?)-?\}\}|\{%-?([\s\S]*?)-?%\}/g)].map((m) => m[1] ?? m[2])
}

/** A name guarded by "is defined", "| default", and so on, can be missing safely. */
const guarded = (expr, name) => new RegExp(`\\b${name}\\b[\\w.\\[\\]'"]*\\s*(\\|\\s*(default|d|mandatory)\\b|is\\s+(not\\s+)?(defined|undefined|none))`).test(expr)
  || new RegExp(`\\b${name}\\b\\s+in\\s+(vars|hostvars)`).test(expr)

/** Every value in a task's arguments that Ansible templates, with whether it's a bare condition. */
function taskExpressions(task) {
  const out = []
  const visit = (v, key, bare) => {
    if (typeof v === 'string') out.push(...expressionsIn(v, bare).map((e) => ({ key, expr: e, bare })))
    else if (Array.isArray(v)) v.forEach((x) => visit(x, key, bare))
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) visit(x, k, false)
  }
  for (const [k, v] of Object.entries(task)) {
    if (['name', 'block', 'rescue', 'always', 'notify', 'register', 'tags', 'listen', 'loop_control', 'vars'].includes(k)) continue
    visit(v, k, CONDITION_KEYS.includes(k))
  }
  return out
}

const loopVarOf = (task) => task?.loop_control?.loop_var ?? 'item'
const hasLoop = (task) => task && (task.loop !== undefined || Object.keys(task).some((k) => k.startsWith('with_')))

/**
 * opts: { model, projectModel, activePlaybook, inventoryData, invPath, facts,
 * mocks, extraVarsLayers, ignoredMissing, yamlErrors: [{ file, line, message }] }. Returns { findings, missing, paused,
 * hostsChecked, hostsTotal }: missing lists files the project uses but doesn't
 * have (minus ignored ones), paused the checks skipped because of what's missing.
 */
/**
 * group_vars/NAME(.yml) or host_vars/NAME(.yml), or a file in a NAME/ folder
 * there: the first targeted host it applies to, or null.
 */
export function inventoryVarsHost(file, groups = {}, targeted = []) {
  const m = String(file ?? '').match(/(?:^|\/)(group|host)_vars\/([^/]+?)(?:\.(?:ya?ml|json))?(?:\/|$)/)
  if (!m || !targeted.length) return null
  const [, kind, name] = m
  if (kind === 'host') return targeted.includes(name) ? name : null
  if (name === 'all') return targeted[0]
  let members = []
  try { members = [...matchHostPattern(name, groups)] } catch { members = groups[name] ?? [] }
  if (!Object.hasOwn(groups, name)) return null
  return targeted.find((h) => members.includes(h)) ?? null
}

export function yamlErrorFinding({ file, line, message, text = '' }, item = null, main = false, forHost = null) {
  // "Will fail" only where the run is sure to read the file. Inventory variables
  // (group_vars, host_vars) are read for every targeted host they apply to.
  const sure = main || Boolean(forHost) || Boolean(item && !item.skipped && !item.cond?.unknown)
  const lead = forHost ? `Ansible stops when it loads the variables for ${forHost}, as this file applies to it`
    : sure ? 'Ansible stops when it reads this file' : 'Ansible stops if it reads this file, and nothing in it is used here'
  return {
    rule: 'yaml-error', severity: sure ? 'error' : 'warning', title: WARNING_RULES['yaml-error'].title, file, line, needle: null, key: item?.key ?? null,
    message: `${lead}. The parser says: ${message}.`,
    fix: explainYaml(message, String(text).split('\n')[line - 1]).hint ?? 'The mistake is on that line or the one above.',
  }
}

export function computeWarnings(opts) {
  const { model, projectModel, activePlaybook, inventoryData, invPath, facts = {}, mocks = {}, extraVarsLayers = [], ignoredMissing = [], yamlErrors = [] } = opts
  if (!model) return { findings: [], missing: [], paused: [], hostsChecked: 0, hostsTotal: 0 }
  const files = projectModel?.files ?? {}
  const findings = []
  const add = (rule, at, needle, message, fix, extra = {}) => {
    let file = at.sourceFile ?? at.file
    let line = at.line
    if (file && files[file] === undefined) { const l = locate(files, file, needle); file = l.file; line = l.line ?? line }
    findings.push({ rule, severity: WARNING_RULES[rule].severity, title: WARNING_RULES[rule].title, file, line: lineNear(files, file, line, needle), needle, key: at.key ?? null, message, fix, ...extra })
  }

  const brokenItem = new Map()
  for (const { item } of model.index.values()) if (item.broken && !brokenItem.has(item.broken.path)) brokenItem.set(item.broken.path, item)

  // Hosts each play runs on, and what every variable is on each of them.
  const groups = inventoryData?.groups ?? {}
  const allHosts = [...new Set(Object.values(groups).flat())].sort()
  const playHosts = new Map()
  for (const p of model.plays) {
    if (p.kind !== 'play') continue
    const pat = p.hosts == null ? 'all' : (Array.isArray(p.hosts) ? p.hosts.join(':') : String(p.hosts)).replace(/,/g, ':')
    // matchHostPattern gives a Set. A pattern that matches nothing runs on no
    // hosts (Ansible skips the play), except localhost, which Ansible provides
    // itself when the inventory doesn't list it; its variables aren't checked.
    let hosts = []
    try { hosts = [...matchHostPattern(pat, groups)] } catch { hosts = /\{\{/.test(pat) ? [] : allHosts }
    playHosts.set(p.key, hosts)
  }
  const targeted = [...new Set([...playHosts.values()].flat())]
  for (const e of yamlErrors) findings.push(yamlErrorFinding(e, brokenItem.get(e.file), false, inventoryVarsHost(e.file, groups, targeted)))
  const checkedHosts = targeted.slice(0, MAX_HOSTS)
  const res = new Map(checkedHosts.map((h) => [h, resolveHostVars(h, { projectModel, inventoryData, inventoryPath: invPath || '(inventory)', activePlaybook, facts, runtimeMocks: mocks, extraVarsLayers })]))
  const definedOn = (name, host) => Boolean(res.get(host)?.vars[name]) || name in facts
  const definedAnywhere = (name) => [...res.values()].some((r) => r.vars[name]) || name in facts
  const dynamicIncludeVars = Object.values(files).some((t) => /include_vars\s*:[^\n]*\{\{/.test(t ?? ''))
  // The variables those file names are built from (env in "{{ env }}.yml"), so the paused note can name them.
  const dynamicIncludeNames = [...new Set(Object.values(files).flatMap((t) => [...(t ?? '').matchAll(/include_vars\s*:[^\n]*/g)]
    .flatMap((m) => [...m[0].matchAll(/\{\{-?\s*([A-Za-z_]\w*)/g)].map((x) => x[1]))))]

  // ── what can't be seen ──
  // A pasted playbook often comes without its roles, included files,
  // inventory or group_vars. Anything those could explain (a variable they
  // set, a handler a role defines) isn't reported, and the result says which
  // checks were paused and why, so quiet doesn't read as "all clear".
  const paths = Object.keys(files)
  const missing = []
  const playOpaque = new Map()
  let incomplete = false
  for (const p of model.plays) {
    if (p.kind === 'missing') { incomplete = true; continue }
    let opaque = false
    forEachTask(p.children ?? [], (it) => {
      if (it.kind !== 'missing' && !it.dynamic) return
      opaque = true
      if (!it.dynamic && !it.cycle && !it.depthLimited && it.suggestedPath && !ignoredMissing.includes(it.suggestedPath) && !missing.some((m) => m.path === it.suggestedPath)) {
        const requirement = it.missingKind === 'role' && it.roleName ? requirementForRole(findRequirements(files), it.roleName) : null
        missing.push({ label: it.label, path: it.suggestedPath, kind: it.missingKind ?? null, key: it.key, file: it.sourceFile ?? null, line: it.line ?? null, requirement })
      }
    })
    playOpaque.set(p.key, opaque)
    if (opaque) incomplete = true
  }
  // vars_files and include_vars files that aren't here (a gitignored
  // secrets.yml, say): whatever they set is unknown.
  const playbookDir = activePlaybook?.path?.includes('/') ? activePlaybook.path.slice(0, activePlaybook.path.lastIndexOf('/')) : ''
  const found = (ref, ...dirs) => [ref, ...dirs.filter(Boolean).map((d) => `${d}/${ref}`)].some((p) => files[p] !== undefined) || paths.some((p) => p.endsWith(`/${ref}`))
  let varsUnseen = false
  // Whether one of those files is in the "not loaded" list (so the note can point at it), or the
  // only unseen ones have names built from other variables.
  let varsListed = false
  let varsTemplated = false
  const noteMissingVars = (ref, at, kind) => {
    varsUnseen = true
    if (ignoredMissing.includes(ref)) return
    varsListed = true
    if (!missing.some((m) => m.path === ref)) missing.push({ label: ref, path: ref, kind, key: at?.key ?? null, file: at?.sourceFile ?? activePlaybook?.path ?? null, line: at?.line ?? null })
  }
  for (const play of activePlaybook?.plays ?? []) {
    for (const entry of [].concat(play?.vars_files ?? [])) {
      // A list inside vars_files is "first found": fine if any one exists.
      const options = [].concat(entry).filter((r) => typeof r === 'string')
      if (!options.length || options.some((r) => /\{\{/.test(r))) { if (options.length) { varsUnseen = true; varsTemplated = true }; continue }
      if (!options.some((r) => found(r, playbookDir, playbookDir && `${playbookDir}/vars`))) noteMissingVars(options[0], null, 'vars_files')
    }
  }
  forEachTask(model.plays.flatMap((p) => p.children ?? []), (it) => {
    const t = it.task
    if (!t || typeof t !== 'object') return
    const v = t.include_vars ?? t['ansible.builtin.include_vars'] ?? t['ansible.legacy.include_vars']
    if (v === undefined) return
    const ref = typeof v === 'string' ? v : (v?.file ?? v?.dir ?? null)
    if (typeof ref !== 'string' || /\{\{/.test(ref) || (typeof v === 'object' && v?.dir)) { varsUnseen = true; if (typeof ref === 'string' && /\{\{/.test(ref)) varsTemplated = true; return }
    const roleBase = it.sourceFile?.match(/^(.*?roles\/[^/]+)\//)?.[1]
    const fileDir = it.sourceFile?.includes('/') ? it.sourceFile.slice(0, it.sourceFile.lastIndexOf('/')) : ''
    if (!found(ref, playbookDir, fileDir, roleBase && `${roleBase}/vars`, playbookDir && `${playbookDir}/vars`)) noteMissingVars(ref, it, 'include_vars')
  })
  // Files encrypted with ansible-vault (group_vars/all/vault.yml, ...) set
  // variables that can't be read.
  const vaultFiles = paths.filter((p) => isVaultFile(files[p]))
  const groupsOf = (h) => ['all', ...Object.entries(groups).filter(([, hs]) => hs.includes(h)).map(([g]) => g)]
  const vaultFor = (h) => vaultFiles.some((p) => groupsOf(h).some((g) => new RegExp(`(^|/)group_vars/${g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(/|\\.ya?ml$|$)`).test(p)) || new RegExp(`(^|/)host_vars/${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(/|\\.ya?ml$|$)`).test(p))
  // With the vault_ convention in use, only vault_* names are taken to be in
  // encrypted files (precedence.js sets them where a file applies); without it,
  // any name might be. Encrypted files outside group_vars, host_vars and play
  // vars_files (role vars, include_vars) can't be placed on hosts at all.
  const vaultConvention = vaultFiles.length > 0 && vaultConventionNames(files).size > 0
  const playVarsFiles = new Set((activePlaybook?.plays ?? []).flatMap((p) => [].concat(p?.vars_files ?? []).flat()).filter((r) => typeof r === 'string'))
  const vaultElsewhere = vaultFiles.some((p) => !/(^|\/)(group_vars|host_vars)\//.test(p) && ![...playVarsFiles].some((r) => p === r || p.endsWith(`/${r}`)))
  const vaultUnplaced = (name) => vaultElsewhere && name.startsWith('vault_')
  const hasInventory = Boolean(invPath && files[invPath])
  // A dynamic inventory (aws_ec2.yml and other plugin configs, or a script)
  // only says where to look: the hosts, their groups and the variables the
  // cloud provides (tags, private_ip_address, ...) aren't known until it runs.
  const isDynamicInv = (p) => Boolean(p) && (/^plugin\s*:\s*\S/m.test(files[p] ?? '') || /\.(py|sh|ps1)$/i.test(p) || /^#!/.test(files[p] ?? ''))
  // Stand-in hosts (worked out from the plugin's keyed_groups, groups and compose) make the hosts known.
  const dynamicInventory = inventoryData?.standIn ? false : invPath ? isDynamicInv(invPath) : paths.some(isDynamicInv)
  const varsVisible = hasInventory && (paths.some((p) => /(^|\/)(group_vars|host_vars)\/|(^|\/)roles\/[^/]+\/(defaults|vars)\//.test(p)) || /^\s*[\w.-]+\s+\S*\w+=|^\s*vars\s*:|:vars\]/m.test(files[invPath] ?? ''))
  const varsWhy = varsListed ? 'missing-vars' : varsTemplated ? 'dynamic' : 'unseen-vars'
  const gates = {
    'undefined-var': dynamicInventory ? 'dynamic-inventory' : !hasInventory ? 'no-inventory' : incomplete ? 'missing' : varsUnseen ? varsWhy : null,
    'never-set': dynamicInventory ? 'dynamic-inventory' : !hasInventory ? 'no-inventory' : incomplete ? 'missing' : varsUnseen ? varsWhy : vaultFiles.length && !vaultConvention ? 'vault' : !varsVisible ? 'no-vars' : dynamicIncludeVars ? 'dynamic' : null,
    'never-runs': dynamicInventory ? 'dynamic-inventory' : incomplete ? 'missing' : varsUnseen ? varsWhy : null,
    'notify-missing': [...playOpaque.values()].some(Boolean) ? 'missing' : null,
    'handler-unused': [...playOpaque.values()].some(Boolean) ? 'missing' : null,
  }

  // ── walk the run in order ──
  const registeredSoFar = new Set()
  const registeredLater = new Map()
  const namesByPlay = new Map()
  forEachTask(model.plays.flatMap((p) => p.children ?? []), (it) => { if (typeof it.task?.register === 'string' && !registeredLater.has(it.task.register)) registeredLater.set(it.task.register, it) })

  const seen = new Set()
  for (const play of model.plays) {
    if (play.kind !== 'play') continue
    const hosts = (playHosts.get(play.key) ?? []).filter((h) => res.has(h))
    forEachTask(play.children ?? [], (it) => {
      if (seen.has(it.key)) return
      seen.add(it.key)
      const entry = model.index.get(it.key)
      const chain = [...(entry?.parents ?? []), it]

      // Missing files are listed (see `missing`), not underlined: the file list
      // already marks them, and most of the time they just weren't added.
      if (it.kind === 'missing') return
      const task = it.task
      if (!task || typeof task !== 'object' || it.kind === 'play') return

      // notify → no handler (unless a role or file it could come from is missing)
      for (const n of it.notifyMissing ?? []) {
        if (/\{\{/.test(n) || playOpaque.get(play.key)) continue
        const near = handlerNames(play).find((h) => h.toLowerCase() === n.toLowerCase())
        add('notify-missing', it, n, `No handler is called or listens for "${n}" in this play${near ? ` (there’s one called "${near}": names are case-sensitive)` : ''}. Ansible stops with "The requested handler '${n}' was not found".`, near ? `Write notify: ${near}` : 'Match the handler’s name exactly, including case, or add listen: to the handler.')
      }

      // Names this task (and its blocks and includes) provides itself.
      const local = new Set()
      for (const c of chain) {
        const t = c.task ?? c.play
        if (t?.vars && typeof t.vars === 'object') for (const k of Object.keys(t.vars)) local.add(k)
        if (hasLoop(c.task)) { local.add(loopVarOf(c.task)); if (c.task.loop_control?.index_var) local.add(c.task.loop_control.index_var) }
        const params = c.task?.include_role?.vars ?? c.task?.import_role?.vars
        if (params) for (const k of Object.keys(params)) local.add(k)
      }

      // Variables: undefined on some hosts, set nowhere, or used before being registered.
      if (it.kind === 'task' || it.kind === 'handler') {
        const reported = new Set()
        for (const { expr } of taskExpressions(task)) {
          for (const name of rootNames(expr)) {
            if (local.has(name) || reported.has(name) || guarded(expr, name)) continue
            const later = registeredLater.get(name)
            if (later && !registeredSoFar.has(name) && it.kind !== 'handler' && later.key !== it.key && ![...res.values()].some((r) => r.vars[name]?.stack.some((s) => s.level !== 19))) {
              reported.add(name)
              add('register-order', it, name, `${name} is registered by "${later.label}" (${later.sourceFile}:${later.line ?? '?'}), which runs after this task, so it’s undefined here.`, `Move this after "${later.label}", or guard it: ${name} is defined`)
              continue
            }
            if (later) continue
            const missingOn = hosts.filter((h) => !definedOn(name, h))
            if (!missingOn.length) continue
            reported.add(name)
            if (missingOn.length < hosts.length) {
              // An encrypted vars file for those hosts may well set it.
              if (gates['undefined-var'] || vaultUnplaced(name) || (!vaultConvention && missingOn.some(vaultFor))) continue
              const setFor = hosts.find((h) => definedOn(name, h))
              const src = res.get(setFor)?.vars[name]?.winner?.source
              if (vaultConvention && name.startsWith('vault_')) {
                const vf = res.get(setFor)?.vars[name]?.winner?.source?.path
                add('undefined-var', it, name, `${name} is a vault_ name, so it's expected in an encrypted file${vf ? ` (${vf} has it for ${setFor})` : ''}, but no encrypted file applies to ${list(missingOn)}. Ansible stops with "'${name}' is undefined" on ${missingOn.length === 1 ? 'that host' : 'those hosts'}, unless it's passed another way.`, `Add an encrypted file for those hosts (group_vars/<group>/vault.yml), or move the secret to group_vars/all/vault.yml.`, { hosts: missingOn })
                continue
              }
              add('undefined-var', it, name, `${name} isn’t set for ${list(missingOn)}${src?.path ? `; it comes from ${src.path} for ${setFor}` : ''}. Ansible stops with "'${name}' is undefined" on ${missingOn.length === 1 ? 'that host' : 'those hosts'}.`, `Set it for every host this play runs on (group_vars/all.yml, or role defaults), or use ${name} | default(...)`, { hosts: missingOn })
            } else if (!gates['never-set'] && !vaultUnplaced(name) && !definedAnywhere(name)) {
              add('never-set', it, name, `${name} isn’t set anywhere in the project, so this only works if it’s passed with -e (or an AWX survey) or comes from a dynamic inventory.`, `Give it a default in the role or group_vars/all.yml, or use ${name} | default(...). If it’s passed in, give it a test value in Inputs to check with it.`)
            }
          }
        }
      }
      if (typeof task.register === 'string') registeredSoFar.add(task.register)

      // Nested loops sharing "item"
      if (hasLoop(task) && !task.loop_control?.loop_var) {
        const outer = chain.slice(0, -1).reverse().find((c) => hasLoop(c.task) && loopVarOf(c.task) === 'item')
        if (outer) {
          add('nested-item', it, 'loop', `This loop’s item hides the item of the loop around it ("${outer.label}", ${outer.sourceFile}:${outer.line ?? '?'}). Ansible warns that 'item' is already in use, and inside here item no longer means the outer one.`, 'On the outer task: loop_control: { loop_var: outer_item }, then use outer_item where you mean the outer loop.')
        }
      }

      // Duplicate names in one play (handlers are matched by name on purpose, so skip them)
      if (it.kind === 'task' && typeof task.name === 'string' && !/\{\{/.test(task.name)) {
        const byName = namesByPlay.get(play.key) ?? new Map()
        namesByPlay.set(play.key, byName)
        const first = byName.get(task.name)
        if (first) add('duplicate-name', it, task.name, `Another task in this play is also called "${task.name}" (${first.sourceFile}:${first.line ?? '?'}). Logs and --start-at-task can’t tell them apart.`, 'Give each task its own name.')
        else byName.set(task.name, it)
      }

      // Never runs with these values
      if (it.kind === 'task' && task.when !== undefined && hosts.length && !gates['never-runs']) {
        const conds = (Array.isArray(task.when) ? task.when : [task.when]).map(String)
        const names = new Set(conds.flatMap((c) => [...rootNames(c)]))
        const pure = names.size > 0 && [...names].every((n) => !local.has(n) && hosts.every((h) => {
          const v = res.get(h)?.vars[n]?.winner
          return v && v.level !== 19 && v.level !== 11 && !(typeof v.value === 'string' && /\{\{|\{%/.test(v.value))
        }))
        if (pure && hosts.every((h) => {
          const ctx = Object.fromEntries(Object.entries(res.get(h).vars).map(([k, v]) => [k, v.winner.value]))
          return conds.some((c) => { const r = evaluateWhen(c, ctx); return !r.error && r.value === false })
        })) {
          add('never-runs', it, conds[0].slice(0, 30), `With the values set in this project, ${conds.join(' and ')} is false for every host this play runs on (${list(hosts)}), so this task is always skipped.`, 'Check the values it depends on, or remove the task.')
        }
      }
    })

    // Handlers nothing notifies
    const dynamicNotify = []
    forEachTask(play.children ?? [], (it) => { for (const n of it.notify ?? []) if (/\{\{/.test(n)) dynamicNotify.push(n) })
    const misspelt = new Set()
    forEachTask(play.children ?? [], (it) => { for (const n of it.notifyMissing ?? []) misspelt.add(String(n).toLowerCase()) })
    if (!dynamicNotify.length && !playOpaque.get(play.key)) {
      forEachTask(play.children ?? [], (it) => {
        const names = [it.task?.name, it.label, ...(it.listen ?? [])].filter(Boolean).map((s) => String(s).toLowerCase())
        if (it.kind === 'handler' && !(it.notifiedBy?.length) && !names.some((s) => misspelt.has(s))) {
          add('handler-unused', it, it.task?.name ?? it.label, `No task in this play notifies "${it.label}"${it.listen?.length ? ` or the topic${it.listen.length === 1 ? '' : 's'} it listens for` : ''}, so it never runs.`, 'Notify it from the task that changes what it reacts to, or remove it.')
        }
      })
    }
  }

  // ── requirements.yml: what a fresh checkout won't have ──
  const reqs = findRequirements(files)
  if (reqs.files.length) {
    const used = usedDependencies(model, files)
    for (const [name, u] of used.roles) {
      if (u.found || name.split('.').length > 2 || requirementForRole(reqs, name)) continue
      add('role-not-required', { sourceFile: u.file, line: u.line, key: u.key }, name, `The role ${name} isn’t in the project or in ${reqs.files.join(' or ')}, so a fresh checkout won’t have it. Ansible stops with "the role '${name}' was not found" unless it’s installed some other way.`, `Add it to ${reqs.files[0]} (under roles:, - name: ${name}), or add the role’s folder to roles/.`)
    }
    const collReq = reqs.collections.length ? reqs.collections[0].file : null
    if (collReq) {
      const vend = vendoredCollections(files)
      for (const [coll, u] of used.collections) {
        if (vend.has(coll) || reqs.collections.some((c) => c.name === coll)) continue
        add('collection-not-required', { sourceFile: u.file, line: u.line, key: u.key }, coll, `${coll} (used by ${u.what}) isn’t listed in ${collReq}, so ansible-galaxy won’t install it. With ansible-core alone, Ansible can’t find it; the full ansible package bundles many collections, so this depends on which one you install.`, `Add it under collections: in ${collReq} (- name: ${coll}).`)
      }
    }
  }
  // ── variables across hosts ──
  const LOSER_LEVELS = new Set([3, 4, 5, 6, 7, 8, 9, 10, 12, 14])
  const BEATEN_BY = new Set([15, 16, 17, 18])
  const defs = new Map()
  for (const r of res.values()) {
    for (const [name, v] of Object.entries(r.vars)) {
      for (const s of v.stack) {
        // vault_* entries exist because something refers to them: used, and never 'losing' by choice.
        if (!s.source?.path || s.source.path.startsWith('(') || s.source.encrypted) continue
        const id = `${name}|${s.source.path}|${s.level}`
        const d = defs.get(id) ?? { name, source: s.source, level: s.level, wins: false, winners: new Set() }
        if (v.winner === s) d.wins = true
        else d.winners.add(`${v.winner.level}|${v.winner.source?.path ?? ''}|${v.winner.source?.label ?? ''}`)
        defs.set(id, d)
      }
    }
  }
  const allText = Object.entries(files).filter(([p]) => !/\.(zip|png|jpe?g)$/i.test(p)).map(([, t]) => t ?? '').join('\n')
  // "Never used" is only safe to say when every place a variable could be read
  // is in the project: no missing or dynamic includes, no role without its
  // tasks, and every template or copied file present.
  // Each cause is kept apart so the paused note gives the real one.
  let unseenTask = incomplete
  let templatedVars = dynamicIncludeVars
  let templatedOther = false
  const missingSrc = []
  forEachTask(model.plays.flatMap((p) => p.children ?? []), (it) => {
    if (it.kind === 'missing' || it.dynamic) unseenTask = true
    const t = it.task
    if (!t || typeof t !== 'object') return
    for (const [k, v] of Object.entries(t)) {
      if (!/(^|\.)(template|copy|include_role|import_role|include_tasks|import_tasks|include_vars)$/.test(k)) continue
      const ref = typeof v === 'string' ? v : (v?.src ?? v?.name ?? v?.file)
      if (typeof ref !== 'string') continue
      if (/\{\{/.test(ref)) { if (/(^|\.)include_vars$/.test(k)) templatedVars = true; else templatedOther = true; continue }
      if (/(^|\.)(template|copy)$/.test(k) && !paths.some((p) => p === ref || p.endsWith(`/${ref}`)) && !missingSrc.includes(ref)) missingSrc.push(ref)
    }
  })
  const roleDirs = new Set(paths.map((p) => p.match(/^(.*?roles\/[^/]+)\/(defaults|vars|meta|handlers|templates|files)\//)?.[1]).filter(Boolean))
  // A role in a collection is named namespace.collection.role, as a playbook names it.
  const roleName = (r) => { const c = r.match(/ansible_collections\/([^/]+)\/([^/]+)\/roles\/([^/]+)$/); return c ? `${c[1]}.${c[2]}.${c[3]}` : r.slice(r.lastIndexOf('/') + 1) }
  const noTaskRoles = [...roleDirs].filter((r) => !paths.some((p) => p.startsWith(`${r}/tasks/`))).map(roleName)
  const opaqueWhy = unseenTask ? 'missing' : templatedVars ? 'dynamic' : noTaskRoles.length ? 'no-tasks' : templatedOther ? 'templated' : missingSrc.length ? 'missing-src' : null
  const opaque = Boolean(opaqueWhy)
  const generatedInventory = Boolean(inventoryData?.standIn) || /\.json$/i.test(invPath ?? '')
  const unusedSeen = new Set()
  for (const d of defs.values()) {
    if (!d.wins && LOSER_LEVELS.has(d.level) && [...d.winners].every((w) => BEATEN_BY.has(Number(w.split('|')[0])))) {
      const winners = [...d.winners].map((w) => w.split('|').slice(1))
      const wPath = [...new Set(winners.map(([p]) => p).filter((p) => p && !p.startsWith('(')))].join(' or ')
      const wLabel = [...new Set(winners.map(([, l]) => l).filter(Boolean))].join(' or ')
      add('never-wins', { sourceFile: d.source.path, line: d.source.line }, d.name, `${d.name} is also set in ${wPath ? `${wPath}${wLabel ? ` (${wLabel})` : ''}` : wLabel}, which ranks higher in Ansible’s precedence and wins on every host. Changing it here does nothing.`, `Change it in ${wPath || 'the place that wins'}, or move that one to role defaults if it should be overridable.`)
    }
    // Set but never used anywhere: the name appears nowhere except where it's set.
    // Host and group variables from stand-in hosts or a generated inventory (ansible-inventory --list JSON)
    // are details the cloud gives, not settings someone chose: not reported as unused.
    if (generatedInventory && (d.level === 3 || d.level === 8) && d.source.path === invPath) continue
    if (opaque || d.name.startsWith('ansible_') || d.name.startsWith('_') || unusedSeen.has(d.name) || ![2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15].includes(d.level)) continue
    unusedSeen.add(d.name)
    const uses = (allText.match(new RegExp(`\\b${d.name}\\b`, 'g')) ?? []).length
    const sets = [...defs.values()].filter((x) => x.name === d.name).length
    if (uses <= sets) add('unused-var', { sourceFile: d.source.path, line: d.source.line }, d.name, `Nothing in the project uses ${d.name}: no task, template or other variable mentions it.`, 'Remove it, or check for a typo where it should be used.')
  }

  const order = { error: 0, warning: 1 }
  findings.sort((a, b) => order[a.severity] - order[b.severity] || String(a.file).localeCompare(String(b.file)) || (a.line ?? 0) - (b.line ?? 0))
  const namesFor = (why) => (why === 'dynamic' && dynamicIncludeNames.length ? { vars: dynamicIncludeNames } : {})
  const paused = Object.entries(gates).filter(([, why]) => why).map(([rule, why]) => ({ rule, title: WARNING_RULES[rule].title, why, ...namesFor(why) }))
  if (opaque) paused.push({ rule: 'unused-var', title: WARNING_RULES['unused-var'].title, why: opaqueWhy, ...namesFor(opaqueWhy), ...(opaqueWhy === 'no-tasks' ? { roles: noTaskRoles } : opaqueWhy === 'missing-src' ? { files: missingSrc } : {}) })
  return { findings, missing, paused, dynamicInventory: dynamicInventory ? (isDynamicInv(invPath) ? invPath : paths.find(isDynamicInv)) : null, hostsChecked: checkedHosts.length, hostsTotal: targeted.length }
}

function handlerNames(play) {
  const out = []
  forEachTask(play.children ?? [], (it) => { if (it.kind === 'handler') out.push(...[it.task?.name ?? it.label, ...(it.listen ?? [])].filter(Boolean).map(String)) })
  return out
}

function list(hosts) {
  return hosts.length <= 3 ? hosts.join(', ') : `${hosts.slice(0, 3).join(', ')} and ${hosts.length - 3} more`
}

/**
 * A source path as the precedence engine names it ("group_vars/web") to the
 * file that really holds `name` (group_vars/web.yml, or a file in group_vars/web/).
 */
function locate(files, path, name) {
  if (!path || files[path] !== undefined) return { file: path, line: null }
  const keyRe = new RegExp(`^\\s*["']?${name}["']?\\s*:`, 'm')
  const dir = path.replace(/\.ya?ml$/i, '')
  const candidates = Object.keys(files).filter((p) => p === `${path}.yml` || p === `${path}.yaml` || p === `${path}.json` || p.startsWith(`${path}/`) || p.startsWith(`${dir}/`))
  const hit = candidates.find((p) => keyRe.test(files[p] ?? '')) ?? candidates[0]
  if (!hit) return { file: path, line: null }
  const idx = (files[hit] ?? '').split('\n').findIndex((l) => keyRe.test(l))
  return { file: hit, line: idx >= 0 ? idx + 1 : null }
}

/** The line, at or after a task's first line, where `needle` appears. */
function lineNear(files, path, line, needle) {
  const text = files[path]
  if (!text || !needle) return line ?? null
  const lines = text.split('\n')
  const start = Math.max(0, (line ?? 1) - 1)
  const end = Math.min(lines.length, start + 40)
  for (let i = start; i < end; i += 1) if (lines[i].includes(needle)) return i + 1
  return line ?? null
}
