/**
 * Helper functions for creating policy supplies
 */

import type { Supply } from '@refinio/one.models-exp/lib/recipes/MatchingRecipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { PolicyAction, RateLimitConfig } from '../types/decision.js';
import type { CallerTypeHash, EntryPointHash } from '../types/registration.js';
import { encodePolicyMatch } from '../engine/matching.js';

/**
 * Parameters for creating a policy supply
 */
export interface CreatePolicySupplyParams {
  /** Owner identity hash */
  ownerId: SHA256IdHash;

  /** Priority (higher = evaluated first) */
  priority: number;

  /** Action to take */
  action: PolicyAction;

  /** Allowed caller types (undefined = any) */
  callerTypes?: CallerTypeHash[];

  /** Allowed entry points (undefined = any) */
  entryPoints?: EntryPointHash[];

  /** Plan patterns (undefined = any) */
  plans?: string[];

  /** Method patterns (undefined = any) */
  methods?: string[];

  /** Rate limit config (if action is 'rate-limit') */
  rateLimit?: RateLimitConfig;
}

/**
 * Create a policy supply object
 */
export function createPolicySupply(params: CreatePolicySupplyParams): Supply {
  return {
    $type$: 'Supply',
    identity: params.ownerId,
    match: encodePolicyMatch({
      priority: params.priority,
      action: params.action,
      callerTypes: params.callerTypes,
      entryPoints: params.entryPoints,
      plans: params.plans,
      methods: params.methods,
      rateLimit: params.rateLimit
    }),
    isActive: true,
    timestamp: Date.now()
  };
}

/**
 * Base policy supplies - system and internal access
 * Consumers should extend with their domain-specific supplies
 */
export function createBaseSupplies(systemOwnerId: SHA256IdHash, systemCallerType: CallerTypeHash, internalEntryPoint: EntryPointHash): Supply[] {
  return [
    // System calls - full access (highest priority)
    createPolicySupply({
      ownerId: systemOwnerId,
      priority: 1000,
      action: 'allow',
      callerTypes: [systemCallerType]
    }),

    // Internal calls - full access
    createPolicySupply({
      ownerId: systemOwnerId,
      priority: 990,
      action: 'allow',
      entryPoints: [internalEntryPoint]
    })
  ];
}
