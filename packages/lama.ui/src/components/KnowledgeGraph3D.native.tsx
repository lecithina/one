/**
 * KnowledgeGraph3D.native - React Native placeholder
 * 
 * This file provides a placeholder component for React Native/Expo
 * to avoid bundling three.js and @react-three/fiber which require expo-gl.
 * 
 * Metro bundler will automatically use this file when building for React Native.
 * Uses web-compatible components (div/className) to match MemoryView's style.
 */

import type { KnowledgeGraphData, GraphNode } from '../types/knowledge-graph'

interface KnowledgeGraph3DProps {
  data: KnowledgeGraphData | null
  loading?: boolean
  onNodeSelect?: (node: GraphNode) => void
}

export function KnowledgeGraph3D({ data, loading }: KnowledgeGraph3DProps) {
  return (
    <div className="h-full flex items-center justify-center bg-muted/30">
      {loading ? (
        <span className="text-muted-foreground">Loading graph...</span>
      ) : !data || data.nodes.length === 0 ? (
        <span className="text-muted-foreground">No data to visualize</span>
      ) : (
        <div className="text-center text-muted-foreground">
          <p className="text-sm">3D Knowledge Graph not available on this platform</p>
          <p className="text-xs mt-1 opacity-70">{data.nodes.length} nodes available</p>
        </div>
      )}
    </div>
  )
}
