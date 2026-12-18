import fs from 'node:fs'
const f = 'src/components/ResolveView.jsx'
let t = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
let bad = 0
const swap = (a, b) => { if (!t.includes(a)) { bad++; console.log('MISSING:', a.slice(0, 90).replace(/\n/g, '⏎')) } else t = t.replace(a, b) }
swap('            <table className="w-full min-w-[560px] border-collapse">', '            <table className={`w-full border-collapse ${isMobile ? \'\' : \'min-w-[560px]\'}`}>')
swap('                  <th className="px-3 py-2 font-medium">Set by</th>', '                  {!isMobile && <th className="px-3 py-2 font-medium">Set by</th>}')
const a = t.indexOf("                          <span className=\"ml-1.5 text-xs text-ink3\" title={`Also set in")
const b = t.indexOf('                        )}\n                      </td>', a)
if (a < 0 || b < 0) { bad++; console.log('MISSING name cell') } else {
  const end = b + '                        )}\n                      </td>'.length
  t = t.slice(0, end - '                      </td>'.length) + '                        {/* On a phone the source sits under the name instead of in its own column. */}\n                        {isMobile && <SourceLine winner={info.winner} onJump={onJump} />}\n                      </td>' + t.slice(end)
}
// The "Set by" cell: desktop only.
const c = t.indexOf('                      <td className="px-3 py-1.5 align-top">\n                        <div className="flex items-center gap-1.5">\n                          <LevelChip level={info.winner.level} />')
const d = t.indexOf('                      </td>\n                    </tr>', c)
if (c < 0 || d < 0) { bad++; console.log('MISSING set-by cell') } else {
  const cell = t.slice(c, d + '                      </td>'.length)
  t = t.slice(0, c) + '                      {!isMobile && (\n' + cell + '\n                      )}' + t.slice(d + '                      </td>'.length)
}
fs.writeFileSync(f, t)
console.log(bad ? `${bad} missing` : 'all applied')
