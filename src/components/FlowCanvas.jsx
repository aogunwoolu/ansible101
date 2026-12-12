/* eslint-disable react/prop-types */
import React, { useEffect, useRef, useState } from 'react'
import ReactFlow, { Background, Controls, MiniMap, BackgroundVariant } from 'reactflow'
import { Download } from 'lucide-react'
import 'reactflow/dist/style.css'
import { nodeTypes } from './FlowNodes'

const MINIMAP_COLORS = {
  playNode: '#1d4ed8',
  taskNode: '#334155',
  loopNode: '#7c3aed',
  conditionalNode: '#92400e',
  handlerNode: '#78350f',
  includeNode: '#0f766e',
  missingFileNode: '#9a3412',
}

export default function FlowCanvas({ nodes, edges, onNodeClick, onPaneClick, onExportMermaid, onExportUml }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [compact, setCompact] = useState(() => globalThis.innerWidth < 768)
  const menuRef = useRef(null)

  useEffect(() => {
    const onResize = () => setCompact(globalThis.innerWidth < 768)
    globalThis.addEventListener('resize', onResize)
    return () => globalThis.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (!menuOpen) return undefined
    const onDown = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false) }
    globalThis.addEventListener('pointerdown', onDown)
    globalThis.addEventListener('keydown', onKey)
    return () => {
      globalThis.removeEventListener('pointerdown', onDown)
      globalThis.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const exportAs = (fn) => { fn?.(); setMenuOpen(false) }

  return (
    <div className="h-full w-full relative">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={(_e, node) => onNodeClick?.(node)}
        onPaneClick={() => onPaneClick?.()}
        nodesConnectable={false}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
        minZoom={0.1}
        maxZoom={2}
        attributionPosition="bottom-right"
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="#334155" />
        <Controls showInteractive={false} />
        {!compact && (
          <MiniMap
            pannable
            zoomable
            style={{ backgroundColor: '#1e293b' }}
            nodeColor={(n) => MINIMAP_COLORS[n.type] ?? '#1e293b'}
            maskColor="#0f172a88"
          />
        )}
      </ReactFlow>

      <div ref={menuRef} className="absolute top-3 right-3 z-20">
        <button
          onClick={() => setMenuOpen((v) => !v)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500 hover:text-white text-xs"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <Download size={12} />
          Export
        </button>
        {menuOpen && (
          <div role="menu" className="absolute right-0 top-full mt-1 w-48 rounded border border-slate-700 bg-slate-900 shadow-xl overflow-hidden">
            <button role="menuitem" onClick={() => exportAs(onExportMermaid)} className="w-full text-left px-3 py-2 text-xs text-slate-300 hover:bg-slate-800">
              Mermaid (.mmd)
            </button>
            <button role="menuitem" onClick={() => exportAs(onExportUml)} className="w-full text-left px-3 py-2 text-xs text-slate-300 hover:bg-slate-800">
              PlantUML (.puml)
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
