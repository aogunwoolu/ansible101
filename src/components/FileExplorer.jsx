/**
 * Project file tree. Folders come from file paths plus `folders` (empty
 * ones you created). Renaming edits the full path, so a file can move
 * between folders. Right-click anything for its actions.
 */
/* eslint-disable react/prop-types */
/* eslint-disable jsx-a11y/no-static-element-interactions */
/* eslint-disable jsx-a11y/click-events-have-key-events */
import React, { useRef, useState, useMemo, useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import {
  ChevronLeft, ChevronRight, Plus, Pencil, X, AlertTriangle,
  Trash2, FilePlus, FolderPlus, Folder, FolderOpen, EyeOff, Search,
} from 'lucide-react'
import { isValidRelativePath } from '../lib/filePaths'

/* ─── helpers ──────────────────────────────────────────────── */

// Dimmed so they don't compete with roles/, group_vars/ and so on.
const LOW_VALUE_FOLDER_NAMES = new Set([
  'node_modules', '__pycache__', 'dist', 'build', 'venv', 'env',
])
function isLowValueFolder(name) {
  return name.startsWith('.') || LOW_VALUE_FOLDER_NAMES.has(name.toLowerCase())
}

/** Human-readable explanation of where a missing reference came from. */
function describeMissingRef(item) {
  const from = item.sourceFile ? ` (in ${item.sourceFile})` : ''
  if (item.kind === 'role') {
    return `Role ${item.roleName}${item.playLabel ? `, used in play "${item.playLabel}"` : ''}${from}. Ansible would look for its tasks here.`
  }
  if (item.kind === 'include_tasks' || item.kind === 'import_tasks') {
    return item.taskName
      ? `Loaded by ${item.kind} in "${item.taskName}"${from}.`
      : `Loaded by ${item.kind}${from}.`
  }
  if (item.kind === 'import_playbook') return `Imported by import_playbook${from}.`
  return 'The playbook refers to this, but it isn\'t in the project.'
}

/** 'resolved' = used by the run, 'unused' = YAML nothing reaches, 'other' = not YAML. */
function buildStatusMap(extraFiles, model) {
  const used = new Set()
  if (model) {
    for (const { item } of model.index.values()) {
      if (item.path) used.add(item.path)
      if (item.sourceFile) used.add(item.sourceFile)
    }
  }
  const result = {}
  extraFiles.forEach((f) => {
    if (!/\.(ya?ml)$/i.test(f.name)) result[f.id] = 'other'
    else result[f.id] = used.has(f.name) ? 'resolved' : 'unused'
  })
  return result
}

function buildMissingRefs(extraFiles, model) {
  if (!model) return []
  const known = new Set(extraFiles.map((f) => f.name))
  const seen = new Set()
  const out = []
  for (const { item, parents } of model.index.values()) {
    if (item.kind !== 'missing') continue
    const filename = item.suggestedPath
    if (!filename || item.dynamic || item.cycle || item.depthLimited || seen.has(filename) || known.has(filename)) continue
    seen.add(filename)
    out.push({
      label: item.label,
      filename,
      kind: item.missingKind ?? null,
      taskName: item.task?.name ?? null,
      roleName: item.roleName ?? null,
      playLabel: parents.find((p) => p.kind === 'play')?.label ?? null,
      sourceFile: item.sourceFile ?? null,
    })
  }
  return out
}

/**
 * Build a recursive tree from full relative paths, plus any explicit empty
 * folder placeholders (`extraFolders`, folders with no files yet).
 * Node: { dirs: Map<name, Node>, files: [{file,status,base}], missing: [{item,base}] }
 */
function buildTree(extraFiles, statuses, missingRefs, extraFolders = []) {
  const root = { dirs: new Map(), files: [], missing: [] }
  const ensure = (parts) => {
    let node = root
    for (const p of parts) {
      if (!node.dirs.has(p)) node.dirs.set(p, { dirs: new Map(), files: [], missing: [] })
      node = node.dirs.get(p)
    }
    return node
  }
  extraFiles.forEach((f) => {
    const parts = f.name.split('/')
    const base = parts.pop()
    ensure(parts).files.push({ file: f, status: statuses[f.id], base })
  })
  missingRefs.forEach((item) => {
    const parts = item.filename.split('/')
    const base = parts.pop()
    ensure(parts).missing.push({ item, base })
  })
  extraFolders.forEach((p) => { if (p) ensure(p.split('/')) })
  return root
}

function subtreeHasMissing(node) {
  if (node.missing.length) return true
  for (const child of node.dirs.values()) if (subtreeHasMissing(child)) return true
  return false
}

function countFiles(node) {
  let n = node.files.length
  for (const child of node.dirs.values()) n += countFiles(child)
  return n
}

const padFor = (depth) => ({ paddingLeft: depth * 12 + 8 })

const LS_OPEN_DIRS = 'ansible101:fileTreeOpenDirs'
const LS_TREE_WIDTH = 'ansible101:fileTreeWidth'
const TREE_MIN = 120
const TREE_MAX = 420
const clampTreeWidth = (w) => Math.max(TREE_MIN, Math.min(TREE_MAX, Math.round(w)))

/* ─── context menu ───────────────────────────────────────── */

/**
 * Generic right-click menu, portaled to <body> and fixed-positioned at the
 * triggering event's coordinates. `items`: [{label, Icon?, onSelect, danger?,
 * disabled?} | {divider:true}].
 */
function ContextMenu({ x, y, items, onClose }) {
  const ref = useRef(null)

  useEffect(() => {
    // Whatever had focus (a file row, when opened by keyboard) gets it back.
    const opener = document.activeElement
    const items = () => [...(ref.current?.querySelectorAll('button:not(:disabled)') ?? [])]
    items()[0]?.focus()
    const done = () => { onClose(); if (opener?.isConnected) opener.focus?.() }
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose() }
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); done(); return }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const list = items()
        const i = list.indexOf(document.activeElement)
        list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus()
      }
      if (e.key === 'Tab') onClose()
    }
    // Scrolling the page closes the menu; scrolling inside it doesn't.
    const onScroll = (e) => { if (!ref.current?.contains(e.target)) onClose() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [onClose])

  // Keep the menu on-screen near the click point.
  const left = Math.min(x, globalThis.innerWidth - 220)
  const top = Math.min(y, globalThis.innerHeight - items.length * 30 - 16)

  return createPortal(
    <div
      ref={ref}
      style={{ position: 'fixed', left: Math.max(4, left), top: Math.max(4, top), zIndex: 100 }}
      role="menu"
      className="min-w-[180px] max-w-[260px] rounded border border-line bg-panel py-1 shadow-lg"
    >
      {items.map((item, i) => (
        item.divider ? (
          <div key={`d${i}`} role="separator" className="my-1 h-px bg-line" />
        ) : item.header ? (
          <div key={`h${i}`} className="px-3 py-1.5 text-xs font-mono text-ink3 whitespace-normal leading-snug">
            {item.text}
          </div>
        ) : (
          <button
            key={item.label}
            role="menuitem"
            disabled={item.disabled}
            onClick={() => { item.onSelect(); onClose() }}
            className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-[13px] outline-none transition-colors
              ${item.disabled ? 'opacity-40 cursor-not-allowed' : item.danger ? 'text-failed hover:bg-failed/10 focus-visible:bg-failed/10' : 'text-ink2 hover:bg-panel2 hover:text-ink focus-visible:bg-signalsoft focus-visible:text-ink'}`}
          >
            {item.Icon && <item.Icon size={11} className="shrink-0" />}
            {item.label}
          </button>
        )
      ))}
    </div>,
    document.body,
  )
}

/* ─── row components ─────────────────────────────────────── */

function MainRow({ name, active, onSwitch, onContextMenu, renaming, onRename, onCancelRename, validate }) {
  const inputRef = useRef(null)
  const [renameError, setRenameError] = useState(null)

  useEffect(() => {
    if (!renaming) return undefined
    setRenameError(null)
    const t = setTimeout(() => { inputRef.current?.focus(); inputRef.current?.select() }, 0)
    return () => clearTimeout(t)
  }, [renaming])

  const commitRename = useCallback(() => {
    const val = inputRef.current?.value?.trim()
    if (!val || val === name) { onCancelRename(); return }
    const err = validate(val)
    if (err) { setRenameError(err); return }
    onRename(val)
  }, [name, onRename, onCancelRename, validate])

  return (
    <div
      onClick={renaming ? undefined : onSwitch}
      onContextMenu={onContextMenu}
      {...(renaming ? {} : rowKeys({ onActivate: onSwitch, onMenu: onContextMenu, label: `${name}, the main playbook${active ? ', open in the editor' : ''}` }))}
      aria-current={active ? 'true' : undefined}
      className={`w-full flex items-center gap-2 pl-2 pr-2 h-[26px] text-left transition-colors border-l-[2px] cursor-pointer ${ROW_FOCUS}
        ${active
          ? 'border-l-signal bg-panel2'
          : 'border-l-transparent hover:bg-panel2'
        }`}
    >
      {renaming ? (
        <input
          ref={inputRef}
          defaultValue={name}
          onClick={(e) => e.stopPropagation()}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRename()
            if (e.key === 'Escape') onCancelRename()
          }}
          className={`flex-1 bg-line text-xs font-mono text-ink px-1.5 py-px rounded outline-none ring-1 min-w-0
            ${renameError ? 'ring-failed' : 'ring-signal'}`}
        />
      ) : (
        <span className={`text-xs font-mono flex-1 truncate font-medium ${active ? 'text-signalink' : 'text-ink2'}`}>
          {name}
        </span>
      )}
      {renaming && renameError ? (
        <span className="text-failed text-xs font-mono shrink-0" title={renameError}>!</span>
      ) : (
        <span className="text-xs text-ink3 shrink-0" title="The playbook being traced. Pick another from the playbook menu above the run order.">playbook</span>
      )}
    </div>
  )
}

/**
 * Makes a tree row reachable by keyboard: Tab to it, Enter or Space to open,
 * F2 to rename, Delete to remove, and the Menu key or Shift+F10 for the same
 * menu a right-click opens (placed under the row).
 */
function rowKeys({ onActivate, onMenu, onRename, onRemove, label }) {
  return {
    tabIndex: 0,
    role: 'button',
    'aria-label': label,
    onKeyDown: (e) => {
      if (e.target !== e.currentTarget) return
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onActivate?.(e) }
      else if (e.key === 'F2' && onRename) { e.preventDefault(); onRename() }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && onRemove) { e.preventDefault(); onRemove() }
      else if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && onMenu) {
        e.preventDefault()
        const r = e.currentTarget.getBoundingClientRect()
        onMenu({ preventDefault() {}, stopPropagation() {}, currentTarget: e.currentTarget, target: e.currentTarget, clientX: r.left + 24, clientY: r.bottom })
      }
    },
  }
}

const ROW_FOCUS = 'outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal'

function FileRow({
  file, status, rel, depth = 0, active, renaming, onSwitch, onRemove, onRename, onStartRename, onCancelRename,
  onContextMenu, validate, hasError = false, onDragStart, onDragOver, onDrop, isDragOver,
}) {
  const inputRef = useRef(null)
  const [renameError, setRenameError] = useState(null)

  useEffect(() => {
    if (!renaming) return undefined
    setRenameError(null)
    const t = setTimeout(() => { inputRef.current?.focus(); inputRef.current?.select() }, 0)
    return () => clearTimeout(t)
  }, [renaming])

  const commitRename = useCallback(() => {
    const val = inputRef.current?.value?.trim()
    if (!val || val === file.name) { onCancelRename(); return }
    const err = validate(val)
    if (err) { setRenameError(err); return }
    onRename(val)
  }, [file.name, onRename, onCancelRename, validate])

  const textColor = active ? 'text-ink'
    : hasError ? 'text-failed'
    : status === 'resolved' ? 'text-ink'
    : status === 'other' ? 'text-ink2'
    : 'text-ink3'
  const borderColor = active
    ? hasError ? 'border-l-failed' : status === 'resolved' ? 'border-l-ink' : 'border-l-line2'
    : 'border-l-transparent'

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={(e) => { e.preventDefault(); onDragOver?.() }}
      onDrop={onDrop}
      onDragEnd={() => onDrop?.(null, true)}
      onContextMenu={onContextMenu}
      data-file-id={file.id}
      style={padFor(depth)}
      {...(renaming ? {} : rowKeys({ onActivate: onSwitch, onMenu: onContextMenu, onRename: onStartRename, onRemove, label: `${rel}${active ? ', open in the editor' : ''}` }))}
      aria-current={active ? 'true' : undefined}
      className={`group flex items-center gap-1 pr-1 h-[26px] border-l-[2px] cursor-pointer transition-colors ${ROW_FOCUS}
        ${isDragOver ? 'border-l-signal bg-signalsoft' : borderColor}
        ${active && !isDragOver ? 'bg-panel2' : !isDragOver ? 'hover:bg-panel2' : ''}`}
      onClick={renaming ? undefined : onSwitch}
    >
      {renaming ? (
        <input
          ref={inputRef}
          defaultValue={file.name}
          className={`flex-1 bg-line text-xs font-mono text-ink px-1.5 py-px rounded outline-none ring-1 min-w-0
            ${renameError ? 'ring-failed' : 'ring-signal'}`}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRename()
            if (e.key === 'Escape') onCancelRename()
          }}
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <span className={`flex-1 min-w-0 font-mono text-xs truncate ${textColor}`} title={status === 'unused' ? `${file.name} (not used by this playbook)` : file.name}>
          {rel}
        </span>
      )}
      {renaming && renameError && (
        <span className="text-failed text-xs font-mono shrink-0 px-1" title={renameError}>!</span>
      )}
      {!renaming && hasError && (
        <span className="w-1 h-1 rounded-full bg-failed shrink-0 mr-px" title="YAML error" />
      )}
      {!renaming && (
        // Shown on hover, when the row has keyboard focus, and always on touch
        // screens, which have no hover.
        <span className="flex items-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity shrink-0">
          <button tabIndex={-1} onClick={(e) => { e.stopPropagation(); onStartRename() }} className="grid h-6 w-6 place-items-center rounded-sm text-ink3 hover:bg-line hover:text-ink" title="Rename (F2)" aria-label={`Rename ${rel}`}>
            <Pencil size={12} />
          </button>
          <button tabIndex={-1} onClick={(e) => { e.stopPropagation(); onRemove() }} className="grid h-6 w-6 place-items-center rounded-sm text-ink3 hover:bg-line hover:text-failed" title="Remove (Delete)" aria-label={`Remove ${rel}`}>
            <X size={12} />
          </button>
        </span>
      )}
    </div>
  )
}

function MissingRow({ item, rel, depth = 0, onOpenMenu }) {
  return (
    <div
      onClick={onOpenMenu}
      onContextMenu={(e) => { e.preventDefault(); onOpenMenu(e) }}
      style={padFor(depth)}
      {...rowKeys({ onActivate: (e) => { const r = e.currentTarget.getBoundingClientRect(); onOpenMenu({ preventDefault() {}, stopPropagation() {}, currentTarget: e.currentTarget, clientX: r.left + 24, clientY: r.bottom }) }, onMenu: onOpenMenu, label: `${rel}, missing. Press Enter for options` })}
      className={`group flex items-center gap-1 pr-1 h-[26px] hover:bg-changed/10 transition-colors cursor-pointer ${ROW_FOCUS}`}
      title="Click for details and options"
    >
      <AlertTriangle size={11} className="text-changed shrink-0" />
      <span className="flex-1 min-w-0 font-mono text-xs truncate text-changed">
        {rel}
      </span>
    </div>
  )
}

function FolderRow({ path, name, open, onToggle, hasMissing, count = 0, lowValue = false, depth = 0, renaming, onRename, onCancelRename, onContextMenu, validate }) {
  const inputRef = useRef(null)
  const [renameError, setRenameError] = useState(null)

  useEffect(() => {
    if (!renaming) return undefined
    setRenameError(null)
    const t = setTimeout(() => { inputRef.current?.focus(); inputRef.current?.select() }, 0)
    return () => clearTimeout(t)
  }, [renaming])

  const commitRename = useCallback(() => {
    const val = inputRef.current?.value?.trim()
    if (!val || val === path) { onCancelRename(); return }
    const err = validate(val)
    if (err) { setRenameError(err); return }
    onRename(val)
  }, [path, onRename, onCancelRename, validate])

  return (
    <div
      onClick={renaming ? undefined : onToggle}
      onContextMenu={onContextMenu}
      style={padFor(depth)}
      {...(renaming ? {} : { ...rowKeys({ onActivate: onToggle, onMenu: onContextMenu, label: `${name} folder` }), 'aria-expanded': open })}
      className={`w-full flex items-center gap-1 pr-1 h-[26px] group hover:bg-panel2 transition-colors cursor-pointer ${ROW_FOCUS}`}
    >
      <ChevronRight size={12} className={`shrink-0 text-ink3 transition-transform duration-100 ${open ? 'rotate-90' : ''}`} />
      {open ? (
        <FolderOpen size={13} className={`shrink-0 ${lowValue ? 'text-ink3' : 'text-signalink'}`} />
      ) : (
        <Folder size={13} className={`shrink-0 ${lowValue ? 'text-ink3' : 'text-signalink'}`} />
      )}
      {renaming ? (
        <input
          ref={inputRef}
          defaultValue={path}
          onClick={(e) => e.stopPropagation()}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRename()
            if (e.key === 'Escape') onCancelRename()
          }}
          className={`flex-1 bg-line text-xs font-mono text-ink px-1 py-px rounded outline-none ring-1 min-w-0
            ${renameError ? 'ring-failed' : 'ring-signal'}`}
        />
      ) : (
        <span className={`text-xs font-mono truncate transition-colors flex-1 text-left
          ${lowValue ? 'text-ink3 group-hover:text-ink2' : 'text-ink2 font-medium group-hover:text-ink'}`}
        >
          {name}/
        </span>
      )}
      {!renaming && !open && count > 0 && <span className="shrink-0 text-[11px] text-ink3">{count}</span>}
      {!renaming && hasMissing && <span className="shrink-0 h-1.5 w-1.5 rounded-full bg-changed" title="Something in here is missing" />}
      {renaming && renameError && <span className="text-failed text-xs font-mono shrink-0 px-1" title={renameError}>!</span>}
    </div>
  )
}

/* ─── recursive tree renderer ─────────────────────────────── */

function TreeLevel({ node, path, depth, openDirs, toggleDir, ctx }) {
  const dirNames = [...node.dirs.keys()].sort((a, b) => a.localeCompare(b))
  const files = [...node.files].sort((a, b) => a.base.localeCompare(b.base))
  const missing = [...node.missing].sort((a, b) => a.base.localeCompare(b.base))

  return (
    <>
      {dirNames.map((name) => {
        const childPath = path ? `${path}/${name}` : name
        const child = node.dirs.get(name)
        // Folders start collapsed; openDirs only ever stores explicit
        // overrides, saved to localStorage.
        const open = openDirs[childPath] === true
        return (
          <React.Fragment key={childPath}>
            <FolderRow
              path={childPath}
              name={name}
              open={open}
              onToggle={() => toggleDir(childPath)}
              hasMissing={subtreeHasMissing(child)}
              count={countFiles(child)}
              lowValue={isLowValueFolder(name)}
              depth={depth}
              renaming={ctx.renamingFolderPath === childPath}
              onRename={(val) => { ctx.onRenameFolder(childPath, val); ctx.setRenamingFolderPath(null) }}
              onCancelRename={() => ctx.setRenamingFolderPath(null)}
              validate={(val) => ctx.validateFolderRename(childPath, val)}
              onContextMenu={(e) => ctx.openMenu(e, [
                { label: 'New file here', Icon: FilePlus, onSelect: () => ctx.onAdd(childPath) },
                { label: 'New folder here', Icon: FolderPlus, onSelect: () => ctx.onAddFolder(childPath) },
                { label: 'Rename', Icon: Pencil, onSelect: () => ctx.setRenamingFolderPath(childPath) },
                { divider: true },
                { label: 'Delete', Icon: Trash2, danger: true, onSelect: () => ctx.onRemoveFolder(childPath) },
              ])}
            />
            {open && <TreeLevel node={child} path={childPath} depth={depth + 1} openDirs={openDirs} toggleDir={toggleDir} ctx={ctx} />}
          </React.Fragment>
        )
      })}
      {files.map(({ file, status, base }) => (
        <FileRow
          key={file.id}
          file={file}
          status={status}
          rel={base}
          depth={depth}
          active={ctx.activeId === file.id}
          renaming={ctx.renamingFileId === file.id}
          onSwitch={() => ctx.onSwitch(file.id)}
          onRemove={() => ctx.onRemove(file.id)}
          onRename={(val) => { ctx.onRename(file.id, val); ctx.setRenamingFileId(null) }}
          onStartRename={() => ctx.setRenamingFileId(file.id)}
          onCancelRename={() => ctx.setRenamingFileId(null)}
          validate={(val) => ctx.validateRename(file.id, val)}
          hasError={!!ctx.fileErrors[file.id]}
          onDragStart={() => ctx.setDragId(file.id)}
          onDragOver={() => ctx.setOverId(file.id)}
          onDrop={() => ctx.commitDrop(file.id)}
          isDragOver={ctx.overId === file.id && ctx.dragId !== file.id}
          onContextMenu={(e) => ctx.openMenu(e, [
            { label: 'Rename', Icon: Pencil, onSelect: () => ctx.setRenamingFileId(file.id) },
            { label: 'Delete', Icon: Trash2, danger: true, onSelect: () => ctx.onRemove(file.id) },
          ])}
        />
      ))}
      {missing.map(({ item, base }) => (
        <MissingRow
          key={item.filename}
          item={item}
          rel={base}
          depth={depth}
          onOpenMenu={(e) => ctx.openMenu(e, [
            { header: true, text: describeMissingRef(item) },
            { divider: true },
            { label: 'Add file', Icon: FilePlus, onSelect: () => ctx.onAddNamed(item.filename) },
            { label: 'Ignore', Icon: EyeOff, onSelect: () => ctx.onIgnoreMissing(item.filename) },
            { label: 'Ignore all missing', Icon: EyeOff, onSelect: () => ctx.onIgnoreAllMissing(ctx.allMissingFilenames) },
          ])}
        />
      ))}
    </>
  )
}

/* ─── main export ────────────────────────────────────────── */

/**
 * Full-height sidebar to the left of the editor.
 * - Drag the right edge to resize.
 * - Click the chevron to collapse to a thin strip.
 * - Files are grouped into a nested, collapsible folder tree by their path.
 * - Right-click a file/folder/the main row/empty space for actions.
 */
export default function FileExplorer({
  files,
  folders = [],
  activeId,
  onSwitch,
  onAdd,
  onAddNamed,
  onRemove,
  onRename,
  onRenameMain,
  onReorder,
  onAddFolder,
  onRenameFolder,
  onRemoveFolder,
  ignoredMissing = [],
  onIgnoreMissing,
  onIgnoreAllMissing,
  onUnignoreAllMissing,
  model = null,
  fileErrors = {},
  isMobile = false,
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [width, setWidth] = useState(() => {
    try { return clampTreeWidth(Number(localStorage.getItem(LS_TREE_WIDTH)) || 200) } catch { return 200 }
  })
  // Which folders are open, saved so it survives reloads and tab
  // switches instead of resetting every time the explorer remounts.
  const [openDirs, setOpenDirs] = useState(() => {
    try { return JSON.parse(localStorage.getItem(LS_OPEN_DIRS)) || {} } catch { return {} }
  })
  const [dragId, setDragId] = useState(null)   // id being dragged
  const [overId, setOverId] = useState(null)   // id being hovered over
  const [renamingFileId, setRenamingFileId] = useState(null)
  const [renamingFolderPath, setRenamingFolderPath] = useState(null)
  const [menu, setMenu] = useState(null) // { x, y, items }
  const [query, setQuery] = useState('')
  const listRef = useRef(null)
  const isResizing = useRef(false)
  const dragStartX = useRef(0)
  const dragStartW = useRef(0)

  const mainFile = files[0]
  const extraFiles = useMemo(() => files.slice(1), [files])

  const statuses = useMemo(() => buildStatusMap(extraFiles, model), [extraFiles, model])
  const allMissingRefs = useMemo(() => buildMissingRefs(extraFiles, model), [extraFiles, model])
  const missingRefs = useMemo(
    () => allMissingRefs.filter((m) => !ignoredMissing.includes(m.filename)),
    [allMissingRefs, ignoredMissing],
  )
  const tree = useMemo(() => buildTree(extraFiles, statuses, missingRefs, folders), [extraFiles, statuses, missingRefs, folders])

  const toggleDir = useCallback((path) => {
    setOpenDirs((prev) => ({ ...prev, [path]: prev[path] !== true }))
  }, [])

  useEffect(() => {
    try { localStorage.setItem(LS_OPEN_DIRS, JSON.stringify(openDirs)) } catch { /* storage blocked */ }
  }, [openDirs])

  // Auto-open every ancestor folder that contains an unresolved missing ref
  useEffect(() => {
    const toOpen = {}
    missingRefs.forEach((item) => {
      const parts = item.filename.split('/')
      parts.pop()
      let acc = ''
      for (const p of parts) { acc = acc ? `${acc}/${p}` : p; toOpen[acc] = true }
    })
    setOpenDirs((prev) => {
      let changed = false
      const next = { ...prev }
      for (const key of Object.keys(toOpen)) {
        if (next[key] !== true) { next[key] = true; changed = true }
      }
      return changed ? next : prev
    })
  }, [missingRefs])

  // Open the folders above the file in the editor and scroll it into view,
  // so jumping to a task in roles/x/tasks/y.yml shows where that file is.
  const activeName = files.find((f) => f.id === activeId)?.name
  useEffect(() => {
    if (!activeName || !activeName.includes('/')) return
    const parts = activeName.split('/')
    parts.pop()
    setOpenDirs((prev) => {
      const next = { ...prev }
      let changed = false
      let acc = ''
      for (const p of parts) { acc = acc ? `${acc}/${p}` : p; if (next[acc] !== true) { next[acc] = true; changed = true } }
      return changed ? next : prev
    })
    const t = setTimeout(() => {
      const row = listRef.current?.querySelector(`[data-file-id="${CSS.escape(String(activeId))}"]`)
      const box = listRef.current
      if (!row || !box) return
      const r = row.getBoundingClientRect()
      const b = box.getBoundingClientRect()
      if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - b.height / 3
    }, 30)
    return () => clearTimeout(t)
  }, [activeName, activeId])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return null
    const words = q.split(/\s+/)
    return extraFiles.filter((f) => { const n = f.name.toLowerCase(); return words.every((w) => n.includes(w)) }).slice(0, 200)
  }, [query, extraFiles])

  const commitDrop = useCallback((targetId) => {
    if (!dragId || !targetId || dragId === targetId) { setDragId(null); setOverId(null); return }
    onReorder?.(dragId, targetId)
    setDragId(null)
    setOverId(null)
  }, [dragId, onReorder])

  const closeMenu = useCallback(() => setMenu(null), [])
  const openMenu = useCallback((e, items) => {
    e.preventDefault()
    e.stopPropagation()
    setMenu({ x: e.clientX, y: e.clientY, items })
  }, [])

  // A file can't collide with itself.
  const validateRename = useCallback((excludeId, candidate) => {
    if (!isValidRelativePath(candidate)) return 'Invalid path'
    if (files.some((f) => f.id !== excludeId && f.name === candidate)) return 'A file with that name already exists'
    return null
  }, [files])

  // Folder rename only conflicts with files OUTSIDE the folder being renamed
  // (its own contents move with it).
  const validateFolderRename = useCallback((oldPrefix, candidate) => {
    if (!isValidRelativePath(candidate)) return 'Invalid path'
    const collides = files.some((f) => f.name === candidate && f.name !== oldPrefix && !f.name.startsWith(`${oldPrefix}/`))
    if (collides) return 'A file with that name already exists'
    return null
  }, [files])

  const allMissingFilenames = useMemo(() => missingRefs.map((m) => m.filename), [missingRefs])

  const treeCtx = useMemo(() => ({
    activeId, onSwitch, onRemove, onRename, onAddNamed, fileErrors,
    setDragId, setOverId, commitDrop, dragId, overId,
    renamingFileId, setRenamingFileId, validateRename,
    renamingFolderPath, setRenamingFolderPath, validateFolderRename,
    onAdd, onAddFolder, onRemoveFolder, onRenameFolder, openMenu,
    onIgnoreMissing, onIgnoreAllMissing, allMissingFilenames,
  }), [
    activeId, onSwitch, onRemove, onRename, onAddNamed, fileErrors, commitDrop, dragId, overId,
    renamingFileId, validateRename, renamingFolderPath, validateFolderRename,
    onAdd, onAddFolder, onRemoveFolder, onRenameFolder, openMenu,
    onIgnoreMissing, onIgnoreAllMissing, allMissingFilenames,
  ])

  // Pointer events, so the edge can be dragged with a finger or pen too.
  const onResizeStart = useCallback((e) => {
    e.preventDefault()
    isResizing.current = true
    dragStartX.current = e.clientX
    dragStartW.current = width
    const onMove = (mv) => {
      if (!isResizing.current) return
      setWidth(clampTreeWidth(dragStartW.current + mv.clientX - dragStartX.current))
    }
    const onUp = () => {
      isResizing.current = false
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.removeEventListener('pointercancel', onUp)
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    document.addEventListener('pointercancel', onUp)
  }, [width])

  // Arrow keys move the edge 16px (Shift: 48px); Home and End go to the limits.
  const onResizeKey = useCallback((e) => {
    const step = e.shiftKey ? 48 : 16
    const move = { ArrowLeft: (w) => w - step, ArrowRight: (w) => w + step, Home: () => TREE_MIN, End: () => TREE_MAX }[e.key]
    if (!move) return
    e.preventDefault()
    setWidth((w) => clampTreeWidth(move(w)))
  }, [])

  useEffect(() => { try { localStorage.setItem(LS_TREE_WIDTH, String(width)) } catch { /* storage blocked */ } }, [width])

  if (isMobile) {
    return (
      <div className="border-b border-line bg-panel shrink-0">
        <div className="flex items-center gap-2 px-3 py-2">
          <span className="text-xs text-ink2 flex-1">Files</span>
          {missingRefs.length > 0 && (
            <span className="flex items-center gap-1 text-xs text-changed" title="Missing files">
              <AlertTriangle size={11} />{missingRefs.length}
            </span>
          )}
          <button onClick={() => onAdd()} title="New file" aria-label="New file" className="grid h-6 w-6 place-items-center rounded-sm text-ink3 hover:bg-panel2 hover:text-ink shrink-0">
            <Plus size={13} />
          </button>
        </div>

        <div className="overflow-x-auto px-3 pb-3">
          <div className="flex items-center gap-2 min-w-max">
            {files.map((file) => {
              const isMain = file.id === mainFile.id
              const hasError = !!fileErrors[file.id]
              const status = isMain ? 'main' : statuses[file.id]
              return (
                <button
                  key={file.id}
                  onClick={() => onSwitch(file.id)}
                  className={`rounded-sm border px-3 py-1.5 text-xs font-mono transition-all ${
                    activeId === file.id
                      ? 'border-signal bg-signalsoft text-signalink'
                      : hasError
                        ? 'border-failed bg-failed/10 text-failed'
                        : status === 'resolved'
                          ? 'border-line2 bg-panel2 text-ink'
                          : 'border-line bg-panel2 text-ink2'
                  }`}
                  title={file.name}
                >
                  {file.name}
                </button>
              )
            })}

            {missingRefs.map((item) => (
              <button
                key={item.filename}
                onClick={() => onAddNamed(item.filename)}
                className="rounded-sm border border-changed bg-changed/10 px-3 py-1.5 text-xs font-mono text-changed transition-all"
              >
                + {item.filename}
              </button>
            ))}
          </div>
        </div>
      </div>
    )
  }

  /* ── Collapsed strip ── */
  if (collapsed) {
    return (
      <div className="flex flex-col items-center border-r border-line bg-panel select-none shrink-0 w-5">
        <button
          onClick={() => setCollapsed(false)}
          title="Show file list"
          className="flex flex-col items-center w-full pt-2 gap-1.5 group flex-1"
        >
          <ChevronRight size={10} className="text-ink3 group-hover:text-signalink transition-colors" />
          {missingRefs.length > 0 && (
            <span className="w-1 h-1 rounded-full bg-changed" />
          )}
        </button>
      </div>
    )
  }

  const backgroundMenuItems = [
    { label: 'New file', Icon: FilePlus, onSelect: () => onAdd() },
    { label: 'New folder', Icon: FolderPlus, onSelect: () => onAddFolder() },
  ]

  /* ── Expanded ── */
  return (
    <div
      className="relative flex flex-col border-r border-line bg-panel select-none shrink-0 overflow-hidden"
      style={{ width: `${width}px` }}
    >
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} />}

      {/* Header */}
      <div className="flex items-center h-[26px] px-2 shrink-0 gap-0.5">
        <span className="text-xs text-ink2 flex-1">Files</span>
        {missingRefs.length > 0 && (
          <span className="flex items-center gap-0.5 text-xs text-changed mr-1" title={`${missingRefs.length} missing file${missingRefs.length === 1 ? '' : 's'}`}>
            <AlertTriangle size={11} />{missingRefs.length}
          </span>
        )}
        {ignoredMissing.length > 0 && (
          <button
            onClick={() => onUnignoreAllMissing?.()}
            title="Show ignored missing files again"
            className="flex items-center gap-0.5 text-xs text-ink3 hover:text-ink2 shrink-0 mr-1"
          >
            <EyeOff size={11} />{ignoredMissing.length}
          </button>
        )}
        <button onClick={() => onAddFolder()} title="New folder" aria-label="New folder" className="grid h-6 w-6 place-items-center rounded-sm text-ink3 hover:bg-panel2 hover:text-ink shrink-0">
          <FolderPlus size={13} />
        </button>
        <button onClick={() => onAdd()} title="New file" aria-label="New file" className="grid h-6 w-6 place-items-center rounded-sm text-ink3 hover:bg-panel2 hover:text-ink shrink-0">
          <Plus size={13} />
        </button>
        <button onClick={() => setCollapsed(true)} title="Hide file list" aria-label="Hide file list" className="grid h-6 w-6 place-items-center rounded-sm text-ink3 hover:bg-panel2 hover:text-ink shrink-0">
          <ChevronLeft size={13} />
        </button>
      </div>

      {extraFiles.length > 12 && (
        <label className="mx-2 mb-1 flex h-7 shrink-0 items-center gap-1.5 rounded-sm border border-line2 px-1.5 focus-within:border-signal">
          <Search size={12} className="shrink-0 text-ink3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); if (e.key === 'Enter' && matches?.[0]) onSwitch(matches[0].id) }}
            placeholder={`Find among ${files.length} files`}
            aria-label="Find a file"
            className="w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-ink3"
          />
          {query && <button onClick={() => setQuery('')} aria-label="Clear" className="text-ink3 hover:text-ink"><X size={12} /></button>}
        </label>
      )}

      {/* File list */}
      <div ref={listRef} className="flex-1 overflow-y-auto overflow-x-hidden" onContextMenu={(e) => openMenu(e, backgroundMenuItems)}>
        {matches ? (
          <>
            {matches.length === 0 && <p className="px-2 py-2 text-xs text-ink3">No file matches.</p>}
            {matches.map((f) => (
              <button
                key={f.id}
                onClick={() => onSwitch(f.id)}
                title={f.name}
                className={`block w-full truncate border-l-2 px-2 py-1 text-left font-mono text-xs [direction:rtl] ${activeId === f.id ? 'border-l-signal bg-panel2 text-ink' : 'border-l-transparent text-ink2 hover:bg-panel2'}`}
              >
                <bdi>{f.name}</bdi>
              </button>
            ))}
          </>
        ) : (
        <>
        <MainRow
          name={mainFile.name}
          active={activeId === mainFile.id}
          onSwitch={() => onSwitch(mainFile.id)}
          renaming={renamingFileId === mainFile.id}
          onRename={(val) => { onRenameMain(val); setRenamingFileId(null) }}
          onCancelRename={() => setRenamingFileId(null)}
          validate={(val) => validateRename(mainFile.id, val)}
          onContextMenu={(e) => openMenu(e, [
            { label: 'Rename', Icon: Pencil, onSelect: () => setRenamingFileId(mainFile.id) },
          ])}
        />

        <TreeLevel node={tree} path="" depth={0} openDirs={openDirs} toggleDir={toggleDir} ctx={treeCtx} />

        <div className="flex items-center gap-2 mt-1">
          <button
            onClick={() => onAdd()}
            className="flex-1 flex items-center gap-1 px-2 h-[24px] text-xs font-mono text-ink3 hover:text-ink2 transition-colors"
          >
            <Plus size={10} /><span>new file</span>
          </button>
          <button
            onClick={() => onAddFolder()}
            className="flex items-center gap-1 px-2 h-[24px] text-xs font-mono text-ink3 hover:text-ink2 transition-colors"
          >
            <FolderPlus size={10} /><span>new folder</span>
          </button>
        </div>
        </>
        )}
      </div>

      {/* Drag the right edge to resize, or focus it and use the arrow keys.
          The grab area is wider than the line it shows. */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the file list"
        aria-valuemin={TREE_MIN}
        aria-valuemax={TREE_MAX}
        aria-valuenow={width}
        tabIndex={0}
        className="absolute -right-1 top-0 bottom-0 w-2.5 cursor-ew-resize z-10 group/resize touch-none outline-none"
        onPointerDown={onResizeStart}
        onKeyDown={onResizeKey}
        onDoubleClick={() => setWidth(200)}
        title="Drag to resize, double-click to reset"
      >
        <div className="absolute inset-y-0 right-1 w-[3px] opacity-0 group-hover/resize:opacity-100 group-focus-visible/resize:opacity-100 bg-signal transition-opacity" />
      </div>
    </div>
  )
}
