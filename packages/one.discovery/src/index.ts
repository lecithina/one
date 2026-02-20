/**
 * @refinio/one.discovery
 * Discovery System for Dynamic Supply-Demand Matching
 *
 * NOTE: Recipe definitions REMOVED - they were over-engineered noise.
 * The actual matching uses MarketplaceMatchingService in one.knowledge
 * with embeddings and cosine similarity.
 *
 * This package now provides:
 * - Type definitions for Supply/Demand (interfaces, not recipes)
 * - RegistryPlan for domain-based matching
 * - KeywordMatcherPlan for keyword matching
 * - IntentPlan for intent tracking
 */

// Supply/Demand types (interfaces for matching, NOT recipes)
export type { Supply, Demand, TrustLevel, Visibility, GeoLocation } from './plans/RegistryPlan.js';

// Plans
export {
  RegistryPlan,
  KeywordMatcherPlan,
  IntentPlan
} from './plans/index.js';

export type { Intent, IntentState } from './plans/index.js';

/**
 * Discovery System
 *
 * This package provides a dynamic matching system for supply and demand of knowledge objects.
 * It operates independently from knowledge assembly, enabling marketplace-like discovery across platforms.
 *
 * Key Concepts:
 *
 * 1. **Demand** - Requests for specific knowledge/data (interface type)
 * 2. **Supply** - Offers of available knowledge/data (interface type)
 * 3. **RegistryPlan** - Domain-based matching engine
 * 4. **KeywordMatcherPlan** - Keyword-based matching
 *
 * For semantic matching with embeddings, use MarketplaceMatchingService from one.knowledge.
 */

// Utility functions for creating semantic queries
export function createSemanticQuery(params: {
  keywords?: string[];
  topics?: string[];
  minRelevance?: number;
  languages?: string[];
}) {
  return {
    keywords: params.keywords,
    topics: params.topics,
    minRelevance: params.minRelevance,
    languages: params.languages
  };
}
