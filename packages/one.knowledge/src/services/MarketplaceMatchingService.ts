/**
 * MarketplaceMatchingService - Hybrid semantic + exact matching
 *
 * Matches demands to supplies using:
 * 1. Semantic similarity (cosine similarity of embeddings)
 * 2. Exact keyword matching
 * 3. Trust level filtering
 *
 * The service uses configurable weights for semantic vs keyword matching,
 * and filters results by trust hierarchy and semantic threshold.
 */

export interface MatchConfig {
    semanticWeight: number;
    keywordWeight: number;
    semanticThreshold: number;
    maxResults: number;
}

export interface MatchResult {
    supplyId: string;
    score: number;
    semanticScore: number;
    keywordScore: number;
    trustMet: boolean;
}

export interface MarketplaceMatchingDependencies {
    meaningDimension: {
        getEmbedding(objectHash: string): Promise<number[]>;
        query(embedding: number[], k: number): Promise<any[]>;
    };
}

export type TrustLevel = 'me' | 'high' | 'medium' | 'low';

const TRUST_HIERARCHY: Record<TrustLevel, number> = {
    me: 4,
    high: 3,
    medium: 2,
    low: 1
};

export interface SupplyForMatching {
    id: string;
    embedding: number[];
    keywords: string[];
    trustLevel: TrustLevel;
    status?: string;
    expiresAt?: number;
}

export interface DemandForMatching {
    query: string;
    keywords?: string[];
    trustRequired: TrustLevel;
}

export class MarketplaceMatchingService {
    constructor(private deps: MarketplaceMatchingDependencies) {}

    /**
     * Match a demand against available supplies
     *
     * @param demand - The demand to match (query, optional keywords, trust requirement)
     * @param supplies - Array of supplies to match against
     * @param config - Matching configuration (weights, threshold, max results)
     * @returns Sorted array of match results (highest score first)
     */
    async matchDemandToSupplies(
        demand: DemandForMatching,
        supplies: SupplyForMatching[],
        config: MatchConfig
    ): Promise<MatchResult[]> {
        const demandEmbedding = await this.deps.meaningDimension.getEmbedding(demand.query);
        const results: MatchResult[] = [];

        for (const supply of supplies) {
            // Filter invalid supplies
            if (supply.status && supply.status !== 'active') continue;
            if (supply.expiresAt && supply.expiresAt < Date.now()) continue;

            // Check trust level meets requirement
            if (TRUST_HIERARCHY[supply.trustLevel] < TRUST_HIERARCHY[demand.trustRequired]) {
                continue;
            }

            // Calculate semantic score using cosine similarity
            const semanticScore = this.cosineSimilarity(demandEmbedding, supply.embedding);
            if (semanticScore < config.semanticThreshold) continue;

            // Calculate keyword score
            let keywordScore = 1.0;
            if (demand.keywords && demand.keywords.length > 0) {
                const matches = demand.keywords.filter(k => supply.keywords.includes(k)).length;
                keywordScore = matches / demand.keywords.length;
            }

            // Combined score with configurable weights
            const score = config.semanticWeight * semanticScore + config.keywordWeight * keywordScore;

            results.push({
                supplyId: supply.id,
                score,
                semanticScore,
                keywordScore,
                trustMet: true
            });
        }

        // Sort by score descending and limit results
        return results
            .sort((a, b) => b.score - a.score)
            .slice(0, config.maxResults);
    }

    /**
     * Compute cosine similarity between two vectors
     *
     * @param a - First vector
     * @param b - Second vector
     * @returns Similarity score between -1 and 1
     */
    cosineSimilarity(a: number[], b: number[]): number {
        if (a.length !== b.length) {
            throw new Error(`Vector dimension mismatch: ${a.length} vs ${b.length}`);
        }

        let dotProduct = 0;
        let normA = 0;
        let normB = 0;

        for (let i = 0; i < a.length; i++) {
            dotProduct += a[i] * b[i];
            normA += a[i] * a[i];
            normB += b[i] * b[i];
        }

        const magnitude = Math.sqrt(normA) * Math.sqrt(normB);
        if (magnitude === 0) return 0;

        return dotProduct / magnitude;
    }
}
