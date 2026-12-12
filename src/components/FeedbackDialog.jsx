/* eslint-disable react/prop-types */
import React, { useEffect, useRef, useState } from 'react'
import { MessageSquare, X } from 'lucide-react'
import { Button, FieldLabel, TextInput } from './ui'

const MAX = 2000

/**
 * Sends a short message to the maintainer (a Discord channel, through the
 * /api/feedback function). Only what is typed here and the current view are
 * sent: never the playbook, files or variables.
 */
export default function FeedbackDialog({ view, onClose }) {
  const [message, setMessage] = useState('')
  const [contact, setContact] = useState('')
  const [website, setWebsite] = useState('') // honeypot: people never see or fill it
  const [status, setStatus] = useState('idle') // idle | sending | sent | error
  const [error, setError] = useState('')
  const [number, setNumber] = useState(null)
  const textRef = useRef(null)

  useEffect(() => {
    textRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const send = async (e) => {
    e.preventDefault()
    if (message.trim().length < 3 || status === 'sending') return
    setStatus('sending')
    setError('')
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: message.trim(), contact: contact.trim(), view, website }),
      })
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sign/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="feedback-title" className="w-full max-w-[460px] rounded-sm border-2 border-ink bg-panel p-5 text-ink shadow-[0_16px_32px_-12px_rgb(0_0_0/0.45)]">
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
            <textarea
              id="fb-message"
              ref={textRef}
              value={message}
              maxLength={MAX}
              onChange={(e) => setMessage(e.target.value)}
              rows={6}
              className="w-full resize-y rounded-sm border-2 border-line2 bg-panel px-2.5 py-2 text-sm text-ink outline-none placeholder:text-ink3 focus:border-signal"
              placeholder="For example: the run order is wrong when a role is included twice."
            />
            <div className="mb-3 text-right text-xs text-ink3">{message.length}/{MAX}</div>

            <FieldLabel htmlFor="fb-contact">How to reach you (optional)</FieldLabel>
            <TextInput id="fb-contact" value={contact} maxLength={200} onChange={(e) => setContact(e.target.value)} placeholder="Email, Reddit or GitHub username" />

            <div aria-hidden="true" className="absolute left-[-9999px] h-px w-px overflow-hidden">
              <label htmlFor="fb-website">Website</label>
              <input id="fb-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>

            <p className="mt-3 text-xs leading-relaxed text-ink3">
              Only what you type here and the view you&apos;re in ({view}) are sent. Your playbook, files and variables are not.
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
