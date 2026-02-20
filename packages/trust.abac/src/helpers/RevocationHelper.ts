/**
 * RevocationHelper - Simple functions for revoking trust
 *
 * Provides easy-to-use functions for common revocation operations,
 * wrapping the more complex RevocationService.
 *
 * @example
 * ```typescript
 * import { revokeUserTrust, createRevocationHelper } from '@refinio/trust.abac';
 *
 * // Quick revocation using helper
 * const result = await revokeUserTrust({
 *   localPersonId: myPersonId,
 *   remotePersonId: targetPersonId,
 *   findCertificate: async (subject) => { ... },
 *   storeCertificate: async (cert) => storeVersionedObject(cert),
 *   removeAccess: async (params) => createAccess([{ ...params, mode: REMOVE }]),
 *   reason: 'User removed from contacts'
 * });
 *
 * if (result.success) {
 *   console.log(`Revoked access: ${result.accessRemoved} objects affected`);
 * }
 * ```
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { AccessCertificate } from '../recipes/AccessCertificate.js';
import { RevocationService, type RevocationResult, type RevocationServiceConfig } from '../services/RevocationService.js';

/**
 * Configuration for quick user revocation
 */
export interface RevokeUserConfig {
  /** Local person ID (the revoker) */
  localPersonId: SHA256IdHash<Person>;

  /** Remote person ID (the one being revoked) */
  remotePersonId: SHA256IdHash<Person>;

  /** Find certificate for subject */
  findCertificate: (subject: SHA256IdHash<Person>) => Promise<{
    hash: SHA256Hash;
    cert: AccessCertificate;
  } | undefined>;

  /** Store certificate */
  storeCertificate: (cert: AccessCertificate) => Promise<{ hash: SHA256Hash }>;

  /** Load certificate by hash */
  loadCertificate?: (hash: SHA256Hash) => Promise<AccessCertificate | undefined>;

  /** Remove access (called to cascade remove Access objects) */
  removeAccess: (params: {
    objectId?: SHA256Hash | SHA256IdHash<any>;
    personId: SHA256IdHash<Person>;
  }) => Promise<void>;

  /** Optional reason for revocation */
  reason?: string;

  /** Enable debug logging */
  debug?: boolean;
}

/**
 * Revoke trust in a user with a simple function call.
 *
 * This is the easiest way to revoke access - just provide the required
 * callbacks and the user to revoke.
 *
 * @param config Revocation configuration
 * @returns Revocation result
 */
export async function revokeUserTrust(config: RevokeUserConfig): Promise<RevocationResult> {
  const {
    localPersonId,
    remotePersonId,
    findCertificate,
    storeCertificate,
    loadCertificate,
    removeAccess,
    reason,
    debug
  } = config;

  const service = new RevocationService({
    myPersonId: localPersonId,
    findCertificateBySubject: findCertificate,
    storeCertificate,
    loadCertificate: loadCertificate || (async () => undefined),
    removeAccess,
    debug
  });

  return service.revokeUser(remotePersonId, reason);
}

/**
 * Create a reusable revocation helper bound to dependencies.
 *
 * Use this when you need to revoke multiple users with the same
 * configuration.
 */
export function createRevocationHelper(
  config: Omit<RevocationServiceConfig, 'findCertificateBySubject'> & {
    findCertificateBySubject: (subject: SHA256IdHash<Person>) => Promise<{
      hash: SHA256Hash;
      cert: AccessCertificate;
    } | undefined>;
  }
): {
  revokeUser: (subject: SHA256IdHash<Person>, reason?: string) => Promise<RevocationResult>;
  revokeContext: (subject: SHA256IdHash<Person>, contexts: string[], reason?: string) => Promise<RevocationResult>;
  downgradeTrust: (subject: SHA256IdHash<Person>, newLevel: 'low' | 'ignore', reason?: string) => Promise<RevocationResult>;
  isRevoked: (subject: SHA256IdHash<Person>) => Promise<boolean>;
} {
  const service = new RevocationService(config);

  return {
    revokeUser: (subject, reason) => service.revokeUser(subject, reason),
    revokeContext: (subject, contexts, reason) => service.revokeContext(subject, contexts, reason),
    downgradeTrust: (subject, newLevel, reason) => service.downgradeTrust(subject, newLevel, reason),
    isRevoked: (subject) => service.isRevoked(subject)
  };
}
