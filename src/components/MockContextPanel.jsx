/* eslint-disable react/prop-types */
import React, { useState, useCallback, useEffect, useRef } from 'react'
import { Database, RefreshCw, AlertCircle, ChevronDown, ChevronRight } from 'lucide-react'
import { DEFAULT_FACTS } from '../lib/defaultFacts'

const OS_FAMILIES = ['Debian', 'RedHat', 'Archlinux', 'Suse']

/** JSON editor for the facts and variables used by `when:` and templates. */
export default function MockContextPanel({ facts, onFactsChange, defaultCollapsed = false }) {
  const [text, setText] = useState(() => JSON.stringify(facts, null, 2))
  const [error, setError] = useState(null)
  const [collapsed, setCollapsed] = useState(defaultCollapsed)
  const lastSent = useRef(facts)

  // Facts can also change from outside (reset, shared link, resolver hand-off).
  useEffect(() => {
    if (facts === lastSent.current) return
    lastSent.current = facts
    setText(JSON.stringify(facts, null, 2))
    setError(null)
  }, [facts])

  const send = useCallback((next) => {
    lastSent.current = next
    onFactsChange(next)
  }, [onFactsChange])

  const handleChange = (value) => {
    setText(value)
    try {
      const parsed = JSON.parse(value)
      setError(null)
      send(parsed)
    } catch (e) {
      setError(e.message)
    }
  }

  const setOsFamily = (os) => {
    const next = { ...facts, ansible_os_family: os }
    setText(JSON.stringify(next, null, 2))
    setError(null)
    send(next)
  }

  const reset = () => {
    setText(JSON.stringify(DEFAULT_FACTS, null, 2))
    setError(null)
    send(DEFAULT_FACTS)
  }

  return (
    <div className="flex flex-col border-t border-slate-700 bg-slate-950">
      <button
        onClick={() => setCollapsed((c) => !c)}
        className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-amber-300 hover:text-amber-200 w-full text-left"
      >
        {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
        <Database size={13} />
        Mock facts
        <span className="font-normal text-slate-500">used by when: and {'{{ }}'}</span>
        {error && <AlertCircle size={12} className="ml-auto text-red-400" />}
      </button>

      {!collapsed && (
        <div className="px-3 pb-3">
          <div className="flex items-center gap-1 pb-2 flex-wrap">
            <span className="text-[11px] text-slate-500 mr-1">OS family:</span>
            {OS_FAMILIES.map((os) => (
              <button
                key={os}
                onClick={() => setOsFamily(os)}
                className={`px-2 py-0.5 rounded text-[11px] border ${facts?.ansible_os_family === os ? 'border-amber-500 text-amber-200 bg-amber-950' : 'border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200'}`}
              >
                {os}
              </button>
            ))}
            <button
              onClick={reset}
              className="ml-auto flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-500"
            >
              <RefreshCw size={10} />
              Defaults
            </button>
          </div>
          {error && <div className="text-red-300 text-[11px] mb-1">Not valid JSON yet: {error}</div>}
          <textarea
            value={text}
            onChange={(e) => handleChange(e.target.value)}
            spellCheck={false}
            aria-label="Mock facts as JSON"
            className={`w-full h-44 bg-slate-900 text-slate-200 text-[11px] font-mono border rounded p-2 resize-y outline-none leading-relaxed ${error ? 'border-red-700 focus:border-red-500' : 'border-slate-700 focus:border-amber-600'}`}
          />
        </div>
      )}
    </div>
  )
}
