/* eslint-disable react/prop-types */
import React, { createContext, useContext } from 'react'
import { Handle, Position } from 'reactflow'
import { ChevronDown, ChevronRight, Bell, FileQuestion, Flag, Layers3, RefreshCw } from 'lucide-react'
import { Pictogram, StatusChip, moduleIcon, GROUP_ICONS, predictedStatus, EMPTY_TITLE } from './ui'

/** Lets nodes call back into the canvas (collapse a group). */
export const FlowActions = createContext({ toggleGroup: () => {} })

const In = () => <Handle type="target" position={Position.Top} />
const Out = () => <Handle type="source" position={Position.Bottom} />
const where = (item) => (item.sourceFile ? `${item.sourceFile.split('/').slice(-2).join('/')}${item.line ? `:${item.line}` : ''}` : '')

function PlayNode({ data }) {
  const { item, selected, logged } = data
  return (
    <div className={`flex items-center gap-3 rounded-sm px-3 py-2.5 ${selected ? 'bg-signal text-onsignal' : 'bg-sign text-signink'}`}>
      <Out />
      <Pictogram icon={Layers3} size={34} tone={selected ? 'sign' : 'signal'} />
      <div className="min-w-0">
        <div className="truncate text-sm font-bold leading-tight" title={item.label}>{item.label}</div>
        <div className={`truncate text-xs ${selected ? 'text-onsignal/80' : 'text-signink2'}`}>
          hosts: {Array.isArray(item.hosts) ? item.hosts.join(', ') : String(item.hosts ?? 'all')}
          {item.from ? ` · from ${item.from}` : ''}
          {item.offHost && !logged ? ` · doesn’t run on ${item.offHost}` : ''}
        </div>
      </div>
    </div>
  )
}

function SectionNode({ data }) {
  return (
    <div className="flex h-[30px] items-center gap-2 px-1 text-xs font-bold text-ink2">
      <In /><Out />
      <span className="h-px w-3 bg-line2" />
      {data.item.label}
      <span className="h-px flex-1 bg-line2" />
    </div>
  )
}

function GroupNode({ data }) {
  const { toggleGroup } = useContext(FlowActions)
  const { item, selected, collapsed, count, status } = data
  const Icon = GROUP_ICONS[item.groupKind] ?? Layers3
  const Chevron = collapsed ? ChevronRight : ChevronDown
  return (
    <div className={`flex h-[46px] items-center gap-2.5 rounded-sm px-2.5 ${selected ? 'bg-signal text-onsignal' : item.skipped ? 'bg-sign2 text-signink2' : 'bg-sign text-signink'}`}>
      <In /><Out />
      {item.emptyNote ? <span className="w-7 shrink-0" /> : (
        <button
          className="nodrag grid h-7 w-7 shrink-0 place-items-center rounded-sm hover:bg-white/15"
          onClick={(e) => { e.stopPropagation(); toggleGroup(item.key) }}
          aria-label={collapsed ? `Expand ${item.label}` : `Collapse ${item.label}`}
        >
          <Chevron size={16} />
        </button>
      )}
      <Icon size={16} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold leading-tight" title={item.path ?? item.label}>{item.label}</div>
        <div className={`truncate text-xs ${selected ? 'text-onsignal/80' : 'text-signink2'}`} title={item.emptyNote ? EMPTY_TITLE[item.emptyNote] : undefined}>
          {item.emptyNote ?? `${count} task${count === 1 ? '' : 's'}`}{item.cond ? ` · when ${item.cond.label}` : ''}
        </div>
      </div>
      {status && <StatusChip status={status} />}
    </div>
  )
}

function GroupBgNode({ data }) {
  return <div className={`h-full w-full rounded-b-sm border-2 border-t-0 ${data.skipped ? 'border-dashed border-line2' : 'border-sign/80'} bg-panel/40`} />
}

function TaskNode({ data }) {
  const { item, selected, status, logged } = data
  // With a run log, what isn't in it didn't run: no predictions mixed in with results.
  const shown = status ?? (logged ? 'notrun' : predictedStatus(item))
  const muted = !status && (logged || item.skipped || Boolean(item.offHost))
  // "Will run" is the default and would only take room; skips, conditions and run results are worth a chip.
  const chip = status || !['willrun', 'elsewhere'].includes(shown) || (item.cond && !item.offHost)
  return (
    <div
      className={`flex h-[58px] items-center gap-2.5 rounded-sm border-2 px-2.5 ${
        selected ? 'border-signal bg-signal text-onsignal' : muted ? 'border-dashed border-line2 bg-panel2 text-ink3' : 'border-line2 bg-panel text-ink'}`}
    >
      <In /><Out />
      <Handle type="source" position={Position.Right} id="notify" />
      <Pictogram icon={moduleIcon(item.module)} size={30} tone={selected ? 'sign' : muted ? 'muted' : 'sign'} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold leading-tight" title={item.label}>{item.label}</div>
        <div className={`flex items-center gap-1.5 truncate text-xs ${selected ? 'text-onsignal/85' : 'text-ink3'}`}>
          {item.loop && <RefreshCw size={11} className="shrink-0" />}
          <span className="truncate">{item.module ?? 'task'}{where(item) ? ` · ${where(item)}` : ''}</span>
          {chip && <StatusChip className="ml-auto shrink-0" status={shown} title={item.cond ? `when: ${item.cond.label}` : undefined} />}
        </div>
      </div>
    </div>
  )
}

function HandlerNode({ data }) {
  const { item, selected, status } = data
  const idle = !item.notifiedBy?.length
  return (
    <div className={`flex h-[52px] items-center gap-2.5 rounded-sm border-2 px-2.5 ${selected ? 'border-signal bg-signal text-onsignal' : idle ? 'border-dashed border-line2 bg-panel2 text-ink3' : 'border-ink bg-panel text-ink'}`}>
      <In /><Out />
      <Handle type="target" position={Position.Right} id="notifyIn" />
      <Pictogram icon={Bell} size={26} tone={idle && !selected ? 'muted' : 'sign'} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold leading-tight">{item.label}</div>
        <div className={`truncate text-xs ${selected ? 'text-onsignal/85' : 'text-ink3'}`}>
          {idle ? 'nothing notifies it' : `notified by ${item.notifiedBy.length} task${item.notifiedBy.length === 1 ? '' : 's'}`}
          {item.role ? ` · role ${item.role}` : ''}
        </div>
      </div>
      {status && <StatusChip status={status} />}
    </div>
  )
}

function MissingNode({ data }) {
  const { item, selected } = data
  const inProject = item.cycle || item.depthLimited
  const note = item.broken ? `YAML error, line ${item.broken.line}` : item.cycle ? 'circular: already expanded above'
    : item.depthLimited ? 'nested too deep to draw'
      : item.dynamic ? 'file name is decided at runtime'
        : 'not in the project'
  return (
    <div className={`flex h-[58px] items-center gap-2.5 rounded-sm border-2 border-dashed px-2.5 ${selected ? 'border-signal bg-signalsoft' : inProject ? 'border-line2 bg-panel2' : item.broken ? '!border-solid border-failed bg-panel' : 'border-changed bg-panel'}`}>
      <In /><Out />
      <Pictogram icon={FileQuestion} size={30} tone={inProject ? 'muted' : item.broken ? 'failed' : 'changed'} />
      <div className="min-w-0">
        <div className="truncate text-sm font-bold leading-tight text-ink" title={item.label}>{item.label}</div>
        <div className={`truncate text-xs ${inProject ? 'text-ink3' : item.broken ? 'text-failed' : 'text-changed'}`}>{note}</div>
      </div>
    </div>
  )
}

function EndNode() {
  return (
    <div className="flex h-[30px] items-center justify-center gap-1.5 text-xs text-ink3">
      <In />
      <Flag size={12} /> end of play
    </div>
  )
}

export const nodeTypes = {
  playNode: PlayNode,
  sectionNode: SectionNode,
  groupNode: GroupNode,
  groupBgNode: GroupBgNode,
  taskNode: TaskNode,
  handlerNode: HandlerNode,
  missingNode: MissingNode,
  endNode: EndNode,
}
