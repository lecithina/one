/**
 * useKnowledgeGraph - Hook for fetching knowledge graph data
 */

import { useState, useEffect, useCallback } from 'react'
import { usePlans } from '@refinio/ui.core'
import type { KnowledgeGraphData, UseKnowledgeGraphResult } from '../types/knowledge-graph'

export function useKnowledgeGraph(): UseKnowledgeGraphResult {
  const { memory } = usePlans()
  const [data, setData] = useState<KnowledgeGraphData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchGraph = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      const result = await (memory as any).getKnowledgeGraph()

      // Handle new response format {success, data, error}
      if (!result.success) {
        throw new Error(result.error || 'Failed to load knowledge graph')
      }

      if (!result.data) {
        throw new Error('No data returned from knowledge graph')
      }

      setData(result.data)

      console.log('[useKnowledgeGraph] Loaded graph:', result.data.nodes.length, 'nodes,', result.data.edges.length, 'edges')
    } catch (err) {
      console.error('[useKnowledgeGraph] Error:', err)
      setError(err instanceof Error ? err.message : 'Failed to load graph')
    } finally {
      setLoading(false)
    }
  }, [memory])

  useEffect(() => {
    fetchGraph()
  }, [fetchGraph])

  return {
    data,
    loading,
    error,
    refresh: fetchGraph
  }
}
