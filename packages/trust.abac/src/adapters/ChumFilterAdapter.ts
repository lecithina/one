/**
 * ChumFilterAdapter - Adapts FilterGate for CHUM protocol integration.
 *
 * CHUM filters receive (hash, type) but FilterGate needs (object, peer).
 * This adapter provides a factory pattern that creates per-peer filter closures.
 *
 * Usage in ConnectionsModel:
 * ```typescript
 * const adapter = new ChumFilterAdapter(filterGate, getObject);
 * const config = {
 *   objectFilterFactory: (peer) => adapter.createExportFilter(peer),
 *   importFilterFactory: (peer) => adapter.createImportFilter(peer)
 * };
 * ```
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { FilterGate, OneObject } from '../services/FilterGate.js';

/**
 * CHUM filter function signature.
 */
export type ChumFilterFn = (
  hash: SHA256Hash | SHA256IdHash,
  type: string
) => Promise<boolean>;

/**
 * Object loader function - retrieves full object from hash.
 */
export type ObjectLoader = (hash: SHA256Hash | SHA256IdHash) => Promise<OneObject | undefined>;

/**
 * ChumFilterAdapter configuration.
 */
export interface ChumFilterAdapterConfig {
  /** The FilterGate instance to use for decisions */
  filterGate: FilterGate;

  /** Function to load full object from hash (needed for FilterGate) */
  loadObject: ObjectLoader;

  /** Log filter decisions (useful for debugging) */
  logDecisions?: boolean;
}

/**
 * Adapts FilterGate for CHUM sync protocol.
 *
 * The adapter solves a signature mismatch:
 * - CHUM filters: (hash, type) => boolean
 * - FilterGate: (object, peer) => FilterDecision
 *
 * It creates per-peer filter closures that capture the peer context.
 */
export class ChumFilterAdapter {
  private config: ChumFilterAdapterConfig;

  constructor(config: ChumFilterAdapterConfig) {
    this.config = config;
  }

  /**
   * Create an export filter for a specific peer.
   *
   * Call this once per CHUM connection with the remote peer ID.
   * Returns a filter closure that can be passed to startChumProtocol.
   */
  createExportFilter(toPeer: SHA256IdHash<Person>): ChumFilterFn {
    return async (hash: SHA256Hash | SHA256IdHash, type: string): Promise<boolean> => {
      // Fast path: Always allow metadata types
      if (this.isMetadataType(type)) {
        this.log('export', 'ALLOW', type, hash, 'metadata');
        return true;
      }

      // Load the full object for FilterGate evaluation
      const object = await this.config.loadObject(hash);

      if (!object) {
        // Can't load object - deny by default
        this.log('export', 'DENY', type, hash, 'object not found');
        return false;
      }

      // Delegate to FilterGate
      const decision = await this.config.filterGate.canExport(object, toPeer);
      this.log('export', decision.allowed ? 'ALLOW' : 'DENY', type, hash, decision.reason);
      return decision.allowed;
    };
  }

  /**
   * Create an import filter for a specific peer.
   *
   * Call this once per CHUM connection with the remote peer ID.
   * Returns a filter closure that can be passed to startChumProtocol.
   */
  createImportFilter(fromPeer: SHA256IdHash<Person>): ChumFilterFn {
    return async (hash: SHA256Hash | SHA256IdHash, type: string): Promise<boolean> => {
      // Fast path: Always allow metadata types
      if (this.isMetadataType(type)) {
        this.log('import', 'ALLOW', type, hash, 'metadata');
        return true;
      }

      // For import, we may not have the object yet (it's being received)
      // Create a minimal object representation from type
      const object: OneObject = {
        $type$: type
      };

      // Delegate to FilterGate
      const decision = await this.config.filterGate.canImport(object, fromPeer);
      this.log('import', decision.allowed ? 'ALLOW' : 'DENY', type, hash, decision.reason);
      return decision.allowed;
    };
  }

  /**
   * Check if type is ONE.core metadata that should always be allowed.
   *
   * These types pass through unconditionally. Actual access control is
   * handled by IdAccess grants - CHUM only exports objects the peer
   * has access to. This filter is an additional policy layer, not the
   * primary gatekeeper.
   */
  private isMetadataType(type: string): boolean {
    const metadataTypes = [
      'Keys',
      'Person',
      'Instance',
      'CryptoApi',
      'SignKey',
      'EncryptionKey',
      // Access certificates must always be allowed for chain building
      'AccessCertificate',
      // Role certificates must always be allowed for role chain propagation
      'RoleCertificate',
      'RoleCertChain',
      // Access infrastructure must sync for peers to decrypt shared objects
      'Access',
      'IdAccess',
      'HashGroup',
      // Channel infrastructure must sync for CHUM to establish shared channels
      'ChannelInfo',
      'Topic',
      // Profile + PersonName must flow for peer discovery (IdAccess controls who sees what)
      'Profile',
      'PersonName',
      // Verifiable credentials (GlueProfileCredential) are public profile data
      'VerifiableCredential'
    ];
    return metadataTypes.includes(type);
  }

  /**
   * Log a filter decision if logging is enabled.
   */
  private log(
    direction: 'export' | 'import',
    decision: 'ALLOW' | 'DENY',
    type: string,
    hash: SHA256Hash | SHA256IdHash,
    reason: string
  ): void {
    // Always log for debugging CHUM sync issues
    const hashShort = String(hash).substring(0, 8);
    console.log(`[ChumFilter:${direction}] ${decision} ${type} ${hashShort}: ${reason}`);
  }
}
