/* eslint-disable react/prop-types */
import React, { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react'
import {
  Heading, Bold, Italic, Strikethrough, Code, SquareCode, Link, List, ListOrdered, Quote, EyeOff,
} from 'lucide-react'
import { renderDiscordMarkdown } from '../lib/discordMarkdown'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const MOD = isMac ? '⌘' : 'Ctrl+'

/**
 * Replace text[start, end) and select [selStart, selEnd) afterwards.
 * Goes through execCommand so the browser's undo (Ctrl+Z) still works;
 * falls back to setting the value directly.
 */
function replaceRange(ta, start, end, text, selStart, selEnd, setValue) {
  ta.focus()
  ta.setSelectionRange(start, end)
  let ok = false
  try { ok = document.execCommand('insertText', false, text) } catch { ok = false }
  if (!ok) setValue(ta.value.slice(0, start) + text + ta.value.slice(end))
  requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(selStart, selEnd) })
}

function wrap(ta, setValue, before, after, placeholder) {
  const { selectionStart: s, selectionEnd: e, value } = ta
  const sel = value.slice(s, e)
  // Already wrapped: unwrap.
  if (sel && value.slice(s - before.length, s) === before && value.slice(e, e + after.length) === after) {
    replaceRange(ta, s - before.length, e + after.length, sel, s - before.length, e - before.length, setValue)
    return
  }
  const inner = sel || placeholder
  replaceRange(ta, s, e, before + inner + after, s + before.length, s + before.length + inner.length, setValue)
}

function prefixLines(ta, setValue, makePrefix, test) {
  const { selectionStart: s, selectionEnd: e, value } = ta
  const lineStart = value.lastIndexOf('\n', s - 1) + 1
  const lineEndIdx = value.indexOf('\n', e)
  const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx
  const lines = value.slice(lineStart, lineEnd).split('\n')
  const all = lines.every((l) => test.test(l))
  const next = lines.map((l, i) => (all ? l.replace(test, '') : makePrefix(i) + l)).join('\n')
  replaceRange(ta, lineStart, lineEnd, next, lineStart, lineStart + next.length, setValue)
}

function codeBlock(ta, setValue) {
  const { selectionStart: s, selectionEnd: e, value } = ta
  const sel = value.slice(s, e) || 'paste code here'
  const needsBreakBefore = s > 0 && value[s - 1] !== '\n'
  const before = `${needsBreakBefore ? '\n' : ''}\`\`\`yaml\n`
  const text = `${before}${sel}\n\`\`\`\n`
  replaceRange(ta, s, e, text, s + before.length, s + before.length + sel.length, setValue)
}

function link(ta, setValue) {
  const { selectionStart: s, selectionEnd: e, value } = ta
  const sel = value.slice(s, e)
  if (/^https?:\/\/\S+$/.test(sel)) {
    const text = `[link text](${sel})`
    replaceRange(ta, s, e, text, s + 1, s + 10, setValue)
    return
  }
  const label = sel || 'link text'
  const text = `[${label}](https://)`
  const urlStart = s + label.length + 3
  replaceRange(ta, s, e, text, urlStart, urlStart + 8, setValue)
}

const TOOLS = [
  { key: 'heading', icon: Heading, label: 'Heading', run: (ta, set) => prefixLines(ta, set, () => '## ', /^#{1,3}\s/) },
  { key: 'bold', icon: Bold, label: 'Bold', shortcut: 'b', run: (ta, set) => wrap(ta, set, '**', '**', 'bold text') },
  { key: 'italic', icon: Italic, label: 'Italic', shortcut: 'i', run: (ta, set) => wrap(ta, set, '*', '*', 'italic text') },
  { key: 'strike', icon: Strikethrough, label: 'Strikethrough', run: (ta, set) => wrap(ta, set, '~~', '~~', 'struck text') },
  'sep',
  { key: 'code', icon: Code, label: 'Inline code', shortcut: 'e', run: (ta, set) => wrap(ta, set, '`', '`', 'code') },
  { key: 'block', icon: SquareCode, label: 'Code block', run: codeBlock },
  { key: 'link', icon: Link, label: 'Link', shortcut: 'k', run: link },
  'sep',
  { key: 'ul', icon: List, label: 'Bulleted list', run: (ta, set) => prefixLines(ta, set, () => '- ', /^\s*[-*]\s/) },
  { key: 'ol', icon: ListOrdered, label: 'Numbered list', run: (ta, set) => prefixLines(ta, set, (i) => `${i + 1}. `, /^\s*\d+\.\s/) },
  { key: 'quote', icon: Quote, label: 'Quote', run: (ta, set) => prefixLines(ta, set, () => '> ', /^>\s?/) },
  { key: 'spoiler', icon: EyeOff, label: 'Spoiler', run: (ta, set) => wrap(ta, set, '||', '||', 'hidden text') },
]

const MarkdownEditor = forwardRef(function MarkdownEditor({ id, value, onChange, maxLength, placeholder, rows = 7 }, ref) {
  const [tab, setTab] = useState('write')
  const taRef = useRef(null)
  useImperativeHandle(ref, () => ({ focus: () => taRef.current?.focus() }))
  const html = useMemo(() => (tab === 'preview' ? renderDiscordMarkdown(value) : ''), [tab, value])

  const run = (tool) => { if (taRef.current) tool.run(taRef.current, onChange) }

  const onKeyDown = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
    const tool = TOOLS.find((t) => t !== 'sep' && t.shortcut === e.key.toLowerCase())
    if (tool) { e.preventDefault(); run(tool) }
  }

  const tabClass = (t) => `relative h-8 px-3 text-xs font-bold ${tab === t ? 'text-ink' : 'text-ink3 hover:text-ink'}`

  return (
    <div className="rounded-sm border-2 border-line2 bg-panel focus-within:border-signal">
      <div className="flex flex-wrap items-center gap-x-1 border-b border-line pr-1">
        <div role="tablist" aria-label="Editor mode" className="flex">
          <button type="button" role="tab" aria-selected={tab === 'write'} className={tabClass('write')} onClick={() => { setTab('write'); requestAnimationFrame(() => taRef.current?.focus()) }}>
            Write{tab === 'write' && <span className="absolute inset-x-2 bottom-0 h-0.5 bg-signal" />}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'preview'} className={tabClass('preview')} onClick={() => setTab('preview')}>
            Preview{tab === 'preview' && <span className="absolute inset-x-2 bottom-0 h-0.5 bg-signal" />}
          </button>
        </div>
        {tab === 'write' && (
          <div role="toolbar" aria-label="Formatting" className="ml-auto flex flex-wrap items-center">
            {TOOLS.map((t, i) => (t === 'sep'
              ? <span key={`sep-${i}`} className="mx-1 h-4 w-px bg-line" aria-hidden="true" />
              : (
                <button
                  key={t.key}
                  type="button"
                  title={t.shortcut ? `${t.label} (${MOD}${t.shortcut.toUpperCase()})` : t.label}
                  aria-label={t.label}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => run(t)}
                  className="grid h-7 w-7 place-items-center rounded-sm text-ink2 hover:bg-panel2 hover:text-ink"
                >
                  <t.icon size={14} strokeWidth={2.25} />
                </button>
              )))}
          </div>
        )}
      </div>
      {tab === 'write' ? (
        <textarea
          id={id}
          ref={taRef}
          value={value}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          rows={rows}
          className="block w-full resize-y bg-transparent px-2.5 py-2 font-mono text-[13px] text-ink outline-none placeholder:font-sans placeholder:text-ink3"
          placeholder={placeholder}
        />
      ) : (
        <div className="min-h-[10.5rem] px-3 py-2">
          {value.trim()
            ? <div className="md-preview" dangerouslySetInnerHTML={{ __html: html }} />
            : <p className="text-sm text-ink3">Nothing to preview yet.</p>}
        </div>
      )}
    </div>
  )
})

export default MarkdownEditor
