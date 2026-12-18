import fs from 'node:fs'
let bad = 0
const edit = (f, pairs) => {
  let t = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
  for (const [a, b] of pairs) { if (!t.includes(a)) { bad++; console.log('MISSING in', f, ':', a.slice(0, 90).replace(/\n/g, '⏎')) } else t = t.replace(a, b) }
  fs.writeFileSync(f, t)
}

// Run order: on a narrow screen, the task and its notes; module and source are in the task details.
edit('src/components/RunList.jsx', [
  ["  const compact = showOutline\n", "  const compact = showOutline\n  // Phone width: just the task and its state. The task details show module and file:line.\n  const bare = narrow && !showHosts\n"],
  ["  const cols = `36px minmax(140px,600px) ${compact ? '' : 'minmax(60px,110px) '}${compact ? 'minmax(70px,1fr)' : 'minmax(100px,1fr)'} ${showHosts ? showHosts.map(() => '92px').join(' ') : '72px'}`",
   "  const cols = bare ? '28px minmax(0,1fr) 72px' : `36px minmax(140px,600px) ${compact ? '' : 'minmax(60px,110px) '}${compact ? 'minmax(70px,1fr)' : 'minmax(100px,1fr)'} ${showHosts ? showHosts.map(() => '92px').join(' ') : '72px'}`"],
  ["          {!compact && <span>Module</span>}\n          <span>Source</span>", "          {!compact && !bare && <span>Module</span>}\n          {!bare && <span>Source</span>}"],
  ["                flat={Boolean(query)}", "                flat={Boolean(query)}\n                bare={bare}"],
  ["function Row({ row, top, cols, selected, collapsed, onSelect, onToggle, statusByKey, hosts, host, flat, compact, warning }) {", "function Row({ row, top, cols, selected, collapsed, onSelect, onToggle, statusByKey, hosts, host, flat, compact, warning, bare = false }) {"],
  ["      {!compact && <span title={isGroup ? undefined : item.module ?? undefined}", "      {!compact && !bare && <span title={isGroup ? undefined : item.module ?? undefined}"],
  ["      <span className={`truncate font-mono text-xs ${selected ? 'text-onsignal/85' : 'text-ink3'}`} title={isGroup && item.path ? item.path : item.sourceFile ? `${item.sourceFile}${item.line ? `:${item.line}` : ''}` : ''}>\n        {isGroup && item.path ? groupWhere(item) : item.sourceFile ? `${shortPath(item.sourceFile)}${item.line ? `:${item.line}` : ''}` : ''}\n      </span>",
   "      {!bare && <span className={`truncate font-mono text-xs ${selected ? 'text-onsignal/85' : 'text-ink3'}`} title={isGroup && item.path ? item.path : item.sourceFile ? `${item.sourceFile}${item.line ? `:${item.line}` : ''}` : ''}>\n        {isGroup && item.path ? groupWhere(item) : item.sourceFile ? `${shortPath(item.sourceFile)}${item.line ? `:${item.line}` : ''}` : ''}\n      </span>}"],
])

// The location band: compact Next on phones; Start from moves in beside the file name.
edit('src/App.jsx', [
  ["function LocationBand({ model, entry, allTasks, parseError, mainPath, missingCount, runLog, onSelect, onJump }) {",
   "function LocationBand({ model, entry, allTasks, parseError, mainPath, missingCount, runLog, onSelect, onJump, entryPicker = null }) {"],
  [`          <div className="truncate text-lg font-bold leading-tight">{mainPath}</div>
          <div className="truncate text-sm text-onsignal/85">`, `          {entryPicker ?? <div className="truncate text-lg font-bold leading-tight">{mainPath}</div>}
          <div className="truncate text-sm text-onsignal/85">`],
  [`      <Pictogram icon={Icon} size={36} />
      <div className="band-step min-w-0 flex-1">`, `      <span className="hidden sm:block"><Pictogram icon={Icon} size={36} /></span>
      <div className="band-step min-w-0 flex-1">`],
  [`          className="inline-flex h-11 w-[150px] items-center gap-2.5 rounded-sm bg-sign pl-1.5 pr-3 text-left text-signink hover:bg-sign2 disabled:opacity-40 sm:w-[240px]"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm bg-white text-sign"><ChevronRight size={20} /></span>
          <span className="min-w-0 flex-1 leading-tight">`, `          aria-label={after ? \`Next task: \${after.label}\` : 'End of run'}
          className="inline-flex h-11 w-11 items-center justify-center gap-2.5 rounded-sm bg-sign text-left text-signink hover:bg-sign2 disabled:opacity-40 sm:w-[240px] sm:justify-start sm:pl-1.5 sm:pr-3"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm bg-white text-sign"><ChevronRight size={20} /></span>
          <span className="hidden min-w-0 flex-1 leading-tight sm:block">`],
  [`          onSelect={select}
          onJump={jumpTo}
        />
      )}`, `          onSelect={select}
          onJump={jumpTo}
          entryPicker={entryOptions.length > 1 ? (
            <Select icon={Layers3} value={mainPath} onChange={chooseEntry} options={entryOptions} getValue={(o) => o.path} getLabel={(o) => o.label} getGroup={(o) => o.group} ariaLabel="Start from" />
          ) : null}
        />
      )}`],
])
// Remove Start from from the tab bar.
{
  const f = 'src/App.jsx'
  let t = fs.readFileSync(f, 'utf8')
  const a = t.indexOf('                {entryOptions.length > 1 && (\n                  <>\n                    <span className="hidden text-xs text-ink3 lg:inline">Start from</span>')
  const b = t.indexOf('                <button type="button" data-tour="btn-inputs"', a)
  if (a < 0 || b < 0) { bad++; console.log('MISSING start-from block') } else { t = t.slice(0, a) + t.slice(b); fs.writeFileSync(f, t) }
}
console.log(bad ? `${bad} missing` : 'all applied')
