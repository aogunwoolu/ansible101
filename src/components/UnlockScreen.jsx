/* eslint-disable react/prop-types */
/**
 * Shown for a passphrase-protected link (or share file). The content is
 * decrypted here in the browser; nothing is sent anywhere.
 */
import React, { useEffect, useRef, useState } from 'react'
import { Lock, Loader2 } from 'lucide-react'
import { Button, FieldLabel } from './ui'
import { decodeLockedState } from '../lib/shareUrl'

export default function UnlockScreen({ locked, onUnlocked, onCancel }) {
  const [passphrase, setPassphrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState(false)
  const inputRef = useRef(null)
  useEffect(() => { inputRef.current?.focus() }, [])

  const submit = async (e) => {
    e.preventDefault()
    if (!passphrase || busy) return
    setBusy(true); setWrong(false)
    const state = await decodeLockedState(locked, passphrase)
    setBusy(false)
    if (state) onUnlocked(state)
    else { setWrong(true); inputRef.current?.select() }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-ground p-4 text-ink">
      <form onSubmit={submit} className="w-full max-w-[420px] rounded-sm border-2 border-ink bg-panel p-5">
        <div className="mb-2 flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-sm bg-sign text-signink" aria-hidden="true"><Lock size={15} /></span>
          <h1 className="font-bold">This link is protected</h1>
        </div>
        <p className="mb-4 text-sm leading-relaxed text-ink2">Whoever shared it should have sent you a passphrase separately. It&apos;s checked and decrypted in this browser; nothing is sent anywhere.</p>
        <FieldLabel htmlFor="unlock-pass">Passphrase</FieldLabel>
        <input ref={inputRef} id="unlock-pass" type="password" autoComplete="off" value={passphrase}
          onChange={(e) => { setPassphrase(e.target.value); setWrong(false) }}
          aria-invalid={wrong} aria-describedby={wrong ? 'unlock-wrong' : undefined}
          className={`mb-1 h-9 w-full rounded-sm border-2 bg-panel px-2.5 text-sm text-ink outline-none ${wrong ? 'border-failed' : 'border-line2 focus:border-signal'}`} />
        <p id="unlock-wrong" role="alert" className="mb-3 min-h-5 text-xs text-failed">{wrong ? 'That passphrase doesn’t open this link. Check it and try again.' : ''}</p>
        <div className="flex items-center gap-2">
          <Button type="submit" variant="primary" disabled={!passphrase || busy}>{busy ? <><Loader2 size={15} className="animate-spin" /> Opening…</> : 'Open'}</Button>
          <Button variant="quiet" onClick={onCancel}>Go to the start page</Button>
        </div>
      </form>
    </div>
  )
}
