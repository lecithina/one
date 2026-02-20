import { OEvent } from '@refinio/one.models-exp/lib/misc/OEvent.js';
import { KeywordMatcherPlan } from './KeywordMatcherPlan.js';
import { IntentPlan, type Intent } from './IntentPlan.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks';
import type { Person } from '@refinio/one.core-exp/lib/recipes';

/**
 * Trust levels for supply visibility
 */
export type TrustLevel = 'owner' | 'trusted' | 'public';

/**
 * Visibility settings for supply access
 */
export type Visibility = 'private' | 'trusted' | 'public';

/**
 * Geographic location for proximity matching
 */
export interface GeoLocation {
  latitude: number;
  longitude: number;
  radius?: number; // in meters
}

/**
 * Supply - Represents an offer in a domain
 * Used for domain-based matching (not ONE storage)
 */
export interface Supply {
  id: string;
  domain: string;
  keywords: string[];
  supplierId: SHA256IdHash<Person>;
  authority: SHA256IdHash<Person>;
  visibility: Visibility;
  payload: Record<string, unknown>;
  cost: number;
  location?: GeoLocation;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Demand - Represents a request in a domain
 * Used for domain-based matching (not ONE storage)
 */
export interface Demand {
  id: string;
  domain: string;
  keywords: string[];
  demanderId: SHA256IdHash<Person>;
  acceptFrom: TrustLevel;
  payload: Record<string, unknown>;
  maxCost?: number;
  location?: GeoLocation;
  createdAt: Date;
}

/**
 * RegistryPlan - Domain-based supply/demand registry
 *
 * Provides:
 * - Domain indexing
 * - Keyword indexing
 * - Built-in keyword matching
 * - Intent creation for matches
 */
export class RegistryPlan {
  static get planName(): string { return 'Discovery.Registry'; }
  static get description(): string { return 'Domain-based supply/demand registry with keyword matching'; }

  // Storage indexed by domain
  private suppliesByDomain: Map<string, Supply[]> = new Map();
  private demandsByDomain: Map<string, Demand[]> = new Map();

  // Secondary index by keyword
  private suppliesByKeyword: Map<string, Set<string>> = new Map();

  // Bootstrap matcher
  private keywordMatcher = new KeywordMatcherPlan();

  // Events
  public readonly onSupplyRegistered = new OEvent<(supply: Supply) => void>();
  public readonly onDemandRegistered = new OEvent<(demand: Demand) => void>();
  public readonly onMatchFound = new OEvent<(intent: Intent) => void>();

  /**
   * Register a supply
   */
  registerSupply(supply: Supply): void {
    // Index by domain
    const domainSupplies = this.suppliesByDomain.get(supply.domain) || [];
    domainSupplies.push(supply);
    this.suppliesByDomain.set(supply.domain, domainSupplies);

    // Index by keywords
    for (const keyword of supply.keywords) {
      const ids = this.suppliesByKeyword.get(keyword) || new Set();
      ids.add(supply.id);
      this.suppliesByKeyword.set(keyword, ids);
    }

    this.onSupplyRegistered.emit(supply);
  }

  /**
   * Register a demand
   */
  registerDemand(demand: Demand): void {
    const domainDemands = this.demandsByDomain.get(demand.domain) || [];
    domainDemands.push(demand);
    this.demandsByDomain.set(demand.domain, domainDemands);

    this.onDemandRegistered.emit(demand);
  }

  /**
   * Get supplies by domain
   */
  getSuppliesByDomain(domain: string): Supply[] {
    return this.suppliesByDomain.get(domain) || [];
  }

  /**
   * Get supplies containing a keyword
   */
  getSuppliesByKeyword(keyword: string): Supply[] {
    const ids = this.suppliesByKeyword.get(keyword);
    if (!ids) return [];

    const results: Supply[] = [];
    for (const supplies of this.suppliesByDomain.values()) {
      for (const supply of supplies) {
        if (ids.has(supply.id)) {
          results.push(supply);
        }
      }
    }
    return results;
  }

  /**
   * Get demands by domain
   */
  getDemandsByDomain(domain: string): Demand[] {
    return this.demandsByDomain.get(domain) || [];
  }

  /**
   * Match a demand against registered supplies
   * Returns intents sorted by score/cost
   */
  match(demand: Demand): Intent[] {
    const domainSupplies = this.getSuppliesByDomain(demand.domain);
    const matched = this.keywordMatcher.match(domainSupplies, demand);

    return matched.map(supply => {
      const score = this.keywordMatcher.score(supply, demand);
      const intent = IntentPlan.createIntent(supply, demand, {
        score,
        reason: `Keyword match: ${demand.keywords.join(', ')}`
      });
      this.onMatchFound.emit(intent);
      return intent;
    });
  }

  /**
   * Clear all registrations
   */
  clear(): void {
    this.suppliesByDomain.clear();
    this.demandsByDomain.clear();
    this.suppliesByKeyword.clear();
  }
}
