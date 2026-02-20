/**
 * FilterPlan - RPC-style interface for platform-specific implementations.
 *
 * Defines the interface that platform bridges implement to expose
 * trust.abac functionality to UI layers.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { AccessCertificate } from '../recipes/AccessCertificate.js';
import type { EffectiveAccess } from '../recipes/EffectiveAccess.js';
import type { TrustLevel } from '../types/filter-types.js';

/**
 * Certificate summary for UI display.
 */
export interface CertificateSummary {
  hash: SHA256Hash<AccessCertificate>;
  subject: SHA256IdHash<Person>;
  subjectName?: string;
  trustLevel: TrustLevel;
  contexts: string[];
  issuedAt: number;
  expiresAt?: number;
  isExpired: boolean;
}

/**
 * Access summary for UI display.
 */
export interface AccessSummary {
  subject: SHA256IdHash<Person>;
  subjectName?: string;
  trustLevel: TrustLevel;
  contexts: string[];
  isDirect: boolean;
  derivedVia?: string[]; // Names of intermediaries
}

/**
 * FilterPlan interface for platform bridges.
 */
export interface FilterPlan {
  /**
   * Grant access to a person.
   */
  grantAccess(
    subject: SHA256IdHash<Person>,
    trustLevel: TrustLevel,
    contexts?: string[]
  ): Promise<SHA256Hash<AccessCertificate>>;

  /**
   * Revoke access from a person.
   */
  revokeAccess(subject: SHA256IdHash<Person>): Promise<void>;

  /**
   * Set local trust override.
   */
  setLocalOverride(
    subject: SHA256IdHash<Person>,
    action: 'grant' | 'revoke' | 'pin',
    trustLevel?: TrustLevel,
    reason?: string
  ): Promise<void>;

  /**
   * Get effective access for a person.
   */
  getEffectiveAccess(subject: SHA256IdHash<Person>): Promise<EffectiveAccess | undefined>;

  /**
   * List all certificates issued by me.
   */
  listIssuedCertificates(): Promise<CertificateSummary[]>;

  /**
   * List all effective access entries.
   */
  listAccessSummaries(): Promise<AccessSummary[]>;

  /**
   * Check if a person has access at a required trust level.
   */
  hasAccess(
    subject: SHA256IdHash<Person>,
    context: string,
    requiredTrustLevel: TrustLevel
  ): Promise<boolean>;
}

/**
 * FilterPlan events for UI updates.
 */
export interface FilterPlanEvents {
  onCertificateChanged: (cert: CertificateSummary) => void;
  onAccessChanged: (access: AccessSummary) => void;
}
