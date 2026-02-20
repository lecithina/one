/**
 * useEntityResolver - Resolves entity IDs to display names
 *
 * Platform-agnostic hook for resolving entity IDs (contacts, chats, etc.)
 * to human-readable display names. Used by journal entries and other
 * components that need to display entity names from IDs.
 */

import { useState, useEffect, useCallback } from 'react'
import { usePlans } from '../contexts/PlansContext.js'

/** Entity types that can be resolved */
export type EntityType = 'contact' | 'instance' | 'chat' | 'certificate' | 'unknown'

/** Cached contact data for fast lookup */
interface CachedContact {
  id: string
  personId?: string
  name?: string
  displayName?: string
  isAI?: boolean
}

/** Entity resolver function signature */
export type EntityResolver = (entityId: string, entityType: EntityType) => string | undefined

/**
 * Hook to resolve entity IDs to display names
 *
 * Caches contacts on mount and provides synchronous name resolution.
 * Currently supports 'contact' entity type, extensible for others.
 *
 * @returns resolveEntityName function for synchronous name lookup
 *
 * @example
 * const resolveEntityName = useEntityResolver()
 * const name = resolveEntityName(entityId, 'contact') // "John Doe" or undefined
 */
export function useEntityResolver(): EntityResolver {
  const { contacts: contactsPlan } = usePlans()
  const [contactsCache, setContactsCache] = useState<Map<string, CachedContact>>(new Map())

  // Fetch and cache contacts on mount
  useEffect(() => {
    if (!contactsPlan) return

    contactsPlan.getContacts()
      .then((result: any) => {
        const contactsList = result?.contacts || result?.data || (Array.isArray(result) ? result : [])
        const cache = new Map<string, CachedContact>()

        for (const contact of contactsList) {
          const key = contact.personId || contact.id
          cache.set(key, {
            id: contact.id,
            personId: contact.personId,
            name: contact.name,
            displayName: contact.displayName,
            isAI: contact.isAI
          })
        }

        setContactsCache(cache)
      })
      .catch((error) => {
        console.error('[useEntityResolver] Failed to fetch contacts:', error)
      })
  }, [contactsPlan])

  // Resolve entity name from cache
  const resolveEntityName = useCallback((entityId: string, entityType: EntityType): string | undefined => {
    if (entityType === 'contact') {
      const contact = contactsCache.get(entityId)
      return contact?.displayName || contact?.name
    }
    // TODO: Add resolution for other entity types (chat, instance) as needed
    return undefined
  }, [contactsCache])

  return resolveEntityName
}
