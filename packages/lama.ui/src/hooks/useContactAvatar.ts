/**
 * useContactAvatar Hook
 *
 * Loads contact avatars via the bridge abstraction.
 * Platforms provide their own implementation of getContactAvatar.
 */

import { useState, useEffect, useCallback } from 'react'
import { useBridge } from '@refinio/ui.core'

interface AvatarData {
  url: string | null
  loading: boolean
  error: string | null
  refresh: () => void
}

/**
 * Hook to get a contact's avatar URL via the bridge
 *
 * @param personId - The person's ID hash
 * @returns Avatar URL, loading state, and error
 */
export function useContactAvatar(personId: string | null): AvatarData {
  const bridge = useBridge()
  const [url, setUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadAvatar = useCallback(async () => {
    if (!personId) {
      setUrl(null)
      setLoading(false)
      setError(null)
      return
    }

    // Check if bridge supports avatar operations
    if (!bridge.getContactAvatar) {
      // Bridge doesn't support avatars - that's fine, just return null
      setUrl(null)
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const result = await bridge.getContactAvatar(personId)
      setUrl(result.url)
      setError(result.error)
    } catch (err) {
      console.error('[useContactAvatar] Error loading avatar:', err)
      setError(err instanceof Error ? err.message : 'Failed to load avatar')
      setUrl(null)
    } finally {
      setLoading(false)
    }
  }, [personId, bridge])

  useEffect(() => {
    loadAvatar()
  }, [loadAvatar])

  // Listen for avatar update events
  useEffect(() => {
    const handleAvatarUpdate = () => {
      if (personId) {
        loadAvatar()
      }
    }

    // Listen for profile/avatar updates
    if (typeof window !== 'undefined') {
      window.addEventListener('contacts:updated', handleAvatarUpdate)
      window.addEventListener('avatar:updated', handleAvatarUpdate)
      return () => {
        window.removeEventListener('contacts:updated', handleAvatarUpdate)
        window.removeEventListener('avatar:updated', handleAvatarUpdate)
      }
    }
  }, [personId, loadAvatar])

  return {
    url,
    loading,
    error,
    refresh: loadAvatar
  }
}
