/**
 * MarketplacePlan - IPC interface for marketplace operations
 *
 * Provides a clean interface for supply/demand marketplace operations.
 * Used by lama.cube IPC handlers and other platform integrations.
 *
 * All methods are async with single params object for IPC compatibility.
 */

import type { MatchConfig, MatchResult, SupplyForMatching, DemandForMatching, TrustLevel } from '../services/MarketplaceMatchingService.js';

/**
 * Dependencies injected into MarketplacePlan
 */
export interface MarketplacePlanDependencies {
    matchingService: {
        matchDemandToSupplies(
            demand: DemandForMatching,
            supplies: SupplyForMatching[],
            config: MatchConfig
        ): Promise<MatchResult[]>;
    };
    meaningDimension: {
        getEmbedding(text: string): Promise<number[]>;
    };
    storeObject: (obj: any) => Promise<string>;
    getObject: (hash: string) => Promise<any>;
    getCurrentOwnerId: () => string;
}

/**
 * Supply status types
 */
export type SupplyStatus = 'active' | 'inactive' | 'expired';

/**
 * Demand status types
 */
export type DemandStatus = 'active' | 'fulfilled' | 'expired';

/**
 * Urgency levels for demands
 */
export type UrgencyLevel = 'low' | 'medium' | 'high' | 'critical';

// Valid trust levels for validation
const VALID_TRUST_LEVELS: TrustLevel[] = ['me', 'high', 'medium', 'low'];

// Default match configuration
const DEFAULT_MATCH_CONFIG: MatchConfig = {
    semanticWeight: 0.6,
    keywordWeight: 0.4,
    semanticThreshold: 0.3,
    maxResults: 10
};

/**
 * Internal supply representation
 */
interface StoredSupply {
    id: string;
    ownerId: string;
    memory: string;
    trustLevel: TrustLevel;
    domain: string;
    keywords: string[];
    embedding?: number[];
    status: SupplyStatus;
    createdAt: number;
    updatedAt: number;
    version: number;
}

/**
 * Internal demand representation
 */
interface StoredDemand {
    id: string;
    requesterId: string;
    query: string;
    keywords: string[];
    trustRequired: TrustLevel;
    urgency: UrgencyLevel;
    status: DemandStatus;
    accessedSupplies: string[];
    createdAt: number;
    version: number;
}

/**
 * MarketplacePlan - Marketplace operations for IPC
 */
export class MarketplacePlan {
    private supplies: Map<string, StoredSupply> = new Map();
    private demands: Map<string, StoredDemand> = new Map();

    constructor(private deps: MarketplacePlanDependencies) {}

    /**
     * Publish a memory as a supply in the marketplace
     */
    async publishSupply(params: {
        memoryId: string;
        trustLevel: TrustLevel;
        domain?: string;
        keywords?: string[];
        description?: string;
    }): Promise<{ supplyId: string }> {
        // Validate trust level
        if (!VALID_TRUST_LEVELS.includes(params.trustLevel)) {
            throw new Error(`Invalid trust level: ${params.trustLevel}`);
        }

        const now = Date.now();
        const ownerId = this.deps.getCurrentOwnerId();

        // Get embedding for the memory content (if available)
        let embedding: number[] | undefined;
        try {
            embedding = await this.deps.meaningDimension.getEmbedding(params.memoryId);
        } catch {
            // Embedding generation is optional
        }

        const supply: Omit<StoredSupply, 'id'> = {
            ownerId,
            memory: params.memoryId,
            trustLevel: params.trustLevel,
            domain: params.domain || 'general',
            keywords: params.keywords || [],
            embedding,
            status: 'active',
            createdAt: now,
            updatedAt: now,
            version: 1
        };

        const supplyId = await this.deps.storeObject(supply);
        this.supplies.set(supplyId, { ...supply, id: supplyId });

        return { supplyId };
    }

    /**
     * Create a demand (knowledge request)
     */
    async createDemand(params: {
        query: string;
        keywords?: string[];
        trustRequired: TrustLevel;
        urgency: UrgencyLevel;
        purpose?: string;
    }): Promise<{ demandId: string }> {
        if (!params.query || params.query.trim() === '') {
            throw new Error('Query cannot be empty');
        }

        if (!VALID_TRUST_LEVELS.includes(params.trustRequired)) {
            throw new Error(`Invalid trust level: ${params.trustRequired}`);
        }

        const requesterId = this.deps.getCurrentOwnerId();
        const now = Date.now();

        const demand: Omit<StoredDemand, 'id'> = {
            requesterId,
            query: params.query,
            keywords: params.keywords || [],
            trustRequired: params.trustRequired,
            urgency: params.urgency,
            status: 'active',
            accessedSupplies: [],
            createdAt: now,
            version: 1
        };

        const demandId = await this.deps.storeObject(demand);
        this.demands.set(demandId, { ...demand, id: demandId });

        return { demandId };
    }

    /**
     * Match a demand against available supplies
     */
    async matchDemand(params: {
        demandId: string;
        config?: Partial<MatchConfig>;
    }): Promise<{ matches: MatchResult[] }> {
        const demand = this.demands.get(params.demandId);
        if (!demand) {
            throw new Error('Demand not found');
        }

        // Convert to matching format
        const demandForMatching: DemandForMatching = {
            query: demand.query,
            keywords: demand.keywords,
            trustRequired: demand.trustRequired
        };

        // Get active supplies
        const activeSupplies = this.getActiveSuppliesForMatching();

        // Merge config with defaults
        const config: MatchConfig = {
            ...DEFAULT_MATCH_CONFIG,
            ...params.config
        };

        const matches = await this.deps.matchingService.matchDemandToSupplies(
            demandForMatching,
            activeSupplies,
            config
        );

        return { matches };
    }

    /**
     * Search supplies directly with a query
     */
    async searchSupplies(params: {
        query: string;
        filters?: {
            keywords?: string[];
            domain?: string;
            trustRequired?: TrustLevel;
        };
        config?: Partial<MatchConfig>;
    }): Promise<{ matches: MatchResult[] }> {
        // Create an ad-hoc demand for matching
        const demandForMatching: DemandForMatching = {
            query: params.query,
            keywords: params.filters?.keywords,
            trustRequired: params.filters?.trustRequired || 'low'
        };

        // Get active supplies, optionally filtered by domain
        let activeSupplies = this.getActiveSuppliesForMatching();
        if (params.filters?.domain) {
            activeSupplies = activeSupplies.filter(s => {
                const supply = this.supplies.get(s.id);
                return supply?.domain === params.filters!.domain;
            });
        }

        // Merge config with defaults
        const config: MatchConfig = {
            ...DEFAULT_MATCH_CONFIG,
            ...params.config
        };

        const matches = await this.deps.matchingService.matchDemandToSupplies(
            demandForMatching,
            activeSupplies,
            config
        );

        return { matches };
    }

    /**
     * Get all supplies for the current owner
     */
    async getMySupplies(): Promise<{ supplies: StoredSupply[] }> {
        const ownerId = this.deps.getCurrentOwnerId();
        const mySupplies = Array.from(this.supplies.values())
            .filter(s => s.ownerId === ownerId);

        return { supplies: mySupplies };
    }

    /**
     * Get all demands for the current requester
     */
    async getMyDemands(): Promise<{ demands: StoredDemand[] }> {
        const requesterId = this.deps.getCurrentOwnerId();
        const myDemands = Array.from(this.demands.values())
            .filter(d => d.requesterId === requesterId);

        return { demands: myDemands };
    }

    /**
     * Update the status of a supply
     */
    async updateSupplyStatus(params: {
        supplyId: string;
        status: SupplyStatus;
    }): Promise<void> {
        const supply = this.supplies.get(params.supplyId);
        if (!supply) {
            throw new Error('Supply not found');
        }

        supply.status = params.status;
        supply.updatedAt = Date.now();
        this.supplies.set(params.supplyId, supply);

        // Persist the update
        await this.deps.storeObject(supply);
    }

    /**
     * Mark a demand as fulfilled with the supplies that satisfied it
     */
    async fulfillDemand(params: {
        demandId: string;
        supplyIds: string[];
    }): Promise<void> {
        const demand = this.demands.get(params.demandId);
        if (!demand) {
            throw new Error('Demand not found');
        }

        demand.status = 'fulfilled';
        demand.accessedSupplies = params.supplyIds;
        this.demands.set(params.demandId, demand);

        // Persist the update
        await this.deps.storeObject(demand);
    }

    /**
     * Convert stored supplies to matching format
     */
    private getActiveSuppliesForMatching(): SupplyForMatching[] {
        return Array.from(this.supplies.values())
            .filter(s => s.status === 'active')
            .map(s => ({
                id: s.id,
                embedding: s.embedding || [],
                keywords: s.keywords,
                trustLevel: s.trustLevel,
                status: s.status
            }));
    }
}
