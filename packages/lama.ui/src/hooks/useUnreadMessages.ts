/**
 * useUnreadMessages Hook
 *
 * Tracks the total count of unread messages across all conversations.
 * Platform-agnostic: uses usePlans() for operations and useBridge() for event subscription.
 *
 * Ported from lama.browser for use in lama.ui shared components.
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { usePlans, useBridge } from '@refinio/ui.core'

interface UnreadCounts {
  [topicId: string]: number
}

interface LastReadState {
  [topicId: string]: {
    timestamp: number
    messageHash?: string
  }
}

interface UseUnreadMessagesReturn {
  /** Total unread count across all conversations */
  totalUnread: number
  /** Unread count per conversation, keyed by topic ID */
  unreadByConversation: UnreadCounts
  /** Mark a conversation as read (call when user opens a chat) */
  markConversationRead: (topicId: string) => void
  /** Mark all conversations as read */
  markAllRead: () => void
  /** Check if a specific conversation has unread messages */
  hasUnread: (topicId: string) => boolean
}

// Local storage key for persisting read state
const STORAGE_KEY = 'lama-unread-state'

/**
 * Load persisted read state from localStorage
 */
function loadPersistedState(): LastReadState {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      return JSON.parse(stored)
    }
  } catch (e) {
    console.warn('[useUnreadMessages] Failed to load persisted state:', e)
  }
  return {}
}

/**
 * Save read state to localStorage
 */
function savePersistedState(state: LastReadState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch (e) {
    console.warn('[useUnreadMessages] Failed to save persisted state:', e)
  }
}

export function useUnreadMessages(): UseUnreadMessagesReturn {
  const { chat } = usePlans()
  const bridge = useBridge()

  const [unreadByConversation, setUnreadByConversation] = useState<UnreadCounts>({})
  const [lastReadState, setLastReadState] = useState<LastReadState>(loadPersistedState)

  // Track active conversation to auto-clear unread when viewing
  const activeConversationRef = useRef<string | null>(null)

  // Calculate total unread count
  const totalUnread = Object.values(unreadByConversation).reduce((sum, count) => sum + count, 0)

  /**
   * Calculate unread count for a conversation based on last read timestamp
   */
  const calculateUnreadCount = useCallback(async (topicId: string): Promise<number> => {
    try {
      const response = await chat.getMessages({ topicId, limit: 100 })
      if (!response.success || !response.messages) return 0

      const lastRead = lastReadState[topicId]
      if (!lastRead) {
        // No read state yet - count all messages as unread (except own messages)
        // Actually for new conversations, we should mark them as read initially
        return 0
      }

      // Count messages newer than last read timestamp
      const unreadCount = response.messages.filter(
        (msg: any) => msg.timestamp > lastRead.timestamp && !msg.isOwn
      ).length

      return unreadCount
    } catch (e) {
      console.error('[useUnreadMessages] Failed to calculate unread count:', e)
      return 0
    }
  }, [chat, lastReadState])

  /**
   * Mark a conversation as read
   */
  const markConversationRead = useCallback((topicId: string) => {
    const now = Date.now()

    // Update last read state
    setLastReadState(prev => {
      const next = {
        ...prev,
        [topicId]: { timestamp: now }
      }
      savePersistedState(next)
      return next
    })

    // Clear unread count
    setUnreadByConversation(prev => ({
      ...prev,
      [topicId]: 0
    }))

    // Track as active conversation
    activeConversationRef.current = topicId
  }, [])

  /**
   * Mark all conversations as read
   */
  const markAllRead = useCallback(async () => {
    try {
      const response = await chat.getConversations({ limit: 100 })
      if (!response.success || !response.data) return

      const now = Date.now()
      const newLastReadState: LastReadState = {}

      for (const conv of response.data) {
        newLastReadState[conv.id] = { timestamp: now }
      }

      setLastReadState(prev => {
        const merged = { ...prev, ...newLastReadState }
        savePersistedState(merged)
        return merged
      })

      // Clear all unread counts
      setUnreadByConversation({})
    } catch (e) {
      console.error('[useUnreadMessages] Failed to mark all read:', e)
    }
  }, [chat])

  /**
   * Check if a conversation has unread messages
   */
  const hasUnread = useCallback((topicId: string): boolean => {
    return (unreadByConversation[topicId] || 0) > 0
  }, [unreadByConversation])

  /**
   * Handle new message event - recalculate unread for affected topic
   */
  const handleNewMessages = useCallback(async (data: { topicId: string; messages?: any[] }) => {
    const topicId = data.topicId
    if (!topicId) return

    // If user is actively viewing this conversation, keep it at 0
    if (activeConversationRef.current === topicId) {
      // Update the last read timestamp to now
      setLastReadState(prev => {
        const next = {
          ...prev,
          [topicId]: { timestamp: Date.now() }
        }
        savePersistedState(next)
        return next
      })
      return
    }

    // Calculate new unread count
    const unreadCount = await calculateUnreadCount(topicId)

    setUnreadByConversation(prev => ({
      ...prev,
      [topicId]: unreadCount
    }))
  }, [calculateUnreadCount])

  /**
   * Handle channel update event
   */
  const handleChannelUpdated = useCallback(async (data: { topicId?: string; channelId?: string }) => {
    const topicId = data.topicId
    if (!topicId) return

    // Same logic as handleNewMessages
    if (activeConversationRef.current === topicId) {
      setLastReadState(prev => {
        const next = {
          ...prev,
          [topicId]: { timestamp: Date.now() }
        }
        savePersistedState(next)
        return next
      })
      return
    }

    const unreadCount = await calculateUnreadCount(topicId)
    setUnreadByConversation(prev => ({
      ...prev,
      [topicId]: unreadCount
    }))
  }, [calculateUnreadCount])

  /**
   * Subscribe to message events
   */
  useEffect(() => {
    // Subscribe to new message events
    const unsubNewMessages = bridge.on('chat:newMessages', handleNewMessages)
    const unsubChannelUpdated = bridge.on('channel:updated', handleChannelUpdated)

    return () => {
      if (typeof unsubNewMessages === 'function') unsubNewMessages()
      if (typeof unsubChannelUpdated === 'function') unsubChannelUpdated()
    }
  }, [bridge, handleNewMessages, handleChannelUpdated])

  /**
   * Initial load of unread counts for all conversations
   */
  useEffect(() => {
    const loadInitialUnreadCounts = async () => {
      try {
        const response = await chat.getConversations({ limit: 100 })
        if (!response.success || !response.data) return

        const counts: UnreadCounts = {}

        // Calculate unread count for each conversation
        await Promise.all(
          response.data.map(async (conv: any) => {
            counts[conv.id] = await calculateUnreadCount(conv.id)
          })
        )

        setUnreadByConversation(counts)
      } catch (e) {
        console.error('[useUnreadMessages] Failed to load initial unread counts:', e)
      }
    }

    loadInitialUnreadCounts()
  }, [chat, calculateUnreadCount])

  return {
    totalUnread,
    unreadByConversation,
    markConversationRead,
    markAllRead,
    hasUnread
  }
}
