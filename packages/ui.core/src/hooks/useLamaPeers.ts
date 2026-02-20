/**
 * useLamaPeers - Platform-agnostic peers hook
 *
 * Uses Plans for contact loading instead of bridge directly.
 */

import { useState, useEffect, useCallback } from 'react'
import { usePlans } from '../contexts/PlansContext'
import type { Peer } from '../contexts/BridgeContext'

export function useLamaPeers() {
  const plans = usePlans()
  const [peers, setPeers] = useState<Peer[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadPeers = async () => {
      try {
        setLoading(true)
        const result = await plans.contacts.getContacts()

        if (result.success && result.contacts) {
          const peerList = result.contacts.map((contact: any) => ({
            id: contact.id || contact.personId,
            name: contact.name || 'Unknown',
            connected: true
          }))
          setPeers(peerList)
        }
      } catch (err) {
        console.error('Failed to load peers:', err)
      } finally {
        setLoading(false)
      }
    }

    loadPeers()
  }, [plans])

  const connectToPeer = useCallback(async (peerId: string) => {
    console.warn('[useLamaPeers] connectToPeer not yet implemented')
    return false
  }, [])

  return { peers, loading, connectToPeer }
}
