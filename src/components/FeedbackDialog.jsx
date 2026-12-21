/* eslint-disable react/prop-types */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { MessageSquare, X, Paperclip, ChevronDown, ChevronRight } from 'lucide-react'
import { Button, FieldLabel, TextInput } from './ui'
import { consoleEntries, formatConsole } from '../lib/consoleCapture'
import { useDialogFocus } from '../lib/useDialogFocus'
import MarkdownEditor from './MarkdownEditor'

const MAX = 2000
const MAX_FILES = 4
const MAX_TOTAL = 10 * 1024 * 1024 // Discord's default upload limit
const WORKSPACE_MAX = 512 * 1024
const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,video/quicktime'
const ACCEPTED = new Set(ACCEPT.split(','))

const kb = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

function deviceInfo({ view, theme }) {
  const nav = navigator
  const mq = (q) => { try { return matchMedia(q).matches } catch { return false } }
  return {
    build: typeof __APP_BUILD__ === 'string' ? __APP_BUILD__ : 'dev',
    view,
    theme,
    browser: nav.userAgent,
    platform: nav.userAgentData?.platform || nav.platform || 'unknown',
    mobile: nav.userAgentData?.mobile ?? /Mobi/i.test(nav.userAgent),
    language: (nav.languages ?? [nav.language]).join(', '),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    screen: `${screen.width}x${screen.height} @${window.devicePixelRatio}x`,
    window: `${window.innerWidth}x${window.innerHeight}`,
    prefersDark: mq('(prefers-color-scheme: dark)'),
    reducedMotion: mq('(prefers-reduced-motion: reduce)'),
    installedApp: mq('(display-mode: standalone)'),
    cpuCores: nav.hardwareConcurrency ?? null,
    memoryGB: nav.deviceMemory ?? null,
    online: nav.onLine,
  }
}

function workspaceText(files) {
  return files.map((f) => `===== ${f.name} =====\n${f.content}`).join('\n\n')
}

function Extra({ id, checked, onChange, title, note, preview, warn, disabled }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`border-t border-line py-2 first:border-t-0 ${disabled ? 'opacity-60' : ''}`}>
      <div className="flex items-start gap-2">
        <input id={id} type="checkbox" checked={checked && !disabled} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--signal,#0057B8)]" />
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="text-sm font-bold">{title}</label>
          <p className={`text-xs leading-relaxed ${warn ? 'text-changed' : 'text-ink3'}`}>{note}</p>
          <button type="button" onClick={() => setOpen((o) => !o)} className="mt-0.5 inline-flex items-center gap-1 text-xs text-signalink underline-offset-2 hover:underline">
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />} Show what&apos;s sent
          </button>
          {open && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-sm border border-line bg-panel2 p-2 font-mono text-xs leading-snug text-ink2">{preview || '(nothing yet)'}</pre>}
        </div>
      </div>
    </div>
  )
}

/**
 * Sends a message to the maintainer: a post in a Discord forum, through the
 * /api/feedback function. By default only the typed message and the current
 * view are sent. Files, device info, console messages and the open work are
 * each added only if the person chooses them, and each can be previewed.
 */
// What's been typed survives closing and reopening the dialog (in this
// browser tab only) until it's sent.
const DRAFT_KEY = 'ansible101:feedbackDraft'
function readDraft() {
  try { return JSON.parse(sessionStorage.getItem(DRAFT_KEY)) ?? {} } catch { return {} }
}

export default function FeedbackDialog({ view, theme, getWorkspace, onClose }) {
  const [message, setMessage] = useState(() => readDraft().message ?? '')
  const [contact, setContact] = useState(() => readDraft().contact ?? '')
  const [website, setWebsite] = useState('') // honeypot: people never see or fill it
  const [files, setFiles] = useState([])
  const [fileNote, setFileNote] = useState('')
  const [withDevice, setWithDevice] = useState(false)
  const [withConsole, setWithConsole] = useState(false)
  const [withWork, setWithWork] = useState(false)
  const [status, setStatus] = useState('idle') // idle | sending | sent | error
  const [error, setError] = useState('')
  const [number, setNumber] = useState(null)
  const [dragging, setDragging] = useState(false)
  const textRef = useRef(null)
  const fileRef = useRef(null)

  const device = useMemo(() => deviceInfo({ view, theme }), [view, theme])
  const logs = useMemo(() => consoleEntries(), [])
  const work = useMemo(() => getWorkspace?.() ?? [], [getWorkspace])
  const workText = useMemo(() => workspaceText(work), [work])
  const workTooBig = workText.length > WORKSPACE_MAX
  const total = files.reduce((s, f) => s + f.size, 0)

  const boxRef = useRef(null)
  useDialogFocus(boxRef, true)
  useEffect(() => {
    textRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    try {
      if (status === 'sent' || (!message && !contact)) sessionStorage.removeItem(DRAFT_KEY)
      else sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ message, contact }))
    } catch { /* storage blocked */ }
  }, [message, contact, status])

  const addFiles = (list) => {
    const incoming = [...list]
    const next = [...files]
    let note = ''
    for (const f of incoming) {
      if (!ACCEPTED.has(f.type)) { note = `${f.name}: only images (PNG, JPEG, GIF, WebP) and videos (MP4, WebM, MOV) can be attached.`; continue }
      if (next.length >= MAX_FILES) { note = `Up to ${MAX_FILES} files.`; break }
      if (next.reduce((s, x) => s + x.size, 0) + f.size > MAX_TOTAL) { note = `Attachments can add up to ${kb(MAX_TOTAL)} in total.`; continue }
      next.push(f)
    }
    setFiles(next)
    setFileNote(note)
  }

  const onPaste = (e) => {
    const pasted = [...(e.clipboardData?.files ?? [])]
    if (pasted.length) { e.preventDefault(); addFiles(pasted) }
  }

  const sending = []
  sending.push('your message')
  if (contact.trim()) sending.push('how to reach you')
  if (files.length) sending.push(`${files.length} file${files.length === 1 ? '' : 's'}`)
  if (withDevice) sending.push('device and browser info')
  if (withConsole && logs.length) sending.push(`${logs.length} console message${logs.length === 1 ? '' : 's'}`)
  if (withWork && !workTooBig && work.length) sending.push(`${work.length} open file${work.length === 1 ? '' : 's'}`)

  const send = async (e) => {
    e.preventDefault()
    if (message.trim().length < 3 || status === 'sending') return
    setStatus('sending')
    setError('')
    const form = new FormData()
    form.append('message', message.trim())
    form.append('contact', contact.trim())
    form.append('view', view)
    form.append('website', website)
    if (withDevice) form.append('device', JSON.stringify(device))
    for (const f of files) form.append('files', f, f.name)
    if (withConsole && logs.length) form.append('files', new Blob([formatConsole(logs)], { type: 'text/plain' }), 'console.txt')
    if (withWork && !workTooBig && work.length) form.append('files', new Blob([workText], { type: 'text/plain' }), 'workspace.txt')
    try {
      const res = await fetch('/api/feedback', { method: 'POST', body: form })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok) { setNumber(data.number ?? null); setStatus('sent'); return }
      setError(data.error || 'Couldn’t send that just now.')
      setStatus('error')
    } catch {
      setError('Couldn’t reach the server.')
      setStatus('error')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sign/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && (!message.trim() || status === 'sent')) onClose() }}>
      <div
        role="dialog"
        ref={boxRef}
        aria-modal="true"
        aria-labelledby="feedback-title"
        onPaste={onPaste}
        onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setDragging(true) } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false) }}
        onDrop={(e) => { if (e.dataTransfer?.files?.length) { e.preventDefault(); e.stopPropagation(); setDragging(false); addFiles(e.dataTransfer.files) } }}
        className={`max-h-[calc(100vh-2rem)] w-full max-w-[520px] overflow-y-auto rounded-sm border-2 bg-panel p-5 text-ink shadow-[0_16px_32px_-12px_rgb(0_0_0/0.45)] ${dragging ? 'border-signal' : 'border-ink'}`}
      >
        <div className="mb-3 flex items-center gap-2">
          <MessageSquare size={16} />
          <h2 id="feedback-title" className="font-bold">Send feedback</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid h-7 w-7 place-items-center rounded-sm text-ink2 hover:bg-panel2 hover:text-ink">
            <X size={16} />
          </button>
        </div>

        {status === 'sent' ? (
          <div className="text-sm leading-relaxed">
            <p className="mb-4">Thanks, that&apos;s been sent{number ? <> as <b>feedback #{number}</b></> : ''}. {contact.trim() ? 'If it needs a reply, you’ll hear back.' : ''}</p>
            <Button variant="primary" onClick={onClose}>Close</Button>
          </div>
        ) : (
          <form onSubmit={send}>
            <FieldLabel htmlFor="fb-message">What&apos;s working, what&apos;s broken, what&apos;s missing?</FieldLabel>
            <MarkdownEditor
              id="fb-message"
              ref={textRef}
              value={message}
              maxLength={MAX}
              onChange={setMessage}
              placeholder="For example: the run order is wrong when a role is included twice."
            />
            <div className="mb-3 mt-1 flex justify-between gap-3 text-xs text-ink3">
              <span>Markdown works, and Preview shows roughly how it will look on Discord.</span>
              <span className="shrink-0">{message.length}/{MAX}</span>
            </div>

            <FieldLabel>Screenshots or a screen recording (optional)</FieldLabel>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <Button size="sm" icon={Paperclip} onClick={() => fileRef.current?.click()} disabled={files.length >= MAX_FILES}>Add files</Button>
              <span className="text-xs text-ink3">or paste or drop them here · up to {MAX_FILES}, {kb(MAX_TOTAL)} in total</span>
              <input ref={fileRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
            </div>
            {files.length > 0 && (
              <ul className="mb-1 flex flex-wrap gap-1.5">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="inline-flex max-w-full items-center gap-1.5 rounded-sm border border-line2 bg-panel2 py-0.5 pl-2 pr-1 text-xs">
                    <span className="truncate">{f.name}</span>
                    <span className="shrink-0 text-ink3">{kb(f.size)}</span>
                    <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="grid h-5 w-5 place-items-center rounded-sm text-ink3 hover:bg-panel hover:text-ink"><X size={12} /></button>
                  </li>
                ))}
                <li className="self-center text-xs text-ink3">{kb(total)} of {kb(MAX_TOTAL)}</li>
              </ul>
            )}
            {fileNote && <p className="mb-1 text-xs text-changed">{fileNote}</p>}

            <div className="mt-3">
              <FieldLabel htmlFor="fb-contact">How to reach you (optional)</FieldLabel>
              <TextInput id="fb-contact" value={contact} maxLength={200} onChange={(e) => setContact(e.target.value)} placeholder="Email, Reddit or GitHub username" />
            </div>

            <div className="mt-4 rounded-sm border border-line bg-panel px-3 py-1">
              <p className="pt-1 text-xs font-bold text-ink2">Help with a bug (optional)</p>
              <Extra id="fb-device" checked={withDevice} onChange={setWithDevice} title="Device and browser info" note="Browser, operating system, screen size, language and app version." preview={JSON.stringify(device, null, 2)} />
              <Extra id="fb-console" checked={withConsole} disabled={!logs.length} onChange={setWithConsole} title={`Recent console messages (${logs.length})`} note={logs.length ? 'Errors and warnings the app has logged in this tab. Check them first: an error can quote part of what you pasted.' : 'Nothing has been logged in this tab, so there is nothing to attach.'} preview={formatConsole(logs)} />
              <Extra
                id="fb-work"
                checked={withWork && !workTooBig}
                disabled={workTooBig || !work.length}
                onChange={setWithWork}
                title={`What’s open in the editor (${work.length} file${work.length === 1 ? '' : 's'})`}
                warn
                note={!work.length ? 'Nothing is open in the editor.' : workTooBig ? `Too big to attach (${kb(workText.length)}; the limit is ${kb(WORKSPACE_MAX)}). Share a smaller example instead.` : 'Can contain hostnames, passwords or other secrets. Only tick this if it’s safe for the maintainer to read.'}
                preview={workTooBig ? '' : workText.slice(0, 4000) + (workText.length > 4000 ? '\n…' : '')}
              />
            </div>

            <div aria-hidden="true" className="absolute left-[-9999px] h-px w-px overflow-hidden">
              <label htmlFor="fb-website">Website</label>
              <input id="fb-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>

            <p className="mt-3 text-xs leading-relaxed text-ink3">
              Sends {sending.length > 1 ? `${sending.slice(0, -1).join(', ')} and ${sending[sending.length - 1]}` : sending[0]}, plus the view you&apos;re in ({view}). Nothing else.
            </p>

            {status === 'error' && (
              <p className="mt-3 text-xs leading-relaxed text-failed">
                {error}{' '}
                <a className="underline underline-offset-2" href="https://github.com/aogunwoolu/ansible101/issues/new" target="_blank" rel="noreferrer">Open a GitHub issue instead</a>.
              </p>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="quiet" onClick={onClose}>Cancel</Button>
              <Button variant="primary" type="submit" disabled={message.trim().length < 3 || status === 'sending'}>
                {status === 'sending' ? 'Sending…' : 'Send'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
