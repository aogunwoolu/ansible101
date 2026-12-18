/**
 * Dynamic inventory plugin configs (aws_ec2.yml, azure_rm.yml, ...): what
 * they ask the cloud for, the groups they make, and those groups worked out
 * for stand-in hosts. No cloud is contacted and no credentials are involved.
 *
 * keyed_groups, groups and compose follow ansible-core's Constructable
 * (lib/ansible/plugins/inventory/__init__.py), which every cloud plugin and
 * the built-in `constructed` plugin share. scripts/verify-inventory.mjs checks
 * the results against `ansible-inventory` with `constructed`.
 */
import { loadYaml } from './yamlSchema.js'
import { evaluateExpression } from './jinja2Engine.js'

export const PLUGINS = {
  aws_ec2: { cloud: 'AWS', what: 'EC2 instances', group: 'aws_ec2', where: 'regions' },
  aws_rds: { cloud: 'AWS', what: 'RDS databases', group: 'aws_rds', where: 'regions' },
  azure_rm: { cloud: 'Azure', what: 'virtual machines', where: 'include_vm_resource_groups' },
  gcp_compute: { cloud: 'Google Cloud', what: 'Compute Engine instances', where: 'zones' },
  vmware_vm_inventory: { cloud: 'VMware vCenter', what: 'virtual machines', where: 'hostname' },
  vmware_host_inventory: { cloud: 'VMware vCenter', what: 'ESXi hosts', where: 'hostname' },
  openstack: { cloud: 'OpenStack', what: 'servers', where: 'clouds' },
  hcloud: { cloud: 'Hetzner Cloud', what: 'servers', where: 'locations' },
  linode: { cloud: 'Linode', what: 'instances', where: 'regions' },
  digitalocean: { cloud: 'DigitalOcean', what: 'droplets', where: null },
  kubevirt: { cloud: 'KubeVirt', what: 'virtual machines', where: 'namespaces' },
  nutanix_vms: { cloud: 'Nutanix', what: 'VMs', where: null },
  proxmox: { cloud: 'Proxmox', what: 'VMs and containers', where: null },
  docker_containers: { cloud: 'Docker', what: 'containers', where: 'docker_host' },
  netbox: { cloud: 'NetBox', what: 'devices and VMs', where: null },
  foreman: { cloud: 'Foreman / Satellite', what: 'hosts', where: null },
  constructed: { cloud: null, what: 'groups built from the other inventories', where: null },
}

const shortName = (plugin) => String(plugin ?? '').split('.').pop()

/** The plugin config in a file, or null if it isn't one. */
export function parsePluginConfig(text) {
  if (typeof text !== 'string' || !/^plugin\s*:/m.test(text)) return null
  let doc
  try { doc = loadYaml(text) } catch { return null }
  if (!doc || typeof doc !== 'object' || !doc.plugin) return null
  const short = shortName(doc.plugin)
  return {
    plugin: String(doc.plugin),
    short,
    info: PLUGINS[short] ?? { cloud: null, what: 'hosts', where: null },
    keyedGroups: Array.isArray(doc.keyed_groups) ? doc.keyed_groups.filter((k) => k && typeof k === 'object') : [],
    groups: doc.groups && typeof doc.groups === 'object' ? doc.groups : {},
    compose: doc.compose && typeof doc.compose === 'object' ? doc.compose : {},
    leadingSeparator: doc.leading_separator !== false,
    strict: doc.strict === true,
    raw: doc,
  }
}

const list = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]).map(String)

/** Plain sentences saying what the config does, in order. */
export function explainPlugin(cfg) {
  const { raw, info, short } = cfg
  const out = []
  if (short === 'constructed') out.push('Builds extra groups and variables from the hosts the other inventory sources found. It doesn’t find hosts itself.')
  else out.push(`Asks ${info.cloud ?? `the ${cfg.plugin} plugin`} for ${info.what} when Ansible runs. Which hosts exist, and their details, are only known then.`)
  const where = info.where && raw[info.where]
  if (where) out.push(`${info.where.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())}: ${list(where).join(', ')}.`)
  if (raw.filters && typeof raw.filters === 'object') {
    const f = Object.entries(raw.filters).map(([k, v]) => `${k} = ${list(v).join(' or ')}`)
    if (f.length) out.push(`Only hosts where ${f.join(', and ')}.`)
  }
  if (Array.isArray(raw.include_filters) && raw.include_filters.length) out.push(`Also includes hosts matching any of ${raw.include_filters.length} more filter set${raw.include_filters.length === 1 ? '' : 's'}.`)
  if (Array.isArray(raw.exclude_filters) && raw.exclude_filters.length) out.push(`Leaves out hosts matching any of ${raw.exclude_filters.length} filter set${raw.exclude_filters.length === 1 ? '' : 's'}.`)
  if (raw.hostnames) out.push(`Each host is named by the first of: ${list(Array.isArray(raw.hostnames) ? raw.hostnames.map((h) => (typeof h === 'object' ? h.name ?? JSON.stringify(h) : h)) : raw.hostnames).join(', ')}.`)
  if (info.group) out.push(`Every host it finds is also in the group ${info.group}.`)
  return out
}

/** The config as short label/value rows, for a compact summary. */
export function pluginDetails(cfg) {
  const { raw, info, short } = cfg
  const rows = []
  rows.push(['Finds', short === 'constructed' ? 'groups built from the other inventories' : `${info.what}${info.cloud ? ` in ${info.cloud}` : ''}, when Ansible runs`])
  const where = info.where && raw[info.where]
  if (where) rows.push([info.where.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), list(where).join(', ')])
  if (raw.filters && typeof raw.filters === 'object') {
    const f = Object.entries(raw.filters).map(([k, v]) => `${k} = ${list(v).join(' or ')}`)
    if (f.length) rows.push(['Only', f.join('; ')])
  }
  if (Array.isArray(raw.include_filters) && raw.include_filters.length) rows.push(['Also', `${raw.include_filters.length} more filter set${raw.include_filters.length === 1 ? '' : 's'}`])
  if (Array.isArray(raw.exclude_filters) && raw.exclude_filters.length) rows.push(['Except', `${raw.exclude_filters.length} filter set${raw.exclude_filters.length === 1 ? '' : 's'}`])
  if (raw.hostnames) rows.push(['Named by', list(Array.isArray(raw.hostnames) ? raw.hostnames.map((h) => (typeof h === 'object' ? h.name ?? JSON.stringify(h) : h)) : raw.hostnames).join(', then ')])
  return rows
}

/** How each keyed_groups entry names its groups, as a pattern like "tag_role_<tags.role>". */
export function keyedGroupPatterns(cfg) {
  return cfg.keyedGroups.map((k) => {
    const prefix = k.prefix ?? ''
    const sep = prefix === '' && !cfg.leadingSeparator ? '' : (k.separator ?? '_')
    return { key: String(k.key ?? ''), pattern: `${prefix}${sep}<${k.key}>`, prefix, parent: k.parent_group ?? null, defaultValue: k.default_value ?? null }
  })
}

/** Does a play's group name look like one this config makes? Returns how, or null. */
export function groupOrigin(cfg, name) {
  if (cfg.info.group === name) return `every host the ${cfg.short} inventory finds`
  const cond = Object.entries(cfg.groups).find(([g]) => safeGroupName(g) === name)
  if (cond) return `hosts where ${cond[1]}`
  for (const p of keyedGroupPatterns(cfg)) {
    const head = safeGroupName(p.pattern.slice(0, p.pattern.indexOf('<')))
    if (head && name.startsWith(head)) return `hosts whose ${p.key} is ${name.slice(head.length)}`
    if (p.parent === name) return `the parent of the groups made from ${p.key}`
  }
  return null
}

const isMapping = (v) => v && typeof v === 'object' && !Array.isArray(v)
// Group names Ansible makes keep only letters, digits and underscores (checked
// against ansible-inventory: tag_Name_web-1 becomes tag_Name_web_1).
export const safeGroupName = (name) => String(name).replace(/[^A-Za-z0-9_]/g, '_')

/**
 * Work the groups and composed variables out for stand-in hosts:
 * hosts = { name: { ...hostvars } }. Returns { groups: { g: [hosts] },
 * hostvars: { h: vars }, errors: [text] }.
 */
export function simulate(cfg, hosts) {
  const groups = {}
  const hostvars = {}
  const errors = []
  const addTo = (g, h) => { (groups[g] ??= []); if (!groups[g].includes(h)) groups[g].push(h) }
  const expr = (e) => String(e).replace(/^\s*\{\{\s*|\s*\}\}\s*$/g, '')
  for (const [host, vars] of Object.entries(hosts ?? {})) {
    const base = isMapping(vars) ? vars : {}
    const hv = { ...base }
    if (cfg.info.group) addTo(cfg.info.group, host)
    // compose: each expression sees the host's own variables.
    for (const [name, e] of Object.entries(cfg.compose)) {
      const { value, error } = evaluateExpression(expr(e), base)
      if (error) { if (cfg.strict) errors.push(`${host}: compose ${name}: ${error}`); continue }
      if (value !== undefined) hv[name] = value
    }
    // groups and keyed_groups see the composed variables too.
    for (const [g, cond] of Object.entries(cfg.groups)) {
      const { value, error } = evaluateExpression(expr(cond), hv)
      if (error) { if (cfg.strict) errors.push(`${host}: group ${g}: ${error}`); continue }
      if (value) addTo(safeGroupName(g), host)
    }
    for (const k of cfg.keyedGroups) {
      const { value: key, error } = evaluateExpression(expr(k.key ?? ''), hv)
      if (error) { if (cfg.strict) errors.push(`${host}: keyed_groups ${k.key}: ${error}`); continue }
      const dflt = k.default_value ?? null
      if (!(key || (key === '' && dflt !== null))) continue
      const prefix = k.prefix ?? ''
      let sep = k.separator ?? '_'
      const names = []
      if (typeof key === 'string') names.push(key === '' && dflt !== null ? dflt : key)
      else if (Array.isArray(key)) for (const n of key) names.push(n === '' && dflt !== null ? dflt : n)
      else if (isMapping(key)) {
        for (const [gname, gval] of Object.entries(key)) {
          let bare = `${gname}${sep}${gval}`
          if (gval === '') bare = dflt !== null ? `${gname}${sep}${dflt}` : (k.trailing_separator === false ? gname : bare)
          names.push(bare)
        }
      } else { errors.push(`${host}: keyed_groups ${k.key} gave ${typeof key}, not text, a list or a mapping`); continue }
      for (const bare of names) {
        if (prefix === '' && !cfg.leadingSeparator) sep = ''
        addTo(safeGroupName(`${prefix}${sep}${bare}`), host)
        if (k.parent_group) addTo(safeGroupName(k.parent_group), host)
      }
    }
    hostvars[host] = hv
  }
  for (const g of Object.keys(groups)) groups[g].sort()
  return { groups, hostvars, errors }
}

/**
 * Stand-in hosts to start from: one for each group the plays target that a
 * keyed_groups entry can make (hosts: role_web with key tags.Role and prefix
 * role gives a host tagged Role: web), so the example lands where the plays
 * look. Other keys get a plausible value; AWS hosts get the usual details.
 */
export function exampleHosts(cfg, targets = []) {
  const simple = cfg.keyedGroups.filter((k) => /^[\w.]+$/.test(String(k.key ?? '')))
  // Which keyed group can make this target, and with what value?
  const valueFor = (group) => {
    for (const k of simple) {
      const prefix = k.prefix ?? ''
      const sep = prefix === '' && !cfg.leadingSeparator ? '' : (k.separator ?? '_')
      const head = safeGroupName(`${prefix}${sep}`)
      if (head && group.startsWith(head) && group.length > head.length && !String(k.key).endsWith('tags')) return { key: String(k.key), value: group.slice(head.length) }
    }
    return null
  }
  const wanted = targets.map(valueFor).filter(Boolean)
  const build = (i, fixed) => {
    const host = {}
    const set = (path, value, overwrite = false) => {
      const parts = path.split('.')
      let o = host
      parts.slice(0, -1).forEach((p) => { o[p] = isMapping(o[p]) ? o[p] : {}; o = o[p] })
      if (overwrite || !(parts.at(-1) in o)) o[parts.at(-1)] = value
    }
    if (fixed) set(fixed.key, fixed.value, true)
    for (const k of simple) {
      const key = String(k.key)
      if (key.endsWith('tags')) continue
      set(key, /zone|region/.test(key) ? 'eu-west-1a' : /type/.test(key) ? 't3.small' : /env/i.test(key) ? 'prod' : /role/i.test(key) ? 'web' : 'example')
    }
    if (cfg.short === 'aws_ec2') {
      set('tags.Name', `${fixed?.value ?? 'web'}-${i + 1}`)
      set('private_ip_address', `10.0.${i + 1}.11`)
      set('instance_type', 't3.small')
      set('placement', { availability_zone: 'eu-west-1a', region: 'eu-west-1' })
    }
    return host
  }
  const hosts = wanted.length ? wanted.slice(0, 4).map((w, i) => build(i, w)) : [build(0, null)]
  return Object.fromEntries(hosts.map((h, i) => [cfg.short === 'aws_ec2' ? `10.0.${i + 1}.11` : `host-${i + 1}`, h]))
}
