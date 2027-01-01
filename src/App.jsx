/* eslint-disable react/prop-types */
import React, {
  useState, useCallback, useEffect, useMemo, useRef, Suspense, lazy,
} from 'react'
import { loadYaml } from './lib/yamlSchema'
import {
  Share2, AlertCircle, RotateCcw, Layers3, Zap, FileCode, Filter, HelpCircle, Info,
  ListOrdered, GitBranch, Network, MoreHorizontal, Loader2, Download, FileText, Moon, Sun,
  Variable, FlaskConical, ChevronRight, ChevronLeft, ChevronsDown, MapPin, ArrowDown, MessageSquare, X, ListChecks, BookOpen, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, Newspaper, Keyboard, XCircle,
} from 'lucide-react'

import { buildRunModel, forEachTask, allGroupKeys } from './lib/runModel'
import { layoutFlow } from './lib/flowLayout'
import { parseRunLog, matchRunLog, statusAt, isFailure, ALL_HOSTS } from './lib/runLog'
import { persistState, loadFromUrl, loadFallbackFromIndexedDb, loadLocalSession, savePrevious, loadPrevious, clearSessions, readShareFile, decodeState, isLockedHash } from './lib/shareUrl'
import ShareDialog from './components/ShareDialog'
import ChecksView from './components/ChecksView'
import { computeWarnings, yamlErrorFinding, inventoryVarsHost } from './lib/warnings'
import { planFacts as planFactsFor, playReaches, withAnsibleFacts } from './lib/planFacts'
import { namesLocalhost } from './lib/precedence'
import { checkUpgrade } from './lib/upgradeCheck'
import { findRequirements, usedDependencies, vendoredCollections } from './lib/requirements'
import { parsePluginConfig, simulate } from './lib/dynamicInventory'
import UnlockScreen from './components/UnlockScreen'
import { toMermaidFlow, toPlantUmlFlow } from './lib/exportFlowText'
import { SAMPLE_YAML, SAMPLE_SNIPPET } from './lib/sampleYaml'
import { SAMPLE_JINJA2 } from './lib/sampleJinja2'
import { SAMPLE_INVENTORY, SAMPLE_HOSTVARS } from './lib/sampleInventory'
import { SAMPLE_PROJECT } from './lib/sampleProject'
import { DEFAULT_FACTS } from './lib/defaultFacts'
import { detectContentType } from './lib/detectContentType'
import { useFileDrop } from './lib/useFileDrop'
import { buildProjectModel, parseYamlSafe, ENTRY_SUFFIX } from './lib/projectModel'

/** "role web, tasks/upgrade" for a playbook Ansible101 generated; the path for anything else. */
function entryLabel(p) {
  if (!p.path.endsWith(ENTRY_SUFFIX)) return p.path
  const play = p.plays?.[0] ?? {}
  const role = Array.isArray(play.roles) ? play.roles[0] : null
  if (role) return `role ${typeof role === 'string' ? role : role.role ?? role.name}`
  const imp = play.tasks?.[0]?.['ansible.builtin.import_role']
  return imp ? `role ${imp.name}, tasks/${imp.tasks_from}` : p.path
}
import { parseInventoryText, buildInventoryJson, syntheticInventory } from './lib/parseInventory'
import { isValidRelativePath, pathCollides } from './lib/filePaths'
import { matchHostPattern } from './lib/ansibleLimit'
import { startTour } from './lib/tour'

import Landing from './components/Landing'
import TaskPanel from './components/TaskPanel'
import RunList from './components/RunList'
import RunLogPanel from './components/RunLogPanel'
import WhatsNewDialog, { useWhatsNew, NewDot } from './components/WhatsNew'
import ShortcutsDialog from './components/ShortcutsDialog'
import InputsSheet, { inputsCount } from './components/InputsSheet'
import FeedbackDialog from './components/FeedbackDialog'
import MockContextPanel from './components/MockContextPanel'
import PlayVarsPanel from './components/PlayVarsPanel'
import FileExplorer from './components/FileExplorer'
import QuickCard from './components/QuickCard'
import ParseError from './components/ParseError'
import UndoLine from './components/UndoLine'
import { idbGet, idbSet, idbDelete } from './lib/idbStore'
import PipelineView from './components/PipelineView'
import ResolveView from './components/ResolveView'
import ResizeHandle from './components/ResizeHandle'
import Select from './components/Select'
import { Pictogram, PathLine, MenuList, moduleIcon, GROUP_ICONS } from './components/ui'

// The view tabs, in order; keys 1 to 4 pick them.
const VIEW_ORDER = ['run', 'graph', 'resolve', 'checks']

const YamlEditor = lazy(() => import('./components/YamlEditor'))
const FlowCanvas = lazy(() => import('./components/FlowCanvas'))
const InventoryLab = lazy(() => import('./components/InventoryLab'))
const AboutPage = lazy(() => import('./components/AboutPage'))

const MODE_PATHS = { landing: '/', playbook: '/playbook', snippet: '/snippet', jinja2: '/jinja', limits: '/limits', about: '/about' }
const MODES = {
  playbook: { label: 'Playbook', heading: 'Ansible playbook viewer', Icon: Layers3 },
  snippet: { label: 'One task', heading: 'Explain an Ansible task', Icon: FileCode },
  jinja2: { label: 'Jinja2', heading: 'Jinja2 tester for Ansible filters', Icon: Zap },
  limits: { label: 'Inventory', heading: 'Ansible inventory and --limit tester', Icon: Filter },
}
const LS = {
  paneWidths: 'ansible101:paneWidths',
  view: 'ansible101:view',
  ignoredMissing: 'ansible101:ignoredMissing',
  resolverHost: 'ansible101:resolverHost',
  inventory: 'ansible101:inventory',
  hostvars: 'ansible101:hostvars',
  theme: 'ansible101:theme',
  checks: 'ansible101:checks',
  standIns: 'ansible101:standInHosts',
  source: 'ansible101:sourceOpen',
  buffers: 'ansible101:buffers',
}
const RUN_LOG = 'run-log'
const SAMPLE_BUFFERS = { snippet: SAMPLE_SNIPPET, jinja2: SAMPLE_JINJA2 }

/** Is this one of the examples, untouched? Those are never saved over someone's own work. */
function isSampleWork(yaml, files = []) {
  if (!files.length) return yaml === SAMPLE_YAML
  const all = [yaml, ...files.map((f) => f.content)]
  return all.length === SAMPLE_PROJECT.length && SAMPLE_PROJECT.every((f) => all.includes(f.content))
}
const isOwnWork = (s) => Boolean(s && (s.yaml?.trim() || s.extraFiles?.length) && !isSampleWork(s.yaml, s.extraFiles))
const sameWork = (a, b) => Boolean(a && b) && a.yaml === b.yaml && a.mainPath === b.mainPath && (a.extraFiles?.length ?? 0) === (b.extraFiles?.length ?? 0)
const parseErrorOf = (e) => ({ message: e.reason || e.message, line: e.mark?.line ?? 0, column: e.mark?.column ?? 0 })
const EDITOR_WIDTH = { def: 40, min: 28, max: 60 }
const PANEL_WIDTH = { def: 30, min: 20, max: 45 }
const LIMITS_INVENTORY_PATH = 'inventory/limits-lab.json'
const BIG_REPO = 120

function readLS(key, fallback) {
  try { return JSON.parse(globalThis.localStorage.getItem(key)) ?? fallback } catch { return fallback }
}
function writeLS(key, value) {
  try { globalThis.localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage blocked */ }
}

function getModeFromPath(pathname) {
  if (pathname === '/legal') return 'about'
  // The 2.19 check is a view of the playbook mode with its own address.
  if (pathname === '/upgrade') return 'playbook'
  const hit = Object.entries(MODE_PATHS).find(([, p]) => p === pathname)
  return hit ? hit[0] : 'landing'
}
function contentModeOf(state) {
  if (!state?.yaml) return 'playbook'
  const d = detectContentType(state.yaml)
  return d === 'unknown' ? 'playbook' : d
}
function bufferFor(state, mode) {
  if (!state?.fromHash) return 'playbook'
  return ['playbook', 'snippet', 'jinja2'].includes(mode) ? mode : contentModeOf(state)
}
function modeFromLocation(state) {
  const pathMode = getModeFromPath(globalThis.location.pathname)
  if (pathMode !== 'landing') return pathMode
  return state?.yaml ? contentModeOf(state) : 'landing'
}
function setBrowserPath(mode, method = 'replaceState') {
  const next = `${MODE_PATHS[mode] ?? '/'}${globalThis.location.hash}`
  if (`${globalThis.location.pathname}${globalThis.location.hash}` !== next) globalThis.history[method](null, '', next)
}
function normaliseExtraFiles(files = []) {
  if (!Array.isArray(files)) return []
  return files.filter((f) => f && typeof f.name === 'string')
    .map((f, i) => ({ id: f.id || `url-file-${i}-${f.name}`, name: f.name, content: typeof f.content === 'string' ? f.content : '' }))
}
function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`
}
function useDebounce(value, delay) {
  const [d, setD] = useState(value)
  useEffect(() => { const t = setTimeout(() => setD(value), delay); return () => clearTimeout(t) }, [value, delay])
  return d
}
function editorLanguageFor(name) {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  const map = {
    yml: 'yaml', yaml: 'yaml', json: 'yaml', sh: 'shell', bash: 'shell', py: 'python', js: 'javascript', ts: 'javascript',
    j2: 'handlebars', jinja2: 'handlebars', jinja: 'handlebars', md: 'markdown', ini: 'ini', cfg: 'ini', conf: 'ini', toml: 'ini', rb: 'ruby',
  }
  return map[ext] ?? (name.includes('.') ? 'plaintext' : 'ini')
}
function hasLimitsContent(s) {
  if (!s) return false
  return Object.values(s.inventory ?? {}).some((h) => Array.isArray(h) && h.length) || Object.keys(s.hostvars ?? {}).length > 0 || Boolean((s.limit ?? '').trim())
}
const newTaskFile = (path) => `# ${path}\n- name: Example task\n  ansible.builtin.debug:\n    msg: "Replace this with your tasks"\n`

function useTheme() {
  const [pref, setPref] = useState(() => readLS(LS.theme, 'system'))
  const [system, setSystem] = useState(() => (globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  useEffect(() => {
    const mq = globalThis.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return undefined
    const on = (e) => setSystem(e.matches ? 'dark' : 'light')
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const theme = pref === 'system' ? system : pref
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  const toggle = useCallback(() => { const next = theme === 'dark' ? 'light' : 'dark'; setPref(next); writeLS(LS.theme, next) }, [theme])
  return { theme, toggle }
}

export default function App() {
  const { theme, toggle: toggleTheme } = useTheme()
  const urlState = useMemo(() => loadFromUrl(), [])
  const initialMode = useMemo(() => modeFromLocation(urlState), [urlState])
  const [mode, setMode] = useState(initialMode)
  const [isMobile, setIsMobile] = useState(() => globalThis.innerWidth < 768)
  // Below this width, the source pane plus the run and the task panel would be four columns.
  const [roomy, setRoomy] = useState(() => globalThis.innerWidth >= 1680)
  const [checkingSession, setCheckingSession] = useState(() => !urlState)

  const [texts, setTexts] = useState(() => {
    const t = { playbook: SAMPLE_YAML, ...SAMPLE_BUFFERS, ...readLS(LS.buffers, {}) }
    if (urlState) t[bufferFor(urlState, initialMode)] = urlState.yaml ?? ''
    return t
  })
  const [facts, setFacts] = useState(() => urlState?.facts ?? DEFAULT_FACTS)
  const [extraFiles, setExtraFiles] = useState(() => normaliseExtraFiles(urlState?.extraFiles))
  const [extraFolders, setExtraFolders] = useState([])
  const [ignoredMissingRefs, setIgnoredMissingRefs] = useState(() => readLS(LS.ignoredMissing, []))
  const [activeFileId, setActiveFileId] = useState('main')
  const [mainPath, setMainPath] = useState(() => urlState?.mainPath ?? 'playbook.yml')
  const [selectedKey, setSelectedKey] = useState(null)
  const [highlight, setHighlight] = useState(null)
  const [shareOpen, setShareOpen] = useState(false)
  // A passphrase-protected link or share file waiting to be opened.
  const [locked, setLocked] = useState(() => (urlState?.locked ? { hash: urlState.locked, page: globalThis.location.pathname } : null))
  // The host a shared link was comparing against, handed to Variables.
  const [sharedCompareHost, setSharedCompareHost] = useState(() => urlState?.viewState?.compareHost ?? null)
  const [editorPanel, setEditorPanel] = useState(null)
  const [userVars, setUserVars] = useState({})
  const [limitsShareState, setLimitsShareState] = useState(() => urlState?.limits ?? null)
  const [view, setView] = useState(() => (globalThis.location.pathname === '/upgrade' ? 'checks' : readLS(LS.view, null)))
  // Warnings are on unless turned off; the 2.19 help is off unless turned on (or /upgrade was opened).
  const [checks, setChecks] = useState(() => ({ warnings: true, upgrade: false, ...readLS(LS.checks, {}), ...(globalThis.location.pathname === '/upgrade' ? { upgrade: true } : {}) }))
  const [collapsed, setCollapsed] = useState(() => new Set())
  const [menuOpen, setMenuOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [logText, setLogText] = useState(null)
  const [logHost, setLogHost] = useState(null)
  const [editorWidthPct, setEditorWidthPct] = useState(() => readLS(LS.paneWidths, {}).editor ?? EDITOR_WIDTH.def)
  const [panelWidthPct, setPanelWidthPct] = useState(() => readLS(LS.paneWidths, {}).panel ?? PANEL_WIDTH.def)
  const menuRef = useRef(null)
  const exportRef = useRef(null)
  const bodyRowRef = useRef(null)
  const viewRowRef = useRef(null)
  const lastDocSig = useRef(null)
  // Where a shared link asked to open, waiting for its document to be parsed.
  const pendingShared = useRef(urlState?.viewState ? { ...urlState.viewState, at: Date.now() } : null)

  const yamlText = texts[mode] ?? ''

  useEffect(() => writeLS(LS.paneWidths, { editor: editorWidthPct, panel: panelWidthPct }), [editorWidthPct, panelWidthPct])
  useEffect(() => writeLS(LS.ignoredMissing, ignoredMissingRefs), [ignoredMissingRefs])
  useEffect(() => { if (view) writeLS(LS.view, view) }, [view])
  useEffect(() => writeLS(LS.checks, checks), [checks])
  // The source pane (files + editor). Unset means: open for a pasted playbook,
  // closed for a project, where the engineer reads file:line here and edits in
  // their own editor. Any file:line link opens it.
  const [sourcePref, setSourcePref] = useState(() => readLS(LS.source, null))
  useEffect(() => { if (sourcePref !== null) writeLS(LS.source, sourcePref) }, [sourcePref])
  const [inputsOpen, setInputsOpen] = useState(false)
  const news = useWhatsNew()
  const [keysOpen, setKeysOpen] = useState(false)
  const closeKeys = useCallback(() => setKeysOpen(false), [])
  // A link or saved view from when the 2.19 check had its own tab opens Checks with the 2.19 help on.
  useEffect(() => { if (view === 'upgrade') { setChecks((c) => (c.upgrade ? c : { ...c, upgrade: true })); setView('checks') } }, [view])

  useEffect(() => {
    const onResize = () => { setIsMobile(globalThis.innerWidth < 768); setRoomy(globalThis.innerWidth >= 1680) }
    globalThis.addEventListener('resize', onResize)
    return () => globalThis.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (!menuOpen && !exportOpen) return undefined
    const onDown = (e) => {
      if (!menuRef.current?.contains(e.target)) setMenuOpen(false)
      if (!exportRef.current?.contains(e.target)) setExportOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menuOpen, exportOpen])
  const closeMenu = useCallback((focusBack) => { setMenuOpen(false); if (focusBack) menuRef.current?.querySelector('button')?.focus() }, [])

  useEffect(() => {
    if (!confirmReset) return undefined
    const t = setTimeout(() => setConfirmReset(false), 4000)
    return () => clearTimeout(t)
  }, [confirmReset])

  const applyRestoredState = useCallback((state) => {
    const nextMode = modeFromLocation(state)
    setMode(nextMode)
    const buffer = bufferFor(state, nextMode)
    setTexts((prev) => ({ ...prev, [buffer]: state.yaml ?? '' }))
    if (state.facts) setFacts(state.facts)
    setExtraFiles(normaliseExtraFiles(state.extraFiles))
    setMainPath(state.mainPath ?? 'playbook.yml')
    setActiveFileId('main')
    // A shared link can say where to look: view, task, host, compare host.
    const v = state.viewState
    if (v) {
      pendingShared.current = { ...v, at: Date.now() }
      if (v.view) setView(v.view)
      if (v.selected) setSelectedKey(v.selected)
      if (v.host) setHost(v.host)
      if (v.compareHost) setSharedCompareHost(v.compareHost)
    }
    return buffer
  }, [])

  useEffect(() => {
    if (!urlState || urlState.locked) return
    // A shared playbook takes the place of the saved one: keep that to go back to.
    const saved = urlState.fromHash ? loadLocalSession() : null
    const buffer = applyRestoredState(urlState)
    if (buffer === 'playbook' && isOwnWork(saved) && !sameWork(saved, urlState)) { savePrevious(saved); setPrevious(saved) }
    setLimitsShareState(urlState.limits ?? null)
    if (urlState.fromHash && buffer === 'playbook') globalThis.history.replaceState(null, '', globalThis.location.pathname)
  }, [urlState, applyRestoredState])

  useEffect(() => {
    if (urlState?.fromHash) return undefined
    let cancelled = false
    loadFallbackFromIndexedDb().then((fallback) => {
      if (cancelled) return
      if (fallback) applyRestoredState(fallback)
      setCheckingSession(false)
    })
    return () => { cancelled = true }
  }, [urlState, applyRestoredState])

  const debouncedPlaybook = useDebounce(texts.playbook, 300)
  const debouncedSnippet = useDebounce(texts.snippet, 300)
  const debouncedJinja = useDebounce(texts.jinja2, 250)
  // One Task and Jinja2 text survives a reload too. A shared one isn't saved over yours until it's edited.
  const sharedBuffer = useRef(urlState?.fromHash ? urlState.yaml : null)
  useEffect(() => {
    const kept = readLS(LS.buffers, {})
    const next = {}
    for (const [k, text] of [['snippet', debouncedSnippet], ['jinja2', debouncedJinja]]) {
      const keep = text === sharedBuffer.current ? kept[k] : text === SAMPLE_BUFFERS[k] ? undefined : text
      if (keep !== undefined) next[k] = keep
    }
    writeLS(LS.buffers, next)
  }, [debouncedSnippet, debouncedJinja])
  const debouncedFacts = useDebounce(facts, 300)
  const debouncedExtraFiles = useDebounce(extraFiles, 300)
  // The open work, saved as one piece so a file never gets saved under another project's name.
  const openWork = useMemo(() => ({ yaml: texts.playbook, facts, extraFiles, mainPath }), [texts.playbook, facts, extraFiles, mainPath])
  const workRef = useRef(openWork)
  workRef.current = openWork
  const debouncedWork = useDebounce(openWork, 300)
  const [previous, setPrevious] = useState(loadPrevious)
  const sampleOpen = useRef(false)

  useEffect(() => {
    if (mode === 'landing' && globalThis.location.pathname !== '/' && !globalThis.location.hash) setBrowserPath('landing')
    else if (mode !== 'landing') setBrowserPath(mode)
  }, [mode])

  useEffect(() => {
    // While a protected link waits for its passphrase, the editor holds the
    // sample; saving it would overwrite the person's own work.
    if (mode !== 'playbook' || locked) return
    const w = debouncedWork
    // An untouched example isn't saved: the last session stays the last session.
    if (isSampleWork(w.yaml, w.extraFiles)) { sampleOpen.current = true; return }
    if (sampleOpen.current) {
      // The example has been edited, so it's saved now; what it replaces is kept.
      sampleOpen.current = false
      const kept = loadLocalSession()
      if (isOwnWork(kept) && !sameWork(kept, w)) { savePrevious(kept); setPrevious(kept) }
    }
    persistState(w.yaml, stableStringify(w.facts) === stableStringify(DEFAULT_FACTS) ? null : w.facts, w.extraFiles, { mainPath: w.mainPath })
  }, [mode, debouncedWork, locked])

  const goTo = useCallback((next, method = 'pushState') => {
    setBrowserPath(next, method)
    setMode(next)
    setMenuOpen(false)
    setHighlight(null)
  }, [])

  useEffect(() => {
    const onPopState = () => {
      const next = loadFromUrl()
      const nextMode = modeFromLocation(next)
      setMode(nextMode)
      if (next && (next.fromHash || nextMode === 'playbook')) {
        setTexts((prev) => ({ ...prev, [bufferFor(next, nextMode)]: next.yaml ?? '' }))
        if (next.facts) setFacts(next.facts)
        setExtraFiles(normaliseExtraFiles(next.extraFiles))
        setMainPath(next.mainPath ?? 'playbook.yml')
      }
      setLimitsShareState(next?.limits ?? null)
      setActiveFileId('main')
      setHighlight(null)
    }
    globalThis.addEventListener('popstate', onPopState)
    return () => globalThis.removeEventListener('popstate', onPopState)
  }, [])

  // ── one project model for everything ─────────────────────────────────
  const projectModel = useMemo(
    () => buildProjectModel([{ id: '__main__', name: mainPath, content: debouncedPlaybook }, ...debouncedExtraFiles]),
    [mainPath, debouncedPlaybook, debouncedExtraFiles],
  )
  const projectDetected = projectModel.isProject && debouncedExtraFiles.length > 0
  const playbookCandidates = projectModel.playbookCandidates
  const activePlaybook = useMemo(() => playbookCandidates.find((p) => p.path === mainPath) ?? null, [playbookCandidates, mainPath])

  const { fileRegistry, fileErrors } = useMemo(() => {
    const registry = {}
    const errors = {}
    for (const f of debouncedExtraFiles) {
      if (!/\.ya?ml$/i.test(f.name)) continue
      try {
        const parsed = loadYaml(f.content)
        // An empty file is still there: it just has nothing in it.
        registry[f.name] = parsed ? (Array.isArray(parsed) ? parsed : [parsed]) : []
      } catch (e) {
        errors[f.id] = parseErrorOf(e)
        registry[f.name] = Object.assign([], { parseError: { message: errors[f.id].message, line: errors[f.id].line + 1 } })
      }
    }
    return { fileRegistry: registry, fileErrors: errors }
  }, [debouncedExtraFiles])

  const parsed = useMemo(() => {
    if (mode !== 'playbook') return { plays: [], error: null }
    try {
      const doc = loadYaml(debouncedPlaybook)
      return { plays: doc ? (Array.isArray(doc) ? doc : [doc]) : [], error: null }
    } catch (e) {
      return { plays: [], error: parseErrorOf(e) }
    }
  }, [mode, debouncedPlaybook])
  const snippetError = useMemo(() => {
    if (mode !== 'snippet') return null
    try { loadYaml(debouncedSnippet); return null } catch (e) { return parseErrorOf(e) }
  }, [mode, debouncedSnippet])
  const { plays } = parsed
  const parseError = parsed.error

  // ── resolver state shared by Variables and the task panel ───────────
  const savedResolver = useMemo(() => readLS(LS.resolverHost, {}), [])
  const [invPath, setInvPath] = useState(savedResolver.invPath ?? '')
  const [host, setHost] = useState(savedResolver.host ?? '')
  const [picked, setPicked] = useState(savedResolver.picked ?? [])
  const [pairs, setPairs] = useState(savedResolver.pairs ?? [])
  const [mocks, setMocks] = useState(savedResolver.mocks ?? {})
  useEffect(() => writeLS(LS.resolverHost, { invPath, host, picked, pairs, mocks }), [invPath, host, picked, pairs, mocks])
  const inputsRef = useRef(null)
  inputsRef.current = { picked, pairs, mocks, userVars, logText }

  const extraVarsLayers = useMemo(() => {
    const layers = picked.map((p) => {
      let vars = {}
      if (/\.json$/i.test(p)) { try { vars = JSON.parse(projectModel.files[p] ?? '') || {} } catch { vars = {} } } else vars = parseYamlSafe(projectModel.files[p] ?? '')
      return { label: `-e @${p}`, path: p, vars }
    })
    const kv = {}
    for (const { key, value } of pairs) {
      if (!key) continue
      kv[key] = /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : /^(true|false)$/i.test(value) ? value.toLowerCase() === 'true' : value
    }
    if (Object.keys(kv).length) layers.push({ label: '-e key=value', path: '(command line)', vars: kv })
    return layers
  }, [picked, pairs, projectModel])

  const invCandidates = projectModel.inventoryCandidates
  useEffect(() => { setInvPath((p) => (invCandidates.some((c) => c.path === p) ? p : (invCandidates[0]?.path ?? ''))) }, [invCandidates])
  // Stand-in hosts for a dynamic inventory, per plugin file: YAML of host -> variables.
  // Kept in this browser, not in the project; they're never real secrets or credentials.
  const [standIns, setStandIns] = useState(() => readLS(LS.standIns, {}))
  useEffect(() => writeLS(LS.standIns, standIns), [standIns])
  const setStandIn = useCallback((path, text) => setStandIns((s) => ({ ...s, [path]: text })), [])
  const inventoryData = useMemo(() => {
    const content = invPath ? projectModel.files[invPath] : ''
    const plugin = parsePluginConfig(content)
    if (plugin) {
      // A dynamic inventory: groups worked out for the stand-in hosts, if there are any.
      let hostsDoc = null
      try { hostsDoc = standIns[invPath] ? loadYaml(standIns[invPath]) : null } catch { hostsDoc = null }
      if (hostsDoc && typeof hostsDoc === 'object' && !Array.isArray(hostsDoc) && Object.keys(hostsDoc).length) {
        const sim = simulate(plugin, hostsDoc)
        return { groups: { ...sim.groups, all: Object.keys(hostsDoc).sort() }, hostvars: sim.hostvars, groupvars: {}, standIn: true, plugin, simErrors: sim.errors }
      }
      return { ...syntheticInventory(activePlaybook?.plays), plugin }
    }
    if (content) { const r = parseInventoryText(content); if (r.groups) return r }
    return syntheticInventory(activePlaybook?.plays)
  }, [invPath, projectModel, activePlaybook, standIns])

  // Hosts a play targets come first, so the default host is a meaningful one.
  const { hosts, targeted } = useMemo(() => {
    const all = [...new Set(Object.values(inventoryData.groups).flat())].sort()
    const hit = new Set()
    for (const p of activePlaybook?.plays ?? []) {
      if (p?.hosts == null) continue
      const pat = (Array.isArray(p.hosts) ? p.hosts.join(':') : String(p.hosts)).replace(/,/g, ':')
      try { matchHostPattern(pat, inventoryData.groups).forEach((h) => hit.add(h)) } catch { /* bad pattern */ }
    }
    // localhost needs no inventory entry: a play that names it still runs there.
    const local = !all.includes('localhost') && (activePlaybook?.plays ?? []).some(namesLocalhost)
    if (local) hit.add('localhost')
    // In play order (then inventory order), so the default host is one the first play runs on.
    return { hosts: [...[...hit].filter((h) => all.includes(h) || (local && h === 'localhost')), ...all.filter((h) => !hit.has(h))], targeted: hit }
  }, [inventoryData, activePlaybook])
  useEffect(() => {
    setHost((h) => {
      if (!hosts.includes(h)) return hosts[0] ?? ''
      // Keep the user's pick unless no play targets it and another host would be targeted.
      if (!targeted.has(h) && targeted.size) return hosts[0]
      return h
    })
  }, [hosts, targeted])

  // Values handed over by "Try in Jinja2".
  const [handoff, setHandoff] = useState({})
  const flowFacts = useMemo(() => ({ ...withAnsibleFacts(debouncedFacts), ...handoff, ...userVars }), [debouncedFacts, handoff, userVars])
  // Run order is worked out for the picked host.
  const extraVars = useMemo(() => Object.assign({}, ...extraVarsLayers.map((l) => l.vars ?? {})), [extraVarsLayers])
  const planFacts = useMemo(() => ({
    ...planFactsFor(host, { projectModel, inventoryData, inventoryPath: invPath || '(synthetic)', activePlaybook, facts: debouncedFacts, extraVarsLayers, runtimeMocks: mocks }),
    ...userVars,
  }), [host, projectModel, inventoryData, invPath, activePlaybook, debouncedFacts, extraVarsLayers, mocks, userVars])
  const model = useMemo(() => {
    if (!plays.length) return null
    try {
      return buildRunModel(plays, { facts: planFacts, extraVars, host, reaches: host ? (play) => playReaches(play, host, inventoryData.groups, planFacts) : null, registry: fileRegistry, sources: projectModel.files, mainPath })
    } catch (e) {
      console.error(e)
      return null
    }
  }, [plays, planFacts, extraVars, host, inventoryData.groups, fileRegistry, projectModel.files, mainPath])
  // In the host pickers, hosts nothing runs on are grouped apart.
  const hostGroup = useMemo(() => (hosts.some((h) => !targeted.has(h)) ? (h) => (targeted.has(h) ? 'A play runs on these' : 'No play runs on these') : null), [hosts, targeted])
  const plan = useMemo(() => ({ hosts, host, onChange: setHost, group: hostGroup }), [hosts, host, hostGroup])

  // A new document: big repos open collapsed and in the run list.
  const docSig = `${mainPath}|${debouncedExtraFiles.length}`
  useEffect(() => {
    if (!model || lastDocSig.current === docSig) return
    lastDocSig.current = docSig
    const big = model.taskCount > BIG_REPO
    setCollapsed(big ? new Set(allGroupKeys(model)) : new Set())
    // A shared link says where to open. Its task appears once the files it
    // came with are parsed, which can take a document change or two.
    const shared = pendingShared.current
    if (shared && Date.now() - shared.at < 5000) {
      if (shared.view) setView(shared.view)
      if (!shared.selected) pendingShared.current = null
      else if (model.index?.has(shared.selected)) { setSelectedKey(shared.selected); pendingShared.current = null }
      return
    }
    pendingShared.current = null
    if (!readLS(LS.view, null)) setView(big ? 'run' : 'graph')
    setSelectedKey(null)
  }, [model, docSig])

  useEffect(() => {
    if (projectDetected && view === 'graph' && !readLS(LS.view, null)) setView('resolve')
  }, [projectDetected]) // eslint-disable-line react-hooks/exhaustive-deps

  // 'upgrade' is what the 2.19 check's view was called; it's part of Checks now.
  const checksOn = checks.warnings || checks.upgrade
  const activeView = view === 'upgrade' ? 'checks' : (view ?? 'graph')
  // On a phone the source covers the run, so it waits to be asked for even for a single playbook.
  const sourceOpen = mode !== 'playbook' || (sourcePref ?? (extraFiles.length === 0 && !isMobile))
  const phoneSource = isMobile && mode === 'playbook' && sourceOpen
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
  }, [mode])

  const allTasks = useMemo(() => {
    const out = []
    if (model) for (const p of model.plays) if (p.children) forEachTask(p.children, (t, g) => { if (!g) out.push(t) })
    return out
  }, [model])

  // ── run log ──────────────────────────────────────────────────────────
  const runLog = useMemo(() => (logText ? parseRunLog(logText) : null), [logText])
  const logMatch = useMemo(() => (runLog && model ? matchRunLog(runLog, model, forEachTask) : null), [runLog, model])
  useEffect(() => { if (runLog && logHost !== ALL_HOSTS && !runLog.hosts.includes(logHost)) setLogHost(runLog.hosts.length > 1 ? ALL_HOSTS : runLog.hosts[0] ?? null) }, [runLog, logHost])
  const statusByKey = logMatch?.byKey ?? null
  // The log is kept in this browser with the playbook it was loaded for, so a reload doesn't lose it.
  const keptLog = useRef(null)
  const [logReady, setLogReady] = useState(false)
  useEffect(() => {
    let live = true
    idbGet(RUN_LOG).then((kept) => {
      if (!live) return
      keptLog.current = kept
      if (kept && !urlState?.fromHash && workRef.current.mainPath === kept.mainPath && isOwnWork(workRef.current)) setLogText((t) => t ?? kept.text)
      setLogReady(true)
    })
    return () => { live = false }
  }, [urlState])
  useEffect(() => {
    if (!logReady || !logText) return
    keptLog.current = { text: logText, mainPath: workRef.current.mainPath }
    idbSet(RUN_LOG, keptLog.current)
  }, [logText, logReady])
  const forgetLog = useCallback(() => { keptLog.current = null; idbDelete(RUN_LOG); setLogText(null) }, [])
  const failures = useMemo(() => (statusByKey ? allTasks.filter((t) => isFailure(statusAt(statusByKey, t.key, logHost))) : []), [allTasks, statusByKey, logHost])
  const logSummary = useMemo(() => (logMatch ? {
    failed: allTasks.filter((t) => isFailure(statusAt(logMatch.byKey, t.key, ALL_HOSTS))).length,
    unmatched: logMatch.unmatched.length,
  } : null), [logMatch, allTasks])

  // ── selection ────────────────────────────────────────────────────────
  // A file:line link opens the source there. Selecting a task only moves the
  // highlight (reveal = false), so the source stays closed if it was closed.
  const jumpTo = useCallback((file, line, reveal = true) => {
    if (!file) return
    let fileId = 'main'
    if (file !== mainPath) {
      const f = extraFiles.find((x) => x.name === file)
      if (!f) return
      fileId = f.id
    }
    setActiveFileId(fileId)
    if (line) setHighlight({ fileId, line })
    if (!reveal) return
    setSourcePref(true)
    // On a phone the source covers the screen, so the task sheet would only sit on top of it.
    if (isMobile) setSelectedKey(null)
  }, [mainPath, extraFiles, isMobile])

  const select = useCallback((key) => {
    setSelectedKey(key)
    if (!key || !model) { setHighlight(null); return }
    const entry = model.index.get(key)
    if (!entry) return
    const closed = entry.parents.filter((p) => p.kind === 'group' && collapsed.has(p.key))
    if (closed.length) setCollapsed((prev) => { const n = new Set(prev); for (const p of closed) n.delete(p.key); return n })
    if (entry.item.sourceFile && entry.item.line && !isMobile) jumpTo(entry.item.sourceFile, entry.item.line, false)
  }, [model, collapsed, jumpTo, isMobile])

  const toggleGroup = useCallback((key) => {
    setCollapsed((prev) => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n })
  }, [])

  const nextFailure = useCallback(() => {
    const at = allTasks.findIndex((t) => t.key === selectedKey)
    const next = failures.find((t) => allTasks.indexOf(t) > at) ?? failures[0]
    if (next) select(next.key)
  }, [allTasks, failures, selectedKey, select])

  // Two sheets over the same work would cover each other: opening one closes the other.
  useEffect(() => { if (inputsOpen) setLogOpen(false) }, [inputsOpen])
  useEffect(() => { if (logOpen) setInputsOpen(false) }, [logOpen])

  // How tall the task sheet is on a phone, so the list and the graph keep the selected task above it.
  const sheetRef = useRef(null)
  const [sheetHeight, setSheetHeight] = useState(0)
  useEffect(() => {
    const el = sheetRef.current
    if (!isMobile || !selectedKey || !el) { setSheetHeight(0); return undefined }
    const ro = new ResizeObserver(() => setSheetHeight(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [isMobile, selectedKey, activeView, mode])

  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable || e.target?.closest?.('.monaco-editor, .driver-popover')) return
      const modal = menuOpen || exportOpen || document.querySelector('[aria-modal="true"]')
      // 1 to 4 switch the view, in the order of the tabs (from the run list too).
      if (mode === 'playbook' && !modal && /^[1-4]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector('.driver-active')) {
        e.preventDefault()
        setView(VIEW_ORDER[Number(e.key) - 1])
        return
      }
      if (e.key === 'Escape') {
        if (menuOpen || exportOpen) {
          const owner = menuOpen ? menuRef.current : exportRef.current
          setMenuOpen(false); setExportOpen(false)
          owner?.querySelector('button')?.focus()
          return
        }
        if (logOpen) { setLogOpen(false); return }
        if (inputsOpen) { setInputsOpen(false); return }
        if (isMobile && mode === 'playbook' && sourceOpenRef.current) { setSourcePref(false); return }
        setSelectedKey(null)
        setHighlight(null)
        return
      }
      // Nothing below runs while a menu or a dialog is open: its own keys come first.
      if (modal) return
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setKeysOpen(true); return }
      // "/" goes to the view's Find box, as in most tools with a search field.
      if (e.key === '/' && mode === 'playbook' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        const go = () => { const find = document.querySelector('[data-find]'); find?.focus(); find?.select?.(); return Boolean(find) }
        // Graph and Checks have no Find of their own: tasks are found in Run order.
        if (!go()) { setView('run'); setTimeout(go, 80) }
        return
      }
      if (mode === 'playbook' && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector('.driver-active')) {
        if (e.key === 'n' && failures.length) { e.preventDefault(); nextFailure(); return }
        if (e.key === 'i') { e.preventDefault(); setInputsOpen((o) => !o); return }
        if (e.key === 'h') {
          const pick = document.querySelector('[data-host-picker] button, [data-tour="resolver-pickers"] button[aria-label^="Host"]')
          if (pick) { e.preventDefault(); pick.focus(); pick.click() }
          return
        }
      }
      // The run list moves through its own rows.
      if (e.target?.closest?.('[role="grid"]')) return
      // Step through the run from anywhere on Run order or Graph.
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'j' || e.key === 'k') && mode === 'playbook' && (activeView === 'run' || activeView === 'graph') && allTasks.length && !document.querySelector('.driver-active')) {
        const i = allTasks.findIndex((t) => t.key === selectedKey)
        const forward = e.key === 'ArrowDown' || e.key === 'j'
        const target = i === -1 ? allTasks[0] : allTasks[i + (forward ? 1 : -1)]
        if (target) { e.preventDefault(); select(target.key) }
      }
    }
    globalThis.addEventListener('keydown', onKey)
    return () => globalThis.removeEventListener('keydown', onKey)
  }, [logOpen, inputsOpen, menuOpen, exportOpen, mode, allTasks, selectedKey, select, activeView, isMobile, failures, nextFailure])

  const flow = useMemo(
    () => (model && activeView === 'graph' ? layoutFlow(model, { collapsed, selectedKey, statusByKey, host: logHost }) : { nodes: [], edges: [] }),
    [model, activeView, collapsed, selectedKey, statusByKey, logHost],
  )

  // ── loading content ──────────────────────────────────────────────────
  // Values given for one project don't follow you into the next.
  const resetInputs = useCallback(() => { setPicked([]); setPairs([]); setMocks({}); setUserVars({}) }, [])
  /** inputs and log: put back with it, when it's reopened rather than opened. */
  const openSession = useCallback((s, { inputs = null, log = null } = {}) => {
    if (inputs) { setPicked(inputs.picked); setPairs(inputs.pairs); setMocks(inputs.mocks); setUserVars(inputs.userVars) }
    setTexts((prev) => ({ ...prev, playbook: s.yaml ?? '' }))
    setFacts(s.facts ?? DEFAULT_FACTS)
    setExtraFiles(normaliseExtraFiles(s.extraFiles))
    setMainPath(s.mainPath ?? 'playbook.yml')
    setActiveFileId('main')
    setLogText(log ?? (keptLog.current?.mainPath === (s.mainPath ?? 'playbook.yml') ? keptLog.current.text : null))
    lastDocSig.current = null
    goTo('playbook')
  }, [goTo])
  /** Keep what's open to go back to. */
  const putAside = useCallback((work) => { if (isOwnWork(work)) { savePrevious(work); setPrevious(work) } }, [])
  /** Call before another project opens: the one it replaces is kept, with a way straight back. */
  const replaceWork = useCallback((forSample = false) => {
    const open = workRef.current
    const work = isOwnWork(open) ? open : loadLocalSession()
    const inputs = inputsRef.current
    const log = work === open ? inputs.logText : null
    resetInputs()
    // Behind an example the log stays with the saved session.
    if (forSample) setLogText(null)
    else forgetLog()
    if (!isOwnWork(work)) return
    // Behind an example it's still the saved session.
    if (!forSample) putAside(work)
    else if (work === open) persistState(work.yaml, work.facts, work.extraFiles, { mainPath: work.mainPath })
    setUndo({ text: 'Closed', code: work.mainPath ?? 'playbook.yml', action: 'Reopen', run: () => { if (!forSample) putAside(workRef.current); openSession(work, { inputs, log }) } })
  }, [resetInputs, putAside, openSession, forgetLog])
  /** Inventory's own replacement: what was there is kept to go back to. */
  const replaceInventory = useCallback((inventory, hostvars) => {
    const was = { inventory: readLS(LS.inventory, null), hostvars: readLS(LS.hostvars, {}) }
    const put = (inv, vars) => { writeLS(LS.inventory, inv); writeLS(LS.hostvars, vars); setLimitsShareState({ inventory: inv, hostvars: vars, limit: '' }) }
    put(inventory, hostvars)
    const same = (a, b) => stableStringify(a ?? {}) === stableStringify(b ?? {})
    if (was.inventory && !same(was.inventory, SAMPLE_INVENTORY) && !same(was.inventory, inventory)) {
      setUndo({ text: 'Replaced your inventory', action: 'Undo', long: true, run: () => { put(was.inventory, was.hostvars); goTo('limits') } })
    }
  }, [goTo])
  /** The same for One task and Jinja2, which hold one text each. */
  const replaceBuffer = useCallback((which, text) => {
    const before = texts[which]
    setTexts((prev) => ({ ...prev, [which]: text }))
    if (before?.trim() && before !== text && before !== SAMPLE_BUFFERS[which]) {
      setUndo({ text: which === 'snippet' ? 'Replaced your task' : 'Replaced your expression', action: 'Undo', run: () => { setTexts((prev) => ({ ...prev, [which]: before })); goTo(which) } })
    }
  }, [texts, goTo])
  const openText = useCallback((text) => {
    if (!text?.trim()) return
    if (/^\s*(PLAY|TASK) \[/m.test(text) && /^(ok|changed|skipping|fatal):/m.test(text)) {
      setLogText(text)
      setLogOpen(true)
      goTo('playbook')
      return
    }
    const detected = detectContentType(text)
    if (detected === 'unknown') {
      const inv = parseInventoryText(text)
      if (inv.groups && Object.values(inv.groups).some((h) => h.length > 0)) {
        replaceInventory(inv.groups, inv.hostvars ?? {})
        goTo('limits')
        return
      }
    }
    const target = detected === 'unknown' ? 'snippet' : detected
    if (target === 'playbook') { replaceWork(); setTexts((prev) => ({ ...prev, playbook: text })); setExtraFiles([]); setMainPath('playbook.yml'); setActiveFileId('main') }
    else replaceBuffer(target, text)
    goTo(target)
  }, [goTo, replaceWork, replaceBuffer, replaceInventory])

  // Opens what a share link or share file holds, on the page it was shared from.
  const openShared = useCallback((state, page) => {
    const pageMode = getModeFromPath(page ?? '')
    const target = pageMode !== 'landing' ? pageMode : contentModeOf(state)
    if (page) globalThis.history.replaceState(null, '', page)
    if (!['snippet', 'jinja2', 'limits'].includes(target)) replaceWork()
    applyRestoredState({ ...state, fromHash: true })
    setLimitsShareState(state.limits ?? null)
    setMode(target)
  }, [applyRestoredState, replaceWork])

  /** A share file opened or dropped: true if it was one and has been handled. */
  const tryShareFile = useCallback((files) => {
    if (files.length !== 1) return false
    const shared = readShareFile(files[0].name, files[0].content)
    if (!shared) return false
    if (isLockedHash(shared.state)) { setLocked({ hash: shared.state, page: shared.page ?? '/playbook' }); return true }
    const state = decodeState(shared.state)
    if (state) openShared(state, shared.page)
    return true
  }, [openShared])

  const openFiles = useCallback((files) => {
    if (!Array.isArray(files) || files.length === 0) return
    if (tryShareFile(files)) return
    const pm = buildProjectModel(files.map((f, i) => ({ id: String(i), name: f.name, content: f.content })))
    if (!pm.isProject && files.length === 1) { openText(files[0].content); return }
    const primary = pm.playbookCandidates[0]?.path
    // No playbook but there are roles (a role or collection opened on its own): start from the first role.
    const roleEntry = primary ? null : pm.roleEntries[0]
    replaceWork(isSampleWork(primary ? pm.files[primary] : '', files.filter((f) => f.name !== primary)))
    setTexts((prev) => ({ ...prev, playbook: primary ? pm.files[primary] : roleEntry ? roleEntry.content : '' }))
    setExtraFiles((primary ? files.filter((f) => f.name !== primary) : files)
      .map((f, i) => ({ id: `drop-${Date.now()}-${i}`, name: f.name, content: f.content })))
    setMainPath(primary ?? roleEntry?.path ?? 'playbook.yml')
    if (roleEntry) generatedEntries.current.set(roleEntry.path, roleEntry.content)
    setActiveFileId('main')
    setLogText(null)
    lastDocSig.current = null
    goTo('playbook')
  }, [goTo, openText, tryShareFile, replaceWork])

  // Installed as an app, Ansible101 is offered for .yml/.yaml/.ini files in
  // the OS "Open with" menu (file_handlers in the manifest). Those files
  // arrive here.
  useEffect(() => {
    if (!('launchQueue' in window)) return
    window.launchQueue.setConsumer(async (params) => {
      const handles = params?.files ?? []
      if (!handles.length) return
      const files = await Promise.all(handles.map(async (h) => {
        const f = await h.getFile()
        return { name: f.name, content: await f.text() }
      }))
      openFiles(files)
    })
  }, [openFiles])

  useEffect(() => {
    const onPaste = (e) => {
      if (mode === 'limits' || e.defaultPrevented) return
      const t = e.target
      if (t?.closest?.('[role="dialog"]')) return // pasting into a dialog, e.g. Send feedback
      const tag = t?.tagName?.toLowerCase()
      const editable = tag === 'textarea' || tag === 'input' || t?.isContentEditable || t?.closest?.('.monaco-editor')
      if (editable && mode !== 'landing') return
      const text = e.clipboardData?.getData('text/plain')
      if (text) { e.preventDefault(); openText(text) }
    }
    globalThis.addEventListener('paste', onPaste)
    return () => globalThis.removeEventListener('paste', onPaste)
  }, [mode, openText])

  // ── share / export / reset / samples ────────────────────────────────
  const canShare = mode === 'limits' ? hasLimitsContent(limitsShareState) : Boolean(yamlText.trim()) || (mode === 'playbook' && extraFiles.length > 0)

  const download = useCallback((filename, content) => {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: filename })
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    setExportOpen(false)
  }, [])

  const handleReset = useCallback(() => {
    if (!confirmReset) { setConfirmReset(true); return }
    setConfirmReset(false)
    const was = { texts, facts, extraFiles, extraFolders, userVars, logText, mainPath, previous, picked: inputsRef.current.picked, pairs: inputsRef.current.pairs, mocks: inputsRef.current.mocks, standIns, inventory: readLS(LS.inventory, null), hostvars: readLS(LS.hostvars, null) }
    setUndo({ text: 'Everything cleared', action: 'Undo', long: true, run: () => {
      setStandIns(was.standIns)
      if (was.inventory) { writeLS(LS.inventory, was.inventory); writeLS(LS.hostvars, was.hostvars ?? {}); setLimitsShareState({ inventory: was.inventory, hostvars: was.hostvars ?? {}, limit: '' }) }
      setTexts(was.texts); setFacts(was.facts); setExtraFiles(was.extraFiles); setExtraFolders(was.extraFolders); setUserVars(was.userVars); setLogText(was.logText); setMainPath(was.mainPath)
      setPicked(was.picked); setPairs(was.pairs); setMocks(was.mocks)
      setPrevious(was.previous); if (was.previous) savePrevious(was.previous)
      lastDocSig.current = null
    } })
    clearSessions()
    forgetLog()
    setStandIns({})
    setLimitsShareState(null)
    try { globalThis.localStorage.removeItem(LS.inventory); globalThis.localStorage.removeItem(LS.hostvars) } catch { /* storage blocked */ }
    setPrevious(null)
    resetInputs()
    setTexts({ playbook: SAMPLE_YAML, ...SAMPLE_BUFFERS })
    setFacts(DEFAULT_FACTS)
    setExtraFiles([])
    setExtraFolders([])
    setLogText(null)
    setMainPath('playbook.yml')
    setActiveFileId('main')
    lastDocSig.current = null
    goTo('playbook')
  }, [confirmReset, goTo, texts, facts, extraFiles, extraFolders, userVars, logText, mainPath, previous, resetInputs, standIns, forgetLog])

  const loadSample = useCallback((which) => {
    if (which === 'limits') {
      replaceInventory(SAMPLE_INVENTORY, SAMPLE_HOSTVARS)
      goTo('limits')
      return
    }
    if (which === 'resolve') {
      openFiles(SAMPLE_PROJECT)
      setView('resolve')
      return
    }
    const sample = { playbook: SAMPLE_YAML, snippet: SAMPLE_SNIPPET, jinja2: SAMPLE_JINJA2 }[which]
    if (which !== 'playbook') replaceBuffer(which, sample)
    else { replaceWork(true); setTexts((prev) => ({ ...prev, playbook: sample })); setFacts(DEFAULT_FACTS); setExtraFiles([]); setMainPath('playbook.yml'); setActiveFileId('main'); setLogText(null); lastDocSig.current = null }
    goTo(which)
  }, [goTo, openFiles, replaceWork, replaceBuffer, replaceInventory])

  // The tour selects the first task to show its details, so it uses the latest run without re-creating itself.
  const firstTaskRef = useRef(null)
  firstTaskRef.current = () => { const first = allTasks[0]; if (first) { setView('run'); select(first.key) } }
  const tourHooks = useMemo(() => ({
    switchToResolve: () => setView('resolve'),
    switchToRun: () => setView('run'),
    selectFirstTask: () => firstTaskRef.current?.(),
  }), [])
  // On a narrow screen the tabs scroll sideways: keep the current one in view.
  useEffect(() => {
    document.querySelector(`[role=tab][data-view="${activeView}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeView])
  const runTour = useCallback((forMode) => { setMenuOpen(false); startTour(forMode, tourHooks) }, [tourHooks])

  // ── file tree actions ────────────────────────────────────────────────
  const uniquePath = useCallback((base) => {
    const taken = new Set([mainPath, ...extraFiles.map((f) => f.name)])
    if (!taken.has(base)) return base
    const dot = base.lastIndexOf('.')
    for (let i = 2; ; i += 1) {
      const c = dot > base.lastIndexOf('/') ? `${base.slice(0, dot)}-${i}${base.slice(dot)}` : `${base}-${i}`
      if (!taken.has(c)) return c
    }
  }, [mainPath, extraFiles])

  const addFile = useCallback((pathOrFolder = '', exact = false) => {
    const name = exact ? pathOrFolder : uniquePath(pathOrFolder ? `${pathOrFolder}/tasks.yml` : 'tasks/main.yml')
    const existing = extraFiles.find((f) => f.name === name)
    if (existing) { setActiveFileId(existing.id); return }
    const id = `file-${Date.now()}`
    setExtraFiles((prev) => [...prev, { id, name, content: newTaskFile(name) }])
    setActiveFileId(id)
  }, [extraFiles, uniquePath])
  const addNamedFile = useCallback((path) => addFile(path, true), [addFile])
  // Anything that takes work away can be undone for a while: { text, code, action, run }.
  // only: it belongs to one mode's screen, so it goes when you leave it.
  const [undo, setUndo] = useState(null)
  useEffect(() => { setUndo((u) => (u?.only && u.only !== mode ? null : u)) }, [mode])
  const offerInventoryUndo = useCallback((u) => setUndo({ ...u, only: 'limits' }), [])
  const removeFile = useCallback((id) => {
    const index = extraFiles.findIndex((f) => f.id === id)
    if (index < 0) return
    const file = extraFiles[index]
    const wasActive = activeFileId === id
    setUndo({ text: 'Removed', code: file.name, action: 'Undo', run: () => {
      setExtraFiles((prev) => (prev.some((f) => f.id === file.id) ? prev : [...prev.slice(0, index), file, ...prev.slice(index)]))
      if (wasActive) setActiveFileId(file.id)
    } })
    setExtraFiles((prev) => prev.filter((f) => f.id !== id))
    setActiveFileId((prev) => (prev === id ? 'main' : prev))
  }, [extraFiles, activeFileId])
  const closeUndo = useCallback(() => setUndo(null), [])
  const renameFile = useCallback((id, name) => {
    if (!isValidRelativePath(name) || pathCollides(name, extraFiles, mainPath, id)) return
    setExtraFiles((prev) => prev.map((f) => (f.id === id ? { ...f, name } : f)))
  }, [extraFiles, mainPath])
  const renameMain = useCallback((name) => {
    if (!isValidRelativePath(name) || pathCollides(name, extraFiles, null, null)) return
    setMainPath(name)
  }, [extraFiles])
  const addFolder = useCallback((parent = '') => {
    setExtraFolders((prev) => {
      let i = 1
      let name
      do { name = parent ? `${parent}/new-folder-${i}` : `new-folder-${i}`; i += 1 } while (prev.includes(name))
      return [...prev, name]
    })
  }, [])
  const renameFolder = useCallback((oldPrefix, newPrefix) => {
    if (!isValidRelativePath(newPrefix) || pathCollides(newPrefix, extraFiles, mainPath, null)) return
    const rewrite = (p) => (p === oldPrefix ? newPrefix : newPrefix + p.slice(oldPrefix.length))
    const under = (p) => p === oldPrefix || p.startsWith(`${oldPrefix}/`)
    setExtraFiles((prev) => prev.map((f) => (under(f.name) ? { ...f, name: rewrite(f.name) } : f)))
    setExtraFolders((prev) => prev.map((p) => (under(p) ? rewrite(p) : p)))
  }, [extraFiles, mainPath])
  const removeFolder = useCallback((dir) => {
    const under = (p) => p === dir || p.startsWith(`${dir}/`)
    const gone = extraFiles.filter((f) => under(f.name))
    const goneFolders = extraFolders.filter(under)
    const removed = new Set(gone.map((f) => f.id))
    setUndo({ text: 'Removed', code: `${dir}/${gone.length ? ` (${gone.length} file${gone.length === 1 ? '' : 's'})` : ''}`, action: 'Undo', run: () => {
      setExtraFiles((prev) => [...prev, ...gone.filter((f) => !prev.some((p) => p.id === f.id || p.name === f.name))])
      setExtraFolders((prev) => [...new Set([...prev, ...goneFolders])])
    } })
    setExtraFiles((prev) => prev.filter((f) => !removed.has(f.id)))
    setExtraFolders((prev) => prev.filter((p) => !under(p)))
    setActiveFileId((prev) => (removed.has(prev) ? 'main' : prev))
  }, [extraFiles, extraFolders])
  const reorderFile = useCallback((dragId, targetId) => {
    setExtraFiles((prev) => {
      const from = prev.findIndex((f) => f.id === dragId)
      const to = prev.findIndex((f) => f.id === targetId)
      if (from === -1 || to === -1) return prev
      const next = [...prev]
      next.splice(to, 0, next.splice(from, 1)[0])
      return next
    })
  }, [])
  const dropIntoProject = useCallback((dropped) => {
    if (tryShareFile(dropped)) return
    const pm = buildProjectModel(dropped.map((f, i) => ({ id: String(i), name: f.name, content: f.content })))
    if (pm.isProject && dropped.length > 1) { openFiles(dropped); return }
    const added = dropped.map(({ name, content }) => ({ id: `file-${Date.now()}-${Math.random().toString(36).slice(2)}`, name, content }))
    setExtraFiles((prev) => {
      const byName = new Map(prev.map((f) => [f.name, f]))
      for (const f of added) byName.set(f.name, f)
      return [...byName.values()]
    })
    if (added.length) setActiveFileId(added[added.length - 1].id)
  }, [openFiles, tryShareFile])
  const syncInventoryToPlaybook = useCallback(({ inventory, hostvars } = {}) => {
    const content = buildInventoryJson(inventory ?? {}, hostvars ?? {})
    setExtraFiles((prev) => [...prev.filter((f) => f.name !== LIMITS_INVENTORY_PATH), { id: 'limits-inventory', name: LIMITS_INVENTORY_PATH, content }])
    setView('resolve')
    goTo('playbook')
  }, [goTo])

  // ── checks: warnings and the 2.19 upgrade check, each only when turned on ──
  const yamlErrors = useMemo(() => debouncedExtraFiles.filter((f) => fileErrors[f.id]).map((f) => ({ file: f.name, line: fileErrors[f.id].line + 1, message: fileErrors[f.id].message, text: f.content })), [debouncedExtraFiles, fileErrors])
  // A group_vars or host_vars file that doesn't parse stops the run, and its values are missing here.
  const varsBroken = useMemo(() => {
    const t = [...targeted]
    return yamlErrors.map((e) => ({ ...e, host: inventoryVarsHost(e.file, inventoryData.groups, t) })).filter((e) => e.host)
  }, [yamlErrors, inventoryData, targeted])
  const allWarnings = useMemo(() => {
    if (!checks.warnings || mode !== 'playbook') return null
    // Nothing else can be checked until the playbook itself can be read.
    if (parseError) return { findings: [yamlErrorFinding({ file: mainPath, line: parseError.line + 1, message: parseError.message, text: debouncedPlaybook }, null, true)], missing: [], paused: [], hostsChecked: 0, hostsTotal: 0, unread: true }
    if (!model) return null
    try {
      return computeWarnings({ model, projectModel, activePlaybook, inventoryData, invPath, facts: { ...facts, ...userVars }, mocks, extraVarsLayers, ignoredMissing: ignoredMissingRefs, yamlErrors })
    } catch (e) {
      console.warn('[ansible101] warnings failed', e)
      return null
    }
  }, [checks.warnings, mode, model, projectModel, activePlaybook, inventoryData, invPath, facts, userVars, mocks, extraVarsLayers, ignoredMissingRefs, parseError, mainPath, yamlErrors, debouncedPlaybook])
  // Roles and collections: requirements.yml against what the playbook uses.
  const dependencies = useMemo(() => {
    if (!checks.warnings || mode !== 'playbook' || !model) return null
    const reqs = findRequirements(projectModel.files)
    const used = usedDependencies(model, projectModel.files)
    // Without a requirements.yml there's nothing to compare; missing roles show under files not loaded.
    if (!reqs.files.length) return null
    return { reqs, used, vendored: vendoredCollections(projectModel.files), localRoles: new Set(Object.keys(projectModel.roles ?? {})) }
  }, [checks.warnings, mode, model, projectModel])
  // Kinds of warning the person chose not to see.
  const muted = useMemo(() => checks.muted ?? [], [checks.muted])
  const warnings = useMemo(() => (allWarnings ? { ...allWarnings, findings: allWarnings.findings.filter((f) => !muted.includes(f.rule)) } : null), [allWarnings, muted])
  const muteRule = useCallback((rule) => setChecks((c) => ({ ...c, muted: [...new Set([...(c.muted ?? []), rule])] })), [])
  const unmuteAll = useCallback(() => setChecks((c) => ({ ...c, muted: [] })), [])
  const upgrade = useMemo(() => (checks.upgrade && mode === 'playbook' ? checkUpgrade(projectModel.files) : null), [checks.upgrade, mode, projectModel])
  const checksCount = (warnings?.findings.length ?? 0) + (upgrade?.findings.length ?? 0)
  // Run order marks: the worst finding per task.
  const warningsByKey = useMemo(() => {
    const m = new Map()
    for (const f of warnings?.findings ?? []) {
      if (!f.key) continue
      const cur = m.get(f.key)
      m.set(f.key, { severity: cur?.severity === 'error' || f.severity === 'error' ? 'error' : 'warning', titles: [...(cur?.titles ?? []), f.title] })
    }
    return m
  }, [warnings])

  // Playbooks Ansible101 generated to start from a role, by path. Leaving one
  // that wasn't edited removes it again, so trying roles leaves no clutter.
  const generatedEntries = useRef(new Map())
  const leftBehind = useCallback(() => {
    const untouched = generatedEntries.current.get(mainPath) === texts.playbook
    const empty = (texts.playbook ?? '').trim() === ''
    return untouched || empty ? [] : [{ id: `swap-${Date.now()}`, name: mainPath, content: texts.playbook }]
  }, [mainPath, texts.playbook])

  const switchPlaybook = useCallback((target) => {
    if (!target || target === mainPath) return
    const file = extraFiles.find((f) => f.name === target)
    if (!file) return
    setExtraFiles((prev) => [...prev.filter((f) => f.id !== file.id), ...leftBehind()])
    setTexts((prev) => ({ ...prev, playbook: file.content }))
    setMainPath(target)
    setActiveFileId((prev) => (prev === file.id ? 'main' : prev))
    setSelectedKey(null)
  }, [extraFiles, mainPath, leftBehind])

  // Playbooks in the project, then ways into each role (a small generated
  // playbook that runs the role, or one of its task files via tasks_from).
  const entryOptions = useMemo(() => {
    const all = [
      ...playbookCandidates.map((p) => ({ path: p.path, label: entryLabel(p), group: p.path.endsWith(ENTRY_SUFFIX) ? 'A role on its own' : 'Playbooks' })),
      ...projectModel.roleEntries.map((e) => ({ path: e.path, label: e.label, entry: e, group: 'A role on its own' })),
    ]
    const books = all.filter((o) => o.group === 'Playbooks')
    const roles = all.filter((o) => o.group !== 'Playbooks').sort((a, b) => a.label.localeCompare(b.label))
    return [...books, ...roles]
  }, [playbookCandidates, projectModel.roleEntries])

  const chooseEntry = useCallback((target) => {
    const opt = entryOptions.find((o) => o.path === target)
    if (!opt?.entry) { switchPlaybook(target); return }
    setExtraFiles((prev) => [...prev, ...leftBehind()])
    generatedEntries.current.set(opt.entry.path, opt.entry.content)
    setTexts((prev) => ({ ...prev, playbook: opt.entry.content }))
    setMainPath(opt.entry.path)
    setActiveFileId('main')
    setSelectedKey(null)
  }, [entryOptions, switchPlaybook, leftBehind])

  const { isDragging, isProcessing, error: dropError, dropProps } = useFileDrop(dropIntoProject)

  // ── editor ───────────────────────────────────────────────────────────
  const activeExtra = activeFileId === 'main' ? null : extraFiles.find((f) => f.id === activeFileId)
  useEffect(() => { if (activeFileId !== 'main' && !activeExtra) setActiveFileId('main') }, [activeFileId, activeExtra])
  const editorLanguage = mode === 'jinja2' ? 'handlebars' : mode !== 'playbook' || !activeExtra ? 'yaml' : editorLanguageFor(activeExtra.name)
  const editorValue = mode !== 'playbook' ? yamlText : activeExtra ? activeExtra.content : texts.playbook
  const editorError = mode !== 'playbook' ? snippetError : activeExtra ? (/\.ya?ml$/i.test(activeExtra.name) ? fileErrors[activeExtra.id] ?? null : null) : parseError
  const editorPath = mode === 'playbook' ? (activeExtra?.name ?? mainPath) : `${mode}.yml`
  // Squiggles in the editor for the file that's open.
  const editorMarkers = useMemo(() => {
    if (mode !== 'playbook') return null
    const out = []
    for (const f of warnings?.findings ?? []) {
      // The parser's own mark is already on that line.
      if (f.file === editorPath && f.line && f.rule !== 'yaml-error') out.push({ line: f.line, needle: f.needle, severity: f.severity, message: `${f.title}\n\n${f.message}${f.fix ? `\n\nFix: ${f.fix}` : ''}`, source: 'Ansible101' })
    }
    for (const f of upgrade?.findings ?? []) {
      if (f.file === editorPath && f.line) out.push({ line: f.line, needle: f.expr, severity: f.severity === 'breaks' ? 'warning' : 'info', message: `${f.severity === 'breaks' ? 'Breaks in ansible-core 2.19' : 'Check for 2.19'}: ${f.title}\n\n${f.message}${f.fix ? `\n\nFix: ${f.fix}` : ''}`, source: 'Ansible101 2.19 check' })
    }
    return out
  }, [mode, warnings, upgrade, editorPath])
  const handleEditorChange = useCallback((v) => {
    if (mode !== 'playbook' || activeFileId === 'main') setTexts((prev) => ({ ...prev, [mode]: v ?? '' }))
    else setExtraFiles((prev) => prev.map((f) => (f.id === activeFileId ? { ...f, content: v ?? '' } : f)))
  }, [mode, activeFileId])

  if (checkingSession) {
    return <div className="flex h-screen items-center justify-center gap-2 bg-ground text-sm text-ink2"><Loader2 size={16} className="animate-spin" /> Restoring your last session…</div>
  }

  if (locked) {
    return (
      <UnlockScreen
        locked={locked.hash}
        onUnlocked={(state) => { const page = locked.page; setLocked(null); openShared(state, page) }}
        onCancel={() => { setLocked(null); goTo('landing', 'replaceState') }}
      />
    )
  }

  // Where the sharer is looking, so the link can open there too.
  const shareView = mode === 'playbook' ? {
    view: activeView,
    selected: selectedKey ?? undefined,
    host: activeView === 'resolve' || selectedKey ? host : undefined,
    compareHost: activeView === 'resolve' ? (readLS('ansible101:resolver', {}).compareHost || undefined) : undefined,
  } : null
  const shareDialog = shareOpen && (
    <ShareDialog
      mode={mode}
      pathname={globalThis.location.pathname}
      mainPath={mainPath}
      mainText={yamlText}
      facts={mode === 'limits' || stableStringify(facts) === stableStringify(DEFAULT_FACTS) ? null : facts}
      extraFiles={mode === 'playbook' ? extraFiles : []}
      model={model}
      limitsState={limitsShareState}
      viewState={shareView}
      selectedItem={selectedKey ? model?.index?.get(selectedKey)?.item : null}
      host={mode === 'playbook' ? host || null : null}
      inventoryPaths={[invPath, ...invCandidates.map((c) => c.path)].filter(Boolean)}
      extraVarsPaths={picked}
      onClose={() => setShareOpen(false)}
    />
  )

  const feedbackDialog = feedbackOpen && (
    <FeedbackDialog
      view={mode}
      theme={theme}
      getWorkspace={() => [
        ...(mode === 'snippet' ? [{ name: 'task.yml', content: texts.snippet ?? '' }] : []),
        ...(mode === 'jinja2' ? [{ name: 'expression.j2', content: texts.jinja2 ?? '' }, { name: 'variables.json', content: Object.keys(userVars ?? {}).length ? JSON.stringify(userVars, null, 2) : '' }] : []),
        { name: mainPath, content: texts.playbook ?? '' },
        ...extraFiles.map((f) => ({ name: f.name, content: f.content ?? '' })),
      ].filter((f) => f.content.trim())}
      onClose={() => setFeedbackOpen(false)}
    />
  )

  if (mode === 'landing') {
    const saved = loadLocalSession()
    const sessions = [saved, sameWork(previous, saved) ? null : previous].map((s, i) => (s && (s.yaml?.trim() || s.extraFiles?.length) ? {
      mainPath: s.mainPath ?? 'playbook.yml',
      summary: `${s.extraFiles?.length ? `${s.extraFiles.length + 1} files` : 'single playbook'}, ${i ? 'the one before' : 'saved in this browser'}`,
      // Opening the one before swaps the two.
      open: () => { if (i) { putAside(saved); resetInputs() } openSession(s) },
    } : null)).filter(Boolean)
    return (
      <>
        <Landing
          onText={openText}
          onFiles={openFiles}
          onMode={goTo}
          sessions={sessions}
          onSample={loadSample}
          onTour={() => { loadSample('playbook'); setTimeout(() => runTour('playbook'), 400) }}
          onAbout={() => goTo('about')}
          onFeedback={() => setFeedbackOpen(true)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <ShortcutsDialog open={keysOpen} onClose={closeKeys} />
        {feedbackDialog}
      </>
    )
  }
  if (mode === 'about') {
    return (
      <>
        <Suspense fallback={null}><AboutPage onNavigateHome={() => goTo('landing')} onFeedback={() => setFeedbackOpen(true)} /></Suspense>
        {feedbackDialog}
      </>
    )
  }

  const selectedEntry = selectedKey && model ? model.index.get(selectedKey) : null
  const missingCount = allTasks.filter((t) => t.kind === 'missing' && !t.broken && !t.cycle && !t.depthLimited).length
  const brokenCount = new Set(allTasks.filter((t) => t.broken).map((t) => t.broken.path)).size
  const viewName = { run: 'Run order', graph: 'Graph', resolve: 'Variables', checks: 'Checks' }[activeView]
  const menuItem = 'flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-left text-sm hover:bg-panel2'
  const inputsTotal = inputsCount({ picked, pairs, mocks, userVars })

  return (
    // Phone Run order and Graph: the shell stays one screen tall so opening a task's sheet
    // scrolls the list, not the page, and the top bar stays put.
    <div className={`flex flex-col overflow-x-hidden bg-ground text-ink md:h-screen md:overflow-hidden ${isMobile && mode === 'playbook' && model && !phoneSource && (activeView === 'run' || activeView === 'graph') ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'}`}>
      <a href="#main-view" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[60] focus:rounded-sm focus:bg-panel focus:px-3 focus:py-2 focus:text-sm focus:font-bold focus:text-ink">Skip to the view</a>
      {/* Screen readers hear where the selection moved as you step through the run. */}
      <p className="sr-only" aria-live="polite">{mode === 'playbook' && selectedEntry && model ? `${selectedEntry.item.n ? `Task ${selectedEntry.item.n} of ${model.taskCount}: ` : ''}${selectedEntry.item.label}` : ''}</p>
      {/* While the more menu is open the bar rises above every sheet (task, variable, Inputs), so the whole menu shows. */}
      <header className={`relative ${menuOpen ? 'z-[60]' : 'z-30'} flex shrink-0 flex-wrap items-center gap-x-1 border-b border-[rgb(var(--bar-edge))] bg-sign px-2 text-signink sm:gap-x-2 md:h-12 md:flex-nowrap md:gap-4 md:px-4`}>
        <button onClick={() => goTo('landing')} className="h-12 rounded-sm px-2 text-lg font-bold hover:bg-white/10 md:h-9">Ansible101</button>
        {/* On a phone the modes get their own row, so all four are named. */}
        <nav aria-label="Mode" className="order-last flex h-10 w-full items-stretch md:order-none md:h-full md:w-auto">
          {Object.entries(MODES).map(([key, m]) => (
            <button
              key={key}
              onClick={() => goTo(key)}
              aria-current={mode === key ? 'page' : undefined}
              className={`relative flex flex-1 items-center justify-center gap-2 whitespace-nowrap px-1 text-sm md:flex-none md:px-3.5 ${mode === key ? 'font-bold text-signink' : 'text-signink2 hover:text-signink'}`}
            >
              <m.Icon size={16} className="hidden md:block" />
              {m.label}
              {mode === key && <span className="absolute inset-x-1 bottom-0 h-1 bg-signal" />}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          {mode === 'playbook' && (
            <button
              onClick={() => setLogOpen((v) => !v)}
              className={`hidden h-8 items-center gap-2 rounded-sm px-2.5 text-sm sm:inline-flex ${runLog ? 'font-bold text-signink' : 'text-signink2 hover:text-signink'}`}
              aria-expanded={logOpen}
            >
              <FileText size={15} /> {runLog ? `Run log: ${runLog.hosts.length} host${runLog.hosts.length === 1 ? '' : 's'}` : 'Compare with a run'}
            </button>
          )}
          {canShare && (
            <button
              onClick={() => setShareOpen(true)}
              aria-haspopup="dialog"
              title="Share this work as a link or a file. It's put together in your browser; nothing is uploaded."
              className="inline-flex h-10 items-center gap-2 rounded-sm border-2 border-signink2/60 px-2.5 text-sm font-bold hover:border-signink md:h-8"
            >
              <Share2 size={15} />
              Share
            </button>
          )}
          <div className="relative" ref={menuRef}>
            <button onClick={() => setMenuOpen((o) => !o)} aria-label={news.unseen ? 'More (something new)' : 'More'} aria-haspopup="menu" aria-expanded={menuOpen} className="relative grid h-11 w-11 place-items-center rounded-sm text-signink2 hover:text-signink md:h-8 md:w-8">
              <MoreHorizontal size={18} />
              {news.unseen && <NewDot className="right-2.5 top-2.5 text-signink md:right-1 md:top-1" />}
            </button>
            {menuOpen && (
              <MenuList label="More" onClose={closeMenu} className="absolute right-0 top-full z-50 mt-1 w-56 rounded-sm border-2 border-ink bg-panel p-1 text-ink shadow-[0_12px_28px_-10px_rgb(0_0_0/0.4)]">
                {mode === 'playbook' && (
                  <button role="menuitem" className={`${menuItem} sm:hidden`} onClick={() => { setLogOpen(true); setMenuOpen(false) }}><FileText size={15} /> Compare with a run</button>
                )}
                <button role="menuitem" className={`${menuItem} relative`} onClick={() => { news.show(); setMenuOpen(false) }}><Newspaper size={15} /> What&apos;s new{news.unseen && <NewDot className="right-3 top-1/2 -translate-y-1/2" />}</button>
                <button role="menuitem" className={menuItem} onClick={() => runTour(mode)}><HelpCircle size={15} /> Show me around</button>
                <button role="menuitem" className={menuItem} onClick={() => { setKeysOpen(true); setMenuOpen(false) }}><Keyboard size={15} /> Keyboard shortcuts</button>
                <button role="menuitem" className={menuItem} onClick={() => { toggleTheme(); closeMenu(true) }}>{theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />} {theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
                {mode === 'playbook' && model && (
                  <div role="group" aria-label="Export the run" className="my-1 border-t border-line pt-1">
                    <button role="menuitem" className={menuItem} onClick={() => { download('playbook-flow.mmd', toMermaidFlow(model)); setMenuOpen(false) }}><Download size={15} /> Export as Mermaid</button>
                    <button role="menuitem" className={menuItem} onClick={() => { download('playbook-flow.puml', toPlantUmlFlow(model)); setMenuOpen(false) }}><Download size={15} /> Export as PlantUML</button>
                  </div>
                )}
                <div role="group" className="my-1 border-t border-line pt-1">
                  <a role="menuitem" href="/guides/" target="_blank" rel="noreferrer" className={menuItem} onClick={() => setMenuOpen(false)}><BookOpen size={15} /> Guides</a>
                  <a role="menuitem" href="/errors/" target="_blank" rel="noreferrer" className={menuItem} onClick={() => setMenuOpen(false)}><AlertCircle size={15} /> Ansible errors explained</a>
                  <button role="menuitem" className={menuItem} onClick={() => { setFeedbackOpen(true); setMenuOpen(false) }}><MessageSquare size={15} /> Send feedback</button>
                  <button role="menuitem" className={menuItem} onClick={() => goTo('about')}><Info size={15} /> About and privacy</button>
                </div>
                <div role="group" className="mt-1 border-t border-line pt-1">
                  <button role="menuitem" className={`${menuItem} ${confirmReset ? 'font-bold text-failed' : ''}`} onClick={handleReset}>
                    <RotateCcw size={15} /> {confirmReset ? 'Click again to clear everything' : 'Start over'}
                  </button>
                </div>
              </MenuList>
            )}
          </div>
        </div>
      </header>
      {feedbackDialog}
      {shareDialog}
      {undo && <UndoLine undo={undo} onDone={closeUndo} />}

      <h1 className="sr-only">{MODES[mode]?.heading}{mode === 'playbook' ? `: ${viewName}` : ''}</h1>
      <WhatsNewDialog open={news.open} onClose={news.close} />
      <ShortcutsDialog open={keysOpen} onClose={closeKeys} />

      <div ref={bodyRowRef} {...(mode === 'playbook' ? dropProps : {})} className="relative flex flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        {mode === 'playbook' && (isDragging || isProcessing || dropError) && (
          <div className={`absolute inset-x-3 top-3 z-50 rounded-sm border-2 px-3 py-2 text-sm font-bold ${dropError && !isDragging ? 'border-failed bg-panel text-failed' : 'pointer-events-none border-signal bg-signal text-onsignal'}`}>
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
        )}
        {mode === 'playbook' && (
          <RunLogPanel
            open={logOpen}
            onClose={() => setLogOpen(false)}
            onLoad={(t) => {
              const res = parseRunLog(t)
              // Text that isn't a log leaves the loaded one alone.
              if (res.tasks.length) {
                if (logText && logText !== t) setUndo({ text: 'Replaced the run log', action: 'Undo', only: 'playbook', run: () => setLogText(logText) })
                setLogText(t)
              }
              return res
            }}
            onClear={() => { setUndo({ text: 'Removed the run log', action: 'Undo', only: 'playbook', run: () => setLogText(logText) }); forgetLog() }}
            log={runLog}
            match={logMatch}
          />
        )}

        {mode === 'limits' && (
          <Suspense fallback={<PaneLoading />}>
            <InventoryLab initialShareState={limitsShareState} onShareStateChange={setLimitsShareState} onSyncToPlaybook={syncInventoryToPlaybook} onUndoable={offerInventoryUndo} />
          </Suspense>
        )}

        {mode !== 'limits' && sourceOpen && (
          <div
            data-tour="editor-pane"
            style={mode === 'playbook' && !isMobile ? { width: `${editorWidthPct}%` } : undefined}
            className={phoneSource
              // A phone has no room beside the run: the source covers the screen until it's closed.
              ? 'fixed inset-0 z-50 flex flex-col bg-panel'
              : `relative flex shrink-0 flex-col border-b border-line bg-panel md:border-b-0 md:border-r ${mode === 'playbook' ? 'order-2 md:order-none' : ''} ${mode === 'jinja2' ? 'w-full md:w-[46%]' : mode === 'playbook' ? 'w-full md:min-w-[280px]' : 'w-full md:w-[42%]'}`}
            role={phoneSource ? 'dialog' : undefined}
            aria-label={phoneSource ? 'Source' : undefined}
          >
            <div className={`flex flex-col md:min-h-0 md:flex-1 md:flex-row ${phoneSource ? 'min-h-0 flex-1' : ''}`}>
              {mode === 'playbook' && (
                <div data-tour="file-explorer" className="contents">
                  <FileExplorer
                    files={[{ id: 'main', name: mainPath }, ...extraFiles]}
                    folders={extraFolders}
                    activeId={activeFileId}
                    onSwitch={setActiveFileId}
                    onAdd={addFile}
                    onAddNamed={addNamedFile}
                    onRemove={removeFile}
                    onRename={renameFile}
                    onRenameMain={renameMain}
                    onReorder={reorderFile}
                    onAddFolder={addFolder}
                    onRenameFolder={renameFolder}
                    onRemoveFolder={removeFolder}
                    ignoredMissing={ignoredMissingRefs}
                    onIgnoreMissing={(f) => setIgnoredMissingRefs((p) => (p.includes(f) ? p : [...p, f]))}
                    onIgnoreAllMissing={(fs) => setIgnoredMissingRefs((p) => [...new Set([...p, ...fs])])}
                    onUnignoreAllMissing={() => setIgnoredMissingRefs([])}
                    model={model}
                    fileErrors={fileErrors}
                    isMobile={isMobile}
                    startCollapsed={!roomy}
                  />
                </div>
              )}
              <div className="flex min-w-0 flex-1 flex-col md:min-h-0">
                <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3 text-sm">
                  <span className={`truncate font-bold ${mode === 'playbook' ? 'font-mono text-xs' : 'text-sm'}`} title={mode === 'playbook' ? editorPath : undefined}>
                    {mode === 'playbook' ? editorPath : mode === 'jinja2' ? 'Jinja2 expression' : 'One task'}
                  </span>
                  {editorError && <span className="flex items-center gap-1 text-xs font-bold text-failed"><AlertCircle size={13} /> line {editorError.line + 1}</span>}
                  {mode === 'playbook' && (
                    phoneSource ? (
                      <button type="button" onClick={() => setSourcePref(false)} aria-label="Close the source" title="Close (Esc)" className="-mr-1 ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-sm text-ink2 hover:bg-panel2 hover:text-ink">
                        <X size={18} />
                      </button>
                    ) : (
                      <button type="button" onClick={() => setSourcePref(false)} aria-label="Hide the source" title="Hide the source (Ctrl+B)" className="ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-sm text-ink3 hover:bg-panel2 hover:text-ink">
                        <PanelLeftClose size={15} />
                      </button>
                    )
                  )}
                </div>
                <div className={phoneSource ? 'min-h-0 flex-1 overflow-hidden' : `${mode === 'jinja2' ? 'h-[20vh] min-h-[130px]' : 'h-[44vh] min-h-[260px]'} shrink-0 overflow-hidden md:h-auto md:min-h-0 md:flex-1`}>
                  <Suspense fallback={<PaneLoading />}>
                    <YamlEditor
                      value={editorValue}
                      onChange={handleEditorChange}
                      highlightLine={highlight && highlight.fileId === (activeExtra ? activeExtra.id : 'main') && mode === 'playbook' ? highlight.line : null}
                      language={editorLanguage}
                      parseError={editorError}
                      path={editorPath}
                      theme={theme}
                      markers={editorMarkers}
                    />
                  </Suspense>
                </div>
                {/* One task and Jinja2 render against facts, so they keep the facts here; in a playbook they're in Inputs. */}
                {mode !== 'playbook' && editorPanel === 'facts' && <MockContextPanel facts={facts} onFactsChange={setFacts} />}
                {mode !== 'playbook' && (
                  <div className="flex h-9 shrink-0 items-center gap-1 border-t border-line px-2">
                    <EditorTab active={editorPanel === 'facts'} onClick={() => setEditorPanel((p) => (p === 'facts' ? null : 'facts'))} icon={FlaskConical} tour="btn-facts">
                      Facts{facts.ansible_os_family ? `: ${facts.ansible_os_family}` : ''}
                    </EditorTab>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {mode === 'playbook' && sourceOpen && (
          <ResizeHandle containerRef={bodyRowRef} value={editorWidthPct} min={EDITOR_WIDTH.min} max={EDITOR_WIDTH.max} onChange={setEditorWidthPct} label="Resize the editor" />
        )}

        {mode === 'playbook' && (
          <div className="order-1 flex w-full min-w-0 shrink-0 grow flex-col overflow-hidden md:order-none md:min-h-0 md:flex-1">
            <div data-tour="view-tabs" className="flex h-11 shrink-0 items-stretch gap-1 border-b border-line bg-panel px-2">
              {!sourceOpen && (
                <button type="button" data-tour="btn-source" onClick={() => { setSourcePref(true); if (isMobile) setSelectedKey(null) }} title="Show the source (Ctrl+B)" className="mr-1 inline-flex h-11 min-w-10 border-line max-sm:rounded-none max-sm:border-r shrink-0 items-center justify-center gap-1.5 self-center rounded-sm px-2 text-sm sm:h-8 text-ink2 hover:bg-panel2 hover:text-ink">
                  <PanelLeftOpen size={15} className="hidden sm:block" />Source
                </button>
              )}
              {/* Left and right arrows move between the tabs, as tabs do elsewhere. */}
              <div
                role="tablist"
                aria-label="View"
                className="flex min-w-0 items-stretch gap-0.5 overflow-x-auto [scrollbar-width:none] sm:gap-1"
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                  const order = VIEW_ORDER
                  const next = order[(order.indexOf(activeView) + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length]
                  e.preventDefault()
                  const list = e.currentTarget
                  setView(next)
                  requestAnimationFrame(() => list.querySelector(`[data-view="${next}"]`)?.focus())
                }}
              >
              {[
                { key: 'run', label: 'Run order', short: 'Run', Icon: ListOrdered },
                { key: 'graph', label: 'Graph', short: 'Graph', Icon: GitBranch },
                { key: 'resolve', label: 'Variables', short: 'Vars', Icon: Network },
                { key: 'checks', label: 'Checks', short: 'Checks', Icon: ListChecks, count: checksCount },
              ].map(({ key, label, short, Icon, count }) => (
                <button
                  key={key}
                  role="tab"
                  data-view={key}
                  aria-selected={activeView === key}
                  tabIndex={activeView === key ? 0 : -1}
                  title={`${label} (${VIEW_ORDER.indexOf(key) + 1})`}
                  aria-keyshortcuts={String(VIEW_ORDER.indexOf(key) + 1)}
                  onClick={() => setView(key)}
                  className={`relative flex min-w-11 shrink-0 items-center justify-center gap-1 whitespace-nowrap px-1.5 text-sm sm:gap-2 sm:px-3 ${activeView === key ? 'font-bold text-ink' : 'text-ink2 hover:text-ink'}`}
                >
                  <Icon size={15} className="hidden shrink-0 sm:block" />
                  {/* On a phone, short labels so all four tabs fit without scrolling. */}
                  <span className="sm:hidden" aria-hidden="true">{short}</span><span className="sr-only sm:not-sr-only">{label}</span>
                  {count > 0 && <span className="rounded-sm bg-panel2 px-1 font-mono text-xs text-ink2"><span className="sr-only">, </span>{count}<span className="sr-only"> finding{count === 1 ? '' : 's'}</span></span>}
                  {activeView === key && <span className="absolute inset-x-1 bottom-0 h-[3px] bg-signal" />}
                </button>
              ))}
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-2 border-line max-sm:border-l">
                <button type="button" data-tour="btn-inputs" onClick={() => setInputsOpen((o) => !o)} aria-expanded={inputsOpen} title="Values Ansible would only know when it runs: -e, registered results, facts"
                  className={`inline-flex h-11 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-sm px-2 text-sm sm:h-8 ${inputsOpen ? 'bg-panel2 font-bold text-ink' : 'text-ink2 hover:bg-panel2 hover:text-ink'}`}>
                  <SlidersHorizontal size={15} className="hidden sm:block" />Inputs
                  {inputsTotal > 0 && <span className="rounded-sm bg-panel2 px-1 font-mono text-xs text-ink2"><span className="sr-only">, </span>{inputsTotal}<span className="sr-only"> set</span></span>}
                </button>
              </div>
            </div>

      {/* Under the tabs, so they never move. Position in the run matters on Run order and Graph (and a YAML error everywhere). */}
      {(parseError || activeView === 'run' || activeView === 'graph') && (
        <LocationBand
          model={model}
          entry={selectedEntry}
          allTasks={allTasks}
          parseError={parseError}
          mainPath={mainPath}
          missingCount={missingCount}
          brokenCount={brokenCount}
          runLog={runLog}
          logSummary={logSummary}
          onOpenLog={() => setLogOpen(true)}
          onSelect={select}
          onJump={jumpTo}
          narrow={sourceOpen && !roomy && !isMobile}
          entryPicker={entryOptions.length > 1 ? (
            <Select icon={Layers3} value={mainPath} onChange={chooseEntry} options={entryOptions} getValue={(o) => o.path} getLabel={(o) => o.label} getGroup={(o) => o.group} ariaLabel="Start from" />
          ) : null}
        />
      )}
      {!parseError && varsBroken.length > 0 && (
        <div role="status" className="flex shrink-0 items-start gap-2 border-b-2 border-failed bg-panel px-3 py-2 text-sm text-ink md:px-4">
          <XCircle size={16} className="mt-0.5 shrink-0 text-failed" />
          <p className="min-w-0">
            <span className="font-bold">Ansible stops before the first task on {varsBroken[0].host}:</span>{' '}
            <button type="button" onClick={() => jumpTo(varsBroken[0].file, varsBroken[0].line)} className="font-mono underline decoration-1 underline-offset-2 hover:decoration-2">{varsBroken[0].file}:{varsBroken[0].line}</button>{' '}
            doesn&apos;t parse, so its values are missing from what you see here.
            {varsBroken.length > 1 && ` ${varsBroken.length - 1} more inventory variable file${varsBroken.length === 2 ? '' : 's'} too, listed in Checks.`}
          </p>
        </div>
      )}
            <span id="main-view" tabIndex={-1} className="sr-only">Current view</span>
            {/* Phone: Variables and Checks fill what's left under the bar (89px, two rows) and the tabs (44px). */}
            {activeView === 'checks' ? (
              <div className="flex h-[calc(100dvh-133px)] w-full flex-col overflow-hidden md:h-auto md:min-h-0 md:flex-1">
                <ChecksView warnings={warnings} upgrade={upgrade} dependencies={dependencies} checks={checks} onToggle={(k) => setChecks((c) => ({ ...c, [k]: !c[k] }))} muted={muted} onMute={muteRule} onUnmuteAll={unmuteAll} onJump={jumpTo} onSelect={(k) => { select(k); setView('run') }} onOpenInputs={() => setInputsOpen(true)} />
              </div>
            ) : activeView === 'resolve' && parseError ? (
              <ParseError error={parseError} text={debouncedPlaybook} file={mainPath} titled={false} onShow={() => jumpTo(mainPath, parseError.line + 1)} />
            ) : activeView === 'resolve' ? (
              <div className="flex h-[calc(100dvh-133px)] w-full flex-col overflow-hidden md:h-auto md:min-h-0 md:flex-1">
                <ResolveView
                  initialCompareHost={sharedCompareHost}
                  projectModel={projectModel}
                  mainPath={mainPath}
                  facts={facts}
                  onFactsChange={setFacts}
                  onUseInFlow={() => setView('run')}
                  onOpenInJinja2={(ctx) => { setHandoff(ctx || {}); goTo('jinja2') }}
                  onAddFiles={dropIntoProject}
                  onOpenLimits={() => goTo('limits')}
                  onJump={jumpTo}
                  isDragging={isDragging}
                  isProcessing={isProcessing}
                  dropError={dropError}
                  invPath={invPath}
                  onInvPathChange={setInvPath}
                  host={host}
                  onHostChange={setHost}
                  inventoryData={inventoryData}
                  hosts={hosts}
                  picked={picked}
                  setPicked={setPicked}
                  pairs={pairs}
                  setPairs={setPairs}
                  mocks={mocks}
                  setMocks={setMocks}
                  extraVarsLayers={extraVarsLayers}
                  compactSide={sourceOpen && !roomy}
                  standInText={standIns[invPath] ?? ''}
                  onStandInChange={setStandIn}
                  onUseInventoryList={(p, content) => { dropIntoProject([{ name: p, content }]); setInvPath(p) }}
                />
              </div>
            ) : (
              <div ref={viewRowRef} className="relative flex min-h-[62vh] w-full flex-1 flex-col overflow-hidden md:min-h-0 md:flex-row">
                {/* Phone: the run fills the screen under the band (at least 62vh), with no empty ground below it. */}
                {/* With the source open below 1680px the task panel floats; on Run order the table keeps clear of it
                    (same width as the panel), so its notes aren't hidden underneath. */}
                <div className="flex flex-1 shrink-0 flex-col overflow-hidden border-b border-line md:h-auto md:min-h-0 md:min-w-0 md:flex-1 md:border-b-0" data-tour="flow-pane"
                  style={selectedKey && !isMobile && sourceOpen && !roomy && activeView === 'run' ? { marginRight: `max(280px, ${panelWidthPct}%)` } : undefined}>
                  {!model ? (
                    parseError ? <ParseError error={parseError} text={debouncedPlaybook} file={mainPath} titled={false} onShow={() => jumpTo(mainPath, parseError.line + 1)} /> : <EmptyFlow />
                  ) : activeView === 'run' ? (
                    <RunList
                      model={model}
                      collapsed={collapsed}
                      onToggleGroup={toggleGroup}
                      onExpandAll={() => setCollapsed(new Set())}
                      onCollapseAll={() => setCollapsed(new Set(allGroupKeys(model)))}
                      selectedKey={selectedKey}
                      onSelect={select}
                      statusByKey={statusByKey}
                      warningsByKey={warningsByKey}
                      plan={plan}
                      failed={failures.length}
                      onNextFailed={nextFailure}
                      coveredBelow={sheetHeight}
                      forceBare={Boolean(selectedKey) && sourceOpen && !roomy}
                      hosts={runLog?.hosts ?? []}
                      host={logHost}
                      onHostChange={setLogHost}
                    />
                  ) : (
                    <Suspense fallback={<PaneLoading />}>
                      <FlowCanvas
                        nodes={flow.nodes}
                        edges={flow.edges}
                        selectedKey={selectedKey}
                        onSelect={select}
                        onToggleGroup={toggleGroup}
                        fitKey={docSig}
                        plan={plan}
                        failed={failures.length}
                        onNextFailed={nextFailure}
                        coveredBelow={sheetHeight}
                        log={runLog && statusByKey ? { hosts: runLog.hosts, host: logHost, onChange: setLogHost } : null}
                        coveredPct={selectedKey && !isMobile && sourceOpen && !roomy ? panelWidthPct : 0}
                      />
                    </Suspense>
                  )}
                </div>
                {selectedKey && !isMobile && !(sourceOpen && !roomy) && <ResizeHandle containerRef={viewRowRef} value={panelWidthPct} min={PANEL_WIDTH.min} max={PANEL_WIDTH.max} onChange={setPanelWidthPct} label="Resize the task panel" reverse />}
                {selectedKey && (
                <aside
                  ref={sheetRef}
                  className={isMobile
                    ? 'fixed inset-x-0 bottom-0 z-40 flex max-h-[50dvh] flex-col overflow-hidden border-t-2 border-ink bg-panel shadow-[0_-12px_28px_-10px_rgb(0_0_0/0.4)]'
                    : sourceOpen && !roomy
                      ? 'absolute inset-y-0 right-0 z-30 flex flex-col overflow-hidden border-l-2 border-ink bg-panel shadow-[0_12px_28px_-10px_rgb(0_0_0/0.4)]'
                      : 'relative flex shrink-0 flex-col overflow-hidden border-l border-line bg-panel md:min-h-0'}
                  style={!isMobile ? { width: `${panelWidthPct}%`, minWidth: 280 } : undefined}
                  data-tour="human-sidebar"
                  aria-label="Selected task"
                >
                  <button type="button" onClick={() => setSelectedKey(null)} aria-label="Close the task details" title="Close (Esc)" className="absolute right-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-sm text-ink3 hover:bg-panel2 hover:text-ink">
                    <X size={16} />
                  </button>
                  <TaskPanel
                    model={model}
                    selectedKey={selectedKey}
                    onSelect={select}
                    onJump={jumpTo}
                    onAddFile={addNamedFile}
                    onToggleGroup={toggleGroup}
                    collapsed={collapsed}
                    statusByKey={statusByKey}
                    logHosts={runLog?.hosts ?? []}
                    projectModel={projectModel}
                    activePlaybook={activePlaybook}
                    host={host}
                    hosts={hosts}
                    hostGroup={hostGroup}
                    onHostChange={setHost}
                    inventoryData={inventoryData}
                    invPath={invPath}
                    facts={facts}
                    extraVarsLayers={extraVarsLayers}
                    mocks={mocks}
                  />
                </aside>
                )}
              </div>
            )}
          </div>
        )}

        {mode === 'snippet' && (
          <div className="min-h-[50vh] flex-1 overflow-hidden md:min-h-0" data-tour="snippet-pane">
            {snippetError ? <ParseError error={snippetError} text={debouncedSnippet} /> : <SnippetView text={debouncedSnippet} facts={flowFacts} onExample={() => loadSample('snippet')} onOpenFacts={() => setEditorPanel('facts')} />}
          </div>
        )}
        {mode === 'jinja2' && (
          <div className="min-h-[50vh] flex-1 overflow-hidden md:min-h-0" data-tour="jinja2-pane">
            <PipelineView expression={debouncedJinja} facts={flowFacts} onOpenFacts={() => setEditorPanel('facts')} />
          </div>
        )}
      </div>
    </div>
  )
}

function EditorTab({ active, onClick, icon: Icon, children, tour }) {
  return (
    <button
      data-tour={tour}
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-7 items-center gap-1.5 rounded-sm px-2 text-xs font-bold ${active ? 'bg-signal text-onsignal' : 'text-ink2 hover:bg-panel2 hover:text-ink'}`}
    >
      <Icon size={14} /> <span className="max-w-[200px] truncate">{children}</span>
    </button>
  )
}

/** The "you are here" sign: what is selected, where it lives, what runs next. */
function LocationBand({ model, entry, allTasks, parseError, mainPath, missingCount, brokenCount = 0, runLog, logSummary = null, onOpenLog, onSelect, onJump, entryPicker = null, narrow = false }) {
  const base = 'flex min-h-[64px] shrink-0 items-center gap-3 bg-signal px-3 py-2 text-onsignal md:gap-4 md:px-4'
  if (parseError) {
    return (
      <div className={`${base} !bg-failedfill`} role="status">
        <Pictogram icon={AlertCircle} size={36} tone="sign" />
        <div className="min-w-0">
          <div className="text-lg font-bold">The YAML doesn&apos;t parse</div>
          <button type="button" onClick={() => onJump(mainPath, parseError.line + 1)} className="flex max-w-full items-center gap-1 text-left text-sm underline decoration-1 underline-offset-2 hover:decoration-2">
            <MapPin size={12} className="shrink-0" /><span className="truncate font-mono">{mainPath}:{parseError.line + 1}</span>
          </button>
        </div>
      </div>
    )
  }
  if (!model) {
    return (
      <div className={base}>
        <Pictogram icon={Layers3} size={36} />
        <div className="text-lg font-bold">Paste or open a playbook to see its run</div>
      </div>
    )
  }

  if (!entry) {
    const plays = model.plays.filter((p) => p.kind === 'play')
    const roles = new Set()
    for (const { item } of model.index.values()) if (item.groupKind === 'role') roles.add(item.roleName)
    return (
      <div className={base}>
        <Pictogram icon={Layers3} size={36} />
        <div className="min-w-0 flex-1">
          {entryPicker ?? <div className="truncate text-lg font-bold leading-tight">{mainPath}</div>}
          <div className="truncate text-sm text-onsignal/85">
            {plays.length} play{plays.length === 1 ? '' : 's'} · {roles.size} role{roles.size === 1 ? '' : 's'}
            {brokenCount ? ` · ${brokenCount} file${brokenCount === 1 ? '' : 's'} with a YAML error` : ''}
            {missingCount ? ` · ${missingCount} missing file${missingCount === 1 ? '' : 's'}` : ''}
            {logSummary && <>{' · '}<button type="button" onClick={onOpenLog} className="underline decoration-1 underline-offset-2 hover:decoration-2">run log, {runLog.hosts.length} host{runLog.hosts.length === 1 ? '' : 's'}: {logSummary.failed ? `${logSummary.failed} failed` : 'none failed'}{logSummary.unmatched ? `, ${logSummary.unmatched} not in this YAML` : ''}</button></>}
          </div>
        </div>
        {allTasks[0] && (
          <button onClick={() => onSelect(allTasks[0].key)} className="hidden h-10 items-center gap-2 rounded-sm bg-sign pl-1 pr-3 text-sm font-bold text-signink hover:bg-sign2 sm:inline-flex">
            <span className="grid h-8 w-8 place-items-center rounded-sm bg-white text-sign"><ArrowDown size={16} /></span>
            Walk through from task 1
          </button>
        )}
        <div className="text-right leading-none">
          <div className="text-[40px] font-bold">{model.taskCount}</div>
          <div className="text-xs text-onsignal/85">{model.taskCount === 1 ? 'task' : 'tasks'}</div>
        </div>
      </div>
    )
  }

  const { item, parents } = entry
  const idx = allTasks.findIndex((t) => t.key === item.key)
  // Groups and plays step into their first task; tasks step to the neighbour in run order.
  const after = idx >= 0 ? allTasks[idx + 1] : allTasks.find((t) => t.key.startsWith(`${item.key}.`)) ?? null
  const before = idx > 0 ? allTasks[idx - 1] : null
  const Icon = item.kind === 'group' ? GROUP_ICONS[item.groupKind] : item.kind === 'handler' ? GROUP_ICONS.handler : item.kind === 'missing' ? GROUP_ICONS.missing : item.kind === 'play' ? Layers3 : moduleIcon(item.module)
  const trail = parents.filter((p) => p.kind === 'play' || p.kind === 'group' || p.kind === 'section')
  // In a big run, stepping one task at a time is slow: offer a jump past the
  // current role (or block/include), or to the next play.
  const groupsUp = [...parents, item].filter((p) => p.kind === 'group' && p.lastTask).reverse()
  const skipGroup = groupsUp.find((g) => g.groupKind === 'role') ?? groupsUp[0]
  const indexOf = (key) => allTasks.findIndex((t) => t.key === key)
  const play = parents.find((p) => p.kind === 'play') ?? (item.kind === 'play' ? item : null)
  const nextPlay = play ? model.plays[model.plays.indexOf(play) + 1] : null
  const skip = skipGroup && skipGroup.count > 1
    ? { label: `Jump past ${skipGroup.label.replace(/^role /, '')}`, target: allTasks[indexOf(skipGroup.lastTask) + 1] ?? null }
    : nextPlay?.firstTask ? { label: 'Next play', target: allTasks[indexOf(nextPlay.firstTask)] } : null

  return (
    <div className={`${base} flex-wrap sm:flex-nowrap`} key={item.key}>
      <span className="hidden sm:block"><Pictogram icon={Icon} size={36} /></span>
      <div className="band-step min-w-0 flex-1">
        <div className="truncate text-lg font-bold leading-tight" title={item.label}>{item.label}</div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-onsignal/85">
          <span className="truncate">
            {trail.map((p, i) => (
              <React.Fragment key={p.key}>
                {i > 0 && ' › '}
                {p.kind === 'section' ? p.label : <button type="button" onClick={() => onSelect(p.key)} className="hover:underline">{p.label}</button>}
              </React.Fragment>
            ))}
          </span>
          {item.sourceFile && (
            <button onClick={() => onJump(item.sourceFile, item.line)} className="-my-1 inline-flex min-w-0 max-w-full items-center gap-1 py-1 font-mono text-[13px] underline decoration-1 underline-offset-2 hover:decoration-2">
              <MapPin size={12} className="shrink-0" /><PathLine path={item.sourceFile} line={item.line} />
            </button>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {skip?.target ? (
          <button
            onClick={() => onSelect(skip.target.key)}
            title={`Jump to ${skip.target.label}`}
            className={`hidden h-11 w-[190px] items-center gap-1.5 rounded-sm border-2 border-white/70 px-3 text-sm font-bold hover:bg-white/15 ${narrow ? '' : 'lg:inline-flex'}`}
          >
            <ChevronsDown size={16} className="shrink-0" /><span className="truncate">{skip.label}</span>
          </button>
        ) : !narrow && <span className="hidden w-[190px] lg:block" aria-hidden="true" />}
        <button
          onClick={() => before && onSelect(before.key)}
          disabled={!before}
          aria-label="Previous task"
          title={before ? `Previous: ${before.label}` : undefined}
          className="grid h-11 w-11 place-items-center rounded-sm border-2 border-white/70 hover:bg-white/15 disabled:opacity-30"
        >
          <ChevronLeft size={20} />
        </button>
        <button
          onClick={() => after && onSelect(after.key)}
          disabled={!after}
          title={after ? `Next: ${after.label}` : 'This is the last task'}
          aria-label={after ? `Next task: ${after.label}` : 'End of run'}
          className={`inline-flex h-11 w-11 items-center justify-center gap-2.5 rounded-sm bg-sign text-left text-signink hover:bg-sign2 disabled:opacity-40 ${narrow ? '' : 'sm:w-[240px] sm:justify-start sm:pl-1.5 sm:pr-3'}`}
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm bg-white text-sign"><ChevronRight size={20} /></span>
          <span className={`hidden min-w-0 flex-1 leading-tight ${narrow ? '' : 'sm:block'}`}>
            <span className="block text-sm font-bold">{after ? 'Next task' : 'End of run'}</span>
            {after && <span className="block truncate text-xs text-signink2">{after.label}{after.skipped ? ' (skipped)' : ''}</span>}
          </span>
        </button>
      </div>
      {item.n ? (
        <div className="hidden min-w-[96px] text-right leading-none tabular-nums md:block">
          <div className="text-[40px] font-bold">{item.n}</div>
          <div className="text-xs text-onsignal/85">of {model.taskCount}</div>
        </div>
      ) : <div className="hidden min-w-[96px] md:block" aria-hidden="true" />}
    </div>
  )
}

function SnippetView({ text, facts, onExample, onOpenFacts }) {
  const task = useMemo(() => {
    try {
      const doc = loadYaml(text)
      const t = Array.isArray(doc) ? doc[0] : doc
      return t && typeof t === 'object' ? t : null
    } catch { return null }
  }, [text])
  if (task) return <QuickCard task={task} facts={facts} onOpenFacts={onOpenFacts} />
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="max-w-sm">
        <p className="text-lg font-bold">{text?.trim() ? 'This doesn’t look like an Ansible task.' : 'Paste one task in the editor.'}</p>
        <p className="mt-2 text-sm text-ink2">Anything with a module, such as <code>- name: … apt: …</code>. You get a plain-English explanation and every <code>{'{{ }}'}</code> rendered.</p>
        <button onClick={onExample} className="mt-4 inline-flex h-9 items-center rounded-sm border-2 border-ink px-3 text-sm font-bold hover:bg-panel2">Show an example</button>
      </div>
    </div>
  )
}

function PaneLoading() {
  return <div className="flex h-full w-full items-center justify-center gap-2 text-sm text-ink3"><Loader2 size={14} className="animate-spin" /> Loading…</div>
}

function EmptyFlow() {
  return (
    <div className="flex h-full items-center justify-center p-8 text-center">
      <div>
        <p className="text-lg font-bold">No plays yet</p>
        <p className="mt-1 text-sm text-ink2">A playbook is a list of plays, each with <code>hosts:</code> and <code>tasks:</code>.</p>
      </div>
    </div>
  )
}

