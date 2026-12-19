/* eslint-disable react/prop-types */
import React, { useEffect, useRef } from 'react'
import {
  Package, Terminal, FileCog, Activity, GitBranch, Globe, Users, Clock, Bug, Puzzle,
  FileText, Download, Boxes, Layers, FolderOpen, Bell, FileQuestion, Variable, ShieldCheck,
  Timer, Archive, Database, Container, Cloud, KeyRound, Search,
} from 'lucide-react'

const MODULE_ICONS = {
  apt: Package, yum: Package, dnf: Package, pip: Package, package: Package, npm: Package, gem: Package,
  shell: Terminal, command: Terminal, raw: Terminal, script: Terminal, win_shell: Terminal, win_command: Terminal,
  copy: FileCog, template: FileCog, file: FileCog, lineinfile: FileText, blockinfile: FileText, replace: FileText,
  service: Activity, systemd: Activity, systemd_service: Activity,
  git: GitBranch, get_url: Download, uri: Globe, fetch: Download, unarchive: Archive,
  user: Users, group: Users, authorized_key: KeyRound,
  cron: Clock, wait_for: Timer, pause: Timer,
  debug: Bug, assert: ShieldCheck, fail: ShieldCheck,
  set_fact: Variable, include_vars: Variable,
  stat: Search, find: Search,
  mysql_db: Database, mysql_user: Database, postgresql_db: Database, postgresql_user: Database,
  docker_container: Container, docker_image: Container, k8s: Cloud, helm: Cloud,
}

// Collection modules from the public namespaces get their short name's icon;
// a private acme.ops.copy is not the builtin copy, so it keeps the generic one.
const PUBLIC_NS = /^(ansible|community|kubernetes|amazon|azure|google|containers)\./

export function moduleIcon(module) {
  if (!module) return Puzzle
  if (MODULE_ICONS[module]) return MODULE_ICONS[module]
  return PUBLIC_NS.test(module) ? MODULE_ICONS[module.split('.').pop()] ?? Puzzle : Puzzle
}

export const GROUP_ICONS = { role: Boxes, include: FolderOpen, block: Layers, handler: Bell, missing: FileQuestion }

/** White glyph on a black square, the sign system's pictogram inset. */
export function Pictogram({ icon: Icon, size = 28, tone = 'sign', className = '' }) {
  const tones = {
    sign: 'bg-sign text-signink pictogram-sign',
    signal: 'bg-signal text-onsignal',
    muted: 'bg-line text-ink2',
    failed: 'bg-failed text-white',
    changed: 'bg-changed text-white',
  }
  return (
    <span className={`inline-grid shrink-0 place-items-center rounded-sm ${tones[tone]} ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <Icon size={Math.round(size * 0.58)} strokeWidth={2.25} />
    </span>
  )
}

export function Button({ variant = 'outline', size = 'md', icon: Icon, children, className = '', ...props }) {
  const v = {
    primary: 'bg-signal text-onsignal border-signal hover:bg-signalhover hover:border-signalhover',
    outline: 'bg-panel text-ink border-ink hover:bg-panel2',
    quiet: 'bg-transparent text-ink2 border-transparent hover:text-ink hover:bg-panel2',
    onsign: 'bg-transparent text-signink border-signink2/60 hover:border-signink',
    danger: 'bg-failed text-white border-failed',
  }[variant]
  const s = size === 'sm' ? 'h-7 px-2 text-xs gap-1.5' : 'h-9 px-3 text-sm gap-2'
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center whitespace-nowrap rounded-sm border-2 font-bold disabled:opacity-40 disabled:pointer-events-none ${v} ${s} ${className}`}
      {...props}
    >
      {Icon && <Icon size={size === 'sm' ? 14 : 16} strokeWidth={2.25} />}
      {children}
    </button>
  )
}

const STATUS_STYLE = {
  // Observed (from a pasted run log): solid
  ok: 'bg-ok text-white border-ok',
  changed: 'bg-changed text-white border-changed',
  failed: 'bg-failed text-white border-failed',
  unreachable: 'bg-failed text-white border-failed',
  ignored: 'bg-panel text-failed border-failed',
  rescued: 'bg-panel text-changed border-changed',
  skipped: 'bg-panel text-skipped border-skipped line-through',
  notrun: 'bg-panel text-ink3 border-line2 border-dashed',
  // Predicted (static reading): outline
  willrun: 'bg-panel text-ink border-ink',
  willskip: 'bg-panel text-skipped border-skipped border-dashed',
  missing: 'bg-panel text-changed border-changed border-dashed',
}

const STATUS_TEXT = {
  ok: 'ok', changed: 'changed', failed: 'failed', unreachable: 'unreachable', ignored: 'failed, ignored',
  rescued: 'rescued', skipped: 'skipped', notrun: 'did not run', willrun: 'will run', willskip: 'will skip', missing: 'missing',
}

export function StatusChip({ status, className = '', title }) {
  if (!status) return null
  return (
    <span
      title={title}
      className={`inline-flex h-[22px] min-w-[74px] items-center justify-center rounded-sm border-2 px-1.5 text-xs font-bold leading-none ${STATUS_STYLE[status] ?? STATUS_STYLE.willrun} ${className}`}
    >
      {STATUS_TEXT[status] ?? status}
    </span>
  )
}

/** Predicted state for an item when no run log is loaded. */
export function predictedStatus(item) {
  if (!item) return null
  if (item.kind === 'missing') return 'missing'
  if (item.kind === 'handler') return item.notifiedBy?.length ? 'willrun' : 'willskip'
  return item.skipped ? 'willskip' : 'willrun'
}

export function Kbd({ children }) {
  return <kbd className="inline-block rounded-sm border border-line2 bg-panel2 px-1.5 py-px text-xs text-ink">{children}</kbd>
}

export function FieldLabel({ children, htmlFor }) {
  return <label htmlFor={htmlFor} className="mb-1 block text-xs font-bold text-ink2">{children}</label>
}

export function TextInput({ className = '', ...props }) {
  return (
    <input
      className={`h-9 w-full rounded-sm border-2 border-line2 bg-panel px-2.5 text-sm text-ink outline-none placeholder:text-ink3 focus:border-signal ${className}`}
      {...props}
    />
  )
}

export function Panel({ title, icon, actions, children, className = '' }) {
  return (
    <section className={`rounded-sm border border-line bg-panel ${className}`}>
      {title && (
        <header className="flex items-center gap-2 border-b border-line px-3 py-2">
          {icon && <Pictogram icon={icon} size={22} />}
          <h3 className="text-sm font-bold">{title}</h3>
          <div className="ml-auto flex items-center gap-1.5">{actions}</div>
        </header>
      )}
      {children}
    </section>
  )
}

/**
 * A file path with its line, truncated in the middle: when space runs out the
 * folders give way, and `main.yml:2` stays readable. The full path is in the title.
 */
export function PathLine({ path, line, className = '' }) {
  const p = String(path)
  const full = `${p}${line ? `:${line}` : ''}`
  const i = p.lastIndexOf('/')
  const base = i >= 0 ? p.slice(i + 1) : p
  // Keep the part that says which role this is: roles/webserver/ (or a collection's roles/x/).
  const role = p.match(/^(.*?roles\/[^/]+\/)/)?.[1] ?? ''
  const middle = i >= 0 ? p.slice(role.length, i + 1) : ''
  const head = role.replace(/^.*?(?=[^/]+\/roles\/|roles\/)/, (m) => (m ? '…/' : ''))
  return (
    <span className={`inline-flex min-w-0 max-w-full ${className}`} title={full}>
      {/* The role gives way only once the folders after it are gone. The folders' huge shrink factor takes
          nearly all of any overflow (the role's share stays under a layout unit, so no ellipsis); once they
          are down to their minimum, the role takes the rest. (A role factor below 1 would not: the spec scales
          the free space by the sum of the factors left.) */}
      {head && <span className="min-w-0 truncate">{head}</span>}
      {/* Once these folders are gone the role is already shrinking, so its own "…" shows the cut. */}
      {middle && <span className="min-w-0 shrink-[100000] truncate">{middle}</span>}
      <span className="shrink-0 whitespace-nowrap">{base}{line ? `:${line}` : ''}</span>
    </span>
  )
}

/** What a role with nothing to run says, in Run order and Graph alike (item.emptyNote from runModel). */
export const EMPTY_TITLE = {
  'vars only': 'This role has no tasks: it only sets defaults or vars',
  'no tasks': 'This role has no tasks',
}

/**
 * The list inside a ⋯ menu: focus starts on the first item, Up/Down/Home/End move,
 * Esc closes and hands focus back to the ⋯ button (onClose(true)); Tab does the same before
 * the browser moves focus, so it lands on whatever follows ⋯. Items are buttons with role="menuitem".
 */
export function MenuList({ onClose, label, className = '', children }) {
  const ref = useRef(null)
  // Only items that are showing: some are hidden at some widths (display: none).
  const items = () => [...(ref.current?.querySelectorAll('[role="menuitem"]') ?? [])].filter((el) => el.offsetParent !== null && !el.disabled)
  useEffect(() => { items()[0]?.focus() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const onKeyDown = (e) => {
    const list = items()
    const i = list.indexOf(document.activeElement)
    const n = list.length
    const to = { ArrowDown: (i + 1) % n, ArrowUp: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key]
    if (to !== undefined && n) { e.preventDefault(); e.stopPropagation(); list[to].focus(); return }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(true) }
    else if (e.key === 'Tab') onClose(true)
  }
  return <div ref={ref} role="menu" aria-label={label} onKeyDown={onKeyDown} className={className}>{children}</div>
}