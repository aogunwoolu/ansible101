/* eslint-disable react/prop-types */
import React from 'react'
import { ArrowLeft } from 'lucide-react'

export default function AboutPage({ onNavigateHome }) {
  return (
    <div className="min-h-screen md:h-[100dvh] overflow-y-auto bg-slate-950 text-slate-200">
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
        <button onClick={onNavigateHome} className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
          <ArrowLeft size={14} /> Back
        </button>

        <h1 className="mt-8 text-2xl font-semibold text-white">About Ansible101</h1>
        <div className="mt-4 space-y-4 text-sm leading-7 text-slate-300">
          <p>
            Ansible101 reads a playbook and shows you what it will do: the order tasks run in,
            which ones a <code className="text-cyan-300">when:</code> would skip, where each variable&apos;s value comes from,
            and what a Jinja2 expression evaluates to. Nothing runs against real hosts.
          </p>
          <p>
            It all happens in your browser. Files you open are never uploaded. Your work is saved in this
            browser&apos;s local storage. The Share button puts the content in the link itself (after the #),
            so anyone with the link can read it. Don&apos;t share links to anything containing secrets.
          </p>
          <p>
            The results are a static reading of your YAML, not a real run. Facts, registered results and
            dynamic inventory are whatever you mock them as, and some filters behave slightly differently
            from Ansible&apos;s. If it matters, check with <code className="text-cyan-300">ansible-playbook --check</code>.
          </p>
        </div>

        <h2 className="mt-10 text-base font-semibold text-white">Source and bugs</h2>
        <p className="mt-2 text-sm leading-7 text-slate-300">
          The code is on{' '}
          <a href="https://github.com/aogunwoolu/ansible101" target="_blank" rel="noreferrer" className="text-cyan-300 underline underline-offset-2 hover:text-cyan-200">GitHub</a>.
          If something is explained wrongly, open an issue with the YAML that caused it.
        </p>

        <h2 className="mt-10 text-base font-semibold text-white">Trademark</h2>
        <p className="mt-2 text-sm leading-7 text-slate-300">
          Ansible® is a trademark of Red Hat, LLC, registered in the United States and other countries.
          Ansible101 is an independent project, not affiliated with, endorsed by or sponsored by Red Hat, Inc.
          For official documentation see{' '}
          <a href="https://docs.ansible.com/" target="_blank" rel="noreferrer" className="text-cyan-300 underline underline-offset-2 hover:text-cyan-200">docs.ansible.com</a>.
        </p>
      </div>
    </div>
  )
}
