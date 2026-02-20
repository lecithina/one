/**
 * AccessCertificate Recipe
 *
 * Signed, versioned certificate granting access to a subject.
 * Revocation is achieved by posting a new version with expiresAt in the past.
 */

import type { Recipe, Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { TrustLevel, CertificateId } from '../types/filter-types.js';

/**
 * AccessCertificate - grants access from issuer to subject.
 *
 * Attributes are flattened into the certificate for ONE.core compatibility.
 */
export interface AccessCertificate {
  $type$: 'AccessCertificate';

  /** Stable ID for versioning (format: "{issuer}:{subject}") */
  id: CertificateId;

  /** Who is granted access */
  subject: SHA256IdHash<Person>;

  /** Trust level granted */
  trustLevel: TrustLevel;

  /** Contexts this grant applies to (JSON-encoded array) */
  contexts: string;

  /** Whether the subject can issue certificates to others (chain extension) */
  delegationAllowed: boolean;

  /** When this certificate was issued (ms since epoch) */
  issuedAt: number;

  /** When this certificate expires (ms since epoch). Revocation = past date. */
  expiresAt?: number;
}

/**
 * Check if a certificate is currently valid.
 */
export function isCertificateValid(cert: AccessCertificate, now: number = Date.now()): boolean {
  if (cert.expiresAt !== undefined && cert.expiresAt <= now) {
    return false;
  }
  return cert.trustLevel !== 'ignore';
}

/**
 * Get contexts from certificate (parses JSON).
 */
export function getCertificateContexts(cert: AccessCertificate): string[] {
  try {
    return JSON.parse(cert.contexts);
  } catch {
    return [];
  }
}

/**
 * Create a revocation certificate (new version that's immediately expired).
 */
export function createRevocationCertificate(
  originalCert: AccessCertificate
): AccessCertificate {
  const now = Date.now();
  return {
    $type$: 'AccessCertificate',
    id: originalCert.id,
    subject: originalCert.subject,
    trustLevel: 'ignore',
    contexts: '[]',
    delegationAllowed: false,
    issuedAt: now,
    expiresAt: now // Immediately expired
  };
}

export const AccessCertificateRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'AccessCertificate',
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
      itemprop: 'issuedAt',
      itemtype: { type: 'number' }
    },
    {
      itemprop: 'expiresAt',
      optional: true,
      itemtype: { type: 'number' }
    }
  ]
};

