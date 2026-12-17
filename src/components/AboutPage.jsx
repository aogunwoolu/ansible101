/* eslint-disable react/prop-types */
import React from 'react'
import { ArrowLeft } from 'lucide-react'

export default function AboutPage({ onNavigateHome, onFeedback }) {
  return (
    <div className="min-h-screen md:h-[100dvh] overflow-y-auto bg-ground text-ink">
      <div className="mx-auto max-w-[34rem] px-4 py-8 sm:px-6 sm:py-12">
        <button onClick={onNavigateHome} className="-ml-2 inline-flex h-8 items-center gap-1.5 rounded-sm px-2 text-sm text-ink2 hover:bg-panel2 hover:text-ink">
          <ArrowLeft size={14} /> Back
        </button>

        <h1 className="mt-8 text-2xl font-bold text-ink">About Ansible101</h1>
        <div className="mt-4 space-y-4 text-lg leading-7 text-ink2">
          <p>
            Ansible101 reads a playbook and shows you what it will do: the order tasks run in,
            which ones a <code className="text-ink">when:</code> would skip, where each variable&apos;s value comes from,
            and what a Jinja2 expression evaluates to. Nothing runs against real hosts.
          </p>
          <p>
            It all happens in your browser. Nothing you paste, open or share is uploaded: the editor and fonts are bundled, and the app never sends your content anywhere. The site counts page visits with Cloudflare Web Analytics, which uses no cookies and records only the page path and referrer, with anything after # or ? removed. Your work is saved in this
            browser&apos;s local storage. Share puts the content in the link itself (after the #), so anyone
            with the link can read it. Before you copy it, it flags anything that looks like a password or key and
            swaps it for a placeholder, and you can add a passphrase, which encrypts the link in your browser.
            Projects too big for a link become a small share file you send yourself.
            Send feedback, in the ⋯ menu, sends what you type and which view you&apos;re in, plus only the extras you tick: files, device info, console messages or the open files, each of which you can preview first.
          </p>
          <p>
            The results are a static reading of your YAML, not a real run. Facts, registered results and
            dynamic inventory are whatever you mock them as, and some filters behave slightly differently
            from Ansible&apos;s. If it matters, check with <code className="text-ink">ansible-playbook --check</code>.
          </p>
        </div>

        <h2 className="mt-10 text-xl font-bold text-ink">Guides</h2>
        <p className="mt-2 text-lg leading-7 text-ink2">
          Short answers to common questions, each with an example that opens here:{' '}
          <a href="/guides/ansible-variable-precedence" className="text-signalink underline underline-offset-2 hover:decoration-2">variable precedence</a>,{' '}
          <a href="/guides/ansible-limit-host-patterns" className="text-signalink underline underline-offset-2 hover:decoration-2">--limit patterns</a>,{' '}
          <a href="/guides/ansible-when-task-skipped" className="text-signalink underline underline-offset-2 hover:decoration-2">why a task is skipped</a>,{' '}
          <a href="/guides/ansible-jinja2-filters" className="text-signalink underline underline-offset-2 hover:decoration-2">Jinja2 filters</a> and{' '}
          <a href="/guides/ansible-playbook-execution-order" className="text-signalink underline underline-offset-2 hover:decoration-2">run order</a>.
        </p>

        <h2 className="mt-10 text-xl font-bold text-ink">Reference</h2>
        <p className="mt-2 text-lg leading-7 text-ink2">
          <a href="/filters/" className="text-signalink underline underline-offset-2 hover:decoration-2">Filters and tests</a>: every example run in real Ansible, with its output.{' '}
          <a href="/errors/" className="text-signalink underline underline-offset-2 hover:decoration-2">Common errors</a>: the exact message, a playbook that causes it, and the fix.
        </p>

        <h2 className="mt-10 text-xl font-bold text-ink">Source and bugs</h2>
        <p className="mt-2 text-lg leading-7 text-ink2">
          The code is on{' '}
          <a href="https://github.com/aogunwoolu/ansible101" target="_blank" rel="noreferrer" className="text-signalink underline underline-offset-2 hover:decoration-2">GitHub</a>.
          If something is explained wrongly, open an issue with the YAML that caused it, or{' '}
          <button type="button" onClick={onFeedback} className="text-signalink underline underline-offset-2 hover:decoration-2">send feedback</button>{' '}
          from here.
        </p>

        <h2 className="mt-10 text-xl font-bold text-ink">Trademark</h2>
        <p className="mt-2 text-lg leading-7 text-ink2">
          Ansible® is a trademark of Red Hat, LLC, registered in the United States and other countries.
          Ansible101 is an independent project, not affiliated with, endorsed by or sponsored by Red Hat, Inc.
          For official documentation see{' '}
          <a href="https://docs.ansible.com/" target="_blank" rel="noreferrer" className="text-signalink underline underline-offset-2 hover:decoration-2">docs.ansible.com</a>.
        </p>
      </div>
    </div>
  )
}
