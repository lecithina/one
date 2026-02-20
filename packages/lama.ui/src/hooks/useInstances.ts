/**
 * useInstances Hook
 *
 * Provides unified access to instance information (IoM/IoP) via the bridge abstraction.
 * - IoM (Internet of Me): User's own devices
 * - IoP (Internet of People): Contact devices grouped by person
 *
 * Platforms provide their own implementation of the instance bridge methods.
 */

import { useState, useEffect, useCallback } from 'react'
import { useBridge, type InstanceEntry } from '@refinio/ui.core'

export interface UseInstancesReturn {
  /** IoM - user's own devices (trustLevel === 'self') */
  myInstances: InstanceEntry[]
  /** IoP - contact devices grouped by personId */
  contactInstances: Record<string, InstanceEntry[]>
  /** This device */
  localInstance: InstanceEntry | null
  /** Loading state */
  isLoading: boolean
  /** Error state */
  error: Error | null
  /** Manually refresh instance data */
  refresh: () => Promise<void>
}

/**
 * Hook to access instance information across IoM and IoP
 *
 * @returns Instance data, loading state, error, and refresh function
 */
export function useInstances(): UseInstancesReturn {
  const bridge = useBridge()
  const [myInstances, setMyInstances] = useState<InstanceEntry[]>([])
  const [contactInstances, setContactInstances] = useState<Record<string, InstanceEntry[]>>({})
  const [localInstance, setLocalInstance] = useState<InstanceEntry | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  const refresh = useCallback(async () => {
    // Check if bridge supports instance operations
    if (!bridge.getMyInstances || !bridge.getContactInstances || !bridge.getLocalInstance) {
      // Bridge doesn't support instances - that's fine, just return empty
      setMyInstances([])
      setContactInstances({})
      setLocalInstance(null)
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      // Fetch all instance data in parallel
      const [my, contacts, local] = await Promise.all([
        bridge.getMyInstances(),
        bridge.getContactInstances(),
        bridge.getLocalInstance()
      ])

      setMyInstances(my)
      setContactInstances(contacts)
      setLocalInstance(local)
    } catch (err) {
      console.error('[useInstances] Error loading instances:', err)
      setError(err instanceof Error ? err : new Error(String(err)))
    } finally {
      setIsLoading(false)
    }
  }, [bridge])

  // Initial load
  useEffect(() => {
    refresh()
  }, [refresh])

  // Subscribe to instance changes via bridge
  useEffect(() => {
    if (!bridge.onInstancesChanged) {
      return
    }

    const unsubscribe = bridge.onInstancesChanged(() => {
      refresh()
    })

    return () => {
      unsubscribe?.()
    }
  }, [bridge, refresh])

  // Also listen for connection events (fallback for bridges without onInstancesChanged)
  useEffect(() => {
    const handleConnectionChange = () => {
      refresh()
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('connections:changed', handleConnectionChange)
      return () => {
        window.removeEventListener('connections:changed', handleConnectionChange)
      }
    }
  }, [refresh])

  return {
    myInstances,
    contactInstances,
    localInstance,
    isLoading,
    error,
    refresh
  }
}
