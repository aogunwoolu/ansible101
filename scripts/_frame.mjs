import fs from 'node:fs'
const f = 'src/App.jsx'
let t = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
let bad = 0
const swap = (a, b) => { if (!t.includes(a)) { bad++; console.log('MISSING:', a.slice(0, 90).replace(/\n/g, '⏎')) } else t = t.replace(a, b) }
const cut = (start, end, replacement = '') => {
  const i = t.indexOf(start); const j = t.indexOf(end, i + start.length)
  if (i < 0 || j < 0) { bad++; console.log('MISSING cut:', start.slice(0, 70)); return }
  t = t.slice(0, i) + replacement + t.slice(j)
}

// ── imports and state ──
swap("import WhatsNew from './components/WhatsNew'", "import WhatsNewDialog, { useWhatsNew, NewDot } from './components/WhatsNew'\nimport InputsSheet, { inputsCount } from './components/InputsSheet'")
swap("MessageSquare, X, ListChecks, Check,", "MessageSquare, X, ListChecks, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, Newspaper,")
swap("  standIns: 'ansible101:standInHosts',\n}", "  standIns: 'ansible101:standInHosts',\n  source: 'ansible101:sourceOpen',\n}")
swap("  useEffect(() => writeLS(LS.checks, checks), [checks])",
`  useEffect(() => writeLS(LS.checks, checks), [checks])
  // The source pane (files + editor). Unset means: open for a pasted playbook,
  // closed for a project, where the engineer reads file:line here and edits in
  // their own editor. Any file:line link opens it.
  const [sourcePref, setSourcePref] = useState(() => readLS(LS.source, null))
  useEffect(() => { if (sourcePref !== null) writeLS(LS.source, sourcePref) }, [sourcePref])
  const [inputsOpen, setInputsOpen] = useState(false)
  const news = useWhatsNew()`)

// Checks is always a tab; its switches live in the view.
swap("  const activeView = (() => { const v = view === 'upgrade' ? 'checks' : (view ?? 'graph'); return v === 'checks' && !checksOn ? 'run' : v })()",
`  const activeView = view === 'upgrade' ? 'checks' : (view ?? 'graph')
  const sourceOpen = mode !== 'playbook' || (sourcePref ?? extraFiles.length === 0)
  const sourceOpenRef = useRef(sourceOpen)
  sourceOpenRef.current = sourceOpen
  // Ctrl+B / Cmd+B shows or hides the source, as the sidebar does in most editors.
  useEffect(() => {
    if (mode !== 'playbook') return undefined
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setSourcePref(!sourceOpenRef.current)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode])`)

// ── header ──
swap(`            <button
              onClick={() => setLogOpen((v) => !v)}
              className={\`hidden h-8 items-center gap-2 rounded-sm border-2 px-2.5 text-sm font-bold sm:inline-flex \${runLog ? 'border-signal bg-signal text-onsignal' : 'border-signink2/60 hover:border-signink'}\`}
              aria-expanded={logOpen}
            >`, `            <button
              onClick={() => setLogOpen((v) => !v)}
              className={\`hidden h-8 items-center gap-2 rounded-sm px-2.5 text-sm sm:inline-flex \${runLog ? 'font-bold text-signink' : 'text-signink2 hover:text-signink'}\`}
              aria-expanded={logOpen}
            >`)
cut(`          <button onClick={toggleTheme} aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}`, `          <div className="relative" ref={menuRef}>`)
swap(`            <button onClick={() => setMenuOpen((o) => !o)} aria-label="More" aria-expanded={menuOpen} className="grid h-8 w-8 place-items-center rounded-sm text-signink2 hover:text-signink">
              <MoreHorizontal size={18} />
            </button>`, `            <button onClick={() => setMenuOpen((o) => !o)} aria-label={news.unseen ? 'More (something new)' : 'More'} aria-expanded={menuOpen} className="relative grid h-8 w-8 place-items-center rounded-sm text-signink2 hover:text-signink">
              <MoreHorizontal size={18} />
              {news.unseen && <NewDot className="right-1 top-1" />}
            </button>`)
cut(`                <button className={menuItem} onClick={() => runTour(mode)}><HelpCircle size={15} /> Show me around</button>`, `              </div>
            )}
          </div>
        </div>
      </header>`, `                <button className={\`\${menuItem} relative\`} onClick={() => { news.show(); setMenuOpen(false) }}><Newspaper size={15} /> What&apos;s new{news.unseen && <NewDot className="right-3 top-1/2 -translate-y-1/2" />}</button>
                <button className={menuItem} onClick={() => runTour(mode)}><HelpCircle size={15} /> Show me around</button>
                <button className={menuItem} onClick={() => { toggleTheme(); setMenuOpen(false) }}>{theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />} {theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
                {mode === 'playbook' && model && (
                  <div role="group" aria-label="Export the run" className="my-1 border-t border-line pt-1">
                    <button className={menuItem} onClick={() => { download('playbook-flow.mmd', toMermaidFlow(model)); setMenuOpen(false) }}><Download size={15} /> Export as Mermaid</button>
                    <button className={menuItem} onClick={() => { download('playbook-flow.puml', toPlantUmlFlow(model)); setMenuOpen(false) }}><Download size={15} /> Export as PlantUML</button>
                  </div>
                )}
                <div className="my-1 border-t border-line pt-1">
                  <button className={menuItem} onClick={() => { setFeedbackOpen(true); setMenuOpen(false) }}><MessageSquare size={15} /> Send feedback</button>
                  <button className={menuItem} onClick={() => goTo('about')}><Info size={15} /> About and privacy</button>
                </div>
                <div className="mt-1 border-t border-line pt-1">
                  <button className={\`\${menuItem} \${confirmReset ? 'font-bold text-failed' : ''}\`} onClick={handleReset}>
                    <RotateCcw size={15} /> {confirmReset ? 'Click again to clear everything' : 'Start over'}
                  </button>
                </div>
`)

// ── bands ──
swap(`      <WhatsNew />
      {mode === 'playbook' && (
        <LocationBand`, `      <WhatsNewDialog open={news.open} onClose={news.close} />
      {/* The location band is about position in the run, so it shows where the run is the subject. */}
      {mode === 'playbook' && (parseError || activeView === 'run' || activeView === 'graph') && (
        <LocationBand`)
swap("      {mode !== 'playbook' && <ModeBand mode={mode} />}\n", '')

// ── body row: drops land anywhere in playbook mode, so they still work with the source closed ──
swap(`      <div ref={bodyRowRef} className="relative flex flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">`,
`      <div ref={bodyRowRef} {...(mode === 'playbook' ? dropProps : {})} className="relative flex flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        {mode === 'playbook' && (isDragging || isProcessing || dropError) && (
          <div className={\`absolute inset-x-3 top-3 z-50 rounded-sm border-2 px-3 py-2 text-sm font-bold \${dropError && !isDragging ? 'border-failed bg-panel text-failed' : 'pointer-events-none border-signal bg-signal text-onsignal'}\`}>
            {isDragging ? 'Drop to add these files to the project' : isProcessing ? 'Reading files…' : dropError}
          </div>
        )}
        {mode === 'playbook' && (
          <InputsSheet
            open={inputsOpen}
            onClose={() => setInputsOpen(false)}
            projectModel={projectModel}
            activePlaybook={activePlaybook}
            picked={picked}
            setPicked={setPicked}
            pairs={pairs}
            setPairs={setPairs}
            mocks={mocks}
            setMocks={setMocks}
            facts={facts}
            setFacts={setFacts}
            playbookText={debouncedPlaybook}
            plays={plays}
            userVars={userVars}
            setUserVars={setUserVars}
          />
        )}`)

// ── source pane ──
swap(`        {mode !== 'limits' && (
          <div
            data-tour="editor-pane"
            {...(mode === 'playbook' ? dropProps : {})}`, `        {mode !== 'limits' && sourceOpen && (
          <div
            data-tour="editor-pane"`)
cut(`            {mode === 'playbook' && (isDragging || isProcessing || dropError) && (
              <div className={\`absolute inset-x-3 top-3 z-20`, `            <div className="flex flex-col md:min-h-0 md:flex-1 md:flex-row">`)
swap(`                  {editorError && <span className="flex items-center gap-1 text-xs font-bold text-failed"><AlertCircle size={13} /> line {editorError.line + 1}</span>}
                </div>`, `                  {editorError && <span className="flex items-center gap-1 text-xs font-bold text-failed"><AlertCircle size={13} /> line {editorError.line + 1}</span>}
                  {mode === 'playbook' && (
                    <button type="button" onClick={() => setSourcePref(false)} aria-label="Hide the source" title="Hide the source (Ctrl+B)" className="ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-sm text-ink3 hover:bg-panel2 hover:text-ink">
                      <PanelLeftClose size={15} />
                    </button>
                  )}
                </div>`)
cut(`                {editorPanel === 'vars' && mode === 'playbook' && (`, `              </div>
            </div>
          </div>
        )}`, `                {/* One task and Jinja2 render against facts, so they keep the facts here; in a playbook they're in Inputs. */}
                {mode !== 'playbook' && editorPanel === 'facts' && <MockContextPanel facts={facts} onFactsChange={setFacts} />}
                {mode !== 'playbook' && (
                  <div className="flex h-9 shrink-0 items-center gap-1 border-t border-line px-2">
                    <EditorTab active={editorPanel === 'facts'} onClick={() => setEditorPanel((p) => (p === 'facts' ? null : 'facts'))} icon={FlaskConical} tour="btn-facts">
                      Facts{facts.ansible_os_family ? \`: \${facts.ansible_os_family}\` : ''}
                    </EditorTab>
                  </div>
                )}
`)
swap(`        {mode === 'playbook' && (
          <ResizeHandle containerRef={bodyRowRef} value={editorWidthPct}`, `        {mode === 'playbook' && sourceOpen && (
          <ResizeHandle containerRef={bodyRowRef} value={editorWidthPct}`)

// ── tab bar ──
swap(`            <div data-tour="view-tabs" className="flex h-10 shrink-0 items-stretch gap-1 border-b border-line bg-panel px-2">`,
`            <div data-tour="view-tabs" className="flex h-10 shrink-0 items-stretch gap-1 border-b border-line bg-panel px-2">
              {!sourceOpen && (
                <button type="button" data-tour="btn-source" onClick={() => setSourcePref(true)} title="Show the source (Ctrl+B)" className="mr-1 inline-flex shrink-0 items-center gap-1.5 self-center rounded-sm px-2 py-1 text-sm text-ink2 hover:bg-panel2 hover:text-ink">
                  <PanelLeftOpen size={15} /><span className="hidden sm:inline">Source</span>
                </button>
              )}`)
swap("                  const order = ['run', 'graph', 'resolve', ...(checksOn ? ['checks'] : [])]", "                  const order = ['run', 'graph', 'resolve', 'checks']")
swap("                ...(checksOn ? [{ key: 'checks', label: 'Checks', Icon: ListChecks, count: checksCount }] : []),", "                { key: 'checks', label: 'Checks', Icon: ListChecks, count: checksCount },")
swap("                  className={`relative flex items-center gap-2 whitespace-nowrap px-2 text-sm sm:px-3 ${activeView === key ? 'font-bold text-ink' : 'text-ink2 hover:text-ink'}`}",
  "                  className={`relative flex shrink-0 items-center gap-2 whitespace-nowrap px-2 text-sm sm:px-3 ${activeView === key ? 'font-bold text-ink' : 'text-ink2 hover:text-ink'}`}")
cut(`                {model && activeView !== 'resolve' && activeView !== 'checks' && (
                  <div className="relative" ref={exportRef}>`, `              </div>
            </div>

            {activeView === 'checks' ? (`, `                <button type="button" data-tour="btn-inputs" onClick={() => setInputsOpen((o) => !o)} aria-expanded={inputsOpen} title="Values Ansible would only know when it runs: -e, registered results, facts"
                  className={\`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-2 text-sm \${inputsOpen ? 'bg-panel2 font-bold text-ink' : 'text-ink2 hover:bg-panel2 hover:text-ink'}\`}>
                  <SlidersHorizontal size={15} /><span className="hidden sm:inline">Inputs</span>
                  {inputsTotal > 0 && <span className="rounded-sm bg-panel2 px-1 font-mono text-xs text-ink2"><span className="sr-only">, </span>{inputsTotal}<span className="sr-only"> set</span></span>}
                </button>
`)
swap(`              </div>
            </div>

            {activeView === 'checks' ? (`, `              </div>
            </div>

            {activeView === 'checks' ? (`)

// ── task panel: only with a task selected; a bottom sheet on phones ──
swap(`                <ResizeHandle containerRef={viewRowRef} value={panelWidthPct} min={PANEL_WIDTH.min} max={PANEL_WIDTH.max} onChange={setPanelWidthPct} label="Resize the task panel" reverse />
                <aside
                  className="flex min-h-[50vh] shrink-0 flex-col overflow-hidden border-line bg-panel md:min-h-0 md:border-l"
                  style={!isMobile ? { width: \`\${panelWidthPct}%\`, minWidth: 280 } : undefined}
                  data-tour="human-sidebar"
                  aria-label="Selected task"
                >`, `                {selectedKey && !isMobile && <ResizeHandle containerRef={viewRowRef} value={panelWidthPct} min={PANEL_WIDTH.min} max={PANEL_WIDTH.max} onChange={setPanelWidthPct} label="Resize the task panel" reverse />}
                {selectedKey && (
                <aside
                  className={isMobile
                    ? 'fixed inset-x-0 bottom-0 z-40 flex max-h-[72vh] flex-col overflow-hidden border-t-2 border-ink bg-panel shadow-[0_-12px_28px_-10px_rgb(0_0_0/0.4)]'
                    : 'relative flex shrink-0 flex-col overflow-hidden border-l border-line bg-panel md:min-h-0'}
                  style={!isMobile ? { width: \`\${panelWidthPct}%\`, minWidth: 280 } : undefined}
                  data-tour="human-sidebar"
                  aria-label="Selected task"
                >
                  <button type="button" onClick={() => setSelectedKey(null)} aria-label="Close the task details" title="Close (Esc)" className="absolute right-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-sm text-ink3 hover:bg-panel2 hover:text-ink">
                    <X size={16} />
                  </button>`)
swap(`                    mocks={mocks}
                  />
                </aside>`, `                    mocks={mocks}
                  />
                </aside>
                )}`)
// ResolveView no longer takes drops itself (the body row does).
swap("                  dropProps={dropProps}\n                  isDragging={isDragging}", "                  isDragging={isDragging}")

// Remove the now unused ModeBand component.
cut('function ModeBand({ mode }) {', 'function SnippetView(')

fs.writeFileSync(f, t)
console.log(bad ? `${bad} missing` : 'all applied')
