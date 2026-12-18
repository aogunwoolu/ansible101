/**
 * Where secrets come from, by name only. Ansible101 never decrypts, fetches or
 * stores a secret: it recognises an ansible-vault value (see yamlSchema.js)
 * and a lookup into a secret store, and says so instead of showing a value.
 */
import { VAULTED } from './yamlSchema.js'

export { VAULTED }

const STORES = [
  [/hashi_vault|vault_kv[12]_get|vault_read/, 'HashiCorp Vault'],
  [/aws_secret|secretsmanager_secret/, 'AWS Secrets Manager'],
  [/aws_ssm|ssm_parameter/, 'AWS SSM Parameter Store'],
  [/azure_keyvault_secret/, 'Azure Key Vault'],
  [/gcp_secret_manager|secret_manager/, 'Google Secret Manager'],
  [/onepassword/, '1Password'],
  [/bitwarden/, 'Bitwarden'],
  [/conjur_variable/, 'CyberArk Conjur'],
  [/cyberarkpassword/, 'CyberArk'],
  [/passwordstore/, 'pass'],
  [/keyring/, 'the system keyring'],
  [/lastpass/, 'LastPass'],
  [/dsv\b|tss\b/, 'Delinea'],
]

/** The secret store a templated value reads from, or null. */
export function secretStoreOf(value) {
  if (typeof value !== 'string' || !/\b(lookup|query|q)\s*\(/.test(value)) return null
  const m = value.match(/\b(?:lookup|query|q)\s*\(\s*['"]([\w.]+)['"]/)
  if (!m) return null
  const plugin = m[1]
  const hit = STORES.find(([re]) => re.test(plugin))
  return hit ? { store: hit[1], plugin } : null
}

export const isVaulted = (value) => value === VAULTED
