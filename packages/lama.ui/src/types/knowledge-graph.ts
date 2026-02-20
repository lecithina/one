/**
 * Knowledge Graph Types
 * Data structures for 3D graph visualization
 *
 * ABSTRACTION HIERARCHY:
 * - Y-axis = abstraction level (higher = more abstract)
 * - X/Z plane = embedding space (similar nodes cluster together)
 * - Parent embeddings sit at centroid of children
 */

export type GraphNodeType = 'subject' | 'memory' | 'document' | 'topic'

export interface GraphNode {
  id: string              // idHash
  type: GraphNodeType
  label: string           // display name
  keywords: string[]      // for determining connections

  // Abstraction hierarchy (from Subject parent/child relationships)
  abstractionLevel?: number  // Tree depth: root = max, leaves = 0
  parent?: string            // Parent node id (more abstract)
  children?: string[]        // Child node ids (more concrete)

  // Embedding for semantic positioning in X/Z plane
  embedding?: number[]       // Full embedding vector
  embeddingModel?: string    // Model used to generate embedding

  metadata?: {
    createdAt?: number
    messageCount?: number
    topicId?: string
  }
  // Computed by layout (client-side)
  x?: number
  y?: number
  z?: number
}

export type GraphEdgeType = 'semantic' | 'hierarchy'

export interface GraphEdge {
  source: string          // node id
  target: string          // node id
  type: GraphEdgeType     // 'hierarchy' for parent→child, 'semantic' for keyword overlap
  weight: number          // shared keyword count (semantic) or 1 (hierarchy)
  keywords?: string[]     // which keywords connect them (semantic only)
}

export interface KnowledgeGraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface UseKnowledgeGraphResult {
  data: KnowledgeGraphData | null
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
}
