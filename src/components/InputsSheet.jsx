/* eslint-disable react/prop-types */
/**
 * Inputs: every value you supply, in one place. -e extra vars, stand-ins for
 * what tasks register or set_fact, the facts a host would gather, and test
 * values for play vars. They used to live in three places under four names.
 * A side sheet, so the run or the variables stay in view while you change them.
 */
import React, { useEffect, useMemo, useRef } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'
import { extractRuntimeVars } from '../lib/precedence'
import { useDialogFocus } from '../lib/useDialogFocus'
import ExtraVarsPanel from './ExtraVarsPanel'
import RuntimeMocksPanel from './RuntimeMocksPanel'
import MockContextPanel from './MockContextPanel'
import PlayVarsPanel from './PlayVarsPanel'

/** How many inputs are set, for the button's count. */
export function inputsCount({ picked = [], pairs = [], mocks = {}, userVars = {} }) {
  return picked.length + pairs.filter((p) => p.key).length + Object.keys(mocks).length + Object.keys(userVars).length
}

export default function InputsSheet({
  open, onClose, projectModel, activePlaybook,
  picked, setPicked, pairs, setPairs, mocks, setMocks, facts, setFacts,
  playbookText, plays, userVars, setUserVars,
}) {
  const ref = useRef(null)
  useDialogFocus(ref, open, { trap: false })
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape' && ref.current?.contains(document.activeElement)) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])
  const varsFiles = useMemo(() => Object.keys(projectModel.files).filter((p) => /\.(ya?ml|json)$/i.test(p)).sort(), [projectModel])
  const runtimeVars = useMemo(() => (activePlaybook ? extractRuntimeVars(activePlaybook, projectModel) : []), [activePlaybook, projectModel])
  if (!open) return null
  const togglePick = (f) => setPicked((p) => (p.includes(f) ? p.filter((x) => x !== f) : [...p, f]))
  return (
    <aside
      ref={ref}
      aria-labelledby="inputs-title"
      className="absolute inset-y-0 right-0 z-40 flex w-full max-w-[460px] flex-col border-l-2 border-ink bg-panel text-ink shadow-[0_12px_28px_-10px_rgb(0_0_0/0.4)]"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
        <SlidersHorizontal size={15} className="text-ink2" />
        <h2 id="inputs-title" className="flex-1 text-sm font-bold">Inputs</h2>
        <button type="button" onClick={onClose} aria-label="Close inputs" className="grid h-8 w-8 place-items-center rounded-sm text-ink2 hover:bg-panel2 hover:text-ink"><X size={16} /></button>
      </div>
      <p className="shrink-0 px-3 pt-2 text-xs text-ink2">Values Ansible would only know when it runs. Run order, Variables and Checks all use them.</p>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        <ExtraVarsPanel candidateFiles={varsFiles} picked={picked} onTogglePick={togglePick} pairs={pairs} onPairsChange={setPairs} />
        <RuntimeMocksPanel runtimeVars={runtimeVars} mocks={mocks} onMockChange={(name, value) => setMocks((m) => { const { [name]: _was, ...rest } = m; return value === '' ? rest : { ...rest, [name]: value } })} />
        <MockContextPanel facts={facts} onFactsChange={setFacts} defaultCollapsed />
        <PlayVarsPanel yamlText={playbookText} plays={plays} userVars={userVars} onUserVarsChange={setUserVars} />
      </div>
    </aside>
  )
}
