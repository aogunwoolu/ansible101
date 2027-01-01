/* eslint-disable react/prop-types */
/**
 * Share: what goes into the link, checked before it's copied. Everything
 * happens in this browser. The link carries the content itself (after the
 * #, which browsers never send to a server); a share file carries the same
 * thing for projects too big for a link.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import yaml from 'js-yaml'
import { loadYaml } from '../lib/yamlSchema'
import { Share2, X, Link2, Download, MessageSquareQuote, Lock, ShieldCheck, AlertTriangle, ChevronRight } from 'lucide-react'
import { Button, FieldLabel, PathLine } from './ui'
import { encodeState, encodeLockedState, shareUrlFor, MAX_LINK_HASH, shareFileContent, SHARE_FILE_EXT } from '../lib/shareUrl'
import { useDialogFocus } from '../lib/useDialogFocus'
import { forumPost } from '../lib/forumPost'
import { filesToShare, findSecrets, replaceSecrets, taskYaml, PLACEHOLDER, kb } from '../lib/shareKit'

const VIEW_LABEL = { run: 'Run order', graph: 'Graph', resolve: 'Variables', checks: 'Checks', upgrade: 'Checks' }
const MIN_PASSPHRASE = 8

function Check({ id, checked, onChange, children, note }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-2.5 py-1.5">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[rgb(var(--ink))]" />
      <span className="min-w-0 text-sm">
        <span className="block text-ink">{children}</span>
        {note && <span className="mt-0.5 block text-xs leading-relaxed text-ink3">{note}</span>}
      </span>
    </label>
  )
}

export default function ShareDialog({
  mode, pathname, mainPath, mainText, facts, extraFiles, model, limitsState,
  viewState, selectedItem, host = null, inventoryPaths = [], extraVarsPaths = [], onClose,
}) {
  const isPlaybook = mode === 'playbook'
  const isLimits = mode === 'limits'
  const singleTask = useMemo(() => (isPlaybook ? taskYaml(selectedItem) : null), [isPlaybook, selectedItem])

  const [scope, setScope] = useState('project') // project | task
  const [trim, setTrim] = useState(true)
  const [withView, setWithView] = useState(true)
  const [protect, setProtect] = useState(false)
  const [passphrase, setPassphrase] = useState('')
  const [status, setStatus] = useState(null) // copied | post | saved | error
  const [busy, setBusy] = useState(false)
  const [showLeft, setShowLeft] = useState(false)
  const [showPost, setShowPost] = useState(false)
  const boxRef = useRef(null)

  useDialogFocus(boxRef, true)
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const taskOnly = isPlaybook && scope === 'task' && singleTask
  // The files this share would carry, before secrets are replaced.
  const { keep, left } = useMemo(() => {
    if (!isPlaybook || taskOnly) return { keep: [], left: [] }
    if (!trim) return { keep: extraFiles, left: [] }
    return filesToShare(extraFiles, model, { inventoryPaths, extraVarsPaths })
  }, [isPlaybook, taskOnly, trim, extraFiles, model, inventoryPaths, extraVarsPaths])

  const mainName = isPlaybook && !taskOnly ? mainPath : mode === 'snippet' || taskOnly ? 'task.yml' : mode === 'jinja2' ? 'expression' : null
  const mainContent = taskOnly ? singleTask : mainText
  const factsText = useMemo(() => (facts ? yaml.dump(facts, { lineWidth: -1, noRefs: true }) : ''), [facts])
  const hostvarsText = useMemo(() => (isLimits && Object.keys(limitsState?.hostvars ?? {}).length ? yaml.dump(limitsState.hostvars, { lineWidth: -1, noRefs: true }) : ''), [isLimits, limitsState])
  const scanned = useMemo(() => [
    ...(hostvarsText ? [{ name: 'host variables', content: hostvarsText }] : []),
    ...(mainName ? [{ name: mainName, content: mainContent ?? '' }] : []),
    ...keep,
    ...(factsText ? [{ name: 'facts', content: factsText }] : []),
  ], [hostvarsText, mainName, mainContent, keep, factsText])
  const secrets = useMemo(() => findSecrets(scanned), [scanned])
  const [skip, setSkip] = useState(() => new Set()) // secrets the person chose to keep
  const chosen = secrets.filter((s) => !skip.has(s.id))

  // What actually goes in: replace the chosen secrets.
  const payload = useMemo(() => {
    const fixed = replaceSecrets(scanned, chosen)
    const get = (name) => fixed.find((f) => f.name === name)?.content
    if (isLimits) {
      let limits = limitsState
      if (chosen.length) {
        let hostvars = {} // never the originals
        try { hostvars = loadYaml(get('host variables')) } catch { /* left out */ }
        limits = { ...limitsState, hostvars }
      }
      return { yaml: '', facts: null, files: [], meta: { mode: 'limits', limits } }
    }
    let sharedFacts = facts
    if (factsText && chosen.some((s) => s.file === 'facts')) {
      try { sharedFacts = loadYaml(get('facts')) } catch { sharedFacts = null } // never the originals
    }
    const files = isPlaybook && !taskOnly ? fixed.filter((f) => keep.some((k) => k.name === f.name)).map((f) => ({ ...keep.find((k) => k.name === f.name), content: f.content })) : []
    const view = withView && isPlaybook && !taskOnly ? viewState : null
    return {
      yaml: mainName ? get(mainName) ?? '' : '',
      facts: sharedFacts,
      files,
      meta: { ...(isPlaybook && !taskOnly ? { mainPath } : {}), ...(view ? { viewState: view } : {}) },
    }
  }, [isLimits, limitsState, scanned, chosen, facts, factsText, isPlaybook, taskOnly, keep, withView, viewState, mainName, mainPath])

  const page = taskOnly ? '/snippet' : pathname
  const plain = useMemo(() => encodeState(payload.yaml, payload.facts, payload.files, payload.meta), [payload])
  // A protected link is the same data plus salt, IV and tag: about 60 more characters.
  const length = (plain?.length ?? 0) + 1 + (protect ? 60 : 0)
  const fits = length <= MAX_LINK_HASH
  const passphraseOk = !protect || passphrase.length >= MIN_PASSPHRASE

  const encode = async () => (protect
    ? encodeLockedState(payload.yaml, payload.facts, payload.files, payload.meta, passphrase)
    : plain)

  const copy = async () => {
    setBusy(true); setStatus(null)
    try {
      const { url, tooLong } = shareUrlFor(await encode(), page)
      if (tooLong) { setStatus('error'); return }
      await navigator.clipboard.writeText(url)
      setStatus('copied')
    } catch {
      setStatus('error')
    } finally { setBusy(false) }
  }

  // The same content as a post: code, result and the link behind a few words.
  const post = useMemo(() => {
    const { url } = shareUrlFor(plain, page)
    if (!url || protect) return ''
    return forumPost({
      mode: taskOnly ? 'snippet' : mode, source: payload.yaml, facts: payload.facts, url, mainPath,
      fileCount: payload.files.length, model, host, limits: payload.meta.limits,
    })
  }, [plain, page, protect, taskOnly, mode, payload, mainPath, model, host])

  // Two steps: a post is public, so it's read before it can be copied.
  const copyPost = async () => {
    if (!showPost) { setShowPost(true); setStatus(null); return }
    setStatus(null)
    try {
      await navigator.clipboard.writeText(post)
      setStatus('post')
    } catch { setStatus('error') }
  }

  const saveFile = async () => {
    setBusy(true); setStatus(null)
    try {
      const base = (taskOnly ? 'task' : (mainPath || mode).split('/').pop().replace(/\.[^.]+$/, '')) || 'ansible101'
      const blob = new Blob([shareFileContent(await encode(), page)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = Object.assign(document.createElement('a'), { href: url, download: `${base}${SHARE_FILE_EXT}` })
      document.body.appendChild(a); a.click(); a.remove()
      URL.revokeObjectURL(url)
      setStatus('saved')
    } catch {
      setStatus('error')
    } finally { setBusy(false) }
  }

  const leftSize = left.reduce((s, x) => s + x.size, 0)
  const viewSummary = viewState && [
    VIEW_LABEL[viewState.view],
    selectedItem?.label && `task "${selectedItem.label}"`,
    viewState.host && `host ${viewState.host}`,
    viewState.compareHost && `compared with ${viewState.compareHost}`,
  ].filter(Boolean).join(' · ')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sign/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="share-title"
        className="max-h-[calc(100vh-2rem)] w-full max-w-[540px] overflow-y-auto rounded-sm border-2 border-ink bg-panel p-5 text-ink shadow-[0_16px_32px_-12px_rgb(0_0_0/0.45)]">
        <div className="mb-1 flex items-center gap-2">
          <Share2 size={16} />
          <h2 id="share-title" className="font-bold">Share</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid h-7 w-7 place-items-center rounded-sm text-ink2 hover:bg-panel2 hover:text-ink"><X size={16} /></button>
        </div>
        <p className="mb-4 flex gap-2 text-xs leading-relaxed text-ink2">
          <ShieldCheck size={14} className="mt-px shrink-0 text-ink" />
          This all happens in your browser. The link carries the content itself, after the #, which browsers never send to a server. Anyone with the link can open it unless you add a passphrase.
        </p>

        {isPlaybook && singleTask && (
          <fieldset className="mb-3">
            <legend className="mb-1 text-xs font-bold text-ink2">What to share</legend>
            <div className="flex flex-wrap gap-2">
              {[['project', 'This project'], ['task', `Just "${selectedItem.label}"`]].map(([v, l]) => (
                <label key={v} className={`flex min-h-8 max-w-full cursor-pointer items-center gap-2 rounded-sm border-2 px-2.5 text-sm ${scope === v ? 'border-signal bg-signalsoft' : 'border-line2'}`}>
                  <input type="radio" name="share-scope" value={v} checked={scope === v} onChange={() => setScope(v)} className="accent-[rgb(var(--ink))]" />
                  <span className="truncate">{l}</span>
                </label>
              ))}
            </div>
            {taskOnly && <p className="mt-1.5 text-xs text-ink3">Opens in One task, with its arguments explained. Much shorter than the whole project.</p>}
          </fieldset>
        )}

        {isPlaybook && !taskOnly && (
          <div className="mb-2 border-t border-line pt-2">
            {extraFiles.length > 0 && (
              <Check id="share-trim" checked={trim} onChange={setTrim}
                note={trim
                  ? (left.length ? `${left.length} file${left.length === 1 ? '' : 's'} left out (${kb(leftSize)}): other playbooks, roles nothing uses, and docs. ${keep.length + 1} kept.` : 'Every file is used, so nothing is left out.')
                  : `All ${extraFiles.length + 1} files go in.`}>
                Leave out files this playbook doesn&apos;t use
              </Check>
            )}
            {trim && left.length > 0 && (
              <div className="mb-1 ml-6">
                <button type="button" onClick={() => setShowLeft((v) => !v)} aria-expanded={showLeft} className="inline-flex items-center gap-1 text-xs text-signalink underline-offset-2 hover:underline">
                  <ChevronRight size={12} className={showLeft ? 'rotate-90' : ''} /> Show which
                </button>
                {showLeft && (
                  <ul className="mt-1 max-h-32 overflow-y-auto rounded-sm border border-line bg-panel2 px-2 py-1 font-mono text-xs leading-relaxed text-ink2">
                    {left.map((x) => <li key={x.file.name} className="truncate" title={`${x.file.name}: ${x.reason}`}>{x.file.name} <span className="font-sans text-ink3">· {x.reason}</span></li>)}
                  </ul>
                )}
              </div>
            )}
            {viewSummary && (
              <Check id="share-view" checked={withView} onChange={setWithView} note={viewSummary}>
                Open it where you are
              </Check>
            )}
          </div>
        )}

        {(!isLimits || hostvarsText) && (
          <div className="mb-2 border-t border-line pt-2">
            {secrets.length === 0 ? (
              <p className="flex gap-2 py-1.5 text-sm text-ink2"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-ink" />No passwords, tokens or private keys spotted. Values encrypted with Ansible Vault are left as they are.</p>
            ) : (
              <div className="rounded-sm border border-changed bg-changed/10 p-2.5">
                <p className="mb-1 flex gap-2 text-sm font-bold"><AlertTriangle size={15} className="mt-0.5 shrink-0 text-changed" />{secrets.length} thing{secrets.length === 1 ? '' : 's'} look{secrets.length === 1 ? 's' : ''} like a secret</p>
                <p className="mb-1.5 text-xs text-ink2">Ticked ones are swapped for <code className="font-mono">{PLACEHOLDER}</code> in what you share. Your own files don&apos;t change.</p>
                <ul className="max-h-40 overflow-y-auto">
                  {secrets.map((s) => (
                    <li key={s.id}>
                      <label className="flex cursor-pointer items-start gap-2 py-1.5 text-xs">
                        <input type="checkbox" checked={!skip.has(s.id)} onChange={(e) => setSkip((prev) => { const n = new Set(prev); if (e.target.checked) n.delete(s.id); else n.add(s.id); return n })} className="h-4 w-4 shrink-0 accent-[rgb(var(--ink))]" />
                        <span className="min-w-0 flex-1 font-mono">
                          <span className="block break-all text-ink"><b>{s.key}</b> <span className="text-ink2">{s.preview}</span></span>
                          <span className="flex text-ink2"><PathLine path={s.file} line={s.line} /></span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="mb-3 border-t border-line pt-2">
          <Check id="share-protect" checked={protect} onChange={(v) => { setProtect(v); setStatus(null) }}
            note={protect ? 'Send the passphrase some other way. It can’t be recovered: without it, the link can’t be opened by anyone, including you.' : 'Encrypted in your browser, so the link alone shows nothing.'}>
            <span className="inline-flex items-center gap-1.5"><Lock size={13} /> Protect with a passphrase</span>
          </Check>
          {protect && (
            <div className="ml-6 mt-1">
              <FieldLabel htmlFor="share-pass">Passphrase (at least {MIN_PASSPHRASE} characters)</FieldLabel>
              <input id="share-pass" type="password" autoComplete="new-password" value={passphrase} onChange={(e) => { setPassphrase(e.target.value); setStatus(null) }}
                className="h-9 w-full rounded-sm border-2 border-line2 bg-panel px-2.5 text-sm text-ink outline-none focus:border-signal" />
            </div>
          )}
        </div>

        <div className="rounded-sm border border-line bg-panel2 p-3">
          <div className="mb-2 flex items-baseline justify-between gap-3 text-xs">
            <span className="font-bold text-ink">{fits ? 'Fits in a link' : 'Too big for a link'}</span>
            <span className="tabular-nums text-ink3">{kb(length)} of {kb(MAX_LINK_HASH)}</span>
          </div>
          <div className="mb-3 h-1.5 overflow-hidden rounded-sm bg-line" aria-hidden="true">
            <div className={`h-full ${fits ? 'bg-ink' : 'bg-changed'}`} style={{ width: `${Math.min(100, (length / MAX_LINK_HASH) * 100)}%` }} />
          </div>
          {!fits && <p className="mb-3 text-xs text-ink2">{isPlaybook && !trim && left.length === 0 && extraFiles.length ? 'Try leaving out unused files, or ' : ''}Download a share file instead and send it however you like. Dropping it on Ansible101 opens it just like the link.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={Link2} onClick={copy} disabled={!fits || !passphraseOk || busy}>{busy && protect ? 'Encrypting…' : 'Copy link'}</Button>
            <Button variant="outline" icon={MessageSquareQuote} onClick={copyPost} disabled={!post || busy}>{showPost && post ? 'Copy this post' : 'Copy for forum'}</Button>
            <Button variant="outline" icon={Download} onClick={saveFile} disabled={!passphraseOk || busy}>Download share file</Button>
            <span role="status" className="text-sm">
              {status === 'copied' && <b>Link copied.</b>}
              {status === 'post' && <b>Post copied.</b>}
              {status === 'saved' && <b>Share file saved.</b>}
              {status === 'error' && <span className="text-failed">That didn&apos;t work. Try the share file.</span>}
            </span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-ink2">
            {protect
              ? 'Copy for forum is off while the link has a passphrase: the post would show the code to everyone.'
              : 'Copy for forum gives you Markdown with the code, the result and the link behind a few words, for GitHub, Reddit, Stack Overflow or the Ansible forum. You see the post before you copy it.'}
          </p>
          {post && showPost && (
            <div className="mt-3 border-t border-line pt-3">
              <p className="mb-1.5 flex gap-2 text-sm"><AlertTriangle size={15} className="mt-0.5 shrink-0 text-changed" /><span><b>Read this before you post it.</b> Anyone can see it, and the check for passwords can miss some. Look for host names, addresses and anything internal too.</span></p>
              {payload.files.length > 0 && <p className="mb-1.5 break-words text-xs text-ink2">The link also opens {payload.files.length === 1 ? 'this file' : `these ${payload.files.length} files`}: <span className="font-mono">{payload.files.slice(0, 12).map((f) => f.name).join(', ')}</span>{payload.files.length > 12 ? ` and ${payload.files.length - 12} more` : ''}.</p>}
              {/* The link is cut short here only; the copied post has all of it. */}
              <pre tabIndex={0} aria-label="The post" className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-sm border border-line bg-panel px-2 py-1.5 font-mono text-xs leading-relaxed text-ink">{post.replace(/(\]\(https?:\/\/[^#)]+#.{12})[^)]*\)\n$/, '$1…)')}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
