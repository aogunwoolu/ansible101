/* eslint-disable react/prop-types */
/**
 * Lists the variables a playbook uses (minus Ansible's own) and lets you
 * give them test values for `when:` checks and rendered templates.
 */
import React, { useMemo, useCallback, useState } from 'react'
import { Variable, RefreshCw, ChevronDown, ChevronRight } from 'lucide-react'

// Ansible's own variables, never listed as user vars
const ANSIBLE_INTERNALS = new Set([
  'ansible_check_mode', 'ansible_config_file', 'ansible_dependent_role_names',
  'ansible_diff_mode', 'ansible_facts', 'ansible_forks', 'ansible_inventory_sources',
  'ansible_limit', 'ansible_loop', 'ansible_loop_var', 'ansible_parent_role_names',
  'ansible_parent_role_paths', 'ansible_play_batch', 'ansible_play_hosts',
  'ansible_play_hosts_all', 'ansible_play_name', 'ansible_play_role_names',
  'ansible_playbook_python', 'ansible_role_name', 'ansible_role_names',
  'ansible_run_tags', 'ansible_search_path', 'ansible_skip_tags',
  'ansible_verbosity', 'ansible_version', 'environment',
  'groups', 'hostvars', 'inventory_dir', 'inventory_file',
  'omit', 'play_hosts', 'playbook_dir', 'role_path',
  // loop variables
  'item', 'loop', 'loop_var',
])

function isInternal(name) {
  if (ANSIBLE_INTERNALS.has(name)) return true
  if (name.startsWith('ansible_')) return true
  if (name.startsWith('inventory_')) return true
  return false
}

/**
 * Extract all `{{ varname }}` / `{% if varname %}` identifiers from raw YAML text,
 * excluding ansible internals, filters, and tests.
 */
export function extractJinja2Vars(yamlText) {
  // Match the first identifier after {{ or after keywords like if/elif/for ... in
  const re = /\{\{[\s-]*([a-zA-Z_][a-zA-Z0-9_]*)|(?:if|elif|unless|for\s+\w+\s+in)\s+([a-zA-Z_][a-zA-Z0-9_]*)/g
  const found = new Set()
  let m
  while ((m = re.exec(yamlText)) !== null) {
    const name = m[1] || m[2]
    if (name && !isInternal(name)) found.add(name)
  }
  return [...found].sort()
}

export default function PlayVarsPanel({ yamlText, plays, userVars, onUserVarsChange, defaultOpen = false }) {
  const [collapsed, setCollapsed] = useState(!defaultOpen)

  // All variable names found in the YAML that aren't ansible internals
  const detectedVars = useMemo(() => extractJinja2Vars(yamlText || ''), [yamlText])

  // Merge: play.vars values win over empty strings as initial defaults
  const playVarsDefaults = useMemo(() => {
    const merged = {}
    if (!plays) return merged
    for (const play of plays) {
      if (play?.vars && typeof play.vars === 'object') {
        for (const [k, v] of Object.entries(play.vars)) {
          if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
            merged[k] = String(v)
          }
        }
      }
    }
    return merged
  }, [plays])

  const handleChange = useCallback((key, value) => {
    // Cleared means not set, except for a play var: there an empty value is a real override.
    const { [key]: _was, ...rest } = userVars
    onUserVarsChange(value === '' && playVarsDefaults[key] === undefined ? rest : { ...userVars, [key]: value })
  }, [userVars, onUserVarsChange, playVarsDefaults])

  const handleReset = useCallback(() => {
    onUserVarsChange(playVarsDefaults)
  }, [playVarsDefaults, onUserVarsChange])

  // Get the display value for a var: user-set → play.vars default → ''
  const getValue = (name) =>
    userVars[name] !== undefined ? userVars[name] : (playVarsDefaults[name] ?? '')

  if (detectedVars.length === 0) return null

  return (
    <div className="flex flex-col border-t border-line bg-panel">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-line px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="flex w-full items-center gap-2 min-h-[40px] text-left text-xs font-semibold text-ink hover:text-ink sm:w-auto sm:min-h-0"
        >
          {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          <Variable size={13} />
          Test values for variables
          <span className="font-normal text-ink3">
            {detectedVars.length} variable{detectedVars.length === 1 ? '' : 's'} used in this playbook
          </span>
        </button>

        {!collapsed && (
          <button
            onClick={handleReset}
            title="Go back to the values in the playbook's vars:"
            className="inline-flex items-center justify-center gap-1 rounded border border-line px-2 py-2 min-h-[40px] text-xs text-ink3 transition-all hover:border-line2 hover:text-ink2 sm:ml-auto sm:min-h-0 sm:py-1"
          >
            <RefreshCw size={10} />
            Reset
          </button>
        )}
      </div>

      {!collapsed && (
        <div className="px-3 py-3 grid grid-cols-1 gap-2.5 md:grid-cols-[auto_1fr] md:gap-x-3 md:gap-y-1.5 md:items-center">
          {detectedVars.map((name) => {
            const fromPlay = playVarsDefaults[name] !== undefined
            return (
              <div key={name} className="grid grid-cols-1 gap-1 md:contents">
                <label
                  htmlFor={`pv-${name}`}
                  className="text-xs text-ink2 md:whitespace-nowrap"
                  title={fromPlay ? 'Defined in play vars' : 'Referenced but not defined in vars'}
                >
                  <span className={fromPlay ? 'text-ink' : 'text-ink2'}>
                    {name}
                  </span>
                  {fromPlay && (
                    <span className="ml-1 text-xs text-ink">play</span>
                  )}
                </label>
                <input
                  id={`pv-${name}`}
                  type="text"
                  value={getValue(name)}
                  placeholder={fromPlay ? playVarsDefaults[name] : 'value…'}
                  onChange={(e) => handleChange(name, e.target.value)}
                  className="w-full bg-panel2 border border-line focus:border-signal
                    rounded px-2 py-2 min-h-[40px] text-xs text-ink
                    outline-none transition-colors placeholder:text-ink3"
                />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
