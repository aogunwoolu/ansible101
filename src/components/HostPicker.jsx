/* eslint-disable react/prop-types */
import React from 'react'
import { Server } from 'lucide-react'
import Select from './Select'
import { ALL_HOSTS } from '../lib/runLog'

/**
 * "On web-01": which host Run order and Graph answer for. With a run log it
 * picks from the log's hosts, or the worst result of all of them.
 * plan and log: { hosts, host, onChange, group? }; log is null without a run log.
 */
export default function HostPicker({ plan, log = null, className = '' }) {
  const from = log ?? plan
  if (!from || from.hosts.length < 2) return null
  return (
    <span className={`flex items-center gap-1.5 text-xs text-ink2 ${className}`}>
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
