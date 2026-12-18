import fs from 'node:fs'
const edit = (f, pairs) => {
  let t = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
  for (const [a, b] of pairs) { if (!t.includes(a)) console.log('MISSING in', f, ':', a.slice(0, 80).replace(/\n/g, '⏎')); else t = t.replace(a, b) }
  fs.writeFileSync(f, t)
}
edit('src/components/ChecksView.jsx', [
  [`          <span className="mt-1.5 shrink-0 font-bold text-ink2">Fix</span>
          <p className="min-w-0 flex-1 rounded-sm border border-line bg-panel px-2.5 py-1.5 font-mono text-xs leading-relaxed text-ink">{f.fix}</p>`,
   `          <p className="min-w-0 max-w-[46em] flex-1 text-sm leading-relaxed text-ink"><b>Fix:</b> {f.fix}</p>`],
  ['export default function ChecksView({ warnings, upgrade, dependencies = null, muted = [], onMute, onUnmuteAll, onJump, onSelect }) {',
   'export default function ChecksView({ warnings, upgrade, dependencies = null, muted = [], onMute, onUnmuteAll, onJump, onSelect, checks = { warnings: true, upgrade: false }, onToggle }) {'],
  [`        <div className="min-w-0">
          <h2 className="text-sm font-bold">
            {[warnings && warningSummary(warnings), upgrade && upgradeSummary(upgrade)].filter(Boolean).join('. ')}
          </h2>
          <p className="text-xs text-ink3">
            {warnings && warnings.hostsTotal > 0 && !paused.some((p) => p.why === 'no-inventory' || p.why === 'dynamic-inventory')
              ? \`Read without running it, for \${warnings.hostsChecked === warnings.hostsTotal ? \`\${warnings.hostsTotal} host\${warnings.hostsTotal === 1 ? '' : 's'}\` : \`the first \${warnings.hostsChecked} of \${warnings.hostsTotal} hosts\`}. Turn checks on or off in the ⋯ menu.\`
              : 'Turn checks on or off in the ⋯ menu.'}
          </p>
        </div>`,
   `        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold">
            {warnings || upgrade ? [warnings && warningSummary(warnings), upgrade && upgradeSummary(upgrade)].filter(Boolean).join('. ') : 'Checks are off'}
          </h2>
          {warnings && warnings.hostsTotal > 0 && !paused.some((p) => p.why === 'no-inventory' || p.why === 'dynamic-inventory') && (
            <p className="text-xs text-ink3">Read without running it, for {warnings.hostsChecked === warnings.hostsTotal ? \`\${warnings.hostsTotal} host\${warnings.hostsTotal === 1 ? '' : 's'}\` : \`the first \${warnings.hostsChecked} of \${warnings.hostsTotal} hosts\`}.</p>
          )}
        </div>
        {/* Which checks run, here where their results are. */}
        <div role="group" aria-label="Which checks run" className="flex shrink-0 items-center gap-1.5">
          {[['warnings', 'Warnings', 'What will fail, and likely mistakes. Also underlined in the editor.'], ['upgrade', '2.19 upgrade', 'What ansible-core 2.19 and later stop on or change']].map(([k, label, hint]) => (
            <button key={k} type="button" aria-pressed={Boolean(checks[k])} title={hint} onClick={() => onToggle?.(k)}
              className={\`inline-flex h-7 items-center gap-1.5 rounded-sm border px-2 text-xs \${checks[k] ? 'border-ink bg-ink font-bold text-panel' : 'border-line text-ink2 hover:border-line2 hover:text-ink'}\`}>
              {checks[k] && <Check size={12} strokeWidth={3} />}{label}
            </button>
          ))}
        </div>`],
  [`        {upgrade && <UpgradeSection result={upgrade} onJump={onJump} />}`,
   `        {upgrade && <UpgradeSection result={upgrade} onJump={onJump} />}
        {!warnings && !upgrade && (
          <div className="px-4 py-10 text-center text-sm text-ink2">
            Turn on <b>Warnings</b> to see what Ansible will stop on and what&apos;s probably a mistake, or <b>2.19 upgrade</b> to see what changes in ansible-core 2.19.
          </div>
        )}`],
  [`            <span className="inline-block max-w-[46em]">What will fail is checked against real runs of ansible-core 2.17 and 2.22. Values from -e, gathered facts and dynamic inventories aren&apos;t known here, so anything that depends on them is left alone; give them test values to include them.</span>`,
   `            <span className="inline-block max-w-[46em]">What will fail is confirmed against real runs of ansible-core 2.17 and 2.22. Anything that depends on -e, gathered facts or a dynamic inventory is left alone unless you give it a value in Inputs.</span>`],
])
// lucide: Check
let c = fs.readFileSync('src/components/ChecksView.jsx', 'utf8')
if (!/\bCheck,/.test(c.match(/import \{[^}]*\} from 'lucide-react'/)[0])) c = c.replace("import { CircleCheck,", "import { Check, CircleCheck,")
fs.writeFileSync('src/components/ChecksView.jsx', c)
edit('src/App.jsx', [
  ['<ChecksView warnings={warnings} upgrade={upgrade} dependencies={dependencies} muted={muted}', '<ChecksView warnings={warnings} upgrade={upgrade} dependencies={dependencies} checks={checks} onToggle={(k) => setChecks((c) => ({ ...c, [k]: !c[k] }))} muted={muted}'],
])
console.log('done')
