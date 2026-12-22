/* eslint-disable react/prop-types */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ClipboardPaste, Loader2, AlertCircle, ListOrdered, Network, FileCode, Zap, Filter,
  Moon, Sun, Layers3, History, ArrowRight, HelpCircle, Info, ShieldCheck, MessageSquare, Newspaper, MoreHorizontal, Keyboard,
} from 'lucide-react'
import { readDataTransferFiles } from '../lib/useFileDrop'
import ImportControls from './ImportControls'
import { Pictogram, MenuList } from './ui'
import WhatsNewDialog, { useWhatsNew, NewDot } from './WhatsNew'
import ShortcutsDialog from './ShortcutsDialog'

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const MOD = IS_MAC ? '⌘' : 'Ctrl'

const MODES = [
  { key: 'playbook', label: 'Playbook', Icon: Layers3 },
  { key: 'snippet', label: 'One task', Icon: FileCode },
  { key: 'jinja2', label: 'Jinja2', Icon: Zap },
  { key: 'limits', label: 'Inventory', Icon: Filter },
]

const EXAMPLES = [
  { key: 'playbook', icon: ListOrdered, title: 'Playbook', note: 'run order, graph and task explanations' },
  { key: 'resolve', icon: Network, title: 'Project with inventory', note: 'which variable value wins, per host' },
  { key: 'snippet', icon: FileCode, title: 'Single task', note: 'arguments and templates rendered' },
  { key: 'jinja2', icon: Zap, title: 'Jinja2 expression', note: 'the value after each filter' },
  { key: 'limits', icon: Filter, title: 'Inventory', note: 'test --limit patterns' },
]

/**
 * The start screen: the same shell as the rest of the app, with the input
 * as the main surface. No pitch; just ways in.
 */
export default function Landing({ onText, onFiles, onSample, onMode, sessions = [], onTour, onAbout, onFeedback, theme, onToggleTheme }) {
  const news = useWhatsNew()
  const [keysOpen, setKeysOpen] = useState(false)
  const closeKeys = useCallback(() => setKeysOpen(false), [])
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)
  useEffect(() => {
    if (!menuOpen) return undefined
    const onDown = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menuOpen])
  const closeMenu = useCallback((focusBack) => { setMenuOpen(false); if (focusBack) menuRef.current?.querySelector('button')?.focus() }, [])
  const menuItem = 'flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-left text-sm hover:bg-panel2'
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [draft, setDraft] = useState('')
  const rootRef = useRef(null)

  const handleDrop = useCallback(async (e) => {
    e.preventDefault()
    setDragOver(false)
    setError(null)
    setBusy(true)
    try {
      const files = await readDataTransferFiles(e.dataTransfer)
      if (files.length) { onFiles(files); return }
      const text = e.dataTransfer?.getData('text/plain')
      if (text) { onText(text); return }
      setError('No text files in that drop.')
    } catch (err) {
      setError(`Couldn't read that: ${err.message || err}`)
    } finally {
      setBusy(false)
    }
  }, [onFiles, onText])

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text?.trim()) onText(text)
      else setError('The clipboard is empty.')
    } catch {
      setError(`The browser blocked clipboard access. Click the box and press ${MOD}+V instead.`)
    }
  }

  return (
    <div
      ref={rootRef}
      className="flex min-h-screen flex-col bg-ground text-ink md:h-screen md:overflow-hidden"
      onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
      onDragLeave={(e) => { if (!rootRef.current?.contains(e.relatedTarget)) setDragOver(false) }}
      onDrop={handleDrop}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-x-2 border-b border-[rgb(var(--bar-edge))] bg-sign px-2 text-signink md:h-12 md:flex-nowrap md:gap-4 md:px-4">
        <h1 className="px-2 text-lg font-bold leading-[48px]">Ansible101<span className="sr-only">: see what an Ansible playbook will do before you run it</span></h1>
        <nav aria-label="Mode" className="order-last flex h-10 w-full items-stretch md:order-none md:h-full md:w-auto">
          {MODES.map(({ key, label, Icon }) => (
            <button key={key} onClick={() => onMode(key)} className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap px-1 text-sm text-signink2 hover:text-signink md:flex-none md:px-3.5">
              <Icon size={16} className="hidden md:block" />
              {label}
            </button>
          ))}
        </nav>
        <div className="relative ml-auto" ref={menuRef}>
          <button type="button" onClick={() => setMenuOpen((o) => !o)} aria-label={news.unseen ? 'More (something new)' : 'More'} aria-haspopup="menu" aria-expanded={menuOpen} className="relative grid h-11 w-11 place-items-center rounded-sm text-signink2 hover:text-signink md:h-8 md:w-8">
            <MoreHorizontal size={18} />
            {news.unseen && <NewDot className="right-2.5 top-2.5 text-signink md:right-1 md:top-1" />}
          </button>
          {menuOpen && (
            <MenuList label="More" onClose={closeMenu} className="absolute right-0 top-full z-50 mt-1 w-56 rounded-sm border-2 border-ink bg-panel p-1 text-ink shadow-[0_12px_28px_-10px_rgb(0_0_0/0.4)]">
              <button role="menuitem" className={`${menuItem} relative`} onClick={() => { news.show(); setMenuOpen(false) }}><Newspaper size={15} /> What&apos;s new{news.unseen && <NewDot className="right-3 top-1/2 -translate-y-1/2" />}</button>
              <button role="menuitem" className={menuItem} onClick={() => { setMenuOpen(false); onTour() }}><HelpCircle size={15} /> Show me around</button>
              <button role="menuitem" className={menuItem} onClick={() => { setKeysOpen(true); setMenuOpen(false) }}><Keyboard size={15} /> Keyboard shortcuts</button>
              <button role="menuitem" className={menuItem} onClick={() => { onToggleTheme(); setMenuOpen(false) }}>{theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />} {theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
              <div role="group" className="my-1 border-t border-line pt-1">
                <button role="menuitem" className={menuItem} onClick={() => { setMenuOpen(false); onFeedback() }}><MessageSquare size={15} /> Send feedback</button>
                <button role="menuitem" className={menuItem} onClick={() => { setMenuOpen(false); onAbout() }}><Info size={15} /> About and privacy</button>
              </div>
            </MenuList>
          )}
        </div>
      </header>
      <WhatsNewDialog open={news.open} onClose={news.close} />
      <ShortcutsDialog open={keysOpen} onClose={closeKeys} />

      <div className="flex min-h-[64px] shrink-0 items-center gap-3 bg-signal px-3 py-2 text-onsignal md:gap-4 md:px-4">
        <Pictogram icon={ArrowRight} size={36} />
        <div className="min-w-0">
          <div className="text-lg font-bold leading-tight">Start</div>
          <div className="text-sm text-onsignal/85 sm:truncate">
            Paste or open a playbook, a whole project, one task, a Jinja2 expression or an inventory. It works out which.
          </div>
        </div>
      </div>

      <main className="flex min-h-0 flex-1 flex-col md:flex-row">
        <section className={`flex min-h-[60vh] flex-1 flex-col border-b border-line bg-panel md:min-h-0 md:border-b-0 md:border-r ${dragOver ? 'outline outline-2 -outline-offset-4 outline-signal' : ''}`}>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            <button onClick={paste} className="inline-flex h-9 items-center gap-2 rounded-sm border-2 border-signal bg-signal px-3 text-sm font-bold text-onsignal hover:bg-signalhover">
              <ClipboardPaste size={16} /> Paste from clipboard
            </button>
            <ImportControls onFiles={onFiles} onError={setError} onBusyChange={setBusy} className="!justify-start" />
            <span className="ml-auto hidden text-xs text-ink3 lg:inline">or drop files, a folder or a .zip anywhere</span>
          </div>

          <form className="relative flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); onText(draft) }}>
            <label htmlFor="start-input" className="sr-only">Paste or type YAML, a task, a Jinja2 expression or an inventory</label>
            <textarea
              id="start-input"
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={(e) => { const t = e.clipboardData.getData('text/plain'); if (t && !draft) { e.preventDefault(); e.stopPropagation(); onText(t) } }}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onText(draft) } }}
              spellCheck={false}
              placeholder={`Paste here (${MOD}+V) and it opens straight away, or type and press ${MOD}+Enter.\n\n- hosts: web\n  tasks:\n    - name: Install nginx\n      ansible.builtin.apt:\n        name: nginx`}
              className="min-h-[240px] w-full flex-1 resize-none bg-panel p-4 font-mono text-[13px] leading-relaxed outline-none placeholder:text-ink3 focus-visible:outline-none"
            />
            {(busy || error || draft.trim()) && (
              <div className="flex shrink-0 items-center gap-3 border-t border-line px-3 py-2">
                {busy && <span className="flex items-center gap-2 text-sm font-bold"><Loader2 size={15} className="animate-spin" /> Reading files…</span>}
                {error && <span role="alert" className="flex items-center gap-1.5 text-sm font-bold text-failed"><AlertCircle size={15} /> {error}</span>}
                {draft.trim() && (
                  <button type="submit" className="ml-auto inline-flex h-9 items-center gap-2 rounded-sm border-2 border-signal bg-signal px-3 text-sm font-bold text-onsignal hover:bg-signalhover">
                    Open <kbd className="font-mono text-xs opacity-80">{MOD}+Enter</kbd>
                  </button>
                )}
              </div>
            )}
          </form>
        </section>

        <aside className="w-full shrink-0 overflow-y-auto md:w-[360px] lg:w-[400px]">
          {sessions.length > 0 && (
            <section className="border-b border-line p-4">
              <h2 className="mb-2 flex items-center gap-2 text-lg font-bold"><History size={16} /> Pick up where you left off</h2>
              {sessions.map((s) => (
              <button key={s.summary} onClick={s.open} className="group mb-2 flex w-full last:mb-0 items-center gap-3 rounded-sm border-2 border-ink bg-panel p-3 text-left hover:bg-signalsoft">
                <Pictogram icon={Layers3} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-sm font-bold">{s.mainPath}</span>
                  <span className="block truncate text-xs text-ink2">{s.summary}</span>
                </span>
                <ArrowRight size={16} className="shrink-0" />
              </button>
              ))}
            </section>
          )}

          <section className="border-b border-line p-4">
            <h2 className="mb-1 text-lg font-bold">Examples</h2>
            <ul>
              {EXAMPLES.map((d) => (
                <li key={d.key}>
                  <button onClick={() => onSample(d.key)} className="flex w-full items-center gap-3 rounded-sm px-1 py-2 text-left hover:bg-panel">
                    <Pictogram icon={d.icon} size={28} />
                    <span className="min-w-0">
                      <span className="block text-sm font-bold">{d.title}</span>
                      <span className="block truncate text-xs text-ink2">{d.note}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="border-b border-line p-4 text-sm">
            <h2 className="mb-2 text-lg font-bold">Shortcuts</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-ink2">
              <dt><kbd className="rounded-sm border border-line2 bg-panel px-1.5 font-mono text-xs text-ink">{MOD}+V</kbd></dt><dd>paste anywhere to open</dd>
              <dt><kbd className="rounded-sm border border-line2 bg-panel px-1.5 font-mono text-xs text-ink">↑ ↓</kbd></dt><dd>move through the run</dd>
              <dt><kbd className="rounded-sm border border-line2 bg-panel px-1.5 font-mono text-xs text-ink">← →</kbd></dt><dd>collapse or expand a role</dd>
              <dt><kbd className="rounded-sm border border-line2 bg-panel px-1.5 font-mono text-xs text-ink">Esc</kbd></dt><dd>clear the selection</dd>
            <dt><kbd className="rounded-sm border border-line2 bg-panel px-1.5 font-mono text-xs text-ink">1–4</kbd></dt><dd>Run order, Graph, Variables, Checks</dd>
            <dt><kbd className="rounded-sm border border-line2 bg-panel px-1.5 font-mono text-xs text-ink">/</kbd></dt><dd>find a task or variable</dd>
            <dt><kbd className="rounded-sm border border-line2 bg-panel px-1.5 font-mono text-xs text-ink">{MOD}+B</kbd></dt><dd>show or hide the source</dd>
            <dt><kbd className="rounded-sm border border-line2 bg-panel px-1.5 font-mono text-xs text-ink">?</kbd></dt><dd>every shortcut, including h, i and n</dd>
            </dl>
          </section>

          <section className="p-4 text-xs leading-relaxed text-ink2 max-md:[&_a]:inline-block max-md:[&_a]:py-2.5">
            <p className="flex gap-2"><ShieldCheck size={15} className="mt-px shrink-0 text-ink" /> Runs entirely in this browser. Nothing you paste or open is uploaded. <a href="/about" className="underline underline-offset-2 hover:text-ink">Privacy</a></p>
            <p className="mt-3 text-ink3">
              Ansible® is a trademark of Red Hat, LLC. Not affiliated with Red Hat.{' '}
              <a href="https://github.com/aogunwoolu/ansible101" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">Source</a>
              {' · '}
              <a href="/guides/" className="underline underline-offset-2 hover:text-ink">Guides</a>
              {' · '}
              <a href="/filters/" className="underline underline-offset-2 hover:text-ink">Filters</a>
              {' · '}
              <a href="/modules/" className="underline underline-offset-2 hover:text-ink">Modules</a>
              {' · '}
              <a href="/errors/" className="underline underline-offset-2 hover:text-ink">Errors</a>
            </p>
          </section>
        </aside>
      </main>
    </div>
  )
}
