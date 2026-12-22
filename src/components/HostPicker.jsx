/* eslint-disable react/prop-types */
import React from 'react'
import { CircleX, Server } from 'lucide-react'
import Select from './Select'
import { ALL_HOSTS } from '../lib/runLog'

/** Steps through what failed in the run log (key n). */
export function NextFailed({ count = 0, onClick }) {
  if (!count) return null
  return (
    <button type="button" data-next-failed onClick={onClick} title="Next failed (n)" className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-sm border-2 border-failed bg-panel px-2.5 text-xs font-bold text-ink hover:bg-panel2 md:h-8">
      <CircleX size={14} className="text-failed" /> Next failed ({count})
    </button>
  )
}

/**
 * "On web-01": which host Run order and Graph answer for. With a run log it
 * picks from the log's hosts, or the worst result of all of them.
 * plan and log: { hosts, host, onChange, group? }; log is null without a run log.
 */
export default function HostPicker({ plan, log = null, className = '' }) {
  const from = log ?? plan
  if (!from || from.hosts.length < 2) return null
  return (
    <span data-host-picker className={`flex items-center gap-1.5 text-xs text-ink2 ${className}`}>
      On{' '}
      <Select
        icon={Server}
        value={from.host}
        onChange={from.onChange}
        options={log ? [ALL_HOSTS, ...from.hosts] : from.hosts}
        getLabel={(h) => (h === ALL_HOSTS ? 'All hosts (worst)' : h)}
        getGroup={log ? null : from.group}
        isCode={(h) => h !== ALL_HOSTS}
        ariaLabel={log ? 'Host from run log' : 'Host'}
      />
    </span>
  )
}
