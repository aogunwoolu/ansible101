/* eslint-disable react/prop-types */
import React, {
  useState, useCallback, useEffect, useMemo, useRef, Suspense, lazy,
} from 'react'
import yaml from 'js-yaml'
import {
  Share2, AlertCircle, RotateCcw, BookOpen, Layers, Zap, FileCode, FlaskConical,
  Variable, Filter, HelpCircle, Info, GitBranch, Network, MoreVertical, Loader2, ClipboardPaste,
} from 'lucide-react'

import { parsePlaybook } from './lib/parseYamlToFlow'
import { persistState, buildShareUrl, loadFromUrl, loadFallbackFromIndexedDb } from './lib/shareUrl'
import { toMermaidFlow, toPlantUmlFlow } from './lib/exportFlowText'
import { SAMPLE_YAML, SAMPLE_SNIPPET } from './lib/sampleYaml'
import { SAMPLE_JINJA2 } from './lib/sampleJinja2'
import { SAMPLE_INVENTORY, SAMPLE_HOSTVARS } from './lib/sampleInventory'
import { DEFAULT_FACTS } from './lib/defaultFacts'
import { detectContentType } from './lib/detectContentType'
import { useFileDrop, readDataTransferFiles } from './lib/useFileDrop'
import { isProject, buildProjectModel, parseYamlSafe } from './lib/projectModel'
import { parseInventoryText, buildInventoryJson, syntheticInventory } from './lib/parseInventory'
import { isValidRelativePath, pathCollides } from './lib/filePaths'
import { startTour } from './lib/tour'

import HumanSidebar from './components/HumanSidebar'
import MockContextPanel from './components/MockContextPanel'
import PlayVarsPanel from './components/PlayVarsPanel'
import FileExplorer from './components/FileExplorer'
import QuickCard from './components/QuickCard'
import PipelineView from './components/PipelineView'
import ResolveView from './components/ResolveView'
import ResizeHandle from './components/ResizeHandle'
import Select from './components/Select'
import ImportControls from './components/ImportControls'

const YamlEditor = lazy(() => import('./components/YamlEditor'))
const FlowCanvas = lazy(() => import('./components/FlowCanvas'))
const InventoryLab = lazy(() => import('./components/InventoryLab'))
const AboutPage = lazy(() => import('./components/AboutPage'))

const MODE_PATHS = { landing: '/', playbook: '/playbook', snippet: '/snippet', jinja2: '/jinja', limits: '/limits', about: '/about' }

const MODES = {
  playbook: { label: 'Playbook', Icon: Layers, color: 'text-cyan-300' },
  snippet: { label: 'One task', Icon: FileCode, color: 'text-blue-300' },
  jinja2: { label: 'Jinja2', Icon: Zap, color: 'text-violet-300' },
  limits: { label: '--limit', Icon: Filter, color: 'text-emerald-300' },
}

const LS = {
  paneWidths: 'ansible101:paneWidths',
  viewMode: 'ansible101:viewMode',
  ignoredMissing: 'ansible101:ignoredMissing',
  resolverHost: 'ansible101:resolverHost',
  inventory: 'ansible101:inventory',
  hostvars: 'ansible101:hostvars',
}

const EDITOR_WIDTH = { def: 35, min: 22, max: 55 }
const SIDEBAR_WIDTH = { def: 28, min: 16, max: 42 }
const LIMITS_INVENTORY_PATH = 'inventory/limits-lab.json'
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

function readLS(key, fallback) {
  try { return JSON.parse(globalThis.localStorage.getItem(key)) ?? fallback } catch { return fallback }
}
function writeLS(key, value) {
  try { globalThis.localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage blocked */ }
}

function getModeFromPath(pathname) {
  const hit = Object.entries(MODE_PATHS).find(([, p]) => p === pathname)
  if (pathname === '/legal') return 'about'
  return hit ? hit[0] : 'landing'
}

function contentModeOf(state) {
  if (!state?.yaml) return 'playbook'
  const detected = detectContentType(state.yaml)
  return detected === 'unknown' ? 'playbook' : detected
}

/** Which text buffer a restored state belongs in. Local saves are always the playbook. */
function bufferFor(state, mode) {
  if (!state?.fromHash) return 'playbook'
  return mode === 'landing' || !['playbook', 'snippet', 'jinja2'].includes(mode) ? contentModeOf(state) : mode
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
  return files
    .filter((f) => f && typeof f.name === 'string')
    .map((f, i) => ({ id: f.id || `url-file-${i}-${f.name}`, name: f.name, content: typeof f.content === 'string' ? f.content : '' }))
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`
}

function useDebounce(value, delay) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return debounced
}

function editorLanguageFor(filename) {
  const ext = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase()
  const map = {
    yml: 'yaml', yaml: 'yaml', sh: 'shell', bash: 'shell', zsh: 'shell', py: 'python',
    js: 'javascript', mjs: 'javascript', ts: 'typescript', json: 'json',
    j2: 'handlebars', jinja2: 'handlebars', jinja: 'handlebars', md: 'markdown',
    toml: 'ini', ini: 'ini', cfg: 'ini', conf: 'ini', rb: 'ruby', go: 'go',
  }
  return map[ext] ?? (filename.includes('.') ? 'plaintext' : 'ini')
}

function hasLimitsContent(s) {
  if (!s) return false
  const hasHosts = Object.values(s.inventory ?? {}).some((h) => Array.isArray(h) && h.length > 0)
  return hasHosts || Object.keys(s.hostvars ?? {}).length > 0 || Boolean((s.limit ?? '').trim())
}

/** 1-based line of a task or play name in some YAML text, or -1. */
function findNameLine(text, name) {
  if (!text || !name) return -1
  const lines = text.split('\n')
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`^\\s*-?\\s*name:\\s*["']?${esc}["']?\\s*$`)
  let idx = lines.findIndex((l) => re.test(l))
  if (idx === -1) idx = lines.findIndex((l) => l.includes(name))
  return idx === -1 ? -1 : idx + 1
}

function newTaskFile(path) {
  return `# ${path}\n- name: Example task\n  ansible.builtin.debug:\n    msg: "Replace this with your tasks"\n`
}

export default function App() {
  const urlState = useMemo(() => loadFromUrl(), [])
  const initialMode = useMemo(() => modeFromLocation(urlState), [urlState])
  const [mode, setMode] = useState(initialMode)
  const [isMobile, setIsMobile] = useState(() => globalThis.innerWidth < 768)
  // When nothing was restored synchronously, a big session may still be in
  // IndexedDB. Wait for that check instead of flashing the sample first.
  const [checkingSession, setCheckingSession] = useState(() => !urlState)

  // An empty restored playbook ("") is still a restored playbook; only fall
  // back to the samples when there's no saved state at all.
  const [texts, setTexts] = useState(() => {
    const t = { playbook: SAMPLE_YAML, snippet: SAMPLE_SNIPPET, jinja2: SAMPLE_JINJA2 }
    if (urlState) t[bufferFor(urlState, initialMode)] = urlState.yaml ?? ''
    return t
  })
  const [facts, setFacts] = useState(() => urlState?.facts ?? DEFAULT_FACTS)
  const [extraFiles, setExtraFiles] = useState(() => normaliseExtraFiles(urlState?.extraFiles))
  const [extraFolders, setExtraFolders] = useState([])
  const [ignoredMissingRefs, setIgnoredMissingRefs] = useState(() => readLS(LS.ignoredMissing, []))
  const [activeFileId, setActiveFileId] = useState('main')
  const [mainPath, setMainPath] = useState(() => urlState?.mainPath ?? 'playbook.yml')
  const [selectedNode, setSelectedNode] = useState(null)
  const [highlight, setHighlight] = useState(null)
  const [shareStatus, setShareStatus] = useState(null)
  const [showMockPanel, setShowMockPanel] = useState(false)
  const [showVarsPanel, setShowVarsPanel] = useState(true)
  const [userVars, setUserVars] = useState({})
  const [limitsShareState, setLimitsShareState] = useState(() => urlState?.limits ?? null)
  const [viewMode, setViewMode] = useState(() => readLS(LS.viewMode, {}).viewMode ?? 'flow')
  const userPickedView = useRef(readLS(LS.viewMode, {}).picked ?? false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const menuRef = useRef(null)
  const [editorWidthPct, setEditorWidthPct] = useState(() => readLS(LS.paneWidths, {}).editor ?? EDITOR_WIDTH.def)
  const [sidebarWidthPct, setSidebarWidthPct] = useState(() => readLS(LS.paneWidths, {}).sidebar ?? SIDEBAR_WIDTH.def)
  const bodyRowRef = useRef(null)
  const flowRowRef = useRef(null)

  const yamlText = texts[mode] ?? ''

  useEffect(() => writeLS(LS.viewMode, { viewMode, picked: userPickedView.current }), [viewMode])
  useEffect(() => writeLS(LS.paneWidths, { editor: editorWidthPct, sidebar: sidebarWidthPct }), [editorWidthPct, sidebarWidthPct])
  useEffect(() => writeLS(LS.ignoredMissing, ignoredMissingRefs), [ignoredMissingRefs])

  useEffect(() => {
    const onResize = () => setIsMobile(globalThis.innerWidth < 768)
    globalThis.addEventListener('resize', onResize)
    return () => globalThis.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (!menuOpen) return undefined
    const onDown = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menuOpen])

  useEffect(() => {
    if (!confirmReset) return undefined
    const t = setTimeout(() => setConfirmReset(false), 4000)
    return () => clearTimeout(t)
  }, [confirmReset])

  const applyRestoredState = useCallback((state) => {
    const nextMode = modeFromLocation(state)
    setMode(nextMode)
    const contentMode = bufferFor(state, nextMode)
    setTexts((prev) => ({ ...prev, [contentMode]: state.yaml ?? '' }))
    if (state.facts) setFacts(state.facts)
    setExtraFiles(normaliseExtraFiles(state.extraFiles))
    setMainPath(state.mainPath ?? 'playbook.yml')
    setActiveFileId('main')
    return contentMode
  }, [])

  useEffect(() => {
    if (!urlState) return
    const contentMode = applyRestoredState(urlState)
    setLimitsShareState(urlState.limits ?? null)
    // Playbook sessions are mirrored to localStorage, so a shared link's hash
    // can go once loaded. Other modes rely on the hash to survive a refresh.
    if (urlState.fromHash && contentMode === 'playbook') {
      globalThis.history.replaceState(null, '', globalThis.location.pathname)
    }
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
  const debouncedFacts = useDebounce(facts, 300)
  const debouncedExtraFiles = useDebounce(extraFiles, 300)
  const factsForSave = useMemo(
    () => (stableStringify(debouncedFacts) === stableStringify(DEFAULT_FACTS) ? null : debouncedFacts),
    [debouncedFacts],
  )

  const { fileRegistry, fileErrors } = useMemo(() => {
    const registry = {}
    const errors = {}
    for (const f of debouncedExtraFiles) {
      if (!/\.ya?ml$/i.test(f.name)) continue
      try {
        const parsed = yaml.load(f.content)
        if (parsed) registry[f.name] = Array.isArray(parsed) ? parsed : [parsed]
      } catch (e) {
        errors[f.id] = { message: e.reason || e.message, line: e.mark?.line ?? 0, column: e.mark?.column ?? 0 }
      }
    }
    return { fileRegistry: registry, fileErrors: errors }
  }, [debouncedExtraFiles])

  const projectDetected = useMemo(() => isProject(debouncedExtraFiles), [debouncedExtraFiles])

  // A newly detected project opens on the Variables tab unless the user chose a tab.
  useEffect(() => {
    if (projectDetected && !userPickedView.current) setViewMode('resolve')
    if (!projectDetected) { setViewMode('flow'); userPickedView.current = false }
  }, [projectDetected])

  useEffect(() => {
    if (mode === 'landing' && globalThis.location.pathname !== '/' && !globalThis.location.hash) setBrowserPath('landing')
    else if (mode !== 'landing') setBrowserPath(mode)
  }, [mode])

  useEffect(() => {
    if (mode !== 'playbook') return
    persistState(debouncedPlaybook, factsForSave, debouncedExtraFiles, { mainPath })
  }, [mode, debouncedPlaybook, factsForSave, debouncedExtraFiles, mainPath])

  const goTo = useCallback((next, method = 'pushState') => {
    setBrowserPath(next, method)
    setMode(next)
    setSelectedNode(null)
    setHighlight(null)
    setMenuOpen(false)
  }, [])

  useEffect(() => {
    const onPopState = () => {
      const next = loadFromUrl()
      const nextMode = modeFromLocation(next)
      setMode(nextMode)
      const applies = Boolean(next && (next.fromHash || nextMode === 'playbook'))
      if (applies) {
        setTexts((prev) => ({ ...prev, [bufferFor(next, nextMode)]: next.yaml ?? '' }))
        if (next.facts) setFacts(next.facts)
        setExtraFiles(normaliseExtraFiles(next.extraFiles))
        setMainPath(next.mainPath ?? 'playbook.yml')
      }
      setLimitsShareState(next?.limits ?? null)
      setActiveFileId('main')
      setSelectedNode(null)
      setHighlight(null)
    }
    globalThis.addEventListener('popstate', onPopState)
    return () => globalThis.removeEventListener('popstate', onPopState)
  }, [])

  const selectView = useCallback((v) => { userPickedView.current = true; setViewMode(v) }, [])

  // ── playbook parsing ──────────────────────────────────────────────────
  const parsed = useMemo(() => {
    if (mode !== 'playbook') return { plays: [], error: null }
    try {
      const doc = yaml.load(debouncedPlaybook)
      return { plays: doc ? (Array.isArray(doc) ? doc : [doc]) : [], error: null }
    } catch (e) {
      return { plays: [], error: { message: e.reason || e.message, line: e.mark?.line ?? 0, column: e.mark?.column ?? 0 } }
    }
  }, [mode, debouncedPlaybook])
  const { plays } = parsed
  const parseError = parsed.error

  // `when:` sees play vars too, then anything typed into Test values.
  const flowFacts = useMemo(() => {
    const playVars = {}
    for (const p of plays) if (p?.vars && typeof p.vars === 'object' && !Array.isArray(p.vars)) Object.assign(playVars, p.vars)
    return { ...debouncedFacts, ...playVars, ...userVars }
  }, [plays, debouncedFacts, userVars])

  const { nodes, edges } = useMemo(
    () => (plays.length ? parsePlaybook(plays, flowFacts, fileRegistry, mainPath) : { nodes: [], edges: [] }),
    [plays, flowFacts, fileRegistry, mainPath],
  )

  const snippetTask = useMemo(() => {
    if (mode !== 'snippet') return null
    try {
      const doc = yaml.load(debouncedSnippet)
      const task = Array.isArray(doc) ? doc[0] : doc
      return task && typeof task === 'object' ? task : null
    } catch { return null }
  }, [mode, debouncedSnippet])

  const jinjaFacts = useMemo(() => ({ ...debouncedFacts, ...userVars }), [debouncedFacts, userVars])

  // ── selecting a node jumps to its line, opening the right file ───────
  const selectNode = useCallback((node) => {
    setSelectedNode(node)
    if (!node) { setHighlight(null); return }
    const name = node.data?.task?.name ?? (node.type === 'playNode' ? node.data?.play?.name : null)
    const source = node.data?.sourceFile
    let fileId = 'main'
    let content = texts.playbook
    if (source && source !== mainPath) {
      const f = extraFiles.find((x) => x.name === source)
      if (f) { fileId = f.id; content = f.content }
    }
    const line = findNameLine(content, name)
    if (line === -1) return
    setActiveFileId(fileId)
    setHighlight({ fileId, line })
  }, [texts.playbook, mainPath, extraFiles])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.closest?.('.monaco-editor')) return
      setSelectedNode(null)
      setHighlight(null)
    }
    globalThis.addEventListener('keydown', onKey)
    return () => globalThis.removeEventListener('keydown', onKey)
  }, [])

  // ── loading content ───────────────────────────────────────────────────
  const openText = useCallback((text) => {
    if (!text?.trim()) return
    const detected = detectContentType(text)
    const target = detected === 'unknown' ? 'snippet' : detected
    setTexts((prev) => ({ ...prev, [target]: text }))
    goTo(target)
  }, [goTo])

  const openInventory = useCallback((inv) => {
    const limits = { inventory: inv.groups, hostvars: inv.hostvars ?? {}, limit: '' }
    setLimitsShareState(limits)
    writeLS(LS.inventory, inv.groups)
    writeLS(LS.hostvars, inv.hostvars ?? {})
    goTo('limits')
  }, [goTo])

  /**
   * Route opened or dropped files: a project or several files go to the
   * playbook view, one inventory file to the --limit tester, anything else
   * to whichever mode matches its content.
   */
  const openFiles = useCallback((files) => {
    if (!Array.isArray(files) || files.length === 0) return
    const project = isProject(files)

    if (!project && files.length === 1) {
      const { content } = files[0]
      if (detectContentType(content) === 'unknown') {
        const inv = parseInventoryText(content)
        if (inv.groups && Object.values(inv.groups).some((h) => h.length > 0)) { openInventory(inv); return }
      }
      openText(content)
      return
    }

    const pm = buildProjectModel(files.map((f, i) => ({ id: String(i), name: f.name, content: f.content })))
    const primary = pm.playbookCandidates[0]?.path
    setTexts((prev) => ({ ...prev, playbook: primary ? pm.files[primary] : '' }))
    setExtraFiles((primary ? files.filter((f) => f.name !== primary) : files)
      .map((f, i) => ({ id: `drop-${Date.now()}-${i}`, name: f.name, content: f.content })))
    setMainPath(primary ?? 'playbook.yml')
    setActiveFileId('main')
    userPickedView.current = false
    setViewMode(project ? 'resolve' : 'flow')
    goTo('playbook')
  }, [goTo, openText, openInventory])

  useEffect(() => {
    const onPaste = (e) => {
      if (mode === 'limits' || e.defaultPrevented) return
      const t = e.target
      const tag = t?.tagName?.toLowerCase()
      const editable = tag === 'textarea' || tag === 'input' || t?.isContentEditable || t?.closest?.('.monaco-editor')
      if (editable && mode !== 'landing') return
      const text = e.clipboardData?.getData('text/plain')
      if (text) { e.preventDefault(); openText(text) }
    }
    globalThis.addEventListener('paste', onPaste)
    return () => globalThis.removeEventListener('paste', onPaste)
  }, [mode, openText])

  // ── share / export / reset ────────────────────────────────────────────
  const canShare = mode === 'limits' ? hasLimitsContent(limitsShareState) : Boolean(yamlText.trim()) || (mode === 'playbook' && extraFiles.length > 0)

  const handleShare = useCallback(() => {
    let result
    if (mode === 'limits') {
      if (!hasLimitsContent(limitsShareState)) return
      result = buildShareUrl('', null, [], { mode: 'limits', limits: limitsShareState })
    } else {
      const shareFacts = stableStringify(facts) === stableStringify(DEFAULT_FACTS) ? null : facts
      result = buildShareUrl(yamlText, shareFacts, mode === 'playbook' ? extraFiles : [], mode === 'playbook' ? { mainPath } : {})
    }
    if (result.tooLong) {
      setShareStatus('tooLarge')
      setTimeout(() => setShareStatus(null), 4000)
      return
    }
    const done = () => { setShareStatus('copied'); setTimeout(() => setShareStatus(null), 2500) }
    if (globalThis.navigator.clipboard?.writeText) globalThis.navigator.clipboard.writeText(result.url).then(done, () => globalThis.prompt?.('Copy this link:', result.url))
    else globalThis.prompt?.('Copy this link:', result.url)
  }, [mode, yamlText, facts, extraFiles, limitsShareState, mainPath])

  const download = useCallback((filename, content) => {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: filename })
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }, [])

  const handleReset = useCallback(() => {
    if (!confirmReset) { setConfirmReset(true); return }
    setConfirmReset(false)
    setTexts({ playbook: SAMPLE_YAML, snippet: SAMPLE_SNIPPET, jinja2: SAMPLE_JINJA2 })
    setFacts(DEFAULT_FACTS)
    setExtraFiles([])
    setExtraFolders([])
    setUserVars({})
    setMainPath('playbook.yml')
    setActiveFileId('main')
    goTo('playbook')
  }, [confirmReset, goTo])

  const loadSample = useCallback((which) => {
    if (which === 'limits') {
      writeLS(LS.inventory, SAMPLE_INVENTORY)
      writeLS(LS.hostvars, SAMPLE_HOSTVARS)
      setLimitsShareState({ inventory: SAMPLE_INVENTORY, hostvars: SAMPLE_HOSTVARS, limit: '' })
      goTo('limits')
      return
    }
    const sample = { playbook: SAMPLE_YAML, snippet: SAMPLE_SNIPPET, jinja2: SAMPLE_JINJA2 }[which]
    setTexts((prev) => ({ ...prev, [which]: sample }))
    if (which === 'playbook') { setExtraFiles([]); setMainPath('playbook.yml'); setActiveFileId('main') }
    goTo(which)
  }, [goTo])

  const tourHooks = useMemo(() => ({ switchToResolve: () => selectView('resolve') }), [selectView])
  const runTour = useCallback((forMode) => { setMenuOpen(false); startTour(forMode, tourHooks) }, [tourHooks])

  // ── file tree actions ─────────────────────────────────────────────────
  const uniquePath = useCallback((base) => {
    const taken = new Set([mainPath, ...extraFiles.map((f) => f.name)])
    if (!taken.has(base)) return base
    const dot = base.lastIndexOf('.')
    for (let i = 2; ; i += 1) {
      const candidate = dot > base.lastIndexOf('/') ? `${base.slice(0, dot)}-${i}${base.slice(dot)}` : `${base}-${i}`
      if (!taken.has(candidate)) return candidate
    }
  }, [mainPath, extraFiles])

  const addFile = useCallback((pathOrFolder = '', exact = false) => {
    const name = exact ? pathOrFolder : uniquePath(pathOrFolder ? `${pathOrFolder}/tasks.yml` : 'tasks/main.yml')
    if (extraFiles.some((f) => f.name === name)) {
      setActiveFileId(extraFiles.find((f) => f.name === name).id)
      return
    }
    const id = `file-${Date.now()}`
    setExtraFiles((prev) => [...prev, { id, name, content: newTaskFile(name) }])
    setActiveFileId(id)
  }, [extraFiles, uniquePath])

  const addNamedFile = useCallback((path) => addFile(path, true), [addFile])

  const removeFile = useCallback((id) => {
    setExtraFiles((prev) => prev.filter((f) => f.id !== id))
    setActiveFileId((prev) => (prev === id ? 'main' : prev))
  }, [])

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
    const removed = new Set(extraFiles.filter((f) => under(f.name)).map((f) => f.id))
    setExtraFiles((prev) => prev.filter((f) => !removed.has(f.id)))
    setExtraFolders((prev) => prev.filter((p) => !under(p)))
    setActiveFileId((prev) => (removed.has(prev) ? 'main' : prev))
  }, [extraFiles])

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
    if (isProject(dropped)) { openFiles(dropped); return }
    const added = dropped.map(({ name, content }) => ({ id: `file-${Date.now()}-${Math.random().toString(36).slice(2)}`, name, content }))
    setExtraFiles((prev) => {
      const byName = new Map(prev.map((f) => [f.name, f]))
      for (const f of added) byName.set(f.name, f)
      return [...byName.values()]
    })
    if (added.length) setActiveFileId(added[added.length - 1].id)
  }, [openFiles])

  const syncInventoryToPlaybook = useCallback(({ inventory, hostvars } = {}) => {
    const content = buildInventoryJson(inventory ?? {}, hostvars ?? {})
    setExtraFiles((prev) => [...prev.filter((f) => f.name !== LIMITS_INVENTORY_PATH), { id: 'limits-inventory', name: LIMITS_INVENTORY_PATH, content }])
    userPickedView.current = true
    setViewMode('resolve')
    goTo('playbook')
  }, [goTo])

  // ── project model + resolver state shared by both tabs ────────────────
  const projectModel = useMemo(
    () => buildProjectModel([{ id: '__main__', name: mainPath, content: texts.playbook }, ...extraFiles]),
    [mainPath, texts.playbook, extraFiles],
  )
  const playbookCandidates = projectModel.playbookCandidates
  const activePlaybook = useMemo(() => playbookCandidates.find((p) => p.path === mainPath) ?? null, [playbookCandidates, mainPath])

  const savedResolver = useMemo(() => readLS(LS.resolverHost, {}), [])
  const [invPath, setInvPath] = useState(savedResolver.invPath ?? '')
  const [host, setHost] = useState(savedResolver.host ?? '')
  const [picked, setPicked] = useState(savedResolver.picked ?? [])
  const [pairs, setPairs] = useState(savedResolver.pairs ?? [])
  const [mocks, setMocks] = useState(savedResolver.mocks ?? {})
  useEffect(() => writeLS(LS.resolverHost, { invPath, host, picked, pairs, mocks }), [invPath, host, picked, pairs, mocks])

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
  useEffect(() => {
    setInvPath((p) => (invCandidates.some((c) => c.path === p) ? p : (invCandidates[0]?.path ?? '')))
  }, [invCandidates])

  const inventoryData = useMemo(() => {
    const content = invPath ? projectModel.files[invPath] : ''
    if (content) {
      const r = parseInventoryText(content)
      if (r.groups) return r
    }
    return syntheticInventory(activePlaybook?.plays)
  }, [invPath, projectModel, activePlaybook])

  const hosts = useMemo(() => [...new Set(Object.values(inventoryData.groups).flat())].sort(), [inventoryData])
  useEffect(() => { setHost((h) => (hosts.includes(h) ? h : (hosts[0] ?? ''))) }, [hosts])

  // Make another playbook the main one, swapping its content with the current main.
  const switchPlaybook = useCallback((target) => {
    if (!target || target === mainPath) return
    const file = extraFiles.find((f) => f.name === target)
    if (!file) return
    setExtraFiles((prev) => [...prev.filter((f) => f.id !== file.id), { id: `swap-${Date.now()}`, name: mainPath, content: texts.playbook }])
    setTexts((prev) => ({ ...prev, playbook: file.content }))
    setMainPath(target)
    setActiveFileId((prev) => (prev === file.id ? 'main' : prev))
    setSelectedNode(null)
  }, [extraFiles, texts.playbook, mainPath])

  const { isDragging, isProcessing, error: dropError, dropProps } = useFileDrop(dropIntoProject)

  // ── editor ────────────────────────────────────────────────────────────
  const activeExtra = activeFileId === 'main' ? null : extraFiles.find((f) => f.id === activeFileId)
  useEffect(() => { if (activeFileId !== 'main' && !activeExtra) setActiveFileId('main') }, [activeFileId, activeExtra])

  const editorLanguage = mode === 'jinja2' ? 'handlebars' : mode !== 'playbook' || !activeExtra ? 'yaml' : editorLanguageFor(activeExtra.name)
  const editorValue = mode !== 'playbook' ? yamlText : activeExtra ? activeExtra.content : texts.playbook
  const editorError = mode !== 'playbook' ? null : activeExtra ? (/\.ya?ml$/i.test(activeExtra.name) ? fileErrors[activeExtra.id] ?? null : null) : parseError

  const handleEditorChange = useCallback((v) => {
    if (mode !== 'playbook' || activeFileId === 'main') setTexts((prev) => ({ ...prev, [mode]: v ?? '' }))
    else setExtraFiles((prev) => prev.map((f) => (f.id === activeFileId ? { ...f, content: v ?? '' } : f)))
  }, [mode, activeFileId])

  if (checkingSession) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-950 text-slate-400 text-sm gap-2">
        <Loader2 size={16} className="animate-spin" /> Restoring your last session…
      </div>
    )
  }

  if (mode === 'landing') {
    return <LandingScreen onText={openText} onFiles={openFiles} onSample={loadSample} onTour={() => { loadSample('playbook'); setTimeout(() => runTour('playbook'), 300) }} onAbout={() => goTo('about')} />
  }

  if (mode === 'about') {
    return <Suspense fallback={null}><AboutPage onNavigateHome={() => goTo('landing')} /></Suspense>
  }

  const shareLabel = shareStatus === 'copied' ? 'Link copied' : shareStatus === 'tooLarge' ? 'Too big for a link' : 'Share'
  const menuBtn = 'flex items-center gap-2 px-2.5 py-2 min-h-[40px] lg:min-h-0 lg:py-1.5 rounded border text-xs whitespace-nowrap'

  return (
    <div className="flex min-h-screen md:h-screen flex-col bg-slate-950 text-white overflow-x-hidden md:overflow-hidden">
      <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-slate-800 bg-slate-950 px-3 py-2 z-10 md:px-4">
        <button onClick={() => goTo('landing')} className="flex items-center gap-2 justify-self-start text-cyan-400 hover:text-cyan-300" title="Home">
          <BookOpen size={16} />
          <span className="hidden sm:inline font-semibold text-sm text-white">Ansible<span className="text-cyan-400">101</span></span>
        </button>

        <nav aria-label="Mode" className="flex items-center gap-0.5 rounded-lg border border-slate-800 p-0.5 justify-self-center">
          {Object.entries(MODES).map(([key, m]) => (
            <button
              key={key}
              onClick={() => goTo(key)}
              title={m.label}
              aria-current={mode === key ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-2.5 py-1 min-h-[38px] md:min-h-0 rounded text-xs whitespace-nowrap ${mode === key ? `${m.color} bg-slate-800` : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'}`}
            >
              <m.Icon size={13} />
              <span className="hidden md:inline">{m.label}</span>
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 justify-self-end">
          {parseError && mode === 'playbook' && (
            <span className="hidden xl:flex items-center gap-1.5 rounded bg-red-950 border border-red-800 px-2 py-1 max-w-[240px] text-red-200 text-[11px]" title={parseError.message}>
              <AlertCircle size={12} className="shrink-0" />
              <span className="truncate">YAML error on line {parseError.line + 1}</span>
            </span>
          )}

          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="More actions"
              aria-expanded={menuOpen}
              className={`lg:hidden flex items-center justify-center min-h-[40px] min-w-[40px] rounded border ${menuOpen ? 'border-slate-500 text-white bg-slate-800' : 'border-slate-700 text-slate-400 hover:text-white'}`}
            >
              <MoreVertical size={16} />
            </button>
            <div
              className={`${menuOpen ? 'flex' : 'hidden'} lg:flex flex-col lg:flex-row items-stretch lg:items-center gap-1 lg:gap-1.5
                absolute right-0 top-full mt-1 lg:static lg:mt-0 z-50 min-w-[200px] lg:min-w-0 rounded-lg lg:rounded-none
                border lg:border-0 border-slate-700 bg-slate-900 lg:bg-transparent p-1 lg:p-0 shadow-xl lg:shadow-none`}
            >
              {mode === 'playbook' && viewMode === 'flow' && (
                <button
                  data-tour="btn-vars"
                  onClick={() => { setShowVarsPanel((v) => !v); setMenuOpen(false) }}
                  aria-pressed={showVarsPanel}
                  title="Give the playbook's variables test values"
                  className={`${menuBtn} ${showVarsPanel ? 'border-violet-600 text-violet-200 bg-violet-950' : 'border-slate-700 text-slate-400 hover:text-violet-300'}`}
                >
                  <Variable size={13} /> Test values
                </button>
              )}
              {mode !== 'limits' && !(mode === 'playbook' && viewMode === 'resolve') && (
                <button
                  data-tour="btn-facts"
                  onClick={() => { setShowMockPanel((v) => !v); setMenuOpen(false) }}
                  aria-pressed={showMockPanel}
                  title="Pretend to be a different host"
                  className={`${menuBtn} ${showMockPanel ? 'border-amber-600 text-amber-200 bg-amber-950' : 'border-slate-700 text-slate-400 hover:text-amber-300'}`}
                >
                  <FlaskConical size={13} /> Mock facts
                </button>
              )}
              <button onClick={() => runTour(mode)} className={`${menuBtn} border-slate-700 text-slate-400 hover:text-white`}>
                <HelpCircle size={13} /> Tour
              </button>
              <button
                onClick={handleReset}
                title="Clear everything and load the examples"
                className={`${menuBtn} ${confirmReset ? 'border-red-600 text-red-200 bg-red-950' : 'border-slate-700 text-slate-400 hover:text-white'}`}
              >
                <RotateCcw size={13} /> {confirmReset ? 'Click again to clear' : 'Start over'}
              </button>
              <button onClick={() => goTo('about')} className={`${menuBtn} border-slate-700 text-slate-400 hover:text-white`}>
                <Info size={13} /> About
              </button>
            </div>
          </div>

          {canShare && (
            <button
              data-tour="btn-share"
              onClick={handleShare}
              title="Copy a link that contains this work. Nothing is uploaded, so anyone with the link can read it."
              className={`flex items-center gap-1.5 px-2.5 py-2 min-h-[40px] md:min-h-0 md:py-1.5 rounded border text-xs
                ${shareStatus === 'copied' ? 'border-green-600 text-green-300 bg-green-950'
                  : shareStatus === 'tooLarge' ? 'border-amber-600 text-amber-200 bg-amber-950'
                    : 'border-cyan-700 text-cyan-300 hover:border-cyan-500'}`}
            >
              <Share2 size={13} />
              <span className="hidden sm:inline">{shareLabel}</span>
            </button>
          )}
        </div>
      </header>
      {shareStatus === 'tooLarge' && (
        <div role="status" className="bg-amber-950 border-b border-amber-800 px-4 py-1.5 text-xs text-amber-200">
          This project is too big to fit in a link. It&apos;s still saved in this browser.
        </div>
      )}

      <div ref={bodyRowRef} className="flex flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        {mode === 'limits' && (
          <Suspense fallback={<PaneLoading />}>
            <InventoryLab initialShareState={limitsShareState} onShareStateChange={setLimitsShareState} onSyncToPlaybook={syncInventoryToPlaybook} />
          </Suspense>
        )}

        {mode !== 'limits' && (
          <div
            data-tour="editor-pane"
            {...(mode === 'playbook' ? dropProps : {})}
            style={mode === 'playbook' && !isMobile ? { width: `${editorWidthPct}%` } : undefined}
            className={`relative shrink-0 flex flex-col border-b border-slate-800 md:border-b-0 md:border-r overflow-visible md:overflow-hidden
              ${mode === 'playbook' && isDragging ? 'bg-cyan-950/30' : ''}
              ${mode === 'jinja2' ? 'w-full md:w-[48%]' : mode === 'playbook' ? 'w-full md:min-w-[260px]' : 'w-full md:w-[40%] md:min-w-[240px]'}`}
          >
            {mode === 'playbook' && (isDragging || isProcessing || dropError) && (
              <div className={`absolute inset-x-3 top-12 z-20 rounded-md border px-4 py-3 text-xs ${dropError && !isDragging ? 'border-red-700 bg-red-950/90 text-red-200' : 'border-cyan-600 bg-cyan-950/90 text-cyan-100 pointer-events-none'}`}>
                {isDragging ? 'Drop to add these files to the project' : isProcessing ? 'Reading files…' : dropError}
              </div>
            )}
            <div className="px-4 py-2 border-b border-slate-800 text-xs text-slate-400 shrink-0">
              {mode === 'jinja2' ? 'Jinja2 expression' : mode === 'snippet' ? 'A single task' : 'Playbook'}
            </div>
            <div className="flex flex-col overflow-visible md:flex-1 md:flex-row md:overflow-hidden">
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
                    nodes={nodes}
                    fileErrors={fileErrors}
                    isMobile={isMobile}
                  />
                </div>
              )}
              <div className="flex flex-col flex-1 min-w-0 overflow-visible md:overflow-hidden">
                <div className="h-[42vh] min-h-[260px] shrink-0 overflow-hidden md:flex-1 md:h-auto md:min-h-0">
                  <Suspense fallback={<PaneLoading />}>
                    <YamlEditor
                      value={editorValue}
                      onChange={handleEditorChange}
                      highlightLine={highlight && highlight.fileId === (activeExtra ? activeExtra.id : 'main') && mode === 'playbook' ? highlight.line : null}
                      language={editorLanguage}
                      parseError={editorError}
                      path={mode === 'playbook' ? (activeExtra?.name ?? mainPath) : mode}
                    />
                  </Suspense>
                </div>
                {showVarsPanel && mode === 'playbook' && viewMode === 'flow' && (
                  <PlayVarsPanel yamlText={debouncedPlaybook} plays={plays} userVars={userVars} onUserVarsChange={setUserVars} />
                )}
                {showMockPanel && mode !== 'limits' && !(mode === 'playbook' && viewMode === 'resolve') && (
                  <MockContextPanel facts={facts} onFactsChange={setFacts} />
                )}
              </div>
            </div>
          </div>
        )}

        {mode === 'playbook' && (
          <ResizeHandle containerRef={bodyRowRef} value={editorWidthPct} min={EDITOR_WIDTH.min} max={EDITOR_WIDTH.max} onChange={setEditorWidthPct} label="Resize the editor" />
        )}

        {mode === 'playbook' && (
          <div className="flex w-full flex-col overflow-hidden md:flex-1 md:min-h-0">
            <div data-tour="view-tabs" role="tablist" className="flex shrink-0 items-center gap-0.5 border-b border-slate-800 bg-slate-950 px-2">
              {[
                { key: 'flow', label: 'Flow', Icon: GitBranch },
                { key: 'resolve', label: 'Variables', Icon: Network },
              ].map(({ key, label, Icon }) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={viewMode === key}
                  onClick={() => selectView(key)}
                  className={`relative flex items-center gap-1.5 px-3 py-2 text-xs ${viewMode === key ? 'text-white' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  <Icon size={13} />
                  {label}
                  {viewMode === key && <span className="absolute left-2 right-2 -bottom-px h-0.5 rounded-full bg-cyan-400" />}
                </button>
              ))}
              <div className="flex-1" />
              {playbookCandidates.length > 1 && (
                <Select icon={Layers} value={mainPath} onChange={switchPlaybook} options={playbookCandidates} getValue={(o) => o.path} getLabel={(o) => o.path} />
              )}
            </div>

            {viewMode === 'flow' ? (
              <div ref={flowRowRef} className="flex w-full flex-col overflow-hidden md:flex-1 md:flex-row md:min-h-0">
                <div className="flex shrink-0 flex-col w-full h-[60vh] overflow-hidden border-b border-slate-800 md:h-auto md:min-h-0 md:flex-1 md:border-b-0" data-tour="flow-pane">
                  {nodes.length > 0 ? (
                    <Suspense fallback={<PaneLoading />}>
                      <FlowCanvas
                        key={mainPath}
                        nodes={nodes}
                        edges={edges}
                        onNodeClick={selectNode}
                        onPaneClick={() => selectNode(null)}
                        onExportMermaid={() => download('playbook-flow.mmd', toMermaidFlow(nodes, edges))}
                        onExportUml={() => download('playbook-flow.puml', toPlantUmlFlow(nodes, edges))}
                      />
                    </Suspense>
                  ) : (
                    <EmptyFlow parseError={parseError} />
                  )}
                </div>
                <ResizeHandle containerRef={flowRowRef} value={sidebarWidthPct} min={SIDEBAR_WIDTH.min} max={SIDEBAR_WIDTH.max} onChange={setSidebarWidthPct} label="Resize the explanation panel" reverse />
                <div
                  className="flex shrink-0 flex-col w-full h-[50vh] overflow-hidden border-slate-800 md:h-auto md:min-h-0 md:border-l"
                  style={!isMobile ? { width: `${sidebarWidthPct}%`, minWidth: 220 } : undefined}
                  data-tour="human-sidebar"
                >
                  <HumanSidebar
                    plays={plays}
                    nodes={nodes}
                    selectedNode={selectedNode}
                    onSelectNode={selectNode}
                    onAddFile={addNamedFile}
                    projectModel={projectModel}
                    activePlaybook={activePlaybook}
                    host={host}
                    inventoryData={inventoryData}
                    invPath={invPath}
                    facts={facts}
                    extraVarsLayers={extraVarsLayers}
                    mocks={mocks}
                  />
                </div>
              </div>
            ) : (
              <div className="flex w-full flex-col overflow-hidden h-[80vh] md:h-auto md:flex-1 md:min-h-0">
                <ResolveView
                  mainPlaybook={debouncedPlaybook}
                  mainPath={mainPath}
                  extraFiles={extraFiles}
                  facts={facts}
                  onFactsChange={setFacts}
                  onUseInFlow={(ctx) => { setUserVars(ctx || {}); selectView('flow') }}
                  onOpenInJinja2={(ctx) => { setUserVars(ctx || {}); goTo('jinja2') }}
                  onAddFiles={dropIntoProject}
                  onOpenLimits={() => goTo('limits')}
                  dropProps={dropProps}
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
                />
              </div>
            )}
          </div>
        )}

        {mode === 'snippet' && (
          <div className="flex-1 min-h-[50vh] overflow-hidden md:min-h-0" data-tour="snippet-pane">
            {snippetTask ? <QuickCard task={snippetTask} facts={jinjaFacts} /> : <EmptySnippet onExample={() => loadSample('snippet')} />}
          </div>
        )}

        {mode === 'jinja2' && (
          <div className="flex-1 min-h-[50vh] overflow-hidden md:min-h-0" data-tour="jinja2-pane">
            <PipelineView expression={debouncedJinja} facts={jinjaFacts} />
          </div>
        )}
      </div>
    </div>
  )
}

function PaneLoading() {
  return (
    <div className="h-full w-full flex items-center justify-center text-slate-500 text-xs gap-2">
      <Loader2 size={14} className="animate-spin" /> Loading…
    </div>
  )
}

function EmptyFlow({ parseError }) {
  if (parseError) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 px-8">
        <div className="w-full max-w-md rounded-md border border-red-900 bg-red-950/50 p-4">
          <div className="flex items-center gap-2 text-red-200 text-sm font-semibold">
            <AlertCircle size={16} /> The YAML doesn&apos;t parse
          </div>
          <p className="mt-2 text-red-200/90 text-xs font-mono leading-relaxed break-words">{parseError.message}</p>
          <p className="mt-2 text-red-300/70 text-xs">Line {parseError.line + 1}, column {parseError.column + 1}. It&apos;s underlined in the editor.</p>
        </div>
      </div>
    )
  }
  return (
    <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-500 px-8 text-center">
      <Layers size={28} />
      <p className="text-sm">No plays yet.</p>
      <p className="text-xs">A playbook is a list of plays, each with <code>hosts:</code> and <code>tasks:</code>.</p>
    </div>
  )
}

function EmptySnippet({ onExample }) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-4 px-8 text-center">
      <div className="max-w-sm space-y-2">
        <p className="text-slate-200 text-sm">Paste one task on the left.</p>
        <p className="text-xs leading-relaxed text-slate-400">
          Anything with a module, like <code className="text-slate-300">- name: … apt: …</code>. You&apos;ll get a plain-English
          explanation and every <code className="text-slate-300">{'{{ }}'}</code> rendered with your mock facts.
        </p>
      </div>
      <button onClick={onExample} className="px-3 py-1.5 rounded-md border border-slate-600 text-slate-200 hover:border-slate-400 text-sm">
        Show an example
      </button>
    </div>
  )
}

function LandingScreen({ onText, onFiles, onSample, onTour, onAbout }) {
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [draft, setDraft] = useState('')
  const rootRef = useRef(null)

  const handleDrop = useCallback(async (e) => {
    e.preventDefault()
    setDragOver(false)
    setError(null)
    setBusy(true)
    try {
      const files = await readDataTransferFiles(e.dataTransfer)
      if (files.length) { onFiles(files); return }
      const text = e.dataTransfer?.getData('text/plain')
      if (text) { onText(text); return }
      setError('No text files found in that drop.')
    } catch (err) {
      setError(`Couldn't read that: ${err.message || err}`)
    } finally {
      setBusy(false)
    }
  }, [onFiles, onText])

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text?.trim()) onText(text)
      else setError('The clipboard is empty.')
    } catch {
      setError('The browser blocked clipboard access. Paste into the box below instead.')
    }
  }

  const examples = [
    ['playbook', 'A playbook', 'see the order tasks run in'],
    ['snippet', 'One task', 'explained in plain English'],
    ['jinja2', 'A Jinja2 expression', 'traced filter by filter'],
    ['limits', 'An inventory', 'test --limit patterns'],
  ]

  return (
    <div
      ref={rootRef}
      className="min-h-screen bg-slate-950 text-slate-200 overflow-y-auto"
      onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
      onDragLeave={(e) => { if (!rootRef.current?.contains(e.relatedTarget)) setDragOver(false) }}
      onDrop={handleDrop}
    >
      <main className="mx-auto max-w-2xl px-4 py-12 sm:py-20">
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold text-white">
          <BookOpen size={24} className="text-cyan-400" />
          <span>Ansible<span className="text-cyan-400">101</span></span>
        </h1>
        <p className="mt-3 text-slate-300 leading-relaxed">
          See what a playbook will do before you run it: the order of tasks, which ones get skipped,
          and where every variable gets its value.
        </p>

        <div
          className={`mt-8 rounded-xl border-2 border-dashed p-6 sm:p-8 ${dragOver ? 'border-cyan-400 bg-cyan-950/20' : 'border-slate-700'}`}
        >
          {busy ? (
            <p className="flex items-center gap-2 text-cyan-200 text-sm"><Loader2 size={16} className="animate-spin" /> Reading files…</p>
          ) : (
            <>
              <p className="text-white">
                Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-cyan-300 text-sm">{IS_MAC ? '⌘' : 'Ctrl'}+V</kbd> to
                paste YAML, or drop files, a project folder or a .zip anywhere on this page.
              </p>
              <p className="mt-1 text-slate-400 text-sm">It works out whether you gave it a playbook, a task, an expression or an inventory.</p>
            </>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button onClick={pasteFromClipboard} className="flex items-center gap-2 px-3 py-2 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-sm">
              <ClipboardPaste size={14} /> Paste
            </button>
            <ImportControls onFiles={onFiles} onError={setError} onBusyChange={setBusy} className="!justify-start" />
          </div>

          <form
            className="mt-4"
            onSubmit={(e) => { e.preventDefault(); onText(draft) }}
          >
            <label htmlFor="landing-draft" className="sr-only">Or type here</label>
            <textarea
              id="landing-draft"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={(e) => { const t = e.clipboardData.getData('text/plain'); if (t) { e.preventDefault(); e.stopPropagation(); onText(t) } }}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onText(draft) } }}
              rows={3}
              placeholder="…or type here and press Ctrl+Enter"
              className="w-full rounded-md border border-slate-700 bg-slate-900 p-2.5 font-mono text-xs text-slate-200 placeholder:text-slate-500 outline-none focus:border-slate-500"
            />
            {draft.trim() && <button type="submit" className="mt-2 px-3 py-1.5 rounded-md border border-slate-600 text-sm hover:border-slate-400">Open</button>}
          </form>

          {error && (
            <p role="alert" className="mt-3 flex items-center gap-1.5 text-red-300 text-sm">
              <AlertCircle size={14} className="shrink-0" /> {error}
            </p>
          )}
        </div>

        <h2 className="mt-10 text-sm font-semibold text-white">Or start from an example</h2>
        <ul className="mt-3 divide-y divide-slate-800 border-y border-slate-800">
          {examples.map(([key, title, what]) => (
            <li key={key}>
              <button onClick={() => onSample(key)} className="w-full flex items-baseline gap-3 py-3 text-left hover:bg-slate-900/60 px-1">
                <span className="text-cyan-300 text-sm">{title}</span>
                <span className="text-slate-400 text-sm">{what}</span>
              </button>
            </li>
          ))}
        </ul>
        <button onClick={onTour} className="mt-4 text-sm text-slate-400 hover:text-white underline underline-offset-4">
          Show me around
        </button>

        <footer className="mt-16 space-y-2 text-xs text-slate-500 leading-relaxed">
          <p>Everything runs in your browser. Files you open are not uploaded.</p>
          <p>
            Not affiliated with Red Hat. Ansible® is a trademark of Red Hat, LLC.{' '}
            <button onClick={onAbout} className="underline underline-offset-2 hover:text-slate-300">About</button>
            {' · '}
            <a href="https://github.com/aogunwoolu/ansible101" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-slate-300">Source</a>
          </p>
        </footer>
      </main>
    </div>
  )
}
