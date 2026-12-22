/**
 * Searchable combobox shared by ResolveView's inventory/host
 * pickers and App.jsx's playbook switcher. A flat list of options can get
 * long (many hosts, many playbooks in a project) so this swaps a native
 * <select> for a type-to-filter popover instead of a giant scroll list.
 */
/* eslint-disable react/prop-types */
import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback, useId } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Search, Check } from 'lucide-react'

const MENU_WIDTH = 340
const LIST_MAX = 300

/** Where the menu goes: below the trigger, or above it when there's more room there. */
function placement(rect) {
  const below = globalThis.innerHeight - rect.bottom - 12
  const above = rect.top - 12
  const up = below < 220 && above > below
  const room = Math.max(120, up ? above : below)
  const horizontal = rect.left + MENU_WIDTH > globalThis.innerWidth - 8
    ? { right: Math.max(8, globalThis.innerWidth - rect.right) }
    : { left: Math.max(8, rect.left) }
  return {
    style: { position: 'fixed', minWidth: rect.width, ...horizontal, ...(up ? { bottom: globalThis.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }) },
    // The search row is about 34px; the list gets the rest.
    listMax: Math.min(LIST_MAX, room - 40),
  }
}

// isCode: whether an option's label is code (a path, a host) and so set in mono; prose labels and the placeholder are in the UI font.
export default function Select({ icon: Icon, value, onChange, options, getLabel = (o) => o, getValue = (o) => o, getGroup = null, placeholder, ariaLabel, isCode = () => true }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [rect, setRect] = useState(null)
  const triggerRef = useRef(null)
  const inputRef = useRef(null)
  const popoverRef = useRef(null)
  const listRef = useRef(null)
  const uid = useId()

  const selected = useMemo(() => options.find((o) => getValue(o) === value), [options, value, getValue])

  const filtered = useMemo(() => {
    if (!query.trim()) return options
    const q = query.toLowerCase()
    return options.filter((o) => getLabel(o).toLowerCase().includes(q))
  }, [options, query, getLabel])

  const close = useCallback((focusTrigger = true) => {
    setOpen(false); setQuery(''); setActiveIndex(0)
    if (focusTrigger) triggerRef.current?.focus()
  }, [])

  const openPopover = useCallback(() => {
    if (options.length === 0) return
    const r = triggerRef.current?.getBoundingClientRect()
    if (r) setRect(r)
    setActiveIndex(Math.max(0, options.findIndex((o) => getValue(o) === value)))
    setOpen(true)
  }, [options, value, getValue])

  useEffect(() => {
    if (!open) return undefined
    // On touch screens, focusing the search box would pop the on-screen
    // keyboard up over the list; tap the box to search instead.
    if (globalThis.matchMedia?.('(pointer: coarse)').matches) popoverRef.current?.focus()
    else inputRef.current?.focus()
    const onDown = (e) => {
      if (popoverRef.current?.contains(e.target) || triggerRef.current?.contains(e.target)) return
      close(false)
    }
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
    // Scrolling the list itself must not close the menu. When the page or a
    // panel scrolls, the menu follows its trigger, and closes only once the
    // trigger has scrolled out of sight.
    const follow = (e) => {
      if (e?.target && popoverRef.current?.contains(e.target)) return
      const r = triggerRef.current?.getBoundingClientRect()
      if (!r || r.bottom < 0 || r.top > globalThis.innerHeight) { close(false); return }
      setRect(r)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('scroll', follow, true)
    globalThis.addEventListener('resize', follow)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('scroll', follow, true)
      globalThis.removeEventListener('resize', follow)
    }
  }, [open, close])

  // Keep the active option in view while moving through the list by keyboard.
  useLayoutEffect(() => {
    if (!open) return
    listRef.current?.querySelector(`[data-i="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex])

  const choose = useCallback((o) => { onChange(getValue(o)); close() }, [onChange, getValue, close])

  const onInputKeyDown = useCallback((e) => {
    const last = filtered.length - 1
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex((i) => Math.min(i + 1, last)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'PageDown') { e.preventDefault(); setActiveIndex((i) => Math.min(i + 8, last)) }
    else if (e.key === 'PageUp') { e.preventDefault(); setActiveIndex((i) => Math.max(i - 8, 0)) }
    else if (e.key === 'Home' && !query) { e.preventDefault(); setActiveIndex(0) }
    else if (e.key === 'End' && !query) { e.preventDefault(); setActiveIndex(last) }
    else if (e.key === 'Enter') { e.preventDefault(); if (filtered[activeIndex]) choose(filtered[activeIndex]) }
    else if (e.key === 'Tab') close(false)
  }, [filtered, activeIndex, choose, close, query])

  const disabled = options.length === 0
  const label = selected ? getLabel(selected) : (placeholder ?? '')
  const place = open && rect ? placement(rect) : null
  const optionId = (i) => `${uid}-o${i}`

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => (open ? close() : openPopover())}
        title={ariaLabel && label ? `${ariaLabel}: ${label}` : (ariaLabel ?? label)}
        aria-label={ariaLabel ? (label ? `${ariaLabel}: ${label}` : ariaLabel) : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex h-10 items-center md:h-7 gap-1.5 rounded border border-line bg-panel2 px-2 min-w-0 max-w-[200px] text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-signal
          ${disabled ? 'opacity-60 cursor-default' : 'hover:border-line2'} ${open ? 'border-signal' : ''}`}
      >
        <Icon size={12} className="text-ink3 shrink-0" />
        <span className={`text-xs text-ink truncate min-w-0 flex-1 ${selected && isCode(selected) ? 'font-mono' : ''}`}>{label}</span>
        {!disabled && <ChevronDown size={11} className={`text-ink3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />}
      </button>

      {place && createPortal(
        <div
          ref={popoverRef}
          tabIndex={-1}
          style={{ ...place.style, maxWidth: MENU_WIDTH, outline: 'none' }}
          className="z-50 w-max rounded border border-line bg-panel shadow-lg overflow-hidden flex flex-col"
        >
          <div className="flex items-center gap-1.5 border-b border-line px-2 py-1.5 shrink-0">
            <Search size={11} className="text-ink3 shrink-0" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActiveIndex(0) }}
              onKeyDown={onInputKeyDown}
              role="combobox"
              aria-expanded="true"
              aria-controls={`${uid}-list`}
              aria-activedescendant={filtered[activeIndex] ? optionId(activeIndex) : undefined}
              aria-label={`Search ${ariaLabel ?? 'options'}`}
              placeholder={`Search ${options.length} option${options.length === 1 ? '' : 's'}…`}
              className="bg-transparent text-xs text-ink outline-none w-full placeholder:text-ink3"
            />
          </div>
          <div
            ref={listRef}
            id={`${uid}-list`}
            role="listbox"
            aria-label={ariaLabel}
            style={{ maxHeight: place.listMax }}
            className="overflow-y-auto overscroll-contain py-1"
          >
            {filtered.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-ink3">No matches</p>
            ) : (
              filtered.map((o, i) => {
                const v = getValue(o)
                const isSelected = v === value
                const isActive = i === activeIndex
                const group = getGroup?.(o)
                const newGroup = group && (i === 0 || group !== getGroup(filtered[i - 1]))
                const text = getLabel(o)
                return (
                  <React.Fragment key={v}>
                  {newGroup && <p role="presentation" className={`px-2.5 pb-1 text-xs font-bold text-ink3 ${i ? 'mt-1 border-t border-line pt-2' : 'pt-1'}`}>{group}</p>}
                  <button
                    type="button"
                    role="option"
                    id={optionId(i)}
                    data-i={i}
                    tabIndex={-1}
                    aria-selected={isSelected}
                    title={text}
                    onMouseMove={() => { if (!isActive) setActiveIndex(i) }}
                    onClick={() => choose(o)}
                    className={`flex w-full items-center gap-2 text-left px-2.5 min-h-[44px] py-2 md:min-h-0 md:py-1.5 text-xs ${isCode(o) ? 'font-mono' : ''}
                      ${isActive ? 'bg-signalsoft text-ink' : 'text-ink2'}
                      ${isSelected ? 'font-bold' : ''}`}
                  >
                    <span className="min-w-0 flex-1 truncate">{text}</span>
                    {isSelected && <Check size={12} className="shrink-0 text-ink" aria-hidden="true" />}
                  </button>
                  </React.Fragment>
                )
              })
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
