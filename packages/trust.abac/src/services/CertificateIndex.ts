/**
 * CertificateIndex - Per-instance index of valid certificates.
 *
 * Provides fast-path lookup for access decisions. Rebuilt lazily
 * or when constraints change (certificate/access modifications).
 *
 * Design principles:
 * - Index is ephemeral (rebuilt from storage, not persisted)
 * - Lazy rebuild on first access after startup
 * - Incremental updates on certificate/access changes
 * - Fast O(1) lookups for common operations
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { AccessCertificate } from '../recipes/AccessCertificate.js';
import type { TrustLevel } from '../types/filter-types.js';
import { trustLevelMeetsDemand } from '../types/filter-types.js';
import { isCertificateValid, getCertificateContexts } from '../recipes/AccessCertificate.js';

/**
 * Callback to load all certificates from storage.
 */
export type LoadAllCertificates = () => Promise<AccessCertificate[]>;

/**
 * Callback to load all Access objects with basedOnCert field.
 */
export type LoadAllAccessWithCert = () => Promise<Array<{
  hash: SHA256Hash;
  basedOnCert: SHA256Hash;
}>>;

/**
 * Callback to load a certificate by hash.
 */
export type LoadCertificate = (hash: SHA256Hash) => Promise<AccessCertificate | undefined>;

/**
 * Certificate index configuration.
 */
export interface CertificateIndexConfig {
  /** Current person's ID (the instance owner) */
  myPersonId: SHA256IdHash<Person>;

  /** Load all certificates from storage */
  loadAllCertificates: LoadAllCertificates;

  /** Load all Access objects that have basedOnCert */
  loadAllAccessWithCert: LoadAllAccessWithCert;

  /** Load a specific certificate by hash */
  loadCertificate: LoadCertificate;

  /** Enable debug logging */
  debug?: boolean;
}

/**
 * Cached certificate data for fast lookup.
 */
export interface CachedCertificate {
  hash: SHA256Hash;
  cert: AccessCertificate;
  trustLevel: TrustLevel;
  contexts: string[];
  delegationAllowed: boolean;
}

/**
 * Index change event types.
 */
export type IndexChangeType =
  | 'cert_added'
  | 'cert_updated'
  | 'cert_revoked'
  | 'cert_expired'
  | 'access_added'
  | 'access_removed'
  | 'full_rebuild';

/**
 * Index change event.
 */
export interface IndexChangeEvent {
  type: IndexChangeType;
  subject?: SHA256IdHash<Person>;
  certHash?: SHA256Hash;
  accessHash?: SHA256Hash;
  timestamp: number;
}

/**
 * Index change listener.
 */
export type IndexChangeListener = (event: IndexChangeEvent) => void;

/**
 * CertificateIndex - Per-instance certificate index.
 *
 * Provides:
 * - Fast lookup of valid certificates by subject
 * - Tracking of Access objects by their authorizing certificate
 * - Automatic invalidation on certificate/access changes
 * - Lazy rebuild from storage
 */
export class CertificateIndex {
  private config: CertificateIndexConfig;

  /** Certs I've issued: subject -> cert hash */
  private issuedCerts: Map<SHA256IdHash<Person>, SHA256Hash> = new Map();

  /** Certs issued to me: issuer -> cert hash */
  private receivedCerts: Map<SHA256IdHash<Person>, SHA256Hash> = new Map();

  /** Valid certs (not expired, not revoked): hash -> cached data */
  private validCerts: Map<SHA256Hash, CachedCertificate> = new Map();

  /** All known certs (including invalid): hash -> cached data */
  private allCerts: Map<SHA256Hash, CachedCertificate> = new Map();

  /** Access objects by cert: cert hash -> access hashes */
  private accessByCert: Map<SHA256Hash, Set<SHA256Hash>> = new Map();

  /** Cert by access: access hash -> cert hash (reverse lookup) */
  private certByAccess: Map<SHA256Hash, SHA256Hash> = new Map();

  /** Last rebuild timestamp */
  private rebuiltAt: number = 0;

  /** Whether index needs rebuild */
  private needsRebuild: boolean = true;

  /** Change listeners */
  private listeners: Set<IndexChangeListener> = new Set();

  constructor(config: CertificateIndexConfig) {
    this.config = config;
  }

  /**
   * Ensure the index is built. Call before any lookup.
   * Safe to call multiple times - only rebuilds if needed.
   */
  async ensureBuilt(): Promise<void> {
    if (this.needsRebuild) {
      await this.rebuild();
    }
  }

  /**
   * Force a full rebuild of the index from storage.
   */
  async rebuild(): Promise<void> {
    this.log('Starting full index rebuild...');
    const startTime = Date.now();

    // Clear existing data
    this.issuedCerts.clear();
    this.receivedCerts.clear();
    this.validCerts.clear();
    this.allCerts.clear();
    this.accessByCert.clear();
    this.certByAccess.clear();

    // Load all certificates
    const certs = await this.config.loadAllCertificates();
    this.log(`Loaded ${certs.length} certificates`);

    for (const cert of certs) {
      await this.indexCertificate(cert);
    }

    // Load all Access objects with basedOnCert
    const accessObjects = await this.config.loadAllAccessWithCert();
    this.log(`Loaded ${accessObjects.length} Access objects with certificates`);

    for (const { hash, basedOnCert } of accessObjects) {
      this.indexAccess(hash, basedOnCert);
    }

    this.rebuiltAt = Date.now();
    this.needsRebuild = false;

    const elapsed = Date.now() - startTime;
    this.log(`Index rebuilt in ${elapsed}ms: ${this.validCerts.size} valid certs, ${this.certByAccess.size} access mappings`);

    this.emit({ type: 'full_rebuild', timestamp: this.rebuiltAt });
  }

  /**
   * Mark index as needing rebuild.
   * Next ensureBuilt() call will trigger rebuild.
   */
  invalidate(): void {
    this.needsRebuild = true;
  }

  /**
   * Get a valid certificate for a subject (someone I've issued a cert to).
   * Returns undefined if no valid cert exists.
   */
  async getCertForSubject(subject: SHA256IdHash<Person>): Promise<CachedCertificate | undefined> {
    await this.ensureBuilt();
    const hash = this.issuedCerts.get(subject);
    if (!hash) return undefined;
    return this.validCerts.get(hash);
  }

  /**
   * Get a valid certificate from an issuer (someone who issued a cert to me).
   * Returns undefined if no valid cert exists.
   */
  async getCertFromIssuer(issuer: SHA256IdHash<Person>): Promise<CachedCertificate | undefined> {
    await this.ensureBuilt();
    const hash = this.receivedCerts.get(issuer);
    if (!hash) return undefined;
    return this.validCerts.get(hash);
  }

  /**
   * Check if a subject has valid access.
   */
  async hasValidCert(subject: SHA256IdHash<Person>): Promise<boolean> {
    const cert = await this.getCertForSubject(subject);
    return cert !== undefined;
  }

  /**
   * Check if a subject has access at a required trust level in a context.
   */
  async hasAccess(
    subject: SHA256IdHash<Person>,
    context: string,
    requiredTrustLevel: TrustLevel
  ): Promise<boolean> {
    const cached = await this.getCertForSubject(subject);
    if (!cached) return false;

    // Check trust level meets requirement
    if (!trustLevelMeetsDemand(cached.trustLevel, requiredTrustLevel)) {
      return false;
    }

    // Check if context matches (exact or wildcard)
    return cached.contexts.includes('*') || cached.contexts.includes(context);
  }

  /**
   * Get all subjects with valid certificates.
   */
  async getValidSubjects(): Promise<SHA256IdHash<Person>[]> {
    await this.ensureBuilt();
    return Array.from(this.issuedCerts.keys()).filter(subject => {
      const hash = this.issuedCerts.get(subject);
      return hash && this.validCerts.has(hash);
    });
  }

  /**
   * Get Access hashes for a certificate.
   */
  async getAccessForCert(certHash: SHA256Hash): Promise<SHA256Hash[]> {
    await this.ensureBuilt();
    const accessSet = this.accessByCert.get(certHash);
    return accessSet ? Array.from(accessSet) : [];
  }

  /**
   * Get the certificate hash for an Access object.
   */
  async getCertForAccess(accessHash: SHA256Hash): Promise<SHA256Hash | undefined> {
    await this.ensureBuilt();
    return this.certByAccess.get(accessHash);
  }

  /**
   * Check if a certificate is valid.
   */
  async isCertValid(certHash: SHA256Hash): Promise<boolean> {
    await this.ensureBuilt();
    return this.validCerts.has(certHash);
  }

  /**
   * Get index statistics.
   */
  async getStats(): Promise<{
    issuedCerts: number;
    receivedCerts: number;
    validCerts: number;
    allCerts: number;
    accessMappings: number;
    rebuiltAt: number;
    needsRebuild: boolean;
  }> {
    return {
      issuedCerts: this.issuedCerts.size,
      receivedCerts: this.receivedCerts.size,
      validCerts: this.validCerts.size,
      allCerts: this.allCerts.size,
      accessMappings: this.certByAccess.size,
      rebuiltAt: this.rebuiltAt,
      needsRebuild: this.needsRebuild
    };
  }

  // === Incremental update methods ===

  /**
   * Called when a new certificate is stored.
   */
  async onCertificateAdded(certHash: SHA256Hash): Promise<void> {
    const cert = await this.config.loadCertificate(certHash);
    if (!cert) {
      this.log(`Certificate ${certHash.substring(0, 8)} not found`);
      return;
    }

    await this.indexCertificate(cert, certHash);
    this.emit({ type: 'cert_added', subject: cert.subject, certHash, timestamp: Date.now() });
  }

  /**
   * Called when a certificate is updated (new version).
   */
  async onCertificateUpdated(certHash: SHA256Hash, oldHash?: SHA256Hash): Promise<void> {
    // Remove old version from valid certs
    if (oldHash) {
      this.validCerts.delete(oldHash);
    }

    const cert = await this.config.loadCertificate(certHash);
    if (!cert) {
      this.log(`Certificate ${certHash.substring(0, 8)} not found`);
      return;
    }

    await this.indexCertificate(cert, certHash);

    // Check if this is a revocation
    if (!isCertificateValid(cert)) {
      this.emit({ type: 'cert_revoked', subject: cert.subject, certHash, timestamp: Date.now() });
    } else {
      this.emit({ type: 'cert_updated', subject: cert.subject, certHash, timestamp: Date.now() });
    }
  }

  /**
   * Called when an Access object with basedOnCert is stored.
   */
  onAccessAdded(accessHash: SHA256Hash, certHash: SHA256Hash): void {
    this.indexAccess(accessHash, certHash);
    this.emit({ type: 'access_added', accessHash, certHash, timestamp: Date.now() });
  }

  /**
   * Called when an Access object is removed.
   */
  onAccessRemoved(accessHash: SHA256Hash): void {
    const certHash = this.certByAccess.get(accessHash);
    if (certHash) {
      this.certByAccess.delete(accessHash);
      const accessSet = this.accessByCert.get(certHash);
      if (accessSet) {
        accessSet.delete(accessHash);
        if (accessSet.size === 0) {
          this.accessByCert.delete(certHash);
        }
      }
      this.emit({ type: 'access_removed', accessHash, certHash, timestamp: Date.now() });
    }
  }

  // === Listener management ===

  /**
   * Subscribe to index changes.
   */
  onChange(listener: IndexChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // === Private methods ===

  /**
   * Index a single certificate.
   */
  private async indexCertificate(cert: AccessCertificate, hash?: SHA256Hash): Promise<void> {
    // Compute hash if not provided (would need to be passed in practice)
    const certHash = hash ?? (cert as any).$hash$ ?? 'unknown';

    const cached: CachedCertificate = {
      hash: certHash as SHA256Hash,
      cert,
      trustLevel: cert.trustLevel,
      contexts: getCertificateContexts(cert),
      delegationAllowed: cert.delegationAllowed
    };

    // Store in all certs
    this.allCerts.set(certHash as SHA256Hash, cached);

    // Check validity
    if (isCertificateValid(cert)) {
      this.validCerts.set(certHash as SHA256Hash, cached);

      // Determine if I issued this or received it
      // Note: In practice, we'd check the signature to determine issuer
      // For now, we track by subject
      this.issuedCerts.set(cert.subject, certHash as SHA256Hash);
    } else {
      // Remove from valid certs if it was there
      this.validCerts.delete(certHash as SHA256Hash);
    }
  }

  /**
   * Index an Access -> Certificate mapping.
   */
  private indexAccess(accessHash: SHA256Hash, certHash: SHA256Hash): void {
    // Add to accessByCert
    let accessSet = this.accessByCert.get(certHash);
    if (!accessSet) {
      accessSet = new Set();
      this.accessByCert.set(certHash, accessSet);
    }
    accessSet.add(accessHash);

    // Add reverse mapping
    this.certByAccess.set(accessHash, certHash);
  }

  /**
   * Emit a change event to listeners.
   */
  private emit(event: IndexChangeEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        console.error('[CertificateIndex] Listener error:', err);
      }
    }
  }

  /**
   * Log a debug message if debug is enabled.
   */
  private log(message: string): void {
    if (this.config.debug) {
      console.log(`[CertificateIndex] ${message}`);
    }
  }
}
