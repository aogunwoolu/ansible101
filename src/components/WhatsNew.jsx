/* eslint-disable react/prop-types */
/**
 * What's new: a list you open when you want it, never a band across the work.
 * A dot marks the button until the current list has been seen once.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useDialogFocus } from '../lib/useDialogFocus'

// Bump when there is something new to announce.
const VERSION = '2027-01-forum'
const KEY = 'ansible101:seenChanges'

const CHANGES = [
  ['Copy for forum', 'In Share: your code, the result and a link as Markdown, ready to paste into GitHub, Reddit, Stack Overflow or the Ansible forum.'],
  ['Checks', 'What Ansible will stop on and what is probably a mistake, underlined in the editor and marked in Run order. Warnings that the files you haven’t added could explain stay quiet.'],
  ['Secrets by name', 'vault_* names count as set wherever an encrypted file applies, and lookups into HashiCorp Vault and other stores are named. Nothing is ever decrypted or fetched.'],
  ['requirements.yml', 'Roles and collections the playbook uses, next to what requirements.yml asks for, with a warning for anything a fresh checkout won’t have.'],
  ['Dynamic inventories', 'aws_ec2.yml and other plugin configs explained, with stand-in hosts to see which groups each lands in, or real ansible-inventory output to use instead.'],
  ['ansible-core 2.19 help', 'Turn it on in Checks to see what 2.19 and later stop on, with the file, line and a fix.'],
  ['Compare two hosts', 'In Variables, pick a second host to see only the variables whose value or source differs.'],
  ['Start from a role', 'Open a role or a collection on its own and it runs straight away.'],
  ['Your work stays in your browser', 'The editor and fonts are bundled, and nothing you paste, open or share is uploaded.'],
]

function seenNow() {
  try { return localStorage.getItem(KEY) === VERSION } catch { return true }
}

/** { unseen, open, show, close }: the dot and the dialog's state. */
export function useWhatsNew() {
  const [unseen, setUnseen] = useState(() => !seenNow())
  const [open, setOpen] = useState(false)
  const show = useCallback(() => {
    setOpen(true)
    setUnseen(false)
    try { localStorage.setItem(KEY, VERSION) } catch { /* storage blocked */ }
  }, [])
  return { unseen, open, show, close: useCallback(() => setOpen(false), []) }
}

/** The dot that marks something unseen, beside a button's icon. It takes the button's own ink (white on the bar, ink in a menu): orange means state. */
export function NewDot({ className = '' }) {
  return <span aria-hidden="true" className={`absolute h-2 w-2 rounded-sm bg-current ${className}`} />
}

export default function WhatsNewDialog({ open, onClose }) {
  const ref = useRef(null)
  useDialogFocus(ref, open)
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-sign/50 p-4 pt-16" onClick={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="whats-new-title" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full max-w-[560px] flex-col rounded-sm border-2 border-ink bg-panel text-ink shadow-[0_12px_28px_-10px_rgb(0_0_0/0.4)]">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <h2 id="whats-new-title" className="flex-1 font-bold">What’s new</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-sm text-ink2 hover:bg-panel2 hover:text-ink"><X size={16} /></button>
        </div>
        <ul className="space-y-3 overflow-y-auto px-4 py-3">
          {CHANGES.map(([title, body]) => (
            <li key={title} className="text-sm">
              <b className="block">{title}</b>
              <span className="text-ink2">{body}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
