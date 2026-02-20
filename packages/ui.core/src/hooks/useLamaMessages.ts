/**
 * useLamaMessages - Platform-agnostic messages hook
 *
 * Uses bridge from BridgeContext to load and manage messages.
 * Works on both browser (via Plans) and Electron (via IPC).
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useBridge, type Message } from '../contexts/BridgeContext'

export function useLamaMessages(topicId: string) {
  const bridge = useBridge()
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [optimisticMessages, setOptimisticMessages] = useState<Message[]>([])
  const loadMessagesRef = useRef<(() => Promise<void>) | null>(null)

  // Load messages from backend via bridge.
  // Clears optimistic messages atomically — React 18+ batches both setState
  // calls in the same async frame, so there's no flash between clearing
  // optimistic and setting real messages.
  const loadMessages = useCallback(async () => {
    try {
      setLoading(true)
      const result = await bridge.getMessages(topicId)
      setOptimisticMessages([])
      setMessages(result.messages)
      setHasMore(result.hasMore)
    } catch (err) {
      console.error('Failed to load messages:', err)
      setError(err instanceof Error ? err.message : 'Failed to load messages')
    } finally {
      setLoading(false)
    }
  }, [topicId, bridge])

  // Keep ref updated for event handler
  useEffect(() => {
    loadMessagesRef.current = loadMessages
  }, [loadMessages])

  // Load older messages (scroll-up pagination)
  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore || messages.length === 0) return

    const oldestTimestamp = messages[0]?.timestamp
    if (!oldestTimestamp) return

    const before = oldestTimestamp instanceof Date
      ? oldestTimestamp.getTime()
      : new Date(oldestTimestamp).getTime()

    try {
      setLoadingMore(true)
      const result = await bridge.getMessages(topicId, { before })
      if (result.messages.length > 0) {
        setMessages(prev => [...result.messages, ...prev])
      }
      setHasMore(result.hasMore)
    } catch (err) {
      console.error('[useLamaMessages] Failed to load more messages:', err)
    } finally {
      setLoadingMore(false)
    }
  }, [topicId, hasMore, loadingMore, messages, bridge])

  // Initial load
  useEffect(() => {
    loadMessages()
  }, [topicId, loadMessages])

  // Listen for channel updates (from CHUM sync) - debounced to avoid spam during bulk import
  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null

    const handleChannelUpdate = () => {
      if (debounceTimer) return
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        if (loadMessagesRef.current) {
          loadMessagesRef.current()
        }
      }, 1000)
    }

    const unsubscribe = bridge.on('channel:updated', handleChannelUpdate)

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer)
      if (typeof unsubscribe === 'function') {
        unsubscribe()
      } else {
        bridge.off('channel:updated', handleChannelUpdate)
      }
    }
  }, [topicId, bridge])

  const sendMessage = useCallback(async (topicId: string, content: string, attachments?: any[]) => {
    try {
      // Add optimistic message for instant UI feedback.
      // Stays visible until the next loadMessages() replaces it with real data.
      const optimisticMessage: Message = {
        id: `optimistic-${Date.now()}`,
        senderId: 'user',
        content,
        timestamp: new Date(),
        encrypted: false,
        isAI: false,
        attachments,
        topicId
      }
      setOptimisticMessages([optimisticMessage])

      // Send via bridge — awaits until message is stored in ONE.core.
      // Don't clear optimistic here — loadMessages() handles that atomically
      // when it fetches real data (prevents flash/scroll jump).
      const messageId = await bridge.sendMessage(topicId, content, attachments)
      return messageId
    } catch (err) {
      console.error('[useLamaMessages] Send failed:', err)
      setOptimisticMessages([])
      throw err
    }
  }, [bridge])

  // Combine real and optimistic messages
  const allMessages = useMemo(() => {
    return [...messages, ...optimisticMessages]
  }, [messages, optimisticMessages])

  return {
    messages: allMessages,
    loading,
    hasMore,
    loadingMore,
    error,
    sendMessage,
    loadMessages,
    loadMore
  }
}
