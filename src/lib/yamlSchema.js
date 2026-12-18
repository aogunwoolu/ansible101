/**
 * YAML the way Ansible reads it. Plain js-yaml rejects a whole file at the
 * first tag it doesn't know, so one `!vault` secret or `!unsafe` string made
 * every other value in that file disappear. These tags are understood here:
 *   !vault   an encrypted value; it's set, but what it is can't be known
 *   !unsafe  a string Ansible won't template; kept as the text it is
 */
import yaml from 'js-yaml'

export const VAULTED = '(encrypted with ansible-vault)'

const types = [
  new yaml.Type('!vault', { kind: 'scalar', construct: () => VAULTED }),
  new yaml.Type('!unsafe', { kind: 'scalar', construct: (d) => (d == null ? '' : String(d)) }),
  new yaml.Type('!unsafe', { kind: 'sequence', construct: (d) => d ?? [] }),
  new yaml.Type('!unsafe', { kind: 'mapping', construct: (d) => d ?? {} }),
]

export const ANSIBLE_SCHEMA = yaml.DEFAULT_SCHEMA.extend(types)

export function loadYaml(text, opts = {}) {
  return yaml.load(text, { schema: ANSIBLE_SCHEMA, ...opts })
}

export function dumpYaml(value, opts = {}) {
  return yaml.dump(value, { schema: ANSIBLE_SCHEMA, lineWidth: 120, ...opts })
}

export function loadAllYaml(text, opts = {}) {
  return yaml.loadAll(text, null, { schema: ANSIBLE_SCHEMA, ...opts })
}

/** A whole file encrypted with ansible-vault: nothing in it can be read. */
export const isVaultFile = (text) => typeof text === 'string' && /^\s*\$ANSIBLE_VAULT;/.test(text)
