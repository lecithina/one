/**
 * RevocationService - Certificate revocation with access cascade
 *
 * Handles the full lifecycle of revoking trust:
 * 1. Create revocation certificate (expiresAt in the past)
 * 2. Find all Access objects linked to the certificate
 * 3. Remove those Access rights
 * 4. Update CertificateIndex
 * 5. Emit events for monitoring
 *
 * @example
 * ```typescript
 * const revocationService = new RevocationService({
 *   myPersonId,
 *   storeCertificate: (cert) => storeVersionedObject(cert),
 *   loadCertificate: (hash) => getObject(hash),
 *   findCertificateBySubject: (subject) => findCertForSubject(subject),
 *   removeAccess: (accessParams) => createAccess([{ ...accessParams, mode: REMOVE }]),
 *   certIndex
 * });
 *
 * // Revoke trust in a user
 * const result = await revocationService.revokeUser(remotePersonId, 'User requested removal');
 * console.log(`Revoked: ${result.accessRemoved} access objects removed`);
 * ```
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { AccessCertificate } from '../recipes/AccessCertificate.js';
import { createRevocationCertificate, isCertificateValid } from '../recipes/AccessCertificate.js';
import type { CertificateIndex } from './CertificateIndex.js';
import { makeCertificateId } from '../types/filter-types.js';

/**
 * Access object info for removal
 */
export interface AccessInfo {
  hash: SHA256Hash;
  objectId?: SHA256Hash | SHA256IdHash<any>;
  personId?: SHA256IdHash<Person>;
}

/**
 * RevocationService configuration
 */
export interface RevocationServiceConfig {
  /** Current user's person ID (the issuer) */
  myPersonId: SHA256IdHash<Person>;

  /** Store a certificate (creates new version for revocation) */
  storeCertificate: (cert: AccessCertificate) => Promise<{ hash: SHA256Hash; idHash?: SHA256IdHash<any> }>;

  /** Load a certificate by hash */
  loadCertificate: (hash: SHA256Hash) => Promise<AccessCertificate | undefined>;

  /** Find the current certificate for a subject (by idHash/subject lookup) */
  findCertificateBySubject: (subject: SHA256IdHash<Person>) => Promise<{
    hash: SHA256Hash;
    cert: AccessCertificate;
  } | undefined>;

  /** Load an Access object by hash */
  loadAccess?: (hash: SHA256Hash) => Promise<AccessInfo | undefined>;

  /** Remove access rights (reverse of createAccess) */
  removeAccess: (params: {
    objectId?: SHA256Hash | SHA256IdHash<any>;
    personId: SHA256IdHash<Person>;
  }) => Promise<void>;

  /** Certificate index for tracking */
  certIndex?: CertificateIndex;

  /** Enable debug logging */
  debug?: boolean;
}

/**
 * Result of a revocation operation
 */
export interface RevocationResult {
  /** Whether revocation was successful */
  success: boolean;

  /** The revoked subject */
  subject: SHA256IdHash<Person>;

  /** Hash of the revocation certificate */
  revocationCertHash?: SHA256Hash;

  /** Number of Access objects that were removed */
  accessRemoved: number;

  /** Hashes of removed Access objects */
  removedAccessHashes: SHA256Hash[];

  /** Reason for revocation */
  reason?: string;

  /** Error message if failed */
  error?: string;

  /** Timestamp of revocation */
  revokedAt: number;
}

/**
 * RevocationService handles certificate revocation with access cascade.
 */
export class RevocationService {
  private config: RevocationServiceConfig;

  constructor(config: RevocationServiceConfig) {
    this.config = config;
  }

  /**
   * Revoke trust in a user and cascade to remove all granted access.
   *
   * This is the main entry point for ending trust in a user:
   * 1. Creates a revocation certificate (new version with past expiresAt)
   * 2. Finds all Access objects linked to the old certificate
   * 3. Removes those Access rights
   * 4. Updates the CertificateIndex
   *
   * @param subject The person to revoke trust for
   * @param reason Optional reason for revocation (for audit)
   * @returns Revocation result with details
   */
  async revokeUser(
    subject: SHA256IdHash<Person>,
    reason?: string
  ): Promise<RevocationResult> {
    const startTime = Date.now();
    this.log(`Starting revocation for ${subject.substring(0, 8)}... (reason: ${reason || 'none'})`);

    try {
      // Step 1: Find the current certificate for this subject
      const existingCert = await this.config.findCertificateBySubject(subject);

      if (!existingCert) {
        this.log(`No existing certificate found for ${subject.substring(0, 8)}...`);
        return {
          success: false,
          subject,
          accessRemoved: 0,
          removedAccessHashes: [],
          reason,
          error: 'No existing certificate found',
          revokedAt: startTime
        };
      }

      // Check if already revoked
      if (!isCertificateValid(existingCert.cert)) {
        this.log(`Certificate already revoked for ${subject.substring(0, 8)}...`);
        return {
          success: true,
          subject,
          revocationCertHash: existingCert.hash,
          accessRemoved: 0,
          removedAccessHashes: [],
          reason: 'Already revoked',
          revokedAt: startTime
        };
      }

      // Step 2: Create revocation certificate
      const revocationCert = createRevocationCertificate(existingCert.cert);
      const result = await this.config.storeCertificate(revocationCert);
      const revocationCertHash = result.hash;

      this.log(`Created revocation certificate: ${revocationCertHash.substring(0, 8)}...`);

      // Step 3: Find and remove Access objects linked to the old certificate
      const removedAccessHashes: SHA256Hash[] = [];

      if (this.config.certIndex) {
        // Use CertificateIndex to find linked Access objects
        const accessHashes = await this.config.certIndex.getAccessForCert(existingCert.hash);

        this.log(`Found ${accessHashes.length} Access objects linked to certificate`);

        for (const accessHash of accessHashes) {
          try {
            // Load access details if loader is provided
            const accessInfo = this.config.loadAccess
              ? await this.config.loadAccess(accessHash)
              : undefined;

            // Remove access for this subject
            await this.config.removeAccess({
              objectId: accessInfo?.objectId,
              personId: subject
            });

            removedAccessHashes.push(accessHash);

            // Update index
            this.config.certIndex.onAccessRemoved(accessHash);

            this.log(`Removed access: ${accessHash.substring(0, 8)}...`);
          } catch (accessError) {
            this.log(`Failed to remove access ${accessHash.substring(0, 8)}...: ${(accessError as Error).message}`);
            // Continue with other access objects
          }
        }

        // Notify index of certificate revocation
        await this.config.certIndex.onCertificateUpdated(revocationCertHash, existingCert.hash);
      }

      // Step 4: Remove general access for this person (catch-all)
      try {
        await this.config.removeAccess({ personId: subject });
        this.log(`Removed general access for ${subject.substring(0, 8)}...`);
      } catch (generalError) {
        this.log(`Failed to remove general access: ${(generalError as Error).message}`);
      }

      const elapsed = Date.now() - startTime;
      this.log(`Revocation completed in ${elapsed}ms: ${removedAccessHashes.length} access objects removed`);

      return {
        success: true,
        subject,
        revocationCertHash,
        accessRemoved: removedAccessHashes.length,
        removedAccessHashes,
        reason,
        revokedAt: Date.now()
      };

    } catch (error) {
      this.log(`Revocation failed: ${(error as Error).message}`);
      return {
        success: false,
        subject,
        accessRemoved: 0,
        removedAccessHashes: [],
        reason,
        error: (error as Error).message,
        revokedAt: Date.now()
      };
    }
  }

  /**
   * Revoke access to a specific context only.
   *
   * Instead of fully revoking the user, this updates the certificate
   * to exclude specific contexts.
   *
   * @param subject The person to modify access for
   * @param contextsToRevoke Contexts to remove from their access
   * @param reason Optional reason for the change
   */
  async revokeContext(
    subject: SHA256IdHash<Person>,
    contextsToRevoke: string[],
    reason?: string
  ): Promise<RevocationResult> {
    this.log(`Revoking contexts ${contextsToRevoke.join(', ')} for ${subject.substring(0, 8)}...`);

    try {
      // Find current certificate
      const existingCert = await this.config.findCertificateBySubject(subject);

      if (!existingCert) {
        return {
          success: false,
          subject,
          accessRemoved: 0,
          removedAccessHashes: [],
          error: 'No existing certificate found',
          revokedAt: Date.now()
        };
      }

      // Parse current contexts
      let currentContexts: string[];
      try {
        currentContexts = JSON.parse(existingCert.cert.contexts);
      } catch {
        currentContexts = [];
      }

      // Remove specified contexts
      const newContexts = currentContexts.filter(ctx => !contextsToRevoke.includes(ctx));

      // If no contexts remain, do full revocation
      if (newContexts.length === 0) {
        return this.revokeUser(subject, reason || 'All contexts revoked');
      }

      // Create updated certificate with remaining contexts
      const updatedCert: AccessCertificate = {
        ...existingCert.cert,
        contexts: JSON.stringify(newContexts),
        issuedAt: Date.now()
      };

      const result = await this.config.storeCertificate(updatedCert);

      this.log(`Updated certificate to remove contexts: ${result.hash.substring(0, 8)}...`);

      return {
        success: true,
        subject,
        revocationCertHash: result.hash,
        accessRemoved: 0,
        removedAccessHashes: [],
        reason,
        revokedAt: Date.now()
      };

    } catch (error) {
      return {
        success: false,
        subject,
        accessRemoved: 0,
        removedAccessHashes: [],
        error: (error as Error).message,
        revokedAt: Date.now()
      };
    }
  }

  /**
   * Downgrade trust level for a subject.
   *
   * @param subject The person to downgrade
   * @param newTrustLevel The new (lower) trust level
   * @param reason Optional reason
   */
  async downgradeTrust(
    subject: SHA256IdHash<Person>,
    newTrustLevel: 'low' | 'ignore',
    reason?: string
  ): Promise<RevocationResult> {
    this.log(`Downgrading trust to ${newTrustLevel} for ${subject.substring(0, 8)}...`);

    if (newTrustLevel === 'ignore') {
      return this.revokeUser(subject, reason);
    }

    try {
      const existingCert = await this.config.findCertificateBySubject(subject);

      if (!existingCert) {
        return {
          success: false,
          subject,
          accessRemoved: 0,
          removedAccessHashes: [],
          error: 'No existing certificate found',
          revokedAt: Date.now()
        };
      }

      // Create certificate with lower trust level
      const downgradedCert: AccessCertificate = {
        ...existingCert.cert,
        trustLevel: newTrustLevel,
        delegationAllowed: false,
        issuedAt: Date.now()
      };

      const result = await this.config.storeCertificate(downgradedCert);

      this.log(`Downgraded certificate: ${result.hash.substring(0, 8)}...`);

      return {
        success: true,
        subject,
        revocationCertHash: result.hash,
        accessRemoved: 0,
        removedAccessHashes: [],
        reason,
        revokedAt: Date.now()
      };

    } catch (error) {
      return {
        success: false,
        subject,
        accessRemoved: 0,
        removedAccessHashes: [],
        error: (error as Error).message,
        revokedAt: Date.now()
      };
    }
  }

  /**
   * Check if a subject has been revoked.
   */
  async isRevoked(subject: SHA256IdHash<Person>): Promise<boolean> {
    const existingCert = await this.config.findCertificateBySubject(subject);
    if (!existingCert) return true; // No cert = no access
    return !isCertificateValid(existingCert.cert);
  }

  private log(message: string): void {
    if (this.config.debug) {
      console.log(`[RevocationService] ${message}`);
    }
  }
}
