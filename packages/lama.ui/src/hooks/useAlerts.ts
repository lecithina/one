/**
 * useAlerts Hook
 *
 * Centralized alert state management for the lama application.
 * Aggregates unread counts from:
 * - Chat messages (via useUnreadMessages)
 * - Pending/new contacts
 * - New memory items
 * - New journal entries
 *
 * Returns aggregate total and per-section counts for navigation badges.
 */

import { useState, useEffect, useCallback, useMemo } from 'react'
import { usePlans, useBridge } from '@refinio/ui.core'
import { useUnreadMessages } from './useUnreadMessages'

// Storage key for tracking "last viewed" timestamps per section
const SECTION_VIEWED_KEY = 'lama-section-viewed'

interface SectionViewedState {
  contacts: number
  memory: number
  journal: number
}

export interface AlertCounts {
  /** Chat unread counts */
  chats: {
    /** Total unread messages across all chats */
    total: number
    /** Unread count by topic ID */
    byItem: Record<string, number>
  }
  /** Contact alerts */
  contacts: {
    /** Total contact alerts */
    total: number
    /** Number of pending contact requests */
    pending: number
    /** Number of newly added contacts (since last view) */
    new: number
  }
  /** Memory section alerts */
  memory: {
    /** Number of new memory items since last view */
    total: number
  }
  /** Journal section alerts */
  journal: {
    /** Number of new journal entries since last view */
    total: number
  }
}

export interface UseAlertsReturn {
  /** Alert counts by section */
  counts: AlertCounts
  /** Total unread/new items across all sections */
  totalUnread: number
  /** Mark a section as viewed (clears "new" counts for that section) */
  markSectionViewed: (section: 'chats' | 'contacts' | 'memory' | 'journal') => void
  /** Mark a specific item as read (e.g., a specific chat) */
  markItemRead: (section: string, itemId: string) => void
  /** Mark a specific chat as read (alias for markItemRead('chats', topicId)) */
  markChatRead: (topicId: string) => void
}

/**
 * Load section viewed timestamps from localStorage
 */
function loadSectionViewedState(): SectionViewedState {
  try {
    const stored = localStorage.getItem(SECTION_VIEWED_KEY)
    if (stored) {
      return JSON.parse(stored)
    }
  } catch (e) {
    console.warn('[useAlerts] Failed to load section viewed state:', e)
  }
  return {
    contacts: 0,
    memory: 0,
    journal: 0
  }
}

/**
 * Save section viewed timestamps to localStorage
 */
function saveSectionViewedState(state: SectionViewedState): void {
  try {
    localStorage.setItem(SECTION_VIEWED_KEY, JSON.stringify(state))
  } catch (e) {
    console.warn('[useAlerts] Failed to save section viewed state:', e)
  }
}

export function useAlerts(): UseAlertsReturn {
  const { contacts: contactsPlan, memory, journal } = usePlans()
  const bridge = useBridge()

  // Use the unread messages hook for chat counts
  const { totalUnread: chatTotalUnread, unreadByConversation, markConversationRead, markAllRead } = useUnreadMessages()

  // Section viewed timestamps
  const [sectionViewed, setSectionViewed] = useState<SectionViewedState>(loadSectionViewedState)

  // Contact counts
  const [pendingContactsCount, setPendingContactsCount] = useState(0)
  const [newContactsCount, setNewContactsCount] = useState(0)

  // Memory counts (items created after last view)
  const [newMemoryCount, setNewMemoryCount] = useState(0)

  // Journal counts (entries created after last view)
  const [newJournalCount, setNewJournalCount] = useState(0)

  /**
   * Load pending contacts count
   */
  const loadContactCounts = useCallback(async () => {
    try {
      const response = await contactsPlan.getContacts()
      if (!response.success || !response.contacts) return

      // Count pending contacts (those awaiting approval)
      const pending = response.contacts.filter((c: any) => c.isPending || c.status === 'pending').length

      // Count new contacts (created after last section view)
      const lastViewed = sectionViewed.contacts
      const newContacts = lastViewed > 0
        ? response.contacts.filter((c: any) => {
            const createdAt = c.createdAt || c.timestamp || 0
            return createdAt > lastViewed && !c.isPending
          }).length
        : 0

      setPendingContactsCount(pending)
      setNewContactsCount(newContacts)
    } catch (e) {
      console.error('[useAlerts] Failed to load contact counts:', e)
    }
  }, [contactsPlan, sectionViewed.contacts])

  /**
   * Load memory counts (subjects created after last view)
   */
  const loadMemoryCounts = useCallback(async () => {
    try {
      if (!memory?.listJournal) return

      const response = await memory.listJournal() as any
      const entries = response?.entries || []

      const lastViewed = sectionViewed.memory
      if (lastViewed > 0) {
        const newItems = entries.filter((e: any) => (e.created || 0) > lastViewed).length
        setNewMemoryCount(newItems)
      } else {
        setNewMemoryCount(0)
      }
    } catch (e) {
      // Memory plan might not be available
      console.debug('[useAlerts] Memory counts unavailable:', e)
    }
  }, [memory, sectionViewed.memory])

  /**
   * Load journal entry counts (entries created after last view)
   */
  const loadJournalCounts = useCallback(async () => {
    try {
      if (!journal?.queryAssemblies) return

      const entries = await journal.queryAssemblies({ limit: 500, order: 'desc' })

      const lastViewed = sectionViewed.journal
      if (lastViewed > 0 && Array.isArray(entries)) {
        const newEntries = entries.filter(e => (e.story?.created || 0) > lastViewed).length
        setNewJournalCount(newEntries)
      } else {
        setNewJournalCount(0)
      }
    } catch (e) {
      // Journal plan might not be available
      console.debug('[useAlerts] Journal counts unavailable:', e)
    }
  }, [journal, sectionViewed.journal])

  /**
   * Mark a section as viewed
   */
  const markSectionViewed = useCallback((section: 'chats' | 'contacts' | 'memory' | 'journal') => {
    const now = Date.now()

    if (section === 'chats') {
      // For chats, mark all as read
      markAllRead()
    } else {
      setSectionViewed(prev => {
        const next = { ...prev, [section]: now }
        saveSectionViewedState(next)
        return next
      })

      // Clear the count for this section
      switch (section) {
        case 'contacts':
          setNewContactsCount(0)
          break
        case 'memory':
          setNewMemoryCount(0)
          break
        case 'journal':
          setNewJournalCount(0)
          break
      }
    }
  }, [markAllRead])

  /**
   * Mark a specific item as read
   */
  const markItemRead = useCallback((section: string, itemId: string) => {
    if (section === 'chats') {
      markConversationRead(itemId)
    }
    // Other sections use section-level marking
  }, [markConversationRead])

  /**
   * Mark a specific chat as read (convenience alias)
   */
  const markChatRead = useCallback((topicId: string) => {
    markConversationRead(topicId)
  }, [markConversationRead])

  // Initial load
  useEffect(() => {
    loadContactCounts()
    loadMemoryCounts()
    loadJournalCounts()
  }, [loadContactCounts, loadMemoryCounts, loadJournalCounts])

  // Subscribe to contact updates
  useEffect(() => {
    const handleContactsUpdated = () => {
      loadContactCounts()
    }

    const handleNewPendingContact = () => {
      loadContactCounts()
    }

    const unsubUpdated = bridge.on('contacts:updated', handleContactsUpdated)
    const unsubPending = bridge.on('contacts:pending:new', handleNewPendingContact)
    const unsubAccepted = bridge.on('contacts:accepted', handleContactsUpdated)

    return () => {
      if (typeof unsubUpdated === 'function') unsubUpdated()
      if (typeof unsubPending === 'function') unsubPending()
      if (typeof unsubAccepted === 'function') unsubAccepted()
    }
  }, [bridge, loadContactCounts])

  // Build counts object
  const counts = useMemo<AlertCounts>(() => ({
    chats: {
      total: chatTotalUnread,
      byItem: unreadByConversation
    },
    contacts: {
      total: pendingContactsCount + newContactsCount,
      pending: pendingContactsCount,
      new: newContactsCount
    },
    memory: {
      total: newMemoryCount
    },
    journal: {
      total: newJournalCount
    }
  }), [chatTotalUnread, unreadByConversation, pendingContactsCount, newContactsCount, newMemoryCount, newJournalCount])

  // Calculate total unread across all sections
  const totalUnread = useMemo(() => {
    return counts.chats.total + counts.contacts.total + counts.memory.total + counts.journal.total
  }, [counts])

  return {
    counts,
    totalUnread,
    markSectionViewed,
    markItemRead,
    markChatRead
  }
}
