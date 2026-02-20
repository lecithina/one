/**
 * EffectiveAccess Recipe
 *
 * Materialized cache of computed access rights.
 * Recomputed when certificates change, not at query time.
 * Local-only - never syncs.
 */

import type { Recipe, Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { TrustLevel } from '../types/filter-types.js';
import { trustLevelMeetsDemand } from '../types/filter-types.js';

/**
 * EffectiveAccess - pre-computed access rights for a subject.
 *
 * This is the fast-path lookup for sync filtering decisions.
 * Access is determined by trust level (supply) meeting resource demand.
 */
export interface EffectiveAccess {
  $type$: 'EffectiveAccess';

  /** Stable ID (the subject person ID) */
  id: string;

  /** Who this access is for */
  subject: SHA256IdHash<Person>;

  /** Effective trust level (supply) */
  trustLevel: TrustLevel;

  /** Contexts this access applies to (JSON-encoded array) */
  contexts: string;

  /** Whether delegation is allowed (chain can extend through this) */
  delegationAllowed: boolean;

  /** When this was computed */
  computedAt: number;

  /** Certificate hashes this computation is based on (JSON-encoded) */
  basedOn: string;

  /** Chain depth: 0 = direct certificate, >0 = transitive */
  chainDepth: number;

  /** How access was determined */
  source: 'direct' | 'transitive' | 'override';
}

/**
 * Get contexts from effective access (parses JSON).
 */
export function getContexts(effective: EffectiveAccess): string[] {
  try {
    return JSON.parse(effective.contexts);
  } catch {
    return [];
  }
}

/**
 * Get basedOn hashes from effective access (parses JSON).
 */
export function getBasedOn(effective: EffectiveAccess): string[] {
  try {
    return JSON.parse(effective.basedOn);
  } catch {
    return [];
  }
}

/**
 * Check if effective access grants access for a context at a demanded trust level.
 */
export function hasAccess(
  effective: EffectiveAccess,
  context: string,
  demandedTrustLevel: TrustLevel
): boolean {
  // Check trust level meets demand
  if (!trustLevelMeetsDemand(effective.trustLevel, demandedTrustLevel)) {
    return false;
  }

  const contexts = getContexts(effective);

  // Check wildcard
  if (contexts.includes('*')) {
    return true;
  }

  // Check specific context
  if (contexts.includes(context)) {
    return true;
  }

  // Check context prefix patterns (e.g., supply 'chat:*' matches demand 'chat:abc123')
  for (const pattern of contexts) {
    if (pattern.endsWith(':*')) {
      const prefix = pattern.slice(0, -1);
      if (context.startsWith(prefix)) {
        return true;
      }
    }
  }

  // Reverse: demand 'chat:*' is satisfied if peer has any specific chat context
  if (context.endsWith(':*')) {
    const prefix = context.slice(0, -1);
    if (contexts.some(c => c.startsWith(prefix))) {
      return true;
    }
  }

  return false;
}

/**
 * Create an empty/denied effective access.
 */
export function createDeniedAccess(subject: SHA256IdHash<Person>): EffectiveAccess {
  return {
    $type$: 'EffectiveAccess',
    id: subject,
    subject,
    trustLevel: 'ignore',
    contexts: '[]',
    delegationAllowed: false,
    computedAt: Date.now(),
    basedOn: '[]',
    chainDepth: 0,
    source: 'direct'
  };
}

export const EffectiveAccessRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'EffectiveAccess',
  rule: [
    {
      itemprop: 'id',
      itemtype: { type: 'string' },
      isId: true
    },
    {
      itemprop: 'subject',
      itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) }
    },
    {
      itemprop: 'trustLevel',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'contexts',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'delegationAllowed',
      itemtype: { type: 'boolean' }
    },
    {
      itemprop: 'computedAt',
      itemtype: { type: 'number' }
    },
    {
      itemprop: 'basedOn',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'chainDepth',
      itemtype: { type: 'number' }
    },
    {
      itemprop: 'source',
      itemtype: { type: 'string' }
    }
  ]
};
