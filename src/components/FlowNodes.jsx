/* eslint-disable react/prop-types */
import React from 'react'
import { Handle, Position } from 'reactflow'
import {
  Package, Terminal, FileCog, Activity, RefreshCw, Bell, Layers, Puzzle,
  SkipForward, FolderOpen, FileQuestion, Flag, Boxes, GitBranch, Globe,
} from 'lucide-react'

const MODULE_ICONS = {
  apt: Package, yum: Package, dnf: Package, pip: Package, package: Package,
  shell: Terminal, command: Terminal, raw: Terminal, script: Terminal,
  copy: FileCog, template: FileCog, file: FileCog, lineinfile: FileCog, blockinfile: FileCog,
  service: Activity, systemd: Activity,
  git: GitBranch, get_url: Globe, uri: Globe,
}

const NON_IDEMPOTENT = new Set(['shell', 'command', 'raw', 'script'])

const handle = { background: '#22d3ee', border: '2px solid #0f172a', width: 9, height: 9 }
const notifyHandle = { ...handle, background: '#fbbf24' }

const selectedRing = (selected) => (selected ? 'ring-2 ring-cyan-400 ring-offset-2 ring-offset-slate-950' : '')

export function PlayNode({ data, selected }) {
  return (
    <div className={`rounded-lg border-2 border-blue-500 bg-blue-950 px-4 py-3 min-w-[220px] max-w-[300px] ${selectedRing(selected)}`}>
      <Handle type="source" position={Position.Bottom} style={handle} />
      <div className="flex items-center gap-2 text-blue-300 text-[11px] font-semibold uppercase tracking-wider">
        <Layers size={14} className="text-blue-400" />
        Play
      </div>
      <div className="mt-1 text-white font-semibold text-sm truncate" title={data.label}>{data.label}</div>
      {data.hosts && <div className="text-blue-300 text-xs mt-0.5 truncate">hosts: {Array.isArray(data.hosts) ? data.hosts.join(', ') : String(data.hosts)}</div>}
      {data.from && <div className="text-blue-400/70 text-[11px] mt-0.5 truncate">from {data.from}</div>}
    </div>
  )
}

function TaskCard({ data, selected, accent, header }) {
  return (
    <div className={`rounded-md border-2 ${accent} bg-slate-800 px-3 py-2 w-[260px] ${selectedRing(selected)}`}>
      <Handle type="target" position={Position.Top} style={handle} />
      <Handle type="source" position={Position.Bottom} style={handle} />
      <Handle type="source" position={Position.Right} id="notify" style={{ ...notifyHandle, right: -5 }} />
      <div className="flex items-center gap-2 text-xs text-slate-400">{header}</div>
      <div className="mt-1 text-white text-xs leading-tight truncate" title={data.label}>{data.label}</div>
    </div>
  )
}

export function TaskNode({ data, selected }) {
  const warn = NON_IDEMPOTENT.has(data.module)
  const Icon = MODULE_ICONS[data.module] || Puzzle
  return (
    <TaskCard
      data={data}
      selected={selected}
      accent={warn ? 'border-amber-500' : 'border-slate-600'}
      header={(
        <>
          <Icon size={13} className={warn ? 'text-amber-400' : 'text-cyan-400'} />
          {data.module && <span className="truncate">{data.module}</span>}
          {warn && <span className="ml-auto text-amber-400 text-[11px]" title="Runs every time; Ansible can't tell whether it changed anything">not idempotent</span>}
        </>
      )}
    />
  )
}

export function LoopNode({ data, selected }) {
  const task = data.task ?? {}
  const loopKey = task.loop !== undefined ? 'loop' : Object.keys(task).find((k) => k.startsWith('with_')) ?? 'loop'
  const raw = task[loopKey]
  const count = Array.isArray(raw) ? raw.length : null
  return (
    <TaskCard
      data={data}
      selected={selected}
      accent="border-violet-500"
      header={(
        <>
          <RefreshCw size={13} className="text-violet-400" />
          <span className="text-violet-300">{loopKey}{count !== null ? ` × ${count}` : ''}</span>
          {data.module && <span className="ml-auto truncate">{data.module}</span>}
        </>
      )}
    />
  )
}

export function ConditionalNode({ data, selected }) {
  return (
    <div className="relative flex items-center justify-center" style={{ width: 160, height: 80 }} title={data.label}>
      <Handle type="target" position={Position.Top} style={{ ...handle, top: 2 }} />
      <svg className="absolute inset-0" width="160" height="80" style={{ overflow: 'visible' }}>
        <polygon
          points="80,3 157,40 80,77 3,40"
          fill="#1c1404"
          stroke={selected ? '#22d3ee' : '#f59e0b'}
          strokeWidth={selected ? 3 : 2}
        />
      </svg>
      <div className="relative z-10 text-center text-amber-300 text-[10px] leading-tight break-words line-clamp-3" style={{ maxWidth: 104 }}>
        {data.label}
      </div>
      <Handle type="source" position={Position.Right} id="true" style={{ ...handle, background: '#4ade80', right: 2 }} />
      <Handle type="source" position={Position.Left} id="false" style={{ ...handle, background: '#f87171', left: 2 }} />
    </div>
  )
}

export function SkipNode({ selected }) {
  return (
    <div className={`rounded-full border border-slate-600 bg-slate-900 px-4 py-1 text-xs text-slate-400 ${selectedRing(selected)}`}>
      <Handle type="target" position={Position.Top} style={handle} />
      <Handle type="source" position={Position.Bottom} style={handle} />
      <SkipForward size={12} className="inline mr-1" />
      skipped
    </div>
  )
}

export function MergeNode() {
  return (
    <div className="w-3 h-3 rounded-full bg-slate-500">
      <Handle type="target" position={Position.Top} style={{ ...handle, width: 6, height: 6, opacity: 0 }} />
      <Handle type="source" position={Position.Bottom} style={{ ...handle, width: 6, height: 6, opacity: 0 }} />
    </div>
  )
}

export function EndNode({ data }) {
  return (
    <div className="flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-1">
      <Handle type="target" position={Position.Top} style={handle} />
      <Flag size={11} className="text-slate-500" />
      <span className="text-[11px] text-slate-500">{data?.label || 'end'}</span>
    </div>
  )
}

export function HandlerNode({ data, selected }) {
  const missing = data.missing
  return (
    <div
      className={`rounded-md border-2 border-dashed px-3 py-2 w-[220px] ${missing ? 'border-red-500/70 bg-red-950/40' : 'border-amber-500 bg-amber-950'} ${selectedRing(selected)}`}
      title={missing ? 'Nothing in this play is named or listens for this' : undefined}
    >
      <Handle type="target" position={Position.Top} style={handle} />
      <Handle type="target" position={Position.Left} id="notifyIn" style={{ ...notifyHandle, left: -5 }} />
      <Handle type="source" position={Position.Bottom} style={handle} />
      <div className={`flex items-center gap-2 text-xs ${missing ? 'text-red-300' : 'text-amber-400'}`}>
        <Bell size={12} />
        {missing ? 'handler not found' : data.role ? `handler · role ${data.role}` : 'handler'}
      </div>
      <div className="mt-1 text-white text-xs truncate" title={data.label}>{data.label}</div>
    </div>
  )
}

export function SectionNode({ data }) {
  return (
    <div className="px-3 py-1.5 rounded border border-slate-600 bg-slate-900 text-slate-300 text-xs">
      <Handle type="target" position={Position.Top} style={handle} />
      <Handle type="source" position={Position.Bottom} style={handle} />
      {data.label}
    </div>
  )
}

const GROUP_STYLE = {
  include: { Icon: FolderOpen, box: 'bg-teal-900/50 border-teal-600/70', text: 'text-teal-200', sub: 'text-teal-500' },
  role: { Icon: Boxes, box: 'bg-indigo-900/50 border-indigo-500/70', text: 'text-indigo-200', sub: 'text-indigo-400' },
  block: { Icon: Layers, box: 'bg-slate-800 border-slate-500', text: 'text-slate-200', sub: 'text-slate-400' },
}

export function IncludeNode({ data, selected }) {
  const s = GROUP_STYLE[data.kind] ?? GROUP_STYLE.include
  const isPath = data.kind === 'include'
  const parts = isPath ? String(data.label).split('/') : [data.label]
  const base = parts.pop()
  const dir = parts.length ? `${parts.join('/')}/` : ''
  return (
    <div className={`w-full rounded-t-lg border-2 border-b-0 px-4 py-2.5 ${s.box} ${selectedRing(selected)}`}>
      <Handle type="target" position={Position.Top} style={handle} />
      <Handle type="source" position={Position.Bottom} style={{ ...handle, bottom: -5 }} />
      <div className="flex items-center gap-2">
        <s.Icon size={14} className={`shrink-0 ${s.sub}`} />
        <div className="flex flex-col min-w-0">
          {dir && <span className={`text-[10px] leading-none truncate ${s.sub}`}>{dir}</span>}
          <span className={`text-xs font-semibold truncate ${s.text}`} title={data.path || data.label}>{base}</span>
        </div>
        {data.taskCount != null && (
          <span className={`ml-auto shrink-0 text-[10px] ${s.sub}`}>
            {data.taskCount} task{data.taskCount === 1 ? '' : 's'}
          </span>
        )}
      </div>
    </div>
  )
}

const BG_STYLE = {
  include: 'border-teal-700/40 bg-teal-950/20',
  role: 'border-indigo-700/40 bg-indigo-950/20',
  block: 'border-slate-600/50 bg-slate-800/20',
}

export function GroupBgNode({ data }) {
  return <div className={`w-full h-full rounded-b-lg border-2 border-t-0 pointer-events-none ${BG_STYLE[data?.kind] ?? BG_STYLE.include}`} />
}

export function MissingFileNode({ data, selected }) {
  const inWorkspace = data.cycle || data.depthLimited
  const parts = String(data.label ?? '').split('/')
  const base = parts.pop()
  const dir = parts.length ? `${parts.join('/')}/` : ''
  const footer = data.cycle
    ? 'already expanded higher up (circular)'
    : data.depthLimited
      ? 'nested too deep to draw'
      : data.dynamic
        ? 'name is only known at runtime'
        : 'not in the project: click to add it'
  const tone = inWorkspace
    ? { box: 'border-teal-700/70 bg-teal-950/40', icon: 'text-teal-500', text: 'text-teal-300', sub: 'text-teal-600' }
    : { box: 'border-orange-600/70 bg-orange-950/40', icon: 'text-orange-500', text: 'text-orange-300', sub: 'text-orange-500/80' }
  return (
    <div className={`px-4 py-2.5 rounded-md border-2 border-dashed w-[260px] ${tone.box} ${selectedRing(selected)}`}>
      <Handle type="target" position={Position.Top} style={handle} />
      <Handle type="source" position={Position.Bottom} style={handle} />
      <div className="flex items-center gap-2">
        <FileQuestion size={14} className={`shrink-0 ${tone.icon}`} />
        <div className="flex flex-col min-w-0">
          {dir && <span className={`text-[10px] leading-none truncate ${tone.sub}`}>{dir}</span>}
          <span className={`text-xs font-semibold truncate ${tone.text}`} title={data.label}>{base}</span>
        </div>
      </div>
      <div className={`mt-1.5 text-[11px] ${tone.sub}`}>{footer}</div>
    </div>
  )
}

export const nodeTypes = {
  playNode: PlayNode,
  taskNode: TaskNode,
  loopNode: LoopNode,
  conditionalNode: ConditionalNode,
  skipNode: SkipNode,
  mergeNode: MergeNode,
  endNode: EndNode,
  handlerNode: HandlerNode,
  sectionNode: SectionNode,
  includeNode: IncludeNode,
  groupBgNode: GroupBgNode,
  missingFileNode: MissingFileNode,
}
