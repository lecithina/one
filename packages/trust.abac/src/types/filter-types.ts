/**
 * Trust ABAC Type Definitions
 *
 * ABAC (Attribute-Based Access Control) types for certificate-based access.
 * TrustLevel is imported from trust.core as the single source of truth.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

// =============================================================================
// Trust Levels - imported from trust.core (single source of truth)
// =============================================================================

import type { TrustLevel } from '@refinio/trust.core/types/trust-types.js';
import { TRUST_LEVEL_ORDER } from '@refinio/trust.core/types/trust-types.js';

// Re-export for consumers
export type { TrustLevel };
export { TRUST_LEVEL_ORDER };

// =============================================================================
// Trust Level Demand/Supply
// =============================================================================

/**
 * Check if supply meets demand (trust level comparison).
 *
 * This is the core of ABAC filtering:
 * - Objects have a demand (minimum trust level required)
 * - Peers have a supply (their trust level from certificate chain)
 * - If supply >= demand, sync is allowed (both inbound and outbound)
 *
 * Certificates describe the SOURCE of trust (why we trust someone).
 * Access objects are shortcuts that grant access to specific objects.
 */
export function trustLevelMeetsDemand(supply: TrustLevel, demand: TrustLevel): boolean {
  return TRUST_LEVEL_ORDER[supply] >= TRUST_LEVEL_ORDER[demand];
}

/**
 * Check if a trust level grants any access at all.
 */
export function hasAnyAccess(level: TrustLevel): boolean {
  return TRUST_LEVEL_ORDER[level] > TRUST_LEVEL_ORDER['unknown'];
}


// =============================================================================
// Access Attributes
// =============================================================================

/**
 * Attributes granted by an AccessCertificate.
 */
export interface AccessAttributes {
  /** Trust level granted */
  trustLevel: TrustLevel;

  /**
   * Contexts this grant applies to.
   * - ['*'] = all contexts
   * - ['chat:*'] = all chat contexts
   * - ['chat:abc123'] = specific context
   */
  contexts: string[];

  /** Whether the subject can issue certificates to others (chain extension) */
  delegationAllowed: boolean;
}

// =============================================================================
// Policy Types
// =============================================================================

/**
 * Matches resources for policy evaluation.
 */
export interface ResourceMatcher {
  /** ONE object type (e.g., 'Message', 'Profile') */
  type?: string;

  /** Context pattern (glob-style: 'chat:*') */
  context?: string;

  /** Resource owner: 'self', 'any', or specific person ID */
  owner?: 'self' | 'any' | string;
}

/**
 * Required attributes for a policy rule.
 */
export interface AttributeMatcher {
  /** Minimum trust level required */
  trustLevel?: TrustLevel;

  /** Required contexts (resource context must be in subject's contexts) */
  contexts?: string[];
}

/**
 * A single policy rule.
 */
export interface PolicyRule {
  /** Which resources this rule applies to */
  resource: ResourceMatcher;

  /** What attributes are required */
  required: AttributeMatcher;
}

// =============================================================================
// Evaluation Results
// =============================================================================

/**
 * Result of evaluating access for a subject.
 */
export interface AccessEvaluation {
  /** Whether access is granted */
  granted: boolean;

  /** Effective trust level (supply) */
  trustLevel: TrustLevel;

  /** How access was determined */
  source: 'direct' | 'transitive' | 'denied';

  /** Chain depth (0 = direct, >0 = transitive) */
  chainDepth: number;

  /** Certificates that contributed to this decision */
  basedOn: SHA256Hash[];

  /** Human-readable reason */
  reason: string;
}

/**
 * Result of a filter decision.
 */
export interface FilterDecision {
  /** Whether the operation is allowed */
  allowed: boolean;

  /** Reason for the decision */
  reason: string;

  /** Subject's effective access (if evaluated) */
  evaluation?: AccessEvaluation;
}

// =============================================================================
// Certificate Identifiers
// =============================================================================

/**
 * Unique identifier for a certificate (for versioning).
 * Format: "{issuer}:{subject}" for direct certs
 */
export type CertificateId = string;

/**
 * Generate a certificate ID for a direct certificate.
 */
export function makeCertificateId(
  issuer: SHA256IdHash<Person>,
  subject: SHA256IdHash<Person>
): CertificateId {
  return `${issuer}:${subject}`;
}
