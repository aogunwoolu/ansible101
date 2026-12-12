/* eslint-disable react/prop-types */
import React, { useState } from 'react'
import { X, ChevronDown, ChevronUp } from 'lucide-react'

// Bump when there is something new to announce; a dismissal only hides this version.
const VERSION = '2026-12-install-reference'
const KEY = 'ansible101:seenChanges'

const CHANGES = [
  ['Install it as an app', 'Use the install button in your browser’s address bar. It opens offline, and .yml files get an Open with Ansible101 option.'],
  ['Examples for every filter', 'Each filter step in the Jinja2 view links to a page of examples, all run in real Ansible: ansible101.com/filters. Common errors are explained at ansible101.com/errors.'],
  ['More accurate Jinja2', 'Comparison tests in select and selectattr, list + list, negative indexes, Python string methods, dict(), subelements, combine with list_merge, and Ansible’s exact to_json and to_yaml output.'],
  ['Run order', 'Every task in the order Ansible runs it, with the file and line it lives in. Handles repos with thousands of tasks; step through with the Next button or the arrow keys.'],
  ['A cleaner graph', 'One straight line from top to bottom. Roles, includes and blocks collapse, and notify arrows only appear for the task you pick, so nothing crosses.'],
  ['Compare with a real run', 'Paste ansible-playbook or AWX output and each task is marked ok, changed, failed or skipped, per host.'],
  ['Exact sources for variables', 'Every value links to the file and line that set it, including group_vars, host_vars, role defaults, collections and -e.'],
  ['Whole repositories', 'Role dependencies, collection roles, blocks with rescue and always, include_role with tasks_from, import_playbook and role handlers.'],
  ['Finding your way in big runs', 'An outline of plays and roles beside the run order, a bar showing which play and role you have scrolled into, task counts on every role, and a button to skip past the current role.'],
  ['Nothing leaves your browser', 'The editor and fonts are bundled, so after the page loads nothing is fetched from anywhere.'],
  ['Light and dark', 'Follows your system setting; switch with the sun and moon button.'],
]

function seen() {
  try { return localStorage.getItem(KEY) === VERSION } catch { return false }
}

export default function WhatsNew() {
  const [hidden, setHidden] = useState(seen)
  const [open, setOpen] = useState(false)
  if (hidden) return null

  const dismiss = () => {
    try { localStorage.setItem(KEY, VERSION) } catch { /* storage blocked */ }
    setHidden(true)
  }

  return (
    <section aria-label="What's new" className="shrink-0 border-b-2 border-ink bg-panel">
      <div className="flex items-center gap-3 px-3 py-2 md:px-4">
        <p className="min-w-0 flex-1 text-sm">
          <b>Install Ansible101 as an app.</b>{' '}
          <span className="text-ink2">It works offline and opens .yml files. Plus a page of real-Ansible examples for every filter, and a more accurate Jinja2 view.</span>
        </p>
        <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm border-2 border-ink px-2.5 text-sm font-bold hover:bg-panel2">
          {open ? 'Hide' : 'What changed'} {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
        <button onClick={dismiss} aria-label="Dismiss" className="grid h-8 w-8 shrink-0 place-items-center rounded-sm hover:bg-panel2"><X size={18} /></button>
      </div>
      {open && (
        <ul className="grid gap-x-8 gap-y-3 border-t border-line px-4 py-3 md:grid-cols-2 xl:grid-cols-3">
          {CHANGES.map(([title, body]) => (
            <li key={title} className="text-sm">
              <b className="block">{title}</b>
              <span className="text-ink2">{body}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
