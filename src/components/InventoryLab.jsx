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
import { matchHostPattern, splitPattern } from '../lib/ansibleLimit'
import { mergeInventories } from '../lib/parseInventory'
import { useInventoryImport, ExportCommand, ImportButton, ImportHint, ImportModal, smallBtn } from './InventoryImport'

// ── Default sandbox inventory ────────────────────────────────────────────────
const DEFAULT_INVENTORY = {
  all:        ['web-01', 'web-02', 'db-01', 'db-02', 'cache-01'],
  web:        ['web-01', 'web-02'],
  db:         ['db-01', 'db-02'],
  cache:      ['cache-01'],
  production: ['web-01', 'db-01', 'cache-01'],
  staging:    ['web-02', 'db-02'],
}

// A quieter text button beside the one outlined action (same height as smallBtn).
const quietBtn = 'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-sm px-2 text-xs text-ink2 hover:bg-panel2 hover:text-ink sm:h-8'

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
          // One click; the line that appears can undo it.
          <button
            type="button"
            onClick={() => onRemoveGroup(groupName)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-sm text-ink3 transition-colors hover:bg-panel hover:text-failed md:h-7 md:w-7"
            title="Remove group"
            aria-label={`Remove group ${groupName}`}
          >
            <Trash2 size={12} />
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
              aria-label={`Host to add to ${groupName}`}
              placeholder="Host name"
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
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function InventoryEditor({ inventory, hostvars, onInventoryChange, onHostvarsChange, onSyncToPlaybook, onUndoable }) {
  // Everything that takes something away offers the inventory as it was.
  const offerUndo = (text, code) => onUndoable?.({ text, code, action: 'Undo', run: () => { onInventoryChange(inventory); onHostvarsChange(hostvars) } })
  const [newGroup, setNewGroup]       = useState('')
  const [pending, setPending]         = useState(null)
  const imp = useInventoryImport(setPending)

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

  const handleReset = () => {
    offerUndo('Went back to the example inventory')
    onInventoryChange(DEFAULT_INVENTORY); onHostvarsChange({})
  }

  const handleConfirm = useCallback((mode) => {
    if (!pending) return
    onInventoryChange((prev) => mergeInventories(prev, pending.groups, mode))
    if (mode === 'replace') {
      offerUndo('Replaced the inventory')
      onHostvarsChange(pending.hostvars ?? {})
    } else {
      onHostvarsChange((prev) => ({ ...prev, ...(pending.hostvars ?? {}) }))
    }
    setPending(null)
  }, [pending, onInventoryChange, onHostvarsChange, inventory, hostvars]) // eslint-disable-line react-hooks/exhaustive-deps

  const groupOrder = ['all', ...Object.keys(inventory).filter((g) => g !== 'all').sort()]
  // Imported or edited: anything other than the example inventory.
  const edited = JSON.stringify(inventory) !== JSON.stringify(DEFAULT_INVENTORY) || Object.keys(hostvars ?? {}).length > 0
  const [showExport, setShowExport] = useState(false)

  return (
    <>
      {pending && (
        <ImportModal
          parsed={pending.groups}
          format={pending.format}
          question="What would you like to do with your existing inventory?"
          actions={[{ label: 'Replace', onClick: () => handleConfirm('replace') }, { label: 'Append', onClick: () => handleConfirm('append'), primary: true }]}
          onCancel={() => setPending(null)}
        />
      )}

      <div
        className={`flex flex-col h-full overflow-hidden transition-colors
          ${imp.isDragging ? 'bg-signalsoft' : ''}`}
        {...imp.dropProps}
        onPaste={imp.onPaste}
      >
        {/* Drag overlay */}
        {imp.isDragging && (
          <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
            <div className="rounded-sm border-2 border-dashed border-signal bg-panel px-8 py-6 flex flex-col items-center gap-2">
              <Upload size={24} className="text-ink2" />
              <span className="text-ink text-sm font-bold">Drop inventory file</span>
            </div>
          </div>
        )}

        {/* Section header */}
        <div className="px-4 py-3 border-b border-line flex flex-wrap items-center gap-x-2 gap-y-1 shrink-0">
          <Server size={14} className="text-ink2" />
          <span className="text-ink text-sm font-bold flex-1">
            Inventory
          </span>
          <span className="text-ink3 text-xs whitespace-nowrap">{allHosts.length} host{allHosts.length !== 1 ? 's' : ''}</span>
          {/* One outlined action (Import); the others are quieter text buttons. */}
          {allHosts.length > 0 && (
            <button
              onClick={() => onSyncToPlaybook?.({ inventory, hostvars })}
              title="Add this inventory to the Playbook project so it resolves real group_vars/host_vars"
              className={quietBtn}
            >
              <ArrowRightLeft size={12} />
              Use in playbook
            </button>
          )}
          <button
            onClick={handleReset}
            title="Go back to the example inventory"
            className={quietBtn}
          >
            <RefreshCw size={12} />
            Reset
          </button>
          <ImportButton imp={imp} tour="inventory-import" />
        </div>

        {/* Command hint + import bar. Once the inventory is the person's own, the command folds away. */}
        <div className="px-4 py-2 border-b border-line bg-panel flex flex-col gap-1.5 shrink-0">
          {edited && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setShowExport((s) => !s)} aria-expanded={showExport}
                className="inline-flex items-center gap-1 text-xs text-ink2 hover:text-ink">
                {showExport ? <ChevronDown size={12} /> : <ChevronRight size={12} />} How to export from Ansible
              </button>
              {!showExport && imp.error && <span className="flex items-center gap-1 text-failed text-xs sm:ml-auto"><AlertTriangle size={10} />{imp.error}</span>}
            </div>
          )}
          {(!edited || showExport) && (
            <>
              <ExportCommand command="ansible-inventory -i <source> --list > inventory.json" />
              <ImportHint imp={imp} />
            </>
          )}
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
                onRemoveHost={(g, h) => { offerUndo(g === 'all' ? 'Removed' : `Removed from ${g}:`, h); handleRemoveHost(g, h) }}
                onRemoveGroup={(g) => { offerUndo('Removed group', g); handleRemoveGroup(g) }}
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
              aria-label="New group name"
              placeholder="New group name"
              className="h-9 flex-1 rounded-sm border-2 border-line2 bg-panel px-2.5 text-sm text-ink outline-none placeholder:text-ink3 focus:border-signal sm:h-8"
            />
            <button
              onClick={handleAddGroup}
              disabled={!newGroup.trim() || !!inventory[newGroup.trim()]}
              className={smallBtn}
            >
              <Plus size={12} />
              Add group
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

function LimitInput({ value, onChange, inventory, dataTour, onListOpen }) {
  const [showSugg, setShowSugg] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  // Down arrow reopens the list after an exact name closed it.
  const [forceOpen, setForceOpen] = useState(false)
  const inputRef = useRef(null)
  const wrapRef = useRef(null)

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

  // Once the name is typed in full, the list would only cover the answer below.
  const exact = suggestions.some((s) => s.name === currentToken)
  const listOpen = showSugg && suggestions.length > 0 && (!exact || forceOpen)
  useEffect(() => { onListOpen?.(listOpen) }, [listOpen, onListOpen])
  // A tap elsewhere closes it, even where the tap doesn't take the focus (a phone with its keyboard put away).
  useEffect(() => {
    if (!listOpen) return undefined
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) { setShowSugg(false); setForceOpen(false) } }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [listOpen])

  const apply = useCallback((name) => {
    const next = value.replace(/([^:|!&,]*)$/, name)
    onChange(next)
    setShowSugg(false)
    inputRef.current?.focus()
  }, [value, onChange])

  const handleKeyDown = (e) => {
    if (e.key === 'Escape' && listOpen) { e.preventDefault(); setShowSugg(false); setForceOpen(false); return }
    if (!listOpen) {
      if (e.key === 'ArrowDown' && suggestions.length > 0) { e.preventDefault(); setShowSugg(true); setForceOpen(true); setActiveIdx(0) }
      return
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx((i) => Math.min(i + 1, suggestions.length - 1)) }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)) }
    if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); apply(suggestions[activeIdx]?.name ?? ''); setForceOpen(false) }
  }

  return (
    <div ref={wrapRef} data-tour={dataTour} className="relative flex-1">
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => { onChange(e.target.value); setShowSugg(true); setForceOpen(false); setActiveIdx(0) }}
        onKeyDown={handleKeyDown}
        onFocus={() => { setShowSugg(true); setActiveIdx(0) }}
        onBlur={() => setTimeout(() => setShowSugg(false), 150)}
        role="combobox"
        aria-label="--limit pattern"
        aria-autocomplete="list"
        aria-expanded={listOpen}
        aria-controls="limit-suggestions"
        aria-activedescendant={listOpen ? `limit-suggestion-${activeIdx}` : undefined}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="web:&production, web-0*, all:!staging"
        className="w-full font-mono bg-panel2 border border-line focus:border-signal
          rounded pl-3 pr-10 py-1.5 text-xs text-ink min-h-10 md:min-h-0
          outline-none transition-colors placeholder:text-ink3"
      />
      {value && (
        <button type="button" onClick={() => { onChange(''); inputRef.current?.focus() }} aria-label="Clear the pattern" title="Clear" className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-sm text-ink3 hover:text-ink md:w-8">
          <X size={14} />
        </button>
      )}
      {listOpen && (
        <div id="limit-suggestions" role="listbox" aria-label="Groups and hosts" className="absolute top-full left-0 right-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-sm border-2 border-ink bg-panel shadow-[0_12px_28px_-10px_rgb(0_0_0/0.4)]">
          {suggestions.map((s, i) => (
            <button
              key={s.name}
              type="button"
              id={`limit-suggestion-${i}`}
              role="option"
              aria-selected={i === activeIdx}
              tabIndex={-1}
              onMouseDown={(e) => { e.preventDefault(); apply(s.name) }}
              onMouseMove={() => { if (i !== activeIdx) setActiveIdx(i) }}
              className={`w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left
                ${i === activeIdx ? 'bg-signal text-onsignal' : 'text-ink2'}`}
            >
              <span className="min-w-0 flex-1 truncate font-mono" title={s.name}>{s.name}</span>
              <span className={i === activeIdx ? 'text-onsignal' : 'text-ink3'}>{s.kind}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Host result badge ─────────────────────────────────────────────────────────────


// Blue only when a pattern is typed and hits this host; before that, hosts are just listed.
function MatchedHostBadge({ name, matched, hasHostvars, onClick, style, neutral = false }) {
  return (
    <button
      onClick={onClick}
      style={style}
      title={hasHostvars ? 'Click to view host attributes' : name}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm font-mono text-xs border transition-colors
        min-h-[34px] sm:min-h-7
        ${neutral
          ? 'bg-panel border-line text-ink hover:border-line2'
          : matched
          ? 'bg-signalsoft border-signal text-signalink hover:bg-signal hover:text-onsignal'
          : 'bg-panel2 border-line text-ink3 line-through hover:border-line2'
        }
        ${hasHostvars ? 'cursor-pointer' : 'cursor-default'}`}
    >
      {neutral ? null : matched ? <CheckCircle2 size={9} /> : <XCircle size={9} />}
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
            neutral={!hasLimit}
            hasHostvars={!!(hostvars?.[h] && Object.keys(hostvars[h]).length > 0)}
            onClick={() => onHostClick?.(h)}
          />
        ))}
      </div>
    </div>
  )
}

function LimitTester({ inventory, hostvars, selectedHost, onHostClick, limit, onLimitChange }) {
  // Examples stay closed unless you opened them last time; the answer comes first.
  const [showRef, setShowRefState] = useState(() => { try { return localStorage.getItem('ansible101:limitExamples') === 'open' } catch { return false } })
  const setShowRef = (fn) => setShowRefState((v) => { const n = typeof fn === 'function' ? fn(v) : fn; try { localStorage.setItem('ansible101:limitExamples', n ? 'open' : 'closed') } catch { /* blocked */ } return n })

  // Also support comma-separated (ansible accepts both : and ,)
  const normalisedLimit = limit.replace(/,/g, ':')

  const matchedSet = useMemo(() => {
    if (!normalisedLimit.trim()) return null
    return matchHostPattern(normalisedLimit, inventory)
  }, [normalisedLimit, inventory])

  const allHosts = useMemo(() => [...new Set(Object.values(inventory).flat())].sort(), [inventory])

  // Parts that name no group (even an empty one) and match no host: Ansible warns
  // "Could not match supplied host pattern, ignoring: prod" and leaves them out.
  const unknownParts = useMemo(() => [...new Set(splitPattern(normalisedLimit).map((p) => p.trim().replace(/^[&!]/, '')).filter(Boolean))]
    .filter((term) => !Object.hasOwn(inventory, term) && matchHostPattern(term, inventory).size === 0), [normalisedLimit, inventory])
  // An unknown "&term" isn't left out: intersecting with nothing leaves nothing.
  const unknownAnd = useMemo(() => new Set(splitPattern(normalisedLimit).map((p) => p.trim()).filter((p) => p.startsWith('&')).map((p) => p.slice(1)).filter((t) => unknownParts.includes(t))), [normalisedLimit, unknownParts])

  // Half a name with suggestions showing isn't a mistake yet: no answer until it's picked, finished or left.
  const [listOpen, setListOpen] = useState(false)
  const pending = listOpen && unknownParts.length > 0
  const shownSet = pending ? null : matchedSet

  const totalMatched = shownSet ? shownSet.size : allHosts.length

  const groupOrder = ['all', ...Object.keys(inventory).filter((g) => g !== 'all').sort()]

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Section header */}
      <div className="px-4 py-3 border-b border-line flex items-center gap-2 shrink-0">
        <Filter size={14} className="text-ink2" />
        <span className="text-ink text-sm font-bold flex-1">
          --limit tester
        </span>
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
              onListOpen={setListOpen}
            />
          </div>

          {/* The answer first: how many, and which. */}
          {shownSet && totalMatched > 0 && (
            <div className="mt-3" aria-live="polite">
              <div className="mb-1.5 text-sm"><span className="text-lg font-bold tabular-nums">{totalMatched}</span> <span className="text-ink2">of {allHosts.length} host{allHosts.length === 1 ? '' : 's'} match</span></div>
              <div className="flex flex-wrap gap-1.5">
                {allHosts.filter((h) => shownSet.has(h)).map((h) => (
                  <MatchedHostBadge key={h} name={h} matched hasHostvars={!!(hostvars?.[h] && Object.keys(hostvars[h]).length > 0)} onClick={() => onHostClick?.(h)} />
                ))}
              </div>
            </div>
          )}
          {/* A part Ansible ignores: orange (needs attention), the words in ink. */}
          {!pending && unknownParts.length > 0 && (
            <p className="mt-2 flex items-start gap-1.5 rounded-sm border border-changed px-2 py-1.5 text-xs text-ink">
              <AlertTriangle size={12} className="mt-0.5 shrink-0 text-changed" />
              <span>{unknownParts.map((u, i) => <React.Fragment key={u}>{i ? ', ' : ''}<code className="font-mono">{u}</code></React.Fragment>)} {unknownParts.length === 1 ? 'isn’t a group or host' : 'aren’t groups or hosts'}. Ansible warns &quot;Could not match supplied host pattern, ignoring&quot;{unknownAnd.size > 0
                ? <>. <code className="font-mono">&amp;{[...unknownAnd][0]}</code> keeps only hosts that are also in it, so it matches nothing and no host is left.</>
                : <> and leaves {unknownParts.length === 1 ? 'it' : 'them'} out.</>}</span>
            </p>
          )}
          {/* No hosts at all: ansible-playbook stops (red icon and border, the words in ink). */}
          {shownSet && totalMatched === 0 && (
            <p className="mt-2 flex items-start gap-1.5 rounded-sm border border-failed px-2 py-1.5 text-xs text-ink">
              <XCircle size={12} className="mt-0.5 shrink-0 text-failed" />
              <span>No hosts match. ansible-playbook stops before the first play: &quot;Specified inventory, host pattern and/or --limit leaves us with no hosts to target.&quot;</span>
            </p>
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
                    <span className="font-mono">{pattern}</span>
                    <span className={limit === pattern ? 'text-onsignal' : 'text-ink3'}>{desc}</span>
                  </button>
                ))}
              </div>

            </div>
          )}
        </div>

        {/* With a pattern: what it hits, group by group. Without one: just the hosts, since the groups are on the left. */}
        <div data-tour="limit-results">
        {!shownSet ? (
          <>
            <div className="mb-2 text-xs text-ink2">{pending ? 'Finish the name, or pick one from the list, to see which hosts it hits.' : `Type a pattern to see which of these ${allHosts.length} hosts it hits. Click a host for its variables.`}</div>
            <div className="flex flex-wrap gap-1.5">
              {allHosts.map((h) => (
                <MatchedHostBadge key={h} name={h} matched neutral hasHostvars={!!(hostvars?.[h] && Object.keys(hostvars[h]).length > 0)} onClick={() => onHostClick?.(h)} />
              ))}
            </div>
          </>
        ) : (
        <>
        <div className="text-xs text-ink2 mb-2">
          By group
        </div>
        {groupOrder.map((group) => (
          inventory[group] !== undefined && (
            <GroupResultCard
              key={group}
              groupName={group}
              groupHosts={inventory[group]}
              matchedSet={shownSet}
              limit={limit}
              hostvars={hostvars}
              onHostClick={onHostClick}
            />
          )
        ))}
        </>
        )}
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

export default function InventoryLab({ initialShareState = null, onShareStateChange, onSyncToPlaybook, onUndoable }) {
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
      
      <div data-tour="inventory-editor" className="order-2 w-full h-[50vh] shrink-0 border-b border-line overflow-hidden flex flex-col relative md:order-none md:h-auto md:w-[40%] md:min-w-[280px] md:border-b-0 md:border-r">
        <InventoryEditor
          inventory={inventory}
          hostvars={hostvars}
          onInventoryChange={setInventory}
          onHostvarsChange={setHostvars}
          onSyncToPlaybook={onSyncToPlaybook}
          onUndoable={onUndoable}
        />
      </div>

      
      <div className="order-1 flex-1 h-[60vh] shrink-0 overflow-hidden flex flex-col min-w-0 border-b border-line md:order-none md:h-auto md:min-h-0 md:border-b-0">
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
