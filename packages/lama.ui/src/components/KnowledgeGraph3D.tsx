/**
 * KnowledgeGraph3D - Three.js based 3D knowledge graph
 *
 * ABSTRACTION HIERARCHY VISUALIZATION:
 * - Y-axis = abstraction level (higher = more abstract concepts)
 * - X/Z plane = embedding space (semantically similar nodes cluster)
 * - Hierarchy edges (parent→child) shown as solid vertical lines
 * - Semantic edges (keyword overlap) shown as dashed horizontal lines
 */

import { useState, useMemo } from 'react'
import { Canvas, ThreeEvent } from '@react-three/fiber'
import { OrbitControls, Html, Line } from '@react-three/drei'
import type { KnowledgeGraphData, GraphNode, GraphEdge } from '../types/knowledge-graph'

/**
 * Project high-dimensional embedding to 2D (X/Z plane)
 * Uses first 2 principal components approximation for speed
 */
function projectEmbeddingToXZ(embedding: number[], scale: number = 8): { x: number; z: number } {
  if (!embedding || embedding.length < 2) {
    return { x: 0, z: 0 }
  }

  // Simple projection: use first 2 components, normalized
  // For better results, could use PCA or UMAP
  const x = embedding[0] * scale
  const z = embedding[1] * scale

  return { x, z }
}

/**
 * Layout nodes in 3D space:
 * - Y = abstraction level (scaled)
 * - X/Z = embedding projection (or radial fallback)
 */
function useAbstractionLayout(nodes: GraphNode[]) {
  return useMemo(() => {
    // Find max abstraction level for scaling
    const maxLevel = Math.max(...nodes.map(n => n.abstractionLevel ?? 0), 1)
    const yScale = 10 / maxLevel  // Scale to fit in [-5, 5] range roughly

    // Group nodes by whether they have embeddings
    const withEmbedding = nodes.filter(n => n.embedding && n.embedding.length >= 2)
    const withoutEmbedding = nodes.filter(n => !n.embedding || n.embedding.length < 2)

    const positioned: (GraphNode & { x: number; y: number; z: number })[] = []

    // Position nodes with embeddings using embedding projection
    for (const node of withEmbedding) {
      const { x, z } = projectEmbeddingToXZ(node.embedding!, 8)
      const y = (node.abstractionLevel ?? 0) * yScale - 5  // Center around 0

      positioned.push({ ...node, x, y, z })
    }

    // Position nodes without embeddings in a radial layout around their abstraction level
    withoutEmbedding.forEach((node, i) => {
      const angle = (i / Math.max(withoutEmbedding.length, 1)) * Math.PI * 2
      const radius = 5 + (i % 3)  // Vary radius slightly
      const y = (node.abstractionLevel ?? 0) * yScale - 5

      positioned.push({
        ...node,
        x: Math.cos(angle) * radius,
        y,
        z: Math.sin(angle) * radius
      })
    })

    return positioned
  }, [nodes])
}

/**
 * Get color based on abstraction level (gradient from concrete to abstract)
 * Concrete (level 0) = warm colors, Abstract (high level) = cool colors
 */
function getAbstractionColor(level: number, maxLevel: number, hovered: boolean): string {
  const t = maxLevel > 0 ? level / maxLevel : 0
  // Gradient: concrete (orange) → abstract (purple)
  if (hovered) {
    return t > 0.5 ? '#a78bfa' : '#fbbf24'  // Brighter on hover
  }
  return t > 0.5 ? '#8b5cf6' : '#f59e0b'  // Purple for abstract, orange for concrete
}

/**
 * Get node size based on abstraction level
 * More abstract = larger (they're "bigger" concepts)
 */
function getAbstractionSize(level: number, maxLevel: number): number {
  const t = maxLevel > 0 ? level / maxLevel : 0
  return 0.2 + t * 0.3  // Range: 0.2 to 0.5
}

// Node shape components
interface NodeProps {
  position: [number, number, number]
  label: string
  abstractionLevel?: number
  maxAbstractionLevel?: number
  onHover: (hovered: boolean) => void
  onClick?: () => void
  onContextMenu?: (e: ThreeEvent<MouseEvent>) => void
}

function SubjectNode({ position, label, abstractionLevel = 0, maxAbstractionLevel = 1, onHover, onClick, onContextMenu }: NodeProps) {
  const [hovered, setHovered] = useState(false)
  const size = getAbstractionSize(abstractionLevel, maxAbstractionLevel)
  const color = getAbstractionColor(abstractionLevel, maxAbstractionLevel, hovered)

  return (
    <group position={position}>
      <mesh
        onPointerOver={() => { setHovered(true); onHover(true) }}
        onPointerOut={() => { setHovered(false); onHover(false) }}
        onClick={onClick}
        onContextMenu={onContextMenu}
        scale={hovered ? 1.2 : 1}
      >
        <sphereGeometry args={[size, 16, 16]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <Html distanceFactor={10} position={[0, size + 0.2, 0]} center>
        <div className={`px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap pointer-events-none ${hovered ? 'bg-background/95 font-medium' : 'bg-background/70 text-muted-foreground'}`}>
          {label.length > 35 ? label.slice(0, 35) + '...' : label}
          {abstractionLevel > 0 && <span className="ml-1 opacity-60">L{abstractionLevel}</span>}
        </div>
      </Html>
    </group>
  )
}

// Memory nodes (box shape) - documents synthesized knowledge
function MemoryNode({ position, label, onHover, onClick, onContextMenu }: Omit<NodeProps, 'abstractionLevel' | 'maxAbstractionLevel'>) {
  const [hovered, setHovered] = useState(false)

  return (
    <group position={position}>
      <mesh
        onPointerOver={() => { setHovered(true); onHover(true) }}
        onPointerOut={() => { setHovered(false); onHover(false) }}
        onClick={onClick}
        onContextMenu={onContextMenu}
        scale={hovered ? 1.2 : 1}
      >
        <boxGeometry args={[0.4, 0.4, 0.4]} />
        <meshStandardMaterial color={hovered ? '#a78bfa' : '#8b5cf6'} />
      </mesh>
      <Html distanceFactor={10} position={[0, 0.5, 0]} center>
        <div className={`px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap pointer-events-none ${hovered ? 'bg-background/95 font-medium' : 'bg-background/70 text-muted-foreground'}`}>
          {label.length > 35 ? label.slice(0, 35) + '...' : label}
        </div>
      </Html>
    </group>
  )
}

// Document nodes (torus shape) - external documents
function DocumentNode({ position, label, onHover, onClick, onContextMenu }: Omit<NodeProps, 'abstractionLevel' | 'maxAbstractionLevel'>) {
  const [hovered, setHovered] = useState(false)

  return (
    <group position={position}>
      <mesh
        onPointerOver={() => { setHovered(true); onHover(true) }}
        onPointerOut={() => { setHovered(false); onHover(false) }}
        onClick={onClick}
        onContextMenu={onContextMenu}
        scale={hovered ? 1.2 : 1}
      >
        <torusGeometry args={[0.25, 0.1, 8, 16]} />
        <meshStandardMaterial color={hovered ? '#34d399' : '#10b981'} />
      </mesh>
      <Html distanceFactor={10} position={[0, 0.5, 0]} center>
        <div className={`px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap pointer-events-none ${hovered ? 'bg-background/95 font-medium' : 'bg-background/70 text-muted-foreground'}`}>
          {label.length > 35 ? label.slice(0, 35) + '...' : label}
        </div>
      </Html>
    </group>
  )
}

// Topic nodes (cone shape) - conversation topics
function TopicNode({ position, label, onHover, onClick, onContextMenu }: Omit<NodeProps, 'abstractionLevel' | 'maxAbstractionLevel'>) {
  const [hovered, setHovered] = useState(false)

  return (
    <group position={position}>
      <mesh
        onPointerOver={() => { setHovered(true); onHover(true) }}
        onPointerOut={() => { setHovered(false); onHover(false) }}
        onClick={onClick}
        onContextMenu={onContextMenu}
        scale={hovered ? 1.2 : 1}
      >
        <coneGeometry args={[0.3, 0.5, 4]} />
        <meshStandardMaterial color={hovered ? '#fbbf24' : '#f59e0b'} />
      </mesh>
      <Html distanceFactor={10} position={[0, 0.6, 0]} center>
        <div className={`px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap pointer-events-none ${hovered ? 'bg-background/95 font-medium' : 'bg-background/70 text-muted-foreground'}`}>
          {label.length > 35 ? label.slice(0, 35) + '...' : label}
        </div>
      </Html>
    </group>
  )
}

// Context Menu Component
function NodeContextMenu({
  node,
  position,
  onClose
}: {
  node: GraphNode
  position: { x: number; y: number }
  onClose: () => void
}) {
  const menuItems = {
    subject: ['View Details', 'Find Related', 'Archive'],
    memory: ['View Memory', 'Edit', 'Delete'],
    document: ['Open Document', 'Share', 'Delete'],
    topic: ['Open Chat', 'View Summary', 'Archive']
  }

  return (
    <div
      className="fixed bg-popover border rounded-md shadow-lg py-1 z-50"
      style={{ left: position.x, top: position.y }}
      onMouseLeave={onClose}
    >
      {menuItems[node.type].map((item, i) => (
        <button
          key={i}
          className="w-full px-3 py-1.5 text-sm text-left hover:bg-muted"
          onClick={() => {
            console.log('Action:', item, 'on', node.label)
            onClose()
          }}
        >
          {item}
        </button>
      ))}
    </div>
  )
}

// Edge lines with hierarchy vs semantic distinction
function GraphEdges({ nodes, edges }: { nodes: GraphNode[]; edges: GraphEdge[] }) {
  const lines = useMemo(() => {
    return edges.map((edge, i) => {
      const source = nodes.find(n => n.id === edge.source)
      const target = nodes.find(n => n.id === edge.target)

      if (!source?.x || !target?.x) return null

      const isHierarchy = edge.type === 'hierarchy'

      return (
        <Line
          key={i}
          points={[[source.x, source.y!, source.z!], [target.x, target.y!, target.z!]]}
          color={isHierarchy ? '#a855f7' : '#666'}  // Purple for hierarchy, gray for semantic
          lineWidth={isHierarchy ? 2 : 1}
          opacity={isHierarchy ? 0.6 : 0.3}
          transparent
          dashed={!isHierarchy}  // Dashed for semantic, solid for hierarchy
          dashSize={isHierarchy ? undefined : 0.3}
          gapSize={isHierarchy ? undefined : 0.2}
        />
      )
    })
  }, [nodes, edges])

  return <>{lines}</>
}

// Main scene
function GraphScene({ data, onNodeSelect, onContextMenu }: { data: KnowledgeGraphData; onNodeSelect?: (node: GraphNode) => void; onContextMenu?: (node: GraphNode, position: { x: number; y: number }) => void }) {
  // Use abstraction-aware layout (Y = level, X/Z = embedding)
  const positionedNodes = useAbstractionLayout(data.nodes)

  // Calculate max abstraction level for scaling
  const maxAbstractionLevel = useMemo(() =>
    Math.max(...data.nodes.map(n => n.abstractionLevel ?? 0), 1),
    [data.nodes]
  )

  const renderNode = (node: GraphNode & { x: number; y: number; z: number }) => {
    const position: [number, number, number] = [node.x, node.y, node.z]
    const onHover = () => {}
    const onClick = onNodeSelect ? () => onNodeSelect(node) : undefined
    const handleContextMenu = onContextMenu ? (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      onContextMenu(node, { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })
    } : undefined

    switch (node.type) {
      case 'subject':
        return (
          <SubjectNode
            key={node.id}
            position={position}
            label={node.label}
            abstractionLevel={node.abstractionLevel}
            maxAbstractionLevel={maxAbstractionLevel}
            onHover={onHover}
            onClick={onClick}
            onContextMenu={handleContextMenu}
          />
        )
      case 'memory':
        return <MemoryNode key={node.id} position={position} label={node.label} onHover={onHover} onClick={onClick} onContextMenu={handleContextMenu} />
      case 'document':
        return <DocumentNode key={node.id} position={position} label={node.label} onHover={onHover} onClick={onClick} onContextMenu={handleContextMenu} />
      case 'topic':
        return <TopicNode key={node.id} position={position} label={node.label} onHover={onHover} onClick={onClick} onContextMenu={handleContextMenu} />
    }
  }

  return (
    <>
      <ambientLight intensity={0.5} />
      <pointLight position={[10, 10, 10]} />
      <OrbitControls enableDamping dampingFactor={0.05} />

      <GraphEdges nodes={positionedNodes} edges={data.edges} />

      {positionedNodes.map(renderNode)}
    </>
  )
}

// Filter controls overlay
interface FilterControlsProps {
  maxLevel: number
  minLevelFilter: number
  maxLevelFilter: number
  showHierarchy: boolean
  showSemantic: boolean
  onMinLevelChange: (level: number) => void
  onMaxLevelChange: (level: number) => void
  onShowHierarchyChange: (show: boolean) => void
  onShowSemanticChange: (show: boolean) => void
}

function FilterControls({
  maxLevel,
  minLevelFilter,
  maxLevelFilter,
  showHierarchy,
  showSemantic,
  onMinLevelChange,
  onMaxLevelChange,
  onShowHierarchyChange,
  onShowSemanticChange
}: FilterControlsProps) {
  return (
    <div className="absolute top-2 left-2 bg-background/90 border rounded-lg p-2 text-xs space-y-2 z-10">
      <div className="font-medium text-muted-foreground">Abstraction Level</div>
      <div className="flex items-center gap-2">
        <span className="text-orange-500">L{minLevelFilter}</span>
        <input
          type="range"
          min={0}
          max={maxLevel}
          value={minLevelFilter}
          onChange={e => onMinLevelChange(Number(e.target.value))}
          className="w-16 h-1 accent-purple-500"
        />
        <span className="text-muted-foreground">to</span>
        <input
          type="range"
          min={0}
          max={maxLevel}
          value={maxLevelFilter}
          onChange={e => onMaxLevelChange(Number(e.target.value))}
          className="w-16 h-1 accent-purple-500"
        />
        <span className="text-purple-500">L{maxLevelFilter}</span>
      </div>
      <div className="flex items-center gap-3 pt-1 border-t border-border/50">
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={showHierarchy}
            onChange={e => onShowHierarchyChange(e.target.checked)}
            className="accent-purple-500"
          />
          <span className="text-purple-500">Hierarchy</span>
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={showSemantic}
            onChange={e => onShowSemanticChange(e.target.checked)}
            className="accent-gray-500"
          />
          <span className="text-muted-foreground">Semantic</span>
        </label>
      </div>
    </div>
  )
}

// Main component
interface KnowledgeGraph3DProps {
  data: KnowledgeGraphData | null
  loading?: boolean
  onNodeSelect?: (node: GraphNode) => void
}

export function KnowledgeGraph3D({ data, loading, onNodeSelect }: KnowledgeGraph3DProps) {
  const [contextMenu, setContextMenu] = useState<{ node: GraphNode; position: { x: number; y: number } } | null>(null)

  // Filter state
  const [minLevelFilter, setMinLevelFilter] = useState(0)
  const [maxLevelFilter, setMaxLevelFilter] = useState(100) // Will be clamped to actual max
  const [showHierarchy, setShowHierarchy] = useState(true)
  const [showSemantic, setShowSemantic] = useState(true)

  // Compute max abstraction level
  const maxLevel = useMemo(() => {
    if (!data) return 0
    return Math.max(...data.nodes.map(n => n.abstractionLevel ?? 0), 0)
  }, [data])

  // Filter data based on controls
  const filteredData = useMemo(() => {
    if (!data) return null

    const effectiveMaxFilter = Math.min(maxLevelFilter, maxLevel)

    // Filter nodes by abstraction level
    const filteredNodes = data.nodes.filter(n => {
      const level = n.abstractionLevel ?? 0
      return level >= minLevelFilter && level <= effectiveMaxFilter
    })

    const nodeIds = new Set(filteredNodes.map(n => n.id))

    // Filter edges by type and ensure both endpoints are visible
    const filteredEdges = data.edges.filter(e => {
      // Check edge type visibility
      if (e.type === 'hierarchy' && !showHierarchy) return false
      if (e.type === 'semantic' && !showSemantic) return false
      // Check both endpoints are visible
      return nodeIds.has(e.source) && nodeIds.has(e.target)
    })

    return { nodes: filteredNodes, edges: filteredEdges }
  }, [data, minLevelFilter, maxLevelFilter, maxLevel, showHierarchy, showSemantic])

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-muted/30">
        <span className="text-muted-foreground">Loading graph...</span>
      </div>
    )
  }

  if (!data || data.nodes.length === 0) {
    return (
      <div className="h-full flex items-center justify-center bg-muted/30">
        <span className="text-muted-foreground">No data to visualize</span>
      </div>
    )
  }

  return (
    <div className="h-full w-full relative" style={{ minHeight: 0 }}>
      <FilterControls
        maxLevel={maxLevel}
        minLevelFilter={minLevelFilter}
        maxLevelFilter={Math.min(maxLevelFilter, maxLevel)}
        showHierarchy={showHierarchy}
        showSemantic={showSemantic}
        onMinLevelChange={setMinLevelFilter}
        onMaxLevelChange={setMaxLevelFilter}
        onShowHierarchyChange={setShowHierarchy}
        onShowSemanticChange={setShowSemantic}
      />
      <Canvas
        camera={{ position: [0, 0, 15], fov: 60 }}
        resize={{ scroll: false, debounce: { scroll: 0, resize: 0 } }}
        style={{ width: '100%', height: '100%' }}
      >
        <GraphScene
          data={filteredData!}
          onNodeSelect={onNodeSelect}
          onContextMenu={(node, position) => setContextMenu({ node, position })}
        />
      </Canvas>
      {contextMenu && (
        <NodeContextMenu
          node={contextMenu.node}
          position={contextMenu.position}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  )
}
