/**
 * AccessPolicy Recipe
 *
 * Owner-defined access rules. Combined with hardcoded defaults.
 * Rules specify minimum trust level required for resource types.
 */

import type { Recipe, Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { PolicyRule } from '../types/filter-types.js';

/**
 * AccessPolicy - owner-defined access rules.
 *
 * Rules are stored as JSON string for ONE.core compatibility.
 */
export interface AccessPolicy {
  $type$: 'AccessPolicy';

  /** Stable ID for versioning */
  id: string;

  /** Who owns this policy */
  owner: SHA256IdHash<Person>;

  /** Policy rules (JSON-encoded PolicyRule[]) */
  rules: string;

  /** When this policy was last updated */
  updatedAt: number;
}

/**
 * Get policy rules from policy (parses JSON).
 */
export function getPolicyRules(policy: AccessPolicy): PolicyRule[] {
  try {
    return JSON.parse(policy.rules);
  } catch {
    return [];
  }
}

/**
 * Default policies that apply when no owner policy matches.
 * Specifies minimum trust level required for each resource type.
 */
export const DEFAULT_POLICY_RULES: PolicyRule[] = [
  // Messages sync at low trust (public feed). Private channels use Access grants.
  {
    resource: { type: 'Message' },
    required: { trustLevel: 'low' }
  },
  // TopicMessage (chat messages) sync at low trust. Access control is per-channel.
  {
    resource: { type: 'TopicMessage' },
    required: { trustLevel: 'low' }
  },
  // Profile is readable with low trust
  {
    resource: { type: 'Profile' },
    required: { trustLevel: 'low' }
  },
  // Person objects are readable with low trust
  {
    resource: { type: 'Person' },
    required: { trustLevel: 'low' }
  },
  // Keys are readable with low trust (needed for encryption)
  {
    resource: { type: 'Keys' },
    required: { trustLevel: 'low' }
  },
  // Health data requires me level (own devices only)
  {
    resource: { type: 'HealthData' },
    required: { trustLevel: 'me' }
  },
  // Certificates propagate freely (needed for trust chains)
  {
    resource: { type: 'AccessCertificate' },
    required: { trustLevel: 'low' }
  },
  // Channel info needs trusted level
  {
    resource: { type: 'ChannelInfo' },
    required: { trustLevel: 'trusted' }
  },
  // Topic needs trusted level
  {
    resource: { type: 'Topic' },
    required: { trustLevel: 'trusted' }
  }
];

export const AccessPolicyRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'AccessPolicy',
  rule: [
    {
      itemprop: 'id',
      itemtype: { type: 'string' },
      isId: true
    },
    {
      itemprop: 'owner',
      itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) }
    },
    {
      itemprop: 'rules',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'updatedAt',
      itemtype: { type: 'number' }
    }
  ]
};
