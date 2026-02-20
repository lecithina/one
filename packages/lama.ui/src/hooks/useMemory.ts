/**
 * useMemory - Platform-agnostic hook for memory operations
 *
 * Uses MemoryPlan via usePlans() for platform-agnostic access.
 * Works on both browser (via direct Plan) and Electron (via IPC wrapper).
 */

import { useState, useEffect, useCallback } from 'react'
import { usePlans } from '@refinio/ui.core'

export interface MemorySubject {
  id: string
  idHash?: string
  description: string
  summary?: string
  keywords: string[]
  sources: Array<{
    type: string
    id: string
    extractedAt: number
  }>
  createdAt?: number
  lastSeenAt?: number
  topic?: string
}

export interface MemoryStats {
  initialized: boolean
  subjectCount: number
  keywordCount: number
  topicCount: number
  memoryCount: number
}

export interface MemoryObject {
  idHash: string
  title: string
  summary?: string
  factsCount: number
  entitiesCount: number
  sourceSubjects: string[]
  createdAt?: number
}

export interface UseMemoryResult {
  subjects: MemorySubject[]
  memories: MemoryObject[]
  stats: MemoryStats
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  searchByKeywords: (keywords: string[], limit?: number) => Promise<MemorySubject[]>
  getSubjectsForChat: (topicId: string) => Promise<MemorySubject[]>
}

export function useMemory(): UseMemoryResult {
  const { memory, topicAnalysis, chat } = usePlans()
  const [subjects, setSubjects] = useState<MemorySubject[]>([])
  const [memories, setMemories] = useState<MemoryObject[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<MemoryStats>({
    initialized: false,
    subjectCount: 0,
    keywordCount: 0,
    topicCount: 0,
    memoryCount: 0
  })

  // Load all subjects using memory.listJournal
  const loadSubjects = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      // Use listJournal to get all subjects - it returns all fields we need
      const journalResponse = await memory.listJournal() as any

      const allSubjects: MemorySubject[] = []
      const allKeywords = new Set<string>()
      const topicIds = new Set<string>()

      // Get entries array from response (handles both direct and wrapped formats)
      const entries = journalResponse?.entries || []

      // listJournal already returns complete data, no need for N+1 getJournalEntry calls
      for (const entry of entries) {
        // Extract keywords directly from entry
        const keywords: string[] = entry.keywords || []
        keywords.forEach(k => allKeywords.add(k))

        // Track source topics
        const sources: MemorySubject['sources'] = []
        if (entry.topic) {
          topicIds.add(entry.topic)
          sources.push({
            type: 'topic',
            id: entry.topic,
            extractedAt: entry.created || Date.now()
          })
        }

        allSubjects.push({
          id: entry.idHash,
          idHash: entry.idHash,
          description: entry.name || entry.description?.split('.')[0] || 'Untitled',
          summary: entry.description || '',
          keywords,
          sources,
          createdAt: entry.created,
          lastSeenAt: entry.modified,
          topic: entry.topic
        })
      }

      // Sort by most recent first
      allSubjects.sort((a, b) =>
        (b.lastSeenAt || b.createdAt || 0) - (a.lastSeenAt || a.createdAt || 0)
      )

      // Get actual conversation count from chat plan
      let conversationCount = 0
      try {
        const conversationsResponse = await chat.getConversations({ limit: 1000 })
        if (conversationsResponse.success && conversationsResponse.data) {
          conversationCount = conversationsResponse.data.length
        }
      } catch (err) {
        console.warn('[useMemory] Failed to get conversation count:', err)
        // Fall back to topic IDs from subjects
        conversationCount = topicIds.size
      }

      // Load Memory objects
      let allMemories: MemoryObject[] = []
      try {
        if (memory.listMemories) {
          const memoriesResponse = await memory.listMemories() as any
          allMemories = memoriesResponse?.memories || []
        }
      } catch (err) {
        console.warn('[useMemory] Failed to load memories:', err)
        // Continue without memories - not fatal
      }

      setSubjects(allSubjects)
      setMemories(allMemories)
      setStats({
        initialized: true,
        subjectCount: allSubjects.length,
        keywordCount: allKeywords.size,
        topicCount: conversationCount,
        memoryCount: allMemories.length
      })

      console.log('[useMemory] Loaded', allSubjects.length, 'subjects,', allMemories.length, 'memories with',
        allKeywords.size, 'unique keywords from', conversationCount, 'conversations')

    } catch (err) {
      console.error('[useMemory] Failed to load subjects:', err)
      setError(err instanceof Error ? err.message : 'Failed to load memory')
    } finally {
      setLoading(false)
    }
  }, [memory, chat])

  // Search subjects by keywords
  const searchByKeywords = useCallback(async (keywords: string[], limit: number = 10): Promise<MemorySubject[]> => {
    try {
      const result = await memory.find({
        keywords,
        limit
      })

      return result.memories.map(m => ({
        id: m.id,
        idHash: m.idHash,
        description: m.description,
        keywords: m.keywords,
        sources: m.sources || [],
        relevanceScore: m.relevanceScore
      })) as MemorySubject[]
    } catch (err) {
      console.error('[useMemory] Search failed:', err)
      return []
    }
  }, [memory])

  // Get subjects for a specific chat
  const getSubjectsForChat = useCallback(async (topicId: string): Promise<MemorySubject[]> => {
    try {
      const result = await topicAnalysis.getSubjects({
        topicId,
        includeArchived: false
      })

      if (!result.success || !result.data?.subjects) {
        return []
      }

      return result.data.subjects.map((s: any) => ({
        id: s.idHash || s.hash || s.description,
        idHash: s.idHash || s.hash,
        description: s.description || s.keywords?.slice(0, 3).join(', ') || 'Untitled',
        keywords: s.keywords || [],
        sources: [{
          type: 'topic',
          id: topicId,
          extractedAt: s.createdAt || Date.now()
        }],
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt,
        topic: topicId
      }))
    } catch (err) {
      console.error('[useMemory] getSubjectsForChat failed:', err)
      return []
    }
  }, [topicAnalysis])

  // Initial load
  useEffect(() => {
    loadSubjects()
  }, [loadSubjects])

  return {
    subjects,
    memories,
    stats,
    loading,
    error,
    refresh: loadSubjects,
    searchByKeywords,
    getSubjectsForChat
  }
}

/**
 * Get all unique keywords across all subjects
 */
export function useMemoryKeywords() {
  const { subjects, loading } = useMemory()

  const keywords = subjects.reduce((acc, subject) => {
    subject.keywords.forEach(k => {
      if (!acc.includes(k)) {
        acc.push(k)
      }
    })
    return acc
  }, [] as string[])

  return { keywords, loading }
}
