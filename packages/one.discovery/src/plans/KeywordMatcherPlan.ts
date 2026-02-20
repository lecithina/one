import type { Supply, Demand } from './RegistryPlan.js';

/**
 * KeywordMatcherPlan - Bootstrap matcher for keyword-based discovery
 *
 * This is the fundamental matcher that's always available. It provides:
 * - Domain filtering
 * - Keyword intersection matching
 * - Cost-based ranking
 *
 * Domain-specific matchers build on top of this.
 */
export class KeywordMatcherPlan {
  static get planName(): string { return 'Discovery.KeywordMatcher'; }
  static get description(): string { return 'Bootstrap keyword-based supply/demand matching'; }

  /**
   * Filter supplies by domain and keyword match
   */
  filter(supplies: Supply[], demand: Demand): Supply[] {
    return supplies.filter(supply => {
      // Domain must match
      if (supply.domain !== demand.domain) return false;

      // All demand keywords must be present in supply
      const supplyKeywords = new Set(supply.keywords);
      return demand.keywords.every(kw => supplyKeywords.has(kw));
    });
  }

  /**
   * Score a supply against a demand (0-1)
   */
  score(supply: Supply, demand: Demand): number {
    if (supply.domain !== demand.domain) return 0;

    const supplyKeywords = new Set(supply.keywords);
    const matchedCount = demand.keywords.filter(kw => supplyKeywords.has(kw)).length;

    if (matchedCount === 0) return 0;
    return matchedCount / demand.keywords.length;
  }

  /**
   * Rank supplies by cost (lower is better)
   */
  rank(supplies: Supply[]): Supply[] {
    return [...supplies].sort((a, b) => a.cost - b.cost);
  }

  /**
   * Full match pipeline: filter → score → rank
   */
  match(supplies: Supply[], demand: Demand): Supply[] {
    const filtered = this.filter(supplies, demand);
    return this.rank(filtered);
  }
}
