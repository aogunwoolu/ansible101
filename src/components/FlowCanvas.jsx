/* eslint-disable react/prop-types */
import React, { useEffect, useMemo, useRef } from 'react'
import ReactFlow, { Background, Controls, MiniMap, BackgroundVariant, ReactFlowProvider, useReactFlow } from 'reactflow'
import 'reactflow/dist/style.css'
import { nodeTypes, FlowActions } from './FlowNodes'
import HostPicker from './HostPicker'

const MINIMAP = {
  playNode: 'rgb(var(--sign))',
  groupNode: 'rgb(var(--sign))',
  taskNode: 'rgb(var(--line-2))',
  handlerNode: 'rgb(var(--line-2))',
  missingNode: 'rgb(var(--changed))',
}

const SPINE_WIDTH = 320

function Canvas({ nodes, edges, selectedKey, onSelect, onToggleGroup, fitKey, wrapRef, coveredPct = 0 }) {
  const rf = useReactFlow()
  const lastFit = useRef(null)
  const coveredRef = useRef(coveredPct)
  coveredRef.current = coveredPct

  // Fit once per document; afterwards follow the selection without re-fitting.
  useEffect(() => {
    if (lastFit.current === fitKey || !nodes.length) return undefined
    // Wait until the canvas has its final size. The spine is a fixed width, so centre it horizontally at 100% zoom.
    const t = setTimeout(() => {
      lastFit.current = fitKey
      const el = wrapRef.current
      // What the floating task panel covers doesn't count.
      const full = el?.clientWidth ?? 800
      const w = full - (coveredRef.current ? Math.max(280, (full * coveredRef.current) / 100) : 0)
      const zoom = w < 420 ? Math.max(0.6, (w - 24) / SPINE_WIDTH) : 1
      rf.setViewport({ x: (w - SPINE_WIDTH * zoom) / 2, y: 20, zoom })
    }, 60)
    return () => clearTimeout(t)
  }, [fitKey, nodes, rf, wrapRef])

  // The pane changed width (the source opened, closed or was dragged): keep the spine where it was relative to the middle.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return undefined
    let was = el.clientWidth
    const ro = new ResizeObserver(() => {
      const now = el.clientWidth
      const by = (now - was) / 2
      was = now
      if (!by || lastFit.current === null) return
      const { x, y, zoom } = rf.getViewport()
      rf.setViewport({ x: x + by, y, zoom })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [rf, wrapRef])

  useEffect(() => {
    if (!selectedKey) return
    const n = rf.getNode(selectedKey)
    if (!n) return
    const { x, y, zoom } = rf.getViewport()
    // The task panel can float over the right side (coveredPct, at least 280px): only what's left of it counts.
    const full = wrapRef.current?.clientWidth ?? 800
    const covered = coveredPct ? Math.max(280, (full * coveredPct) / 100) : 0
    const w = full - covered
    const h = wrapRef.current?.clientHeight ?? 600
    const sx = n.position.x * zoom + x
    const sy = n.position.y * zoom + y
    if (sx < 0 || sy < 0 || sx > w - 100 || sy > h - 60) {
      const z = Math.max(zoom, 0.8)
      rf.setCenter(n.position.x + 160 + covered / 2 / z, n.position.y + 30, { zoom: z, duration: 250 })
    } else if (covered) {
      // On screen but partly under the panel: slide sideways just enough.
      const over = sx + (n.width ?? SPINE_WIDTH) * zoom + 16 - w
      if (over > 0) rf.setViewport({ x: x - Math.min(over, Math.max(0, sx - 8)), y, zoom }, { duration: 250 })
    }
  }, [selectedKey, rf, wrapRef, coveredPct])

  const actions = useMemo(() => ({ toggleGroup: onToggleGroup }), [onToggleGroup])

  return (
    <FlowActions.Provider value={actions}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={(_e, node) => onSelect?.(node.id)}
        onPaneClick={() => onSelect?.(null)}
        nodesConnectable={false}
        nodesDraggable={false}
        // Connectors carry no action, so Tab goes straight from node to node.
        edgesFocusable={false}
        elementsSelectable
        onlyRenderVisibleElements={nodes.length > 200}
        minZoom={0.08}
        maxZoom={1.75}
        defaultEdgeOptions={{ type: 'smoothstep' }}
        attributionPosition="bottom-right"
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="rgb(var(--line-2))" />
        <Controls showInteractive={false} position="bottom-left" className="max-sm:!hidden" />
        {nodes.length > 30 && (
          <MiniMap pannable zoomable nodeColor={(n) => (n.id === selectedKey ? 'rgb(var(--signal))' : MINIMAP[n.type] ?? 'transparent')} maskColor="rgb(var(--ground) / 0.6)" />
        )}
      </ReactFlow>
    </FlowActions.Provider>
  )
}

export default function FlowCanvas(props) {
  const wrapRef = useRef(null)
  return (
    // On phones the pane has only a minimum height, so a 100% height resolves to 0; the canvas fills it absolutely instead.
    <div
      ref={wrapRef}
      className="relative min-h-0 w-full flex-1"
      // Enter or Space opens the node that has the focus, as a click does.
      onKeyDown={(e) => {
        if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.classList?.contains('react-flow__node')) return
        e.preventDefault()
        props.onSelect?.(e.target.dataset.id)
      }}
    >
      <HostPicker plan={props.plan} log={props.log} className="absolute left-3 top-3 z-10 rounded-sm border border-line bg-panel px-2 py-1" />
      <div className="absolute inset-0">
        <ReactFlowProvider>
          <Canvas {...props} wrapRef={wrapRef} />
        </ReactFlowProvider>
      </div>
    </div>
  )
}
