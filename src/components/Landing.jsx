/* eslint-disable react/prop-types */
import React, { useCallback, useMemo, useRef, useState } from 'react'
import yaml from 'js-yaml'
import {
  ArrowRight, ClipboardPaste, Loader2, AlertCircle, ListOrdered, Network, FileCode, Zap, Filter,
  ShieldCheck, FolderTree, FileText, Moon, Sun,
} from 'lucide-react'
import { readDataTransferFiles } from '../lib/useFileDrop'
import { buildRunModel, forEachTask } from '../lib/runModel'
import { SAMPLE_YAML } from '../lib/sampleYaml'
import { DEFAULT_FACTS } from '../lib/defaultFacts'
import ImportControls from './ImportControls'
import { Pictogram, StatusChip, moduleIcon, predictedStatus } from './ui'

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

const DESTINATIONS = [
  { key: 'playbook', icon: ListOrdered, title: 'Run order of a playbook', note: 'every task in the order Ansible runs it, with file and line' },
  { key: 'resolve', icon: Network, title: 'Which variable value wins', note: 'per host, across group_vars, host_vars, roles and -e' },
  { key: 'snippet', icon: FileCode, title: 'One task, explained', note: 'arguments and templates rendered' },
  { key: 'jinja2', icon: Zap, title: 'A Jinja2 expression', note: 'the value after every filter' },
  { key: 'limits', icon: Filter, title: 'An inventory and --limit', note: 'which hosts a pattern hits' },
]

export default function Landing({ onText, onFiles, onSample, onTour, onAbout, theme, onToggleTheme }) {
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [draft, setDraft] = useState('')
  const rootRef = useRef(null)

  const demo = useMemo(() => {
    const model = buildRunModel(yaml.load(SAMPLE_YAML), { facts: DEFAULT_FACTS, sources: { 'playbook.yml': SAMPLE_YAML }, mainPath: 'playbook.yml' })
    const rows = []
    forEachTask(model.plays[0].children, (t, g) => { if (!g) rows.push(t) })
    return { model, rows }
  }, [])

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
      setError('The browser blocked clipboard access. Press Ctrl+V, or type into the box.')
    }
  }

  return (
    <div
      ref={rootRef}
      className="min-h-screen overflow-y-auto bg-ground text-ink md:h-screen"
      onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
      onDragLeave={(e) => { if (!rootRef.current?.contains(e.relatedTarget)) setDragOver(false) }}
      onDrop={handleDrop}
    >
      <header className="flex h-12 items-center gap-4 bg-sign px-4 text-signink md:px-8">
        <span className="text-lg font-bold">Ansible101</span>
        <nav className="ml-auto flex items-center gap-1 text-sm">
          <button onClick={onTour} className="rounded-sm px-2.5 py-1.5 text-signink2 hover:text-signink">Tour</button>
          <button onClick={onAbout} className="rounded-sm px-2.5 py-1.5 text-signink2 hover:text-signink">About</button>
          <a href="https://github.com/aogunwoolu/ansible101" target="_blank" rel="noreferrer" className="rounded-sm px-2.5 py-1.5 text-signink2 hover:text-signink">Source</a>
          <button onClick={onToggleTheme} aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} className="grid h-8 w-8 place-items-center rounded-sm text-signink2 hover:text-signink">
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </nav>
      </header>

      <section className={`bg-signal text-onsignal ${dragOver ? 'outline outline-4 -outline-offset-8 outline-white' : ''}`}>
        <div className="mx-auto grid max-w-[1280px] gap-10 px-4 py-12 md:px-8 lg:grid-cols-[1.05fr_1fr] lg:py-16">
          <div>
            <h1 className="max-w-[12ch] text-[44px] font-bold leading-[0.98] tracking-[-0.02em] sm:text-[64px] lg:text-[76px]">
              Know what your playbook will do.
            </h1>
            <p className="mt-6 max-w-[48ch] text-lg leading-relaxed text-onsignal/90">
              The order every task runs in, which ones a <code className="font-mono text-base">when:</code> skips, and the file and
              line each variable&apos;s value comes from. From one task to a whole repository, without running anything.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-2">
              <button onClick={paste} className="inline-flex h-12 items-center gap-3 rounded-sm bg-sign pl-1.5 pr-5 text-base font-bold text-signink hover:bg-sign2">
                <span className="grid h-9 w-9 place-items-center rounded-sm bg-white text-sign"><ClipboardPaste size={18} /></span>
                Paste YAML
              </button>
              <ImportControls onFiles={onFiles} onError={setError} onBusyChange={setBusy} className="!justify-start" variant="onsignal" />
            </div>
            <p className="mt-3 text-sm text-onsignal/85">
              Or press <kbd className="rounded-sm bg-white/15 px-1.5 py-px font-mono text-[13px]">{IS_MAC ? '⌘' : 'Ctrl'}+V</kbd> anywhere,
              or drop files, a project folder or a .zip on this page.
            </p>
            {busy && <p className="mt-3 flex items-center gap-2 text-sm font-bold"><Loader2 size={16} className="animate-spin" /> Reading files…</p>}
            {error && <p role="alert" className="mt-3 flex items-center gap-2 rounded-sm bg-white px-3 py-2 text-sm font-bold text-failed"><AlertCircle size={16} /> {error}</p>}
          </div>

          <figure aria-label="A reading of the example playbook" className="self-start overflow-hidden rounded-sm bg-panel text-ink shadow-[0_24px_48px_-24px_rgb(0_0_0/0.55)]">
            <div className="flex items-center gap-3 bg-sign px-4 py-3 text-signink">
              <Pictogram icon={ListOrdered} size={30} tone="signal" />
              <div className="min-w-0">
                <div className="truncate text-base font-bold">{demo.model.plays[0].label}</div>
                <div className="text-xs text-signink2">playbook.yml · hosts: web_servers</div>
              </div>
              <div className="ml-auto text-right leading-none">
                <div className="text-[34px] font-bold">{demo.model.taskCount}</div>
                <div className="text-xs text-signink2">tasks</div>
              </div>
            </div>
            <ol>
              {demo.rows.map((t) => (
                <li key={t.key} className={`flex items-center gap-3 border-b border-line px-4 py-2.5 ${t.skipped ? 'text-ink3' : ''}`}>
                  <span className="w-5 text-right text-xs text-ink3">{t.n}</span>
                  <Pictogram icon={moduleIcon(t.module)} size={24} tone={t.skipped ? 'muted' : 'sign'} />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm font-bold ${t.skipped ? 'line-through decoration-1' : ''}`}>{t.label}</span>
                    <span className="block truncate font-mono text-xs text-ink3">{t.module} · playbook.yml:{t.line}{t.cond ? ` · when ${t.cond.label}` : ''}</span>
                  </span>
                  <StatusChip status={predictedStatus(t)} />
                </li>
              ))}
            </ol>
            <button onClick={() => onSample('playbook')} className="flex w-full items-center justify-between bg-panel2 px-4 py-3 text-sm font-bold hover:bg-signalsoft">
              Open this example
              <ArrowRight size={16} />
            </button>
          </figure>
        </div>
      </section>

      <section className="mx-auto max-w-[1280px] px-4 py-10 md:px-8">
        <div className="grid gap-10 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <h2 className="text-xl font-bold">Start from an example</h2>
            <ul className="mt-4 border-t-2 border-ink">
              {DESTINATIONS.map((d) => (
                <li key={d.key}>
                  <button onClick={() => onSample(d.key)} className="group flex w-full items-center gap-4 border-b border-line py-3 text-left hover:bg-panel">
                    <Pictogram icon={d.icon} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-bold">{d.title}</span>
                      <span className="block text-sm text-ink2">{d.note}</span>
                    </span>
                    <span className="grid h-9 w-9 place-items-center rounded-sm border-2 border-ink group-hover:bg-sign group-hover:text-signink"><ArrowRight size={16} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-xl font-bold">Or type it</h2>
            <form className="mt-4" onSubmit={(e) => { e.preventDefault(); onText(draft) }}>
              <label htmlFor="landing-draft" className="sr-only">YAML, a task, a Jinja2 expression or an inventory</label>
              <textarea
                id="landing-draft"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onPaste={(e) => { const t = e.clipboardData.getData('text/plain'); if (t) { e.preventDefault(); e.stopPropagation(); onText(t) } }}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onText(draft) } }}
                rows={6}
                placeholder={'- name: Install nginx\n  apt:\n    name: nginx\n    state: present'}
                className="w-full rounded-sm border-2 border-line2 bg-panel p-3 font-mono text-sm outline-none placeholder:text-ink3 focus:border-signal"
              />
              <div className="mt-2 flex items-center gap-3">
                <button type="submit" disabled={!draft.trim()} className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-sm bg-signal px-4 text-sm font-bold text-onsignal hover:bg-signalhover disabled:opacity-40">
                  Read it <ArrowRight size={15} />
                </button>
                <span className="text-xs text-ink3">{IS_MAC ? '⌘' : 'Ctrl'}+Enter. It works out whether this is a playbook, a task, an expression or an inventory.</span>
              </div>
            </form>

            <ul className="mt-8 space-y-4">
              <li className="flex gap-3">
                <Pictogram icon={ShieldCheck} size={30} />
                <p className="text-sm leading-relaxed"><b>Nothing leaves your browser.</b> No uploads, no analytics, no requests after the page loads, so it is fine for configs you can&apos;t share. Your work is saved locally.</p>
              </li>
              <li className="flex gap-3">
                <Pictogram icon={FolderTree} size={30} />
                <p className="text-sm leading-relaxed"><b>Whole repositories.</b> Roles and their dependencies, collections, import_playbook, group_vars and host_vars next to the inventory or playbook, vars_files, and -e on top.</p>
              </li>
              <li className="flex gap-3">
                <Pictogram icon={FileText} size={30} />
                <p className="text-sm leading-relaxed"><b>Check it against a real run.</b> Paste ansible-playbook or AWX output and every task is marked ok, changed, failed or skipped, per host.</p>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <footer className="border-t border-line px-4 py-6 text-xs text-ink3 md:px-8">
        <div className="mx-auto max-w-[1280px]">
          Ansible® is a trademark of Red Hat, LLC. Ansible101 is an independent open-source project, not affiliated with or endorsed by Red Hat.
        </div>
      </footer>
    </div>
  )
}
