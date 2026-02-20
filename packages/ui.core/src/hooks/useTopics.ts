/**
 * useTopics Hook (Platform-Agnostic)
 *
 * React hook for managing topics/conversations using the Plans facade.
 * Works on both Browser and Electron platforms.
 */

import { useState, useEffect, useCallback } from 'react'
import { usePlans } from '../contexts/PlansContext'
import { useBridge } from '../contexts/BridgeContext'

export interface TopicHistoryItem {
  hash: string
  displayName: string
  isCurrent: boolean
}

export interface Topic {
  $type$: 'Topic'
  id: string
  topicIdHash?: string // For version history lookup
  name: string
  participants: any[] // SHA256IdHash<Person>[]
  createdBy: any // SHA256IdHash<Person>
  created: number
  lastActivity: number
  lastMessage?: string // Preview of the last message
  isAITopic?: boolean // Whether this topic has an AI participant
  aiModelId?: string // LLM model ID if this is an AI topic
  modelName?: string // Human-readable model name (e.g., "Llama 3.2 3B")
  topicHistory?: TopicHistoryItem[] // Version history of topic names
  source?: string // Conversation source: 'hi' | 'lama' | 'glue' | 'molt' | 'whatsapp'
}

interface UseTopicsReturn {
  topics: Topic[]
  isLoading: boolean
  error: Error | null
  refreshTopics: () => Promise<void>
  createTopic: (name: string, participantIds: string[], aiModelId?: string) => Promise<Topic>
  deleteTopic: (topicId: string) => Promise<void>
  renameTopic: (topicId: string, newName: string) => Promise<void>
  updateTopicLastMessage: (topicId: string, lastMessage: string) => void
}

export function useTopics(): UseTopicsReturn {
  const plans = usePlans()
  const bridge = useBridge()
  const [topics, setTopics] = useState<Topic[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  const refreshTopics = useCallback(async () => {
    try {
      setIsLoading(true)
      setError(null)

      const response = await plans.chat.getConversations({ limit: 100, offset: 0 })

      if (response.success && response.data) {
        setTopics(response.data as Topic[])
      } else {
        throw new Error(response.error || 'Failed to fetch topics')
      }
    } catch (err) {
      console.error('[useTopics] Failed to fetch topics:', err)
      setError(err instanceof Error ? err : new Error('Failed to fetch topics'))
    } finally {
      setIsLoading(false)
    }
  }, [plans])

  const createTopic = useCallback(async (name: string, participantIds: string[], aiModelId?: string): Promise<Topic> => {
    try {
      const response = await plans.chat.createConversation({
        name,
        participants: participantIds,
        type: participantIds.length > 1 ? 'group' : 'direct'
        // Note: aiModelId not supported in CreateConversationRequest
      })

      if (response.success && response.data) {
        // Refresh topics to include the new one
        await refreshTopics()
        return response.data as Topic
      } else {
        throw new Error(response.error || 'Failed to create topic')
      }
    } catch (err) {
      console.error('[useTopics] Failed to create topic:', err)
      throw err
    }
  }, [plans, refreshTopics])

  const deleteTopic = useCallback(async (topicId: string): Promise<void> => {
    // Optimistically remove from UI
    setTopics(prev => prev.filter(t => t.id !== topicId))

    try {
      console.log('[useTopics] Delete topic (not implemented):', topicId)
      // When implemented: await plans.chat.deleteTopic({ topicId })
    } catch (err) {
      console.error('[useTopics] Failed to delete topic:', err)
      // Reload to restore if delete failed
      await refreshTopics()
      throw err
    }
  }, [refreshTopics])

  const renameTopic = useCallback(async (topicId: string, newName: string): Promise<void> => {
    // Optimistically update in UI
    setTopics(prev => prev.map(t => t.id === topicId ? { ...t, name: newName } : t))

    try {
      // Check if this is an AI topic - if so, use AI-specific rename
      const topic = topics.find(t => t.id === topicId);
      if (topic?.isAITopic && plans.aiAssistant) {
        console.log('[useTopics] Renaming AI chat:', topicId, 'to', newName);
        await plans.aiAssistant.renameAIChat(topicId, newName);
        console.log('[useTopics] ✅ AI chat renamed');
        // Refresh to get updated name
        await refreshTopics();
      } else {
        console.log('[useTopics] Rename regular topic (not implemented):', topicId, 'to', newName);
        // When implemented: await plans.chat.renameTopic({ topicId, newName })
      }
    } catch (err) {
      console.error('[useTopics] Failed to rename topic:', err);
      // Reload to restore if rename failed
      await refreshTopics();
      throw err;
    }
  }, [refreshTopics, topics, plans])

  const updateTopicLastMessage = useCallback((topicId: string, lastMessage: string) => {
    // Optimistically update the lastMessage for the topic
    setTopics(prev => prev.map(t =>
      t.id === topicId
        ? { ...t, lastMessage, lastActivity: Date.now() }
        : t
    ))
  }, [])

  // Load topics on mount
  useEffect(() => {
    refreshTopics()
  }, [refreshTopics])

  // Topic list changes: new topics or contacts accepted (rare events, refresh list)
  useEffect(() => {
    if (!bridge) return

    const onListChanged = () => refreshTopics()

    const c1 = bridge.on('conversation:created', onListChanged)
    const c2 = bridge.on('contacts:accepted', onListChanged)
    const c3 = bridge.on('newTopic', onListChanged)

    return () => {
      [c1, c2, c3].forEach(c => { if (c && typeof c === 'function') c() })
    }
  }, [bridge, refreshTopics])


  return {
    topics,
    isLoading,
    error,
    refreshTopics,
    createTopic,
    deleteTopic,
    renameTopic,
    updateTopicLastMessage
  }
}
