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
    <div className="flex flex-col border-t border-line bg-panel">
      <button
        onClick={() => setCollapsed((c) => !c)}
        className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-ink hover:text-ink2 w-full text-left"
      >
        {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
        <Database size={13} />
        Mock facts
        <span className="font-normal text-ink3">used by when: and {'{{ }}'}</span>
        {error && <AlertCircle size={12} className="ml-auto text-failed" />}
      </button>

      {!collapsed && (
        <div className="px-3 pb-3">
          <div className="flex items-center gap-1 pb-2 flex-wrap">
            <span className="text-xs text-ink3 mr-1">OS family:</span>
            {OS_FAMILIES.map((os) => (
              <button
                key={os}
                onClick={() => setOsFamily(os)}
                className={`px-2 py-0.5 rounded text-xs border ${facts?.ansible_os_family === os ? 'border-signal text-onsignal bg-signal' : 'border-line text-ink2 hover:border-line2 hover:text-ink'}`}
              >
                {os}
              </button>
            ))}
            <button
              onClick={reset}
              className="ml-auto flex items-center gap-1 px-2 py-0.5 rounded text-xs border border-line text-ink2 hover:text-ink hover:border-line2"
            >
              <RefreshCw size={10} />
              Defaults
            </button>
          </div>
          {error && <div className="text-failed text-xs mb-1">Not valid JSON yet: {error}</div>}
          <textarea
            value={text}
            onChange={(e) => handleChange(e.target.value)}
            spellCheck={false}
            aria-label="Mock facts as JSON"
            className={`w-full h-44 bg-panel2 text-ink text-xs font-mono border rounded p-2 resize-y outline-none leading-relaxed ${error ? 'border-failed focus:border-failed' : 'border-line focus:border-signal'}`}
          />
        </div>
      )}
    </div>
  )
}
