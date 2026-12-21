/**
 * Variables whose value only exists at runtime (set_fact, register,
 * vars_prompt), with an input for a stand-in value. The parent owns state.
 */
/* eslint-disable react/prop-types */
import React, { useState } from 'react'
import { Zap, ChevronDown, ChevronRight } from 'lucide-react'
import { LEVEL_LABEL } from '../lib/precedence'

const KIND_COLOR = {
  set_fact: 'text-ink2',
  register: 'text-ink2',
  vars_prompt: 'text-ink2',
}

export default function RuntimeMocksPanel({ runtimeVars = [], mocks = {}, onMockChange, defaultCollapsed = false }) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed)
  if (runtimeVars.length === 0) return null

  return (
    <div className="rounded border border-line bg-panel">
      <button
        onClick={() => setCollapsed((c) => !c)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-ink hover:text-ink2"
      >
        {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
        <Zap size={13} />
        Registered and set_fact values
        <span className="font-normal text-ink3">
          {runtimeVars.length} only known while the playbook runs
        </span>
      </button>

      {!collapsed && (
        <div className="px-3 pb-3 grid grid-cols-1 gap-1.5">
          {runtimeVars.map((rv) => (
            <div key={`${rv.name}@${rv.level}`} className="grid grid-cols-[5.5rem_7rem_minmax(0,1fr)] items-center gap-2">
              <span className={`justify-self-start text-xs px-1 py-px rounded-sm bg-panel2 border border-line ${KIND_COLOR[rv.kind] ?? 'text-ink2'}`}>
                {rv.kind}
              </span>
              <label htmlFor={`mock-${rv.name}-${rv.level}`} className="text-xs font-mono text-ink2 truncate" title={`${rv.name}: ${LEVEL_LABEL[rv.level]} (level ${rv.level})`}>
                {rv.name}
              </label>
              <input
                id={`mock-${rv.name}-${rv.level}`}
                value={mocks[rv.name] ?? ''}
                onChange={(e) => onMockChange(rv.name, e.target.value)}
                placeholder={rv.default !== undefined ? String(rv.default) : 'a test value'}
                className="flex-1 min-w-0 bg-panel2 border border-line rounded px-2 py-1 text-xs text-ink outline-none focus:border-signal placeholder:text-ink3"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
