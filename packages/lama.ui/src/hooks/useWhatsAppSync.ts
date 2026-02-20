/**
 * Global WhatsApp sync state hook
 *
 * Listens to baileys events via useBridge() and tracks sync progress.
 * Provides notification counts for new topics and contacts.
 *
 * Platform-agnostic: works in both lama.browser and lama.cube.
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { useBridge, usePlans } from '@refinio/ui.core'
import { Events } from '@refinio/lama.core/events'

export interface WhatsAppSyncState {
  connected: boolean
  syncing: boolean
  syncStats: {
    contactsCount: number
    chatsCount: number
    messagesCount: number
    earliestMessage?: number
    latestMessage?: number
  } | null
  importProgress: {
    messagesImported: number
    messagesReceived: number
    chatsCreated: number
    activeBatches: number
    failed: number
    elapsedMs: number
  } | null
  // Counts of new items since last view
  newTopicsCount: number
  newContactsCount: number
  newMessagesCount: number
  // Last sync timestamp
  lastSyncAt: number | null
}

interface UseWhatsAppSyncOptions {
  onNewTopic?: (topicId: string) => void
  onNewContact?: (contactId: string) => void
}

// Module-level cache: survives component unmount/remount so state isn't lost on navigation
let cachedState: WhatsAppSyncState = {
  connected: false,
  syncing: false,
  syncStats: null,
  importProgress: null,
  newTopicsCount: 0,
  newContactsCount: 0,
  newMessagesCount: 0,
  lastSyncAt: null
}
let cachedPrevCounts = { topics: 0, contacts: 0, messages: 0 }

export function useWhatsAppSync(options: UseWhatsAppSyncOptions = {}) {
  // Stable ref for callbacks so event listeners don't churn
  const optionsRef = useRef(options)
  optionsRef.current = options

  const bridge = useBridge()
  const plans = usePlans()
  const baileys = (plans as any).baileys

  // Initialize from module-level cache so remount preserves state
  const [state, setStateRaw] = useState<WhatsAppSyncState>(cachedState)

  // Write-through: every state update also updates the module cache
  const setState = useCallback((updater: WhatsAppSyncState | ((s: WhatsAppSyncState) => WhatsAppSyncState)) => {
    setStateRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      cachedState = next
      return next
    })
  }, [])

  // Track previous counts to detect new items
  const prevCountsRef = useRef(cachedPrevCounts)

  // Clear notification counts
  const clearNewTopics = useCallback(() => {
    setState(s => ({ ...s, newTopicsCount: 0 }))
  }, [])

  const clearNewContacts = useCallback(() => {
    setState(s => ({ ...s, newContactsCount: 0 }))
  }, [])

  const clearNewMessages = useCallback(() => {
    setState(s => ({ ...s, newMessagesCount: 0 }))
  }, [])

  // Listen to bridge events
  useEffect(() => {
    const cleanups: Array<(() => void) | void> = []

    // Connection state changes
    cleanups.push(bridge.on(Events.BAILEYS_CONNECTION_CHANGED, (data: any) => {
      setState(s => ({
        ...s,
        connected: data.connected,
        syncing: data.connected ? s.syncing : false
      }))
    }))

    // Sync stats updates
    let lastSyncStatsLog = 0
    cleanups.push(bridge.on(Events.BAILEYS_SYNC_STATS, (data: any) => {
      const now = Date.now()
      if (now - lastSyncStatsLog > 5000) {
        console.log('[useWhatsAppSync] Sync stats:', data)
        lastSyncStatsLog = now
      }

      setState(s => {
        const prev = prevCountsRef.current
        const newTopics = Math.max(0, data.chatsCount - prev.topics)
        const newContacts = Math.max(0, data.contactsCount - prev.contacts)
        const newMessages = Math.max(0, data.messagesCount - prev.messages)

        prevCountsRef.current = cachedPrevCounts = {
          topics: data.chatsCount,
          contacts: data.contactsCount,
          messages: data.messagesCount
        }

        return {
          ...s,
          syncStats: data,
          newTopicsCount: s.newTopicsCount + newTopics,
          newContactsCount: s.newContactsCount + newContacts,
          newMessagesCount: s.newMessagesCount + newMessages,
          lastSyncAt: Date.now()
        }
      })
    }))

    // New message received
    cleanups.push(bridge.on(Events.BAILEYS_MESSAGE_RECEIVED, (data: any) => {
      optionsRef.current.onNewTopic?.(data.topicId)
    }))

    // Import progress
    cleanups.push(bridge.on(Events.BAILEYS_IMPORT_PROGRESS, (data: any) => {
      const syncing = data.activeBatches > 0 || data.messagesImported < data.messagesReceived
      setState(s => ({ ...s, syncing, importProgress: data }))
    }))

    return () => {
      cleanups.forEach(cleanup => {
        if (typeof cleanup === 'function') cleanup()
      })
    }
  }, [bridge])

  // Check initial status on mount
  useEffect(() => {
    if (!baileys?.getStatus) return

    baileys.getStatus().then((result: any) => {
      if (result?.connected) {
        setState(s => ({
          ...s,
          connected: true,
          syncStats: {
            contactsCount: result.contactsCount || 0,
            chatsCount: result.chatsCount || 0,
            messagesCount: result.messagesCount || 0,
            earliestMessage: result.earliestMessageAt,
            latestMessage: result.latestMessageAt
          }
        }))
        prevCountsRef.current = cachedPrevCounts = {
          topics: result.chatsCount || 0,
          contacts: result.contactsCount || 0,
          messages: result.messagesCount || 0
        }
      }
    }).catch((err: any) => {
      console.error('[useWhatsAppSync] Failed to get initial status:', err)
    })
  }, [baileys])

  return {
    ...state,
    clearNewTopics,
    clearNewContacts,
    clearNewMessages
  }
}
