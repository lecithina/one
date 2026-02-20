/**
 * FilterGate - Sync layer integration point.
 *
 * Provides fast-path access checks for CHUM/CRDT sync decisions.
 * Access is determined by trust level (supply) meeting resource demand.
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { EffectiveAccess } from '../recipes/EffectiveAccess.js';
import type { AccessCertificate } from '../recipes/AccessCertificate.js';
import type { FilterDecision, PolicyRule } from '../types/filter-types.js';
import { hasAccess, getContexts } from '../recipes/EffectiveAccess.js';
import type { ResourceInfo } from './PolicyEvaluator.js';
import { PolicyEvaluator } from './PolicyEvaluator.js';

/**
 * ONE object for type checking.
 */
export interface OneObject {
  $type$: string;
  [key: string]: unknown;
}

/**
 * Lookup function for effective access.
 */
export type EffectiveAccessLookup = (
  subject: SHA256IdHash<Person>
) => Promise<EffectiveAccess | undefined>;

/**
 * Callback when certificates change.
 */
export type CertificateChangedCallback = (cert: AccessCertificate) => void;

/**
 * Get object context function.
 */
export type GetObjectContext = (object: OneObject) => string | undefined;

/**
 * FilterGate configuration.
 */
export interface FilterGateConfig {
  /** Function to look up effective access for a subject */
  getEffectiveAccess: EffectiveAccessLookup;

  /** Function to get context from an object */
  getObjectContext?: GetObjectContext;

  /** Enable shadow mode (log but don't enforce) */
  shadowMode?: boolean;
}

/**
 * FilterGate - sync layer integration.
 *
 * Provides fast-path decisions for:
 * - canExport: Should this object be sent to this peer?
 * - canImport: Should this object be accepted from this peer?
 */
export class FilterGate {
  private config: FilterGateConfig;
  private policyEvaluator: PolicyEvaluator;
  private certificateChangedCallbacks: CertificateChangedCallback[] = [];

  constructor(config: FilterGateConfig) {
    this.config = config;
    this.policyEvaluator = new PolicyEvaluator();
  }

  /**
   * Check if an object should be exported to a peer.
   */
  async canExport(object: OneObject, toPeer: SHA256IdHash<Person>): Promise<FilterDecision> {
    const effective = await this.config.getEffectiveAccess(toPeer);

    if (!effective) {
      return this.decide(false, `No effective access for peer ${toPeer.substring(0, 8)}`);
    }

    if (effective.trustLevel === 'ignore') {
      return this.decide(false, 'Peer has no trust');
    }

    // Build resource info
    const resource: ResourceInfo = {
      type: object.$type$,
      context: this.config.getObjectContext?.(object)
    };

    // Get contexts
    const contexts = getContexts(effective);

    // Evaluate against policy
    const result = this.policyEvaluator.evaluate(
      {
        trustLevel: effective.trustLevel,
        contexts,
        delegationAllowed: effective.delegationAllowed
      },
      resource
    );

    return this.decide(result.allowed, result.reason);
  }

  /**
   * Check if an object should be imported from a peer.
   */
  async canImport(object: OneObject, fromPeer: SHA256IdHash<Person>): Promise<FilterDecision> {
    const effective = await this.config.getEffectiveAccess(fromPeer);

    if (!effective) {
      // Special case: always accept certificates (needed for trust propagation)
      if (object.$type$ === 'AccessCertificate') {
        return this.decide(true, 'Certificates always accepted for chain building');
      }
      return this.decide(false, `No effective access for peer ${fromPeer.substring(0, 8)}`);
    }

    if (effective.trustLevel === 'ignore') {
      // Still accept certificates even from untrusted peers
      if (object.$type$ === 'AccessCertificate') {
        return this.decide(true, 'Certificates always accepted for chain building');
      }
      return this.decide(false, 'Peer has no trust');
    }

    // For import, check that peer has sufficient trust for the context
    const context = this.config.getObjectContext?.(object);
    if (context && !hasAccess(effective, context, 'trusted')) {
      return this.decide(false, `Peer lacks sufficient trust for context: ${context}`);
    }

    return this.decide(true, 'Import allowed');
  }

  /**
   * Get all peers who should receive an object.
   */
  async getExportTargets(
    object: OneObject,
    allPeers: SHA256IdHash<Person>[]
  ): Promise<SHA256IdHash<Person>[]> {
    const targets: SHA256IdHash<Person>[] = [];

    for (const peer of allPeers) {
      const decision = await this.canExport(object, peer);
      if (decision.allowed) {
        targets.push(peer);
      }
    }

    return targets;
  }

  /**
   * Register callback for certificate changes.
   */
  onCertificateChanged(callback: CertificateChangedCallback): () => void {
    this.certificateChangedCallbacks.push(callback);
    return () => {
      const idx = this.certificateChangedCallbacks.indexOf(callback);
      if (idx >= 0) {
        this.certificateChangedCallbacks.splice(idx, 1);
      }
    };
  }

  /**
   * Notify that a certificate changed (triggers recomputation).
   */
  notifyCertificateChanged(cert: AccessCertificate): void {
    for (const callback of this.certificateChangedCallbacks) {
      try {
        callback(cert);
      } catch (error) {
        console.error('[FilterGate] Certificate changed callback error:', error);
      }
    }
  }

  /**
   * Set custom policy rules.
   */
  setCustomPolicies(rules: PolicyRule[]): void {
    this.policyEvaluator.setCustomRules(rules);
  }

  /**
   * Enable or disable shadow mode.
   */
  setShadowMode(enabled: boolean): void {
    this.config.shadowMode = enabled;
  }

  /**
   * Create a filter decision.
   */
  private decide(allowed: boolean, reason: string): FilterDecision {
    if (this.config.shadowMode) {
      console.log(`[FilterGate:Shadow] ${allowed ? 'ALLOW' : 'DENY'}: ${reason}`);
      // In shadow mode, always allow
      return { allowed: true, reason: `[Shadow] ${reason}` };
    }
    return { allowed, reason };
  }
}
