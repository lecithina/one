/**
 * FilterModel - Core certificate management and access computation.
 *
 * Manages the lifecycle of certificates and computes effective access.
 * Access is determined by trust level (supply) meeting resource demand.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { AccessCertificate } from '../recipes/AccessCertificate.js';
import type { EffectiveAccess } from '../recipes/EffectiveAccess.js';
import type { TrustLevel } from '../types/filter-types.js';
import { makeCertificateId } from '../types/filter-types.js';
import { getCertificateContexts } from '../recipes/AccessCertificate.js';
import { ChainResolver, type CertificateLookup, type CertificatesByIssuer } from '../services/ChainResolver.js';

/**
 * FilterModel configuration.
 */
export interface FilterModelConfig {
  /** Current user's person ID */
  myPersonId: SHA256IdHash<Person>;

  /** Maximum chain depth (default: 3) */
  maxDepth?: number;

  /** Store effective access */
  storeEffectiveAccess: (access: EffectiveAccess) => Promise<SHA256Hash<EffectiveAccess>>;

  /** Load effective access */
  loadEffectiveAccess: (subject: SHA256IdHash<Person>) => Promise<EffectiveAccess | undefined>;

  /** Store certificate */
  storeCertificate: (cert: AccessCertificate) => Promise<SHA256Hash<AccessCertificate>>;

  /** Get certificate by issuer and subject */
  getCertificate: CertificateLookup;

  /** Get all certificates issued by a person */
  getCertsByIssuer: CertificatesByIssuer;
}

/**
 * FilterModel manages certificates and computes access.
 */
export class FilterModel {
  private config: FilterModelConfig;
  private chainResolver: ChainResolver;

  constructor(config: FilterModelConfig) {
    this.config = config;
    this.chainResolver = new ChainResolver({ maxDepth: config.maxDepth ?? 3 });
  }

  /**
   * Grant access to a subject by creating a certificate.
   */
  async grantAccess(
    subject: SHA256IdHash<Person>,
    trustLevel: TrustLevel,
    contexts: string[],
    delegationAllowed: boolean
  ): Promise<SHA256Hash<AccessCertificate>> {
    const cert: AccessCertificate = {
      $type$: 'AccessCertificate',
      id: makeCertificateId(this.config.myPersonId, subject),
      subject,
      trustLevel,
      contexts: JSON.stringify(contexts),
      delegationAllowed,
      issuedAt: Date.now()
    };

    const hash = await this.config.storeCertificate(cert);
    await this.recomputeEffectiveAccess(subject);
    return hash;
  }

  /**
   * Revoke access by creating a new certificate version with past expiry.
   */
  async revokeAccess(subject: SHA256IdHash<Person>): Promise<void> {
    const cert: AccessCertificate = {
      $type$: 'AccessCertificate',
      id: makeCertificateId(this.config.myPersonId, subject),
      subject,
      trustLevel: 'ignore',
      contexts: '[]',
      delegationAllowed: false,
      issuedAt: Date.now(),
      expiresAt: Date.now() - 1 // Expired immediately
    };

    await this.config.storeCertificate(cert);
    await this.recomputeEffectiveAccess(subject);
  }

  /**
   * Get effective access for a subject.
   */
  async getEffectiveAccess(subject: SHA256IdHash<Person>): Promise<EffectiveAccess | undefined> {
    return this.config.loadEffectiveAccess(subject);
  }

  /**
   * Recompute effective access for a subject.
   */
  async recomputeEffectiveAccess(subject: SHA256IdHash<Person>): Promise<void> {
    // Try direct certificate first
    const directCert = await this.config.getCertificate(this.config.myPersonId, subject);

    if (directCert) {
      await this.storeAccessFromCertificate(subject, directCert, 0, 'direct');
      return;
    }

    // Try transitive chains
    const chain = await this.chainResolver.findBestChain(
      this.config.myPersonId,
      subject,
      this.config.getCertificate,
      this.config.getCertsByIssuer
    );

    if (chain) {
      await this.storeAccessFromChain(subject, chain);
      return;
    }

    // No access path found
    await this.storeNoAccess(subject);
  }

  private async storeAccessFromCertificate(
    subject: SHA256IdHash<Person>,
    cert: AccessCertificate,
    chainDepth: number,
    source: 'direct' | 'transitive'
  ): Promise<void> {
    const contexts = getCertificateContexts(cert);

    const effective: EffectiveAccess = {
      $type$: 'EffectiveAccess',
      id: subject,
      subject,
      trustLevel: cert.trustLevel,
      contexts: JSON.stringify(contexts),
      delegationAllowed: cert.delegationAllowed,
      computedAt: Date.now(),
      basedOn: '[]',
      chainDepth,
      source
    };

    await this.config.storeEffectiveAccess(effective);
  }

  private async storeAccessFromChain(
    subject: SHA256IdHash<Person>,
    chain: { derivedAttributes: { trustLevel: TrustLevel; contexts: string[]; delegationAllowed: boolean }; depth: number }
  ): Promise<void> {
    const effective: EffectiveAccess = {
      $type$: 'EffectiveAccess',
      id: subject,
      subject,
      trustLevel: chain.derivedAttributes.trustLevel,
      contexts: JSON.stringify(chain.derivedAttributes.contexts),
      delegationAllowed: chain.derivedAttributes.delegationAllowed,
      computedAt: Date.now(),
      basedOn: '[]',
      chainDepth: chain.depth,
      source: 'transitive'
    };

    await this.config.storeEffectiveAccess(effective);
  }

  private async storeNoAccess(subject: SHA256IdHash<Person>): Promise<void> {
    const effective: EffectiveAccess = {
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

    await this.config.storeEffectiveAccess(effective);
  }
}
