/**
 * useLamaAuth - Platform-agnostic authentication hook
 *
 * Uses Plans for owner ID instead of bridge.getCurrentUser().
 * Leverages existing PlansContext which provides ownerId.
 */

import { usePlans } from '../contexts/PlansContext'

export function useLamaAuth() {
  const plans = usePlans()

  return {
    user: plans.ownerId ? { id: plans.ownerId, name: 'User' } : null,
    loading: false
  }
}
