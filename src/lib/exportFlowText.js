/** Export the run model as a Mermaid flowchart or PlantUML activity diagram. */

const clean = (s) => String(s ?? '').replace(/["\n]/g, "'").replace(/[<>]/g, '').trim()
const id = (key) => `n_${String(key).replace(/[^\w]/g, '_')}`

function walk(items, emit, depth = 0) {
  for (const it of items) {
    if (it.kind === 'section') { emit({ type: 'section', it, depth }); walk(it.children, emit, depth); emit({ type: 'end', it, depth }) }
    else if (it.kind === 'group') { emit({ type: 'group', it, depth }); walk(it.children, emit, depth + 1); emit({ type: 'end', it, depth }) }
    else emit({ type: 'item', it, depth })
  }
}

export function toMermaidFlow(model) {
  const lines = ['flowchart TD']
  let prev = null
  const step = (node) => { if (prev) lines.push(`  ${prev} --> ${node}`); prev = node }
  for (const play of model.plays) {
    const pid = id(play.key)
    lines.push(`  ${pid}[["${clean(play.kind === 'play' ? `Play: ${play.label}` : `Missing: ${play.label}`)}"]]`)
    step(pid)
    walk(play.children ?? [], ({ type, it }) => {
      if (type === 'section' && it.sectionKind === 'handlers') { prev = null; lines.push(`  subgraph ${id(it.key)}["handlers"]`); return }
      if (type === 'group') { lines.push(`  subgraph ${id(it.key)}["${clean(it.label)}"]`); return }
      if (type === 'end') { if (it.kind === 'group' || it.sectionKind === 'handlers') lines.push('  end'); return }
      if (type !== 'item') return
      const label = clean(`${it.label}${it.cond ? ` (when ${it.cond.label})` : ''}`)
      lines.push(`  ${id(it.key)}${it.kind === 'missing' ? `>"Missing: ${label}"]` : `["${label}"]`}`)
      if (it.kind !== 'handler') step(id(it.key))
    })
    for (const t of model.index.values()) {
      for (const hk of t.item.notifyTargets ?? []) if (t.item.key.startsWith(play.key)) lines.push(`  ${id(t.item.key)} -.->|notify| ${id(hk)}`)
    }
  }
  return lines.join('\n')
}

export function toPlantUmlFlow(model) {
  const lines = ['@startuml', 'skinparam shadowing false', 'start']
  for (const play of model.plays) {
    lines.push(`partition "${clean(play.label)}" {`)
    walk(play.children ?? [], ({ type, it }) => {
      if (type === 'section') lines.push(`  note right: ${clean(it.label)}`)
      else if (type === 'group') lines.push(`  partition "${clean(it.label)}" {`)
      else if (type === 'end' && it.kind === 'group') lines.push('  }')
      else if (type === 'item') {
        const label = clean(it.label)
        if (it.cond) lines.push(`  if (${clean(it.cond.label)}) then (yes)`, `    :${label};`, '  endif')
        else lines.push(`  :${label};`)
      }
    })
    lines.push('}')
  }
  lines.push('stop', '@enduml')
  return lines.join('\n')
}
