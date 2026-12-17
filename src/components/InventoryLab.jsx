/* eslint-disable react/prop-types */
/** Build or import an inventory on the left, test --limit patterns on the right. */
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import {
  Server, Users, Plus, Trash2, Filter, X,
  CheckCircle2, XCircle, ChevronRight, AlertTriangle,
  RefreshCw, ChevronDown, Upload, ClipboardPaste, FileInput, Copy, Check,
  ArrowRightLeft,
} from 'lucide-react'
import { matchHostPattern } from '../lib/ansibleLimit'
import { parseInventoryText, mergeInventories } from '../lib/parseInventory'

// ── Default sandbox inventory ────────────────────────────────────────────────
const DEFAULT_INVENTORY = {
  all:        ['web-01', 'web-02', 'db-01', 'db-02', 'cache-01'],
  web:        ['web-01', 'web-02'],
  db:         ['db-01', 'db-02'],
  cache:      ['cache-01'],
  production: ['web-01', 'db-01', 'cache-01'],
  staging:    ['web-02', 'db-02'],
}

// ── Replace/Append modal ─────────────────────────────────────────────────────

function ImportModal({ parsed, format, onConfirm, onCancel }) {
  const groupCount = Object.keys(parsed).length
  const hostCount  = new Set(Object.values(parsed).flat()).size
  const boxRef = useRef(null)
  useEffect(() => {
    boxRef.current?.querySelector('button')?.focus()
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel() } }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onCancel])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sign/50 ">
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-label="Import inventory"
        className="rounded-sm border border-line bg-panel2 shadow-lg p-6 w-[calc(100%-2rem)] max-w-[380px] flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <FileInput size={16} className="text-ink2" />
          <span className="text-ink font-bold">Import inventory</span>
        </div>
        <p className="text-ink2 text-xs leading-relaxed">
          Detected <span className="font-bold">{format.toUpperCase()}</span> inventory with{' '}
          <span className="text-signalink">{groupCount} group{groupCount !== 1 ? 's' : ''}</span> and{' '}
          <span className="text-signalink">{hostCount} unique host{hostCount !== 1 ? 's' : ''}</span>.
        </p>
        <p className="text-ink2 text-xs">What would you like to do with your existing inventory?</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            onClick={() => onConfirm('replace')}
            className="flex-1 py-2 rounded-sm border-2 border-ink bg-panel text-ink font-bold
              text-xs hover:bg-panel2 transition-all"
          >
            Replace
          </button>
          <button
            onClick={() => onConfirm('append')}
            className="flex-1 py-2 rounded-sm border-2 border-signal bg-signal text-onsignal font-bold
              text-xs hover:bg-signalhover transition-all"
          >
            Append
          </button>
          <button
            onClick={onCancel}
            className="px-3 py-2 rounded border border-line text-ink3
              text-xs hover:text-ink2 transition-all"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Inventory Editor ─────────────────────────────────────────────────────────

function HostPill({ name, onRemove }) {
  return (
    <span className="inline-flex items-center gap-0.5 pl-2 rounded-sm bg-panel2 border border-line text-xs text-ink2">
      {name}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${name}`}
        title={`Remove ${name}`}
        className="grid h-6 w-6 place-items-center rounded-sm text-ink3 hover:bg-panel hover:text-failed transition-colors"
      >
        <XCircle size={12} />
      </button>
    </span>
  )
}

function GroupRow({ groupName, hosts, allHosts, onAddHost, onRemoveHost, onRemoveGroup, isAll }) {
  const [input, setInput] = useState('')
  const [open, setOpen] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  useEffect(() => {
    if (!confirmRemove) return undefined
    const t = setTimeout(() => setConfirmRemove(false), 4000)
    return () => clearTimeout(t)
  }, [confirmRemove])

  const handleAdd = () => {
    const trimmed = input.trim()
    if (!trimmed) return
    onAddHost(groupName, trimmed)
    setInput('')
  }

  return (
    <div className="rounded border border-line bg-panel2 mb-2 overflow-hidden">
      {/* Group header */}
      <div className="flex items-center gap-2 px-2 py-1 bg-panel2 border-b border-line">
        {/* The whole label opens and closes the group. */}
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          aria-expanded={open}
          className="flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-sm px-1 text-left hover:bg-panel focus-visible:outline focus-visible:outline-2 focus-visible:outline-signal"
        >
          {open ? <ChevronDown size={12} className="shrink-0 text-ink3" /> : <ChevronRight size={12} className="shrink-0 text-ink3" />}
          <Users size={12} className="text-ink2 shrink-0" />
          <span className="text-ink font-mono text-sm font-bold flex-1 truncate">{groupName}</span>
          <span className="text-ink3 text-xs shrink-0">{hosts.length} host{hosts.length !== 1 ? 's' : ''}</span>
        </button>
        {!isAll && (
          // First click asks, second click within 4 seconds removes.
          <button
            type="button"
            onClick={() => { if (confirmRemove) onRemoveGroup(groupName); else setConfirmRemove(true) }}
            onBlur={() => setConfirmRemove(false)}
            className={`grid h-7 shrink-0 place-items-center rounded-sm transition-colors ${confirmRemove ? 'border-2 border-failed px-2 text-xs font-bold text-failed' : 'w-7 text-ink3 hover:bg-panel hover:text-failed'}`}
            title={confirmRemove ? `Click again to remove ${groupName}` : 'Remove group'}
            aria-label={confirmRemove ? `Confirm removing group ${groupName}` : `Remove group ${groupName}`}
          >
            {confirmRemove ? 'Remove?' : <Trash2 size={12} />}
          </button>
        )}
      </div>

      {open && (
        <div className="px-3 py-2">
          {/* Host pills */}
          <div className="flex flex-wrap gap-1.5 mb-2">
            {hosts.length === 0 && (
              <span className="text-ink3 text-xs italic">no hosts</span>
            )}
            {hosts.map((h) => (
              <HostPill
                key={h}
                name={h}
                onRemove={() => onRemoveHost(groupName, h)}
              />
            ))}
          </div>

          {/* Add host row */}
          <div className="flex items-center gap-1.5 mt-1">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              placeholder="hostname…"
              list={`hosts-datalist-${groupName}`}
              className="flex-1 bg-panel border border-line focus:border-signal
                rounded px-2 py-0.5 text-xs text-ink
                outline-none transition-colors placeholder:text-ink3 min-w-0"
            />
            <datalist id={`hosts-datalist-${groupName}`}>
              {allHosts.filter((h) => !hosts.includes(h)).map((h) => (
                <option key={h} value={h} />
              ))}
            </datalist>
            <button
              onClick={handleAdd}
              disabled={!input.trim()}
              className="flex items-center gap-1 px-2 py-0.5 rounded border border-line
                text-xs text-ink3 hover:text-ink hover:border-ink min-h-[36px] sm:min-h-7
                disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            >
              <Plus size={10} />
              add
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function InventoryEditor({ inventory, hostvars, onInventoryChange, onHostvarsChange, onSyncToPlaybook }) {
  const [newGroup, setNewGroup]       = useState('')
  const [isDragging, setIsDragging]   = useState(false)
  const [importError, setImportError] = useState(null)
  const [pending, setPending]         = useState(null)
  const [cmdCopied, setCmdCopied]     = useState(false)
  const fileInputRef = useRef(null)

  const allHosts = useMemo(() => [...new Set(Object.values(inventory).flat())].sort(), [inventory])

  // ── Mutation helpers ──────────────────────────────────────────
  const handleAddHost = useCallback((group, host) => {
    const trimmed = host.trim()
    if (!trimmed) return
    onInventoryChange((prev) => ({
      ...prev,
      [group]: prev[group].includes(trimmed) ? prev[group] : [...prev[group], trimmed],
      ...(group !== 'all' && prev.all && !prev.all.includes(trimmed)
        ? { all: [...prev.all, trimmed] }
        : {}),
    }))
  }, [onInventoryChange])

  // Removing a host from `all` removes it from the inventory entirely.
  const handleRemoveHost = useCallback((group, host) => {
    onInventoryChange((prev) => (group === 'all'
      ? Object.fromEntries(Object.entries(prev).map(([g, hosts]) => [g, hosts.filter((h) => h !== host)]))
      : { ...prev, [group]: prev[group].filter((h) => h !== host) }))
  }, [onInventoryChange])

  const handleRemoveGroup = useCallback((group) => {
    onInventoryChange((prev) => {
      const next = { ...prev }
      delete next[group]
      return next
    })
  }, [onInventoryChange])

  const handleAddGroup = () => {
    const name = newGroup.trim()
    if (!name || inventory[name]) return
    onInventoryChange((prev) => ({ ...prev, [name]: [] }))
    setNewGroup('')
  }

  const handleReset = () => { onInventoryChange(DEFAULT_INVENTORY); onHostvarsChange({}) }

  // ── Import pipeline ───────────────────────────────────────────
  const tryImport = useCallback((text) => {
    setImportError(null)
    const { groups, format, hostvars, error } = parseInventoryText(text)
    if (error || !groups) {
      setImportError(error || 'Could not parse inventory.')
      return
    }
    setPending({ groups, format, hostvars: hostvars ?? {} })
  }, [])

  const handleConfirm = useCallback((mode) => {
    if (!pending) return
    onInventoryChange((prev) => mergeInventories(prev, pending.groups, mode))
    if (mode === 'replace') {
      onHostvarsChange(pending.hostvars ?? {})
    } else {
      onHostvarsChange((prev) => ({ ...prev, ...(pending.hostvars ?? {}) }))
    }
    setPending(null)
  }, [pending, onInventoryChange, onHostvarsChange])

  // File upload
  const handleFileChange = useCallback((e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => tryImport(ev.target.result)
    reader.readAsText(file)
    e.target.value = ''
  }, [tryImport])

  // Drag & drop
  const handleDragOver = useCallback((e) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])
  const handleDragLeave = useCallback(() => setIsDragging(false), [])
  const handleDrop = useCallback((e) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = (ev) => tryImport(ev.target.result)
      reader.readAsText(file)
    } else {
      // Plain text dragged in
      const text = e.dataTransfer.getData('text/plain')
      if (text) tryImport(text)
    }
  }, [tryImport])

  // Paste anywhere on this panel
  const handlePaste = useCallback((e) => {
    const text = e.clipboardData?.getData('text/plain')
    if (text && text.trim()) {
      e.preventDefault()
      tryImport(text)
    }
  }, [tryImport])

  const groupOrder = ['all', ...Object.keys(inventory).filter((g) => g !== 'all').sort()]

  return (
    <>
      {pending && (
        <ImportModal
          parsed={pending.groups}
          format={pending.format}
          onConfirm={handleConfirm}
          onCancel={() => setPending(null)}
        />
      )}

      <div
        className={`flex flex-col h-full overflow-hidden transition-colors
          ${isDragging ? 'bg-signalsoft' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onPaste={handlePaste}
      >
        {/* Drag overlay */}
        {isDragging && (
          <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
            <div className="rounded-sm border-2 border-dashed border-signal bg-panel px-8 py-6 flex flex-col items-center gap-2">
              <Upload size={24} className="text-ink2" />
              <span className="text-ink text-sm font-bold">Drop inventory file</span>
            </div>
          </div>
        )}

        {/* Section header */}
        <div className="px-4 py-3 border-b border-line flex items-center gap-2 shrink-0">
          <Server size={14} className="text-ink2" />
          <span className="text-ink text-sm font-bold flex-1">
            Inventory
          </span>
          <span className="text-ink3 text-xs">{allHosts.length} host{allHosts.length !== 1 ? 's' : ''}</span>
          {allHosts.length > 0 && (
            <button
              onClick={() => onSyncToPlaybook?.({ inventory, hostvars })}
              title="Add this inventory to the Playbook project so it resolves real group_vars/host_vars"
              className="flex items-center gap-1 px-2 py-0.5 rounded border border-line
                text-xs text-ink3 hover:text-signalink hover:border-signal transition-all min-h-[36px] sm:min-h-7"
            >
              <ArrowRightLeft size={10} />
              Use in Playbook
            </button>
          )}
          <button
            data-tour="inventory-import"
            onClick={() => fileInputRef.current?.click()}
            title="Upload inventory file"
            className="flex items-center gap-1 px-2 py-0.5 rounded border border-line
              text-xs text-ink3 hover:text-ink hover:border-ink transition-all min-h-[36px] sm:min-h-7"
          >
            <Upload size={10} />
            Import
          </button>
          <input ref={fileInputRef} type="file" accept=".json,.ini,.cfg,.yml,.yaml,.inv,*" className="hidden" onChange={handleFileChange} />
          <button
            onClick={handleReset}
            className="flex items-center gap-1 px-2 py-0.5 rounded border border-line
              text-xs text-ink3 hover:text-ink2 hover:border-line2 transition-all min-h-[36px] sm:min-h-7"
          >
            <RefreshCw size={10} />
            Reset
          </button>
        </div>

        {/* Command hint + import bar */}
        <div className="px-4 py-2 border-b border-line bg-panel flex flex-col gap-1.5 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-ink3 text-xs shrink-0">Export from Ansible:</span>
            <code className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap bg-panel2 border border-line rounded px-2 py-0.5 text-xs font-mono text-ink select-all">
              ansible-inventory -i &lt;source&gt; --list &gt; inventory.json
            </code>
            <button
              onClick={() => {
                navigator.clipboard.writeText('ansible-inventory -i <source> --list > inventory.json')
                setCmdCopied(true)
                setTimeout(() => setCmdCopied(false), 2000)
              }}
              title="Copy command"
              className={`flex items-center gap-1 px-2 py-0.5 rounded border text-xs transition-all
                min-h-[36px] sm:min-h-7
                ${cmdCopied
                  ? 'border-ok text-white bg-ok'
                  : 'border-line text-ink3 hover:text-ink hover:border-ink'}`}
            >
              {cmdCopied ? <Check size={10} /> : <Copy size={10} />}
              {cmdCopied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <span className="text-ink3 text-xs flex flex-wrap items-center gap-1.5">
              Then paste it here, drop the file on this panel, or click Import. JSON, INI and YAML all work.
            </span>
            {importError && (
              <span className="flex items-center gap-1 text-failed text-xs sm:ml-auto">
                <AlertTriangle size={10} />{importError}
              </span>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 relative">
          {groupOrder.map((group) => (
            inventory[group] !== undefined && (
              <GroupRow
                key={group}
                groupName={group}
                hosts={inventory[group]}
                allHosts={allHosts}
                onAddHost={handleAddHost}
                onRemoveHost={handleRemoveHost}
                onRemoveGroup={handleRemoveGroup}
                isAll={group === 'all'}
              />
            )
          ))}

          {/* Add group row */}
          <div className="flex flex-col gap-2 mt-2 sm:flex-row sm:items-center">
            <input
              type="text"
              value={newGroup}
              onChange={(e) => setNewGroup(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddGroup()}
              placeholder="new group name…"
              className="flex-1 bg-panel2 border border-line focus:border-signal
                rounded px-2 py-1 text-xs text-ink2
                outline-none transition-colors placeholder:text-ink3"
            />
            <button
              onClick={handleAddGroup}
              disabled={!newGroup.trim() || !!inventory[newGroup.trim()]}
              className="flex items-center gap-1 px-3 py-1 rounded border border-line
                text-xs text-ink3 hover:text-ink hover:border-ink min-h-[36px] sm:min-h-7
                disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            >
              <Plus size={10} />
              Add Group
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

// ── Host detail modal ─────────────────────────────────────────────────────────────

// ── Host detail sidebar ──────────────────────────────────────────────────────────

function HostDetailSidebar({ host, hostvars, inventory, onClose, onGroupClick }) {
  const attrs = hostvars?.[host] ?? {}
  const entries = Object.entries(attrs)
  const [copiedKey, setCopiedKey] = useState(null)
  const [isMobile, setIsMobile] = useState(() => globalThis.innerWidth < 768)

  useEffect(() => {
    const mq = globalThis.matchMedia('(max-width: 767px)')
    const handler = (e) => setIsMobile(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  const copyValue = useCallback((k, v) => {
    navigator.clipboard?.writeText(String(v))
    setCopiedKey(k)
    setTimeout(() => setCopiedKey(null), 2000)
  }, [])

  const groups = useMemo(
    () => Object.entries(inventory)
      .filter(([g, hosts]) => g !== 'all' && hosts.includes(host))
      .map(([g]) => g)
      .sort(),
    [host, inventory]
  )

  const content = (
    <>
      {/* Header */}
      <div className="px-4 py-3 border-b border-line flex items-center gap-2 shrink-0 bg-panel2">
        <Server size={13} className="text-ink2 shrink-0" />
        <span className="text-ink font-mono font-bold text-sm flex-1 truncate" title={host}>{host}</span>
        <button
          onClick={onClose}
          className="text-ink3 hover:text-ink transition-colors rounded p-0.5 hover:bg-line"
          title="Close (Esc)"
        >
          <X size={13} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Group membership */}
        <div className="px-4 py-3 border-b border-line">
          <p className="text-xs text-ink2 mb-2">Member of</p>
          {groups.length === 0 ? (
            <span className="text-ink3 text-xs italic">no groups</span>
          ) : (
            <div className="flex flex-wrap gap-1">
              {groups.map((g) => (
                <button
                  key={g}
                  onClick={() => onGroupClick?.(g)}
                  title={`Add "${g}" to limit filter`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-xs
                    bg-panel2 border border-line text-ink2
                    hover:border-signal hover:text-signalink hover:bg-signalsoft min-h-[32px] sm:min-h-7
                    transition-all cursor-pointer"
                >
                  <Users size={8} className="text-ink2 shrink-0" />
                  {g}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Host variables */}
        <div className="px-4 py-3">
          <p className="text-xs text-ink2 mb-3">Host variables</p>
          {entries.length === 0 ? (
            <p className="text-ink3 text-xs leading-relaxed">
              No variables. Import an inventory that has host vars, such as the JSON from ansible-inventory --list, to see <code className="text-ink3">_meta.hostvars</code>.
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {entries.map(([k, v]) => (
                <div key={k}>
                  <p className="text-xs font-mono text-ink2 mb-0.5">{k}</p>
                  <div className="bg-panel2 border border-line rounded px-2.5 py-1.5 flex items-center gap-2 group">
                    <span className="text-xs font-mono text-signalink break-all flex-1">{String(v)}</span>
                    <button
                      onClick={() => copyValue(k, v)}
                      title="Copy value"
                      className={`shrink-0 transition-colors ${
                        copiedKey === k ? 'text-ok' : 'text-ink3 hover:text-signalink'
                      }`}
                    >
                      {copiedKey === k ? <Check size={10} /> : <Copy size={10} />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )

  // Desktop: render inline as a sidebar panel in the flex row
  if (!isMobile) {
    return (
      <div className="w-64 shrink-0 border-l border-line flex flex-col overflow-hidden">
        {content}
      </div>
    )
  }

  // Mobile: portal to body so fixed positioning isn't broken by overflow-y-auto ancestors
  return createPortal(
    <>
      <button
        aria-label="Close host details"
        className="fixed inset-0 z-30 bg-sign/50 "
        onClick={onClose}
      />
      <div className="fixed inset-x-0 bottom-0 z-40 max-h-[65vh] rounded-t-sm border border-line bg-panel flex flex-col overflow-hidden animate-drawer">
        {content}
      </div>
    </>,
    document.body
  )
}

// ── Limit autocomplete input ───────────────────────────────────────────────────

function LimitInput({ value, onChange, inventory, dataTour }) {
  const [showSugg, setShowSugg] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef(null)

  const allGroups = useMemo(() => Object.keys(inventory).sort(), [inventory])
  const allHosts  = useMemo(() => [...new Set(Object.values(inventory).flat())].sort(), [inventory])

  // The part after the last operator is what the user is typing now.
  const currentToken = useMemo(() => {
    const m = value.match(/(?:^|[:|!&,])([^:|!&,]*)$/)
    return m ? m[1] : ''
  }, [value])

  const suggestions = useMemo(() => {
    if (!currentToken) return []
    const q = currentToken.toLowerCase()
    const groups = allGroups
      .filter((g) => g.toLowerCase().startsWith(q))
      .map((g) => ({ name: g, kind: 'group' }))
    const hosts = allHosts
      .filter((h) => h.toLowerCase().startsWith(q) && !allGroups.includes(h))
      .map((h) => ({ name: h, kind: 'host' }))
    return [...groups, ...hosts].slice(0, 14)
  }, [currentToken, allGroups, allHosts])

  const apply = useCallback((name) => {
    const next = value.replace(/([^:|!&,]*)$/, name)
    onChange(next)
    setShowSugg(false)
    inputRef.current?.focus()
  }, [value, onChange])

  const handleKeyDown = (e) => {
    if (!showSugg || suggestions.length === 0) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx((i) => Math.min(i + 1, suggestions.length - 1)) }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)) }
    if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); apply(suggestions[activeIdx]?.name ?? '') }
    if (e.key === 'Escape')    { setShowSugg(false) }
  }

  return (
    <div data-tour={dataTour} className="relative flex-1">
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => { onChange(e.target.value); setShowSugg(true); setActiveIdx(0) }}
        onKeyDown={handleKeyDown}
        onFocus={() => { setShowSugg(true); setActiveIdx(0) }}
        onBlur={() => setTimeout(() => setShowSugg(false), 150)}
        placeholder="e.g. web:&production  or  web-0*  or  all:!staging"
        className="w-full bg-panel2 border border-line focus:border-signal
          rounded px-3 py-1.5 text-xs text-ink
          outline-none transition-colors placeholder:text-ink3"
      />
      {showSugg && suggestions.length > 0 && (
        <div className="absolute top-full left-0 right-0 z-30 mt-1 rounded border border-line bg-panel shadow-lg overflow-hidden">
          {suggestions.map((s, i) => (
            <button
              key={s.name}
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => { e.preventDefault(); apply(s.name) }}
              onMouseMove={() => { if (i !== activeIdx) setActiveIdx(i) }}
              className={`w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left
                ${i === activeIdx ? 'bg-signal text-onsignal' : 'text-ink2'}`}
            >
              <span className={`text-xs px-1.5 py-px rounded font-bold
                ${s.kind === 'group' ? 'bg-sign text-signink' : 'bg-panel2 text-ink3'}`}>
                {s.kind === 'group' ? 'G' : 'H'}
              </span>
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Host result badge ─────────────────────────────────────────────────────────────


function MatchedHostBadge({ name, matched, hasHostvars, onClick, style }) {
  return (
    <button
      onClick={onClick}
      style={style}
      title={hasHostvars ? 'Click to view host attributes' : name}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-xs border transition-colors
        min-h-[34px] sm:min-h-7
        ${matched
          ? 'bg-signalsoft border-signal text-signalink hover:bg-signal hover:text-onsignal'
          : 'bg-panel2 border-line text-ink3 line-through hover:border-line2'
        }
        ${hasHostvars ? 'cursor-pointer' : 'cursor-default'}`}
    >
      {matched ? <CheckCircle2 size={9} /> : <XCircle size={9} />}
      {name}
      {hasHostvars && <Server size={8} className="opacity-40 ml-0.5" />}
    </button>
  )
}

// ── Group result card ────────────────────────────────────────────────────────

const EXAMPLE_PATTERNS = [
  { pattern: 'web',              desc: 'single group' },
  { pattern: 'web:db',           desc: 'union' },
  { pattern: 'production:&web',  desc: 'intersection' },
  { pattern: 'all:!staging',     desc: 'exclude group' },
  { pattern: 'web-0*',           desc: 'wildcard' },
  { pattern: 'web-01,db-01',     desc: 'comma list' },
]

function GroupResultCard({ groupName, groupHosts, matchedSet, limit, hostvars, onHostClick }) {
  const hasLimit = limit && limit.trim()
  const matchCount = groupHosts.filter((h) => matchedSet.has(h)).length

  const isFullMatch = matchCount === groupHosts.length
  const isNoMatch   = matchCount === 0
  const isPartial   = !isFullMatch && !isNoMatch

  let borderColor = 'border-line'
  if (hasLimit) {
    if (isFullMatch && groupHosts.length > 0) borderColor = 'border-signal'
    else if (isNoMatch && groupHosts.length > 0) borderColor = 'border-line'
    else if (isPartial) borderColor = 'border-signal/50'
  }

  return (
    <div className={`rounded border ${borderColor} bg-panel2 p-3 mb-2`}>
      <div className="flex items-center gap-2 mb-2">
        <Users size={11} className="text-ink2 shrink-0" />
        <span className="text-ink font-mono text-sm font-bold">{groupName}</span>
        {hasLimit && groupHosts.length > 0 && (
          <span className={`ml-auto text-xs
            ${isFullMatch ? 'text-signalink font-bold' : isNoMatch ? 'text-ink3' : 'text-signalink'}`}
          >
            {matchCount}/{groupHosts.length} matched
          </span>
        )}
        {!hasLimit && (
          <span className="ml-auto text-ink3 text-xs">
            {groupHosts.length} host{groupHosts.length !== 1 ? 's' : ''}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {groupHosts.length === 0 && (
          <span className="text-ink3 text-xs italic">empty</span>
        )}
        {groupHosts.map((h) => (
          <MatchedHostBadge
            key={h}
            name={h}
            matched={!hasLimit || matchedSet.has(h)}
            hasHostvars={!!(hostvars?.[h] && Object.keys(hostvars[h]).length > 0)}
            onClick={() => onHostClick?.(h)}
          />
        ))}
      </div>
    </div>
  )
}

function LimitTester({ inventory, hostvars, selectedHost, onHostClick, limit, onLimitChange }) {
  const [showRef, setShowRef] = useState(false)

  // Also support comma-separated (ansible accepts both : and ,)
  const normalisedLimit = limit.replace(/,/g, ':')

  const matchedSet = useMemo(() => {
    if (!normalisedLimit.trim()) return null
    return matchHostPattern(normalisedLimit, inventory)
  }, [normalisedLimit, inventory])

  const allHosts = useMemo(() => [...new Set(Object.values(inventory).flat())].sort(), [inventory])

  const totalMatched = matchedSet ? matchedSet.size : allHosts.length

  const groupOrder = ['all', ...Object.keys(inventory).filter((g) => g !== 'all').sort()]

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Section header */}
      <div className="px-4 py-3 border-b border-line flex items-center gap-2 shrink-0">
        <Filter size={14} className="text-ink2" />
        <span className="text-ink text-sm font-bold flex-1">
          --limit tester
        </span>
        {matchedSet && (
          <span className={`text-xs ${totalMatched === 0 ? 'text-failed font-bold' : 'text-signalink font-bold'}`}>
            {totalMatched} / {allHosts.length} host{allHosts.length !== 1 ? 's' : ''} matched
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {/* Pattern input */}
        <div className="mb-4">
          <label className="block text-xs text-ink2 mb-1.5">
            Pattern
          </label>
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <code className="text-ink3 text-xs font-mono shrink-0">--limit</code>
            <LimitInput
              value={limit}
              onChange={onLimitChange}
              inventory={inventory}
              dataTour="limit-input"
            />
            {limit && (
              <button
                onClick={() => onLimitChange('')}
                className="text-xs text-ink3 hover:text-ink2 transition-colors"
              >
                clear
              </button>
            )}
          </div>

          {/* Zero-match warning */}
          {matchedSet && totalMatched === 0 && (
            <div className="mt-2 flex items-center gap-1.5 text-failed text-xs">
              <AlertTriangle size={11} />
              No hosts match. Ansible would skip the play with "no hosts matched".
            </div>
          )}
        </div>

        
        <div className="mb-4 rounded border border-line overflow-hidden">
          <button
            onClick={() => setShowRef((v) => !v)}
            className="w-full flex items-center gap-2 px-3 py-2 bg-panel2 hover:bg-panel2 transition-colors text-left"
          >
            <ChevronRight size={12} className={`text-ink3 transition-transform ${showRef ? 'rotate-90' : ''}`} />
            <span className="text-xs text-ink2">Pattern examples</span>
          </button>

          {showRef && (
            <div className="px-3 pb-3 bg-panel2 flex flex-col gap-3 pt-2">
              {/* Examples */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {EXAMPLE_PATTERNS.map(({ pattern, desc }) => (
                  <button
                    key={pattern}
                    onClick={() => onLimitChange(pattern)}
                    className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded border text-xs text-left transition-all
                      ${limit === pattern
                        ? 'border-signal bg-signal text-onsignal'
                        : 'border-line bg-panel2 text-ink2 hover:border-line2 hover:text-ink'
                      }`}
                  >
                    <span>{pattern}</span>
                    <span className="text-ink3 text-xs">{desc}</span>
                  </button>
                ))}
              </div>

              {/* Syntax reference */}
              <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs border-t border-line pt-2">
                <code className="font-bold text-ink">group1:group2</code><span className="text-ink2">in either group</span>
                <code className="font-bold text-ink">group1:&amp;group2</code><span className="text-ink2">in both groups</span>
                <code className="font-bold text-ink">group1:!group2</code><span className="text-ink2">in group1 but not group2</span>
                <code className="font-bold text-ink">web-0*</code><span className="text-ink2">wildcard match on host names</span>
                <code className="font-bold text-ink">all</code><span className="text-ink2">every host in the inventory</span>
                <code className="font-bold text-ink">host1,host2</code><span className="text-ink2">comma-separated explicit hosts</span>
              </div>
            </div>
          )}
        </div>

        {/* Per-group breakdown */}
        <div data-tour="limit-results">
        <div className="text-xs text-ink2 mb-2">
          Groups
        </div>
        {groupOrder.map((group) => (
          inventory[group] !== undefined && (
            <GroupResultCard
              key={group}
              groupName={group}
              groupHosts={inventory[group]}
              matchedSet={matchedSet ?? new Set(allHosts)}
              limit={limit}
              hostvars={hostvars}
              onHostClick={onHostClick}
            />
          )
        ))}
        </div>
      </div>
    </div>
  )
}

// ── Page root ────────────────────────────────────────────────────────────────

const LS_INVENTORY = 'ansible101:inventory'
const LS_HOSTVARS  = 'ansible101:hostvars'

function loadInventory() {
  try {
    const raw = localStorage.getItem(LS_INVENTORY)
    if (raw) return JSON.parse(raw)
  } catch {}
  return DEFAULT_INVENTORY
}

function loadHostvars() {
  try {
    const raw = localStorage.getItem(LS_HOSTVARS)
    if (raw) return JSON.parse(raw)
  } catch {}
  return {}
}

export default function InventoryLab({ initialShareState = null, onShareStateChange, onSyncToPlaybook }) {
  const [inventory, setInventoryRaw] = useState(() => initialShareState?.inventory ?? loadInventory())
  const [hostvars, setHostvarsRaw]   = useState(() => initialShareState?.hostvars ?? loadHostvars())
  const [selectedHost, setSelectedHost] = useState(null)
  const [limit, setLimit] = useState(() => initialShareState?.limit ?? '')
  const lastEmitted = useRef(null)

  // Only reload when the state comes from outside (a shared link or a
  // dropped inventory), not when it's our own update echoing back.
  useEffect(() => {
    if (!initialShareState || initialShareState === lastEmitted.current) return
    setInventoryRaw(initialShareState.inventory ?? DEFAULT_INVENTORY)
    setHostvarsRaw(initialShareState.hostvars ?? {})
    setLimit(initialShareState.limit ?? '')
    setSelectedHost(null)
  }, [initialShareState])

  const handleGroupClick = useCallback((g) => {
    setLimit((prev) => prev ? prev + ':' + g : g)
  }, [])

  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') setSelectedHost(null) }
    globalThis.addEventListener('keydown', handler)
    return () => globalThis.removeEventListener('keydown', handler)
  }, [])

  const setInventory = useCallback((updater) => {
    setInventoryRaw((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      try { localStorage.setItem(LS_INVENTORY, JSON.stringify(next)) } catch {}
      return next
    })
  }, [])

  const setHostvars = useCallback((updater) => {
    setHostvarsRaw((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      try { localStorage.setItem(LS_HOSTVARS, JSON.stringify(next)) } catch {}
      return next
    })
  }, [])

  useEffect(() => {
    const next = { inventory, hostvars, limit }
    lastEmitted.current = next
    onShareStateChange?.(next)
  }, [inventory, hostvars, limit, onShareStateChange])

  return (
    <div className="flex flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
      
      <div data-tour="inventory-editor" className="w-full h-[50vh] shrink-0 border-b border-line overflow-hidden flex flex-col relative md:h-auto md:w-[40%] md:min-w-[280px] md:border-b-0 md:border-r">
        <InventoryEditor
          inventory={inventory}
          hostvars={hostvars}
          onInventoryChange={setInventory}
          onHostvarsChange={setHostvars}
          onSyncToPlaybook={onSyncToPlaybook}
        />
      </div>

      
      <div className="flex-1 h-[45vh] shrink-0 overflow-hidden flex flex-col min-w-0 md:h-auto md:min-h-0">
        <LimitTester
          inventory={inventory}
          hostvars={hostvars}
          selectedHost={selectedHost}
          onHostClick={setSelectedHost}
          limit={limit}
          onLimitChange={setLimit}
        />
      </div>

      
      {selectedHost && (
        <HostDetailSidebar
          host={selectedHost}
          hostvars={hostvars}
          inventory={inventory}
          onClose={() => setSelectedHost(null)}
          onGroupClick={handleGroupClick}
        />
      )}
    </div>
  )
}
