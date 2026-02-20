/**
 * ChainResolver - Resolves transitive trust chains.
 *
 * Finds paths from self to a target subject through trusted intermediaries.
 * Chain derivation uses minimum trust level and intersection of contexts.
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { AccessCertificate } from '../recipes/AccessCertificate.js';
import type { AccessAttributes, TrustLevel } from '../types/filter-types.js';
import { TRUST_LEVEL_ORDER } from '../types/filter-types.js';
import { isCertificateValid, getCertificateContexts } from '../recipes/AccessCertificate.js';

/**
 * A resolved trust chain.
 */
export interface TrustChain {
  /** Certificates in order from self to target */
  certificates: AccessCertificate[];

  /** Derived attributes (minimum of chain) */
  derivedAttributes: AccessAttributes;

  /** Chain length */
  depth: number;
}

/**
 * Certificate lookup function type.
 */
export type CertificateLookup = (
  issuer: SHA256IdHash<Person>,
  subject: SHA256IdHash<Person>
) => Promise<AccessCertificate | undefined>;

/**
 * Get all certificates issued by a person.
 */
export type CertificatesByIssuer = (
  issuer: SHA256IdHash<Person>
) => Promise<AccessCertificate[]>;

export interface ChainResolverConfig {
  /** Maximum chain depth (default: 3) */
  maxDepth: number;

  /** Current time for expiry checks */
  now?: number;
}

const DEFAULT_CONFIG: ChainResolverConfig = {
  maxDepth: 3
};

/**
 * ChainResolver - finds transitive trust paths.
 */
export class ChainResolver {
  private config: ChainResolverConfig;

  constructor(config: Partial<ChainResolverConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Find the best trust chain from self to target.
   *
   * @param selfId - The local person ID
   * @param targetId - The target subject
   * @param getCertificate - Function to look up a specific certificate
   * @param getCertsByIssuer - Function to get all certs by an issuer
   * @returns The best chain found, or undefined if none
   */
  async findBestChain(
    selfId: SHA256IdHash<Person>,
    targetId: SHA256IdHash<Person>,
    getCertificate: CertificateLookup,
    getCertsByIssuer: CertificatesByIssuer
  ): Promise<TrustChain | undefined> {
    const now = this.config.now ?? Date.now();

    // BFS to find shortest path with best attributes
    const visited = new Set<string>();
    const queue: Array<{
      personId: SHA256IdHash<Person>;
      chain: AccessCertificate[];
      depth: number;
    }> = [];

    // Start from self
    visited.add(selfId);
    queue.push({ personId: selfId, chain: [], depth: 0 });

    let bestChain: TrustChain | undefined;

    while (queue.length > 0) {
      const current = queue.shift()!;

      if (current.depth >= this.config.maxDepth) {
        continue;
      }

      // Get all certificates issued by current person
      const certs = await getCertsByIssuer(current.personId);

      for (const cert of certs) {
        if (!isCertificateValid(cert, now)) {
          continue;
        }

        if (!cert.delegationAllowed && current.depth > 0) {
          // Can't extend chain through non-delegating cert
          continue;
        }

        const subjectId = cert.subject;

        if (subjectId === targetId) {
          // Found a path to target
          const chain = [...current.chain, cert];
          const derived = this.deriveAttributes(chain);

          // Keep best chain (shortest, then highest trust)
          if (!bestChain || this.isBetterChain(chain, derived, bestChain)) {
            bestChain = {
              certificates: chain,
              derivedAttributes: derived,
              depth: chain.length
            };
          }
        } else if (!visited.has(subjectId)) {
          // Continue exploring
          visited.add(subjectId);
          queue.push({
            personId: subjectId,
            chain: [...current.chain, cert],
            depth: current.depth + 1
          });
        }
      }
    }

    return bestChain;
  }

  /**
   * Derive attributes from a chain.
   *
   * Chain derivation rules:
   * - Trust level: minimum of all certificates
   * - Contexts: intersection (wildcard expands)
   * - Delegation: all must allow
   */
  private deriveAttributes(chain: AccessCertificate[]): AccessAttributes {
    if (chain.length === 0) {
      return {
        trustLevel: 'ignore',
        contexts: [],
        delegationAllowed: false
      };
    }

    // Trust level: minimum
    const trustLevel = chain.reduce<TrustLevel>((min, cert) => {
      const certLevel = cert.trustLevel;
      return TRUST_LEVEL_ORDER[certLevel] < TRUST_LEVEL_ORDER[min] ? certLevel : min;
    }, chain[0].trustLevel);

    // Contexts: intersection
    const contexts = chain.reduce<string[]>((acc, cert, idx) => {
      const certContexts = getCertificateContexts(cert);
      if (idx === 0) return [...certContexts];
      if (acc.includes('*') && certContexts.includes('*')) {
        return ['*'];
      }
      if (acc.includes('*')) return [...certContexts];
      if (certContexts.includes('*')) return acc;
      return acc.filter(c => certContexts.includes(c));
    }, []);

    // Delegation: all must allow
    const delegationAllowed = chain.every(c => c.delegationAllowed);

    return { trustLevel, contexts, delegationAllowed };
  }

  /**
   * Compare chains - prefer shorter, then higher trust.
   */
  private isBetterChain(
    newChain: AccessCertificate[],
    newAttrs: AccessAttributes,
    existing: TrustChain
  ): boolean {
    // Shorter is better
    if (newChain.length < existing.depth) {
      return true;
    }
    if (newChain.length > existing.depth) {
      return false;
    }

    // Same length: higher trust is better
    return TRUST_LEVEL_ORDER[newAttrs.trustLevel] >
           TRUST_LEVEL_ORDER[existing.derivedAttributes.trustLevel];
  }
}
