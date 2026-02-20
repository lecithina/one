/**
 * AssemblyDimension - Dimensional index for Assemblies
 *
 * Implements cube.core DimensionInstance for OLAP-style queries.
 * Indexes by metadata from Story and Plan (denormalized at index time):
 * - domain (from Plan.domain)
 * - owner (from Story.owner)
 * - planType (from Story.id prefix)
 * - topicId (from story metadata)
 *
 * Implements SerializableDimension for persistence via DimensionStateManager.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { Assembly, Story, Plan } from '../types/Assembly.js';
import type { SerializableDimension } from '@refinio/cube.core';

/**
 * Value structure for Assembly dimension indexing
 * Contains denormalized data from Story and Plan
 */
export interface AssemblyIndexValue {
    /** Domain from Plan.domain */
    domain?: string;
    /** Owner from Story.owner */
    owner?: SHA256IdHash<Person>;
    /** Plan type extracted from Story.id prefix */
    planType: string;
    /** Topic/conversation ID from story metadata */
    topicId?: string;
    /** Creation timestamp from Assembly.created */
    created: number;
}

/**
 * Indexed Assembly with full data
 *
 * Key insight: Assembly.entity is the ID property (isId: true).
 * Same entity → Same Assembly idHash → Different versions.
 * The index stores ONLY the latest version per entity, keyed by idHash.
 */
export interface IndexedAssembly {
    /** Assembly ID hash (identifies all versions of this entity) */
    idHash: SHA256IdHash<Assembly>;
    /** Assembly version hash (this specific version) */
    assemblyHash: SHA256Hash<Assembly>;
    assembly: Assembly;
    story: Story;
    plan: Plan;
    indexValue: AssemblyIndexValue;
}

/**
 * Query options for AssemblyDimension
 */
export interface AssemblyDimensionQuery {
    /** Filter by entity IDs */
    entities?: SHA256IdHash<any>[];
    domains?: string[];
    owner?: SHA256IdHash<Person>;
    planTypes?: string[];
    topicId?: string;
    sortBy?: 'created';
    order?: 'asc' | 'desc';
    limit?: number;
}

/**
 * AssemblyDimension implementation
 *
 * Provides dimensional indexing for Assembly objects with denormalized
 * metadata from Story and Plan for efficient querying.
 *
 * CRITICAL: Keyed by idHash (not version hash). Same entity replaces existing entry.
 * This ensures only the latest version per entity is stored.
 *
 * Implements SerializableDimension for bulk state persistence.
 */
export class AssemblyDimension implements SerializableDimension {
    private initialized = false;

    // SerializableDimension: dimension name for persistence
    readonly dimensionName = 'assembly';

    // In-memory indices - keyed by idHash (all versions of same entity share one entry)
    private assemblies = new Map<SHA256IdHash<Assembly>, IndexedAssembly>();
    private entityIndex = new Map<string, Set<SHA256IdHash<Assembly>>>();
    private domainIndex = new Map<string, Set<SHA256IdHash<Assembly>>>();
    private ownerIndex = new Map<string, Set<SHA256IdHash<Assembly>>>();
    private planTypeIndex = new Map<string, Set<SHA256IdHash<Assembly>>>();
    private topicIndex = new Map<string, Set<SHA256IdHash<Assembly>>>();

    /**
     * Initialize the dimension
     */
    async init(): Promise<void> {
        if (this.initialized) return;
        this.initialized = true;
        console.log('[AssemblyDimension] Initialized');
    }

    /**
     * Check if initialized
     */
    isInitialized(): boolean {
        return this.initialized;
    }

    /**
     * Index an Assembly with its Story and Plan
     *
     * CRITICAL: Uses idHash as key. Same entity replaces existing entry (latest version wins).
     *
     * @param idHash - Assembly ID hash (identifies all versions)
     * @param assemblyHash - Assembly version hash (this specific version)
     * @param assembly - Assembly object
     * @param story - Related Story
     * @param plan - Related Plan
     */
    indexAssembly(
        idHash: SHA256IdHash<Assembly>,
        assemblyHash: SHA256Hash<Assembly>,
        assembly: Assembly,
        story: Story,
        plan: Plan
    ): void {
        // Extract planType from Story.id prefix (e.g., 'SomeonePlan' from 'SomeonePlan.createSomeone(...)')
        const planType = story.id.split('.')[0];
        console.log(`[AssemblyDimension] Indexing assembly - story.id: "${story.id}", extracted planType: "${planType}"`);

        // Extract index value from Story and Plan
        const indexValue: AssemblyIndexValue = {
            domain: plan.domain,
            owner: story.owner,
            planType,
            topicId: (story as any).metadata?.get?.('topicId'),
            created: assembly.created
        };

        const indexed: IndexedAssembly = {
            idHash,
            assemblyHash,
            assembly,
            story,
            plan,
            indexValue
        };

        // Store by idHash - replaces existing entry if same entity (latest version wins)
        this.assemblies.set(idHash, indexed);

        // Index by entity
        if (!assembly.entity) {
            console.warn('[AssemblyDimension] Assembly has no entity field:', assemblyHash);
        }
        const entityKey = assembly.entity?.toString() ?? 'unknown';
        if (!this.entityIndex.has(entityKey)) {
            this.entityIndex.set(entityKey, new Set());
        }
        this.entityIndex.get(entityKey)!.add(idHash);

        // Index by domain
        if (indexValue.domain) {
            if (!this.domainIndex.has(indexValue.domain)) {
                this.domainIndex.set(indexValue.domain, new Set());
            }
            this.domainIndex.get(indexValue.domain)!.add(idHash);
        }

        // Index by owner
        if (indexValue.owner) {
            const ownerKey = indexValue.owner.toString();
            if (!this.ownerIndex.has(ownerKey)) {
                this.ownerIndex.set(ownerKey, new Set());
            }
            this.ownerIndex.get(ownerKey)!.add(idHash);
        }

        // Index by plan type
        if (!this.planTypeIndex.has(indexValue.planType)) {
            this.planTypeIndex.set(indexValue.planType, new Set());
        }
        this.planTypeIndex.get(indexValue.planType)!.add(idHash);

        // Index by topicId
        if (indexValue.topicId) {
            if (!this.topicIndex.has(indexValue.topicId)) {
                this.topicIndex.set(indexValue.topicId, new Set());
            }
            this.topicIndex.get(indexValue.topicId)!.add(idHash);
        }
    }

    /**
     * Query Assemblies with filtering, sorting, and limiting
     *
     * Note: Index already stores only latest version per entity (keyed by idHash).
     * No groupByEntity needed - that's the default behavior.
     */
    query(options: AssemblyDimensionQuery = {}): IndexedAssembly[] {
        let results: IndexedAssembly[] = Array.from(this.assemblies.values());

        console.log(`[AssemblyDimension] Query: total=${results.length}, options=`, JSON.stringify(options));

        // Filter by entities
        if (options.entities && options.entities.length > 0) {
            const matchingIds = new Set<SHA256IdHash<Assembly>>();
            for (const entity of options.entities) {
                const entityKey = entity.toString();
                const ids = this.entityIndex.get(entityKey);
                if (ids) {
                    ids.forEach(id => matchingIds.add(id));
                }
            }
            results = results.filter(r => matchingIds.has(r.idHash));
        }

        // Filter by domains
        if (options.domains && options.domains.length > 0) {
            const matchingIds = new Set<SHA256IdHash<Assembly>>();
            for (const domain of options.domains) {
                const ids = this.domainIndex.get(domain);
                if (ids) {
                    ids.forEach(id => matchingIds.add(id));
                }
            }
            results = results.filter(r => matchingIds.has(r.idHash));
        }

        // Filter by owner
        if (options.owner) {
            const ownerKey = options.owner.toString();
            const ids = this.ownerIndex.get(ownerKey);
            if (ids) {
                results = results.filter(r => ids.has(r.idHash));
            } else {
                results = [];
            }
        }

        // Filter by plan types
        if (options.planTypes && options.planTypes.length > 0) {
            const matchingIds = new Set<SHA256IdHash<Assembly>>();
            for (const planType of options.planTypes) {
                const ids = this.planTypeIndex.get(planType);
                if (ids) {
                    ids.forEach(id => matchingIds.add(id));
                }
            }
            results = results.filter(r => matchingIds.has(r.idHash));
        }

        // Filter by topicId
        if (options.topicId) {
            const ids = this.topicIndex.get(options.topicId);
            if (ids) {
                results = results.filter(r => ids.has(r.idHash));
            } else {
                results = [];
            }
        }

        // Sort
        const order = options.order || 'desc';
        results.sort((a, b) => {
            const diff = a.indexValue.created - b.indexValue.created;
            return order === 'desc' ? -diff : diff;
        });

        // Limit
        if (options.limit !== undefined && options.limit > 0) {
            results = results.slice(0, options.limit);
        }

        return results;
    }

    /**
     * Get all indexed assemblies
     */
    getAll(): IndexedAssembly[] {
        return Array.from(this.assemblies.values());
    }

    /**
     * Get by domain
     */
    getByDomain(domain: string): IndexedAssembly[] {
        return this.query({ domains: [domain] });
    }

    /**
     * Get by owner
     */
    getByOwner(owner: SHA256IdHash<Person>): IndexedAssembly[] {
        return this.query({ owner });
    }

    /**
     * Get by plan type
     */
    getByPlanType(planType: string): IndexedAssembly[] {
        return this.query({ planTypes: [planType] });
    }

    /**
     * Get recent assemblies
     */
    getRecent(limit: number): IndexedAssembly[] {
        return this.query({ limit, order: 'desc' });
    }

    /**
     * Count by domain
     */
    countByDomain(): Map<string, number> {
        const counts = new Map<string, number>();
        for (const [domain, hashes] of this.domainIndex) {
            counts.set(domain, hashes.size);
        }
        return counts;
    }

    /**
     * Count by plan type
     */
    countByPlanType(): Map<string, number> {
        const counts = new Map<string, number>();
        for (const [planType, hashes] of this.planTypeIndex) {
            counts.set(planType, hashes.size);
        }
        return counts;
    }

    /**
     * Get index statistics
     */
    getStats() {
        return {
            totalAssemblies: this.assemblies.size,
            entities: this.entityIndex.size,
            domains: this.domainIndex.size,
            owners: this.ownerIndex.size,
            planTypes: this.planTypeIndex.size,
            topics: this.topicIndex.size
        };
    }

    /**
     * Clear all indices
     */
    clear(): void {
        this.assemblies.clear();
        this.entityIndex.clear();
        this.domainIndex.clear();
        this.ownerIndex.clear();
        this.planTypeIndex.clear();
        this.topicIndex.clear();
    }

    // =========================================================================
    // SerializableDimension implementation
    // =========================================================================

    /**
     * Serialize the entire index state to JSON
     */
    serialize(): string {
        const entries = Array.from(this.assemblies.values());
        return JSON.stringify(entries);
    }

    /**
     * Restore index state from JSON
     */
    deserialize(state: string): void {
        // Clear existing state
        this.clear();

        // Parse entries
        const entries: IndexedAssembly[] = JSON.parse(state);

        // Rebuild indices
        for (const indexed of entries) {
            const { idHash, indexValue, assembly } = indexed;

            // Store by idHash
            this.assemblies.set(idHash, indexed);

            // Index by entity
            const entityKey = assembly.entity?.toString() ?? 'unknown';
            if (!this.entityIndex.has(entityKey)) {
                this.entityIndex.set(entityKey, new Set());
            }
            this.entityIndex.get(entityKey)!.add(idHash);

            // Index by domain
            if (indexValue.domain) {
                if (!this.domainIndex.has(indexValue.domain)) {
                    this.domainIndex.set(indexValue.domain, new Set());
                }
                this.domainIndex.get(indexValue.domain)!.add(idHash);
            }

            // Index by owner
            if (indexValue.owner) {
                const ownerKey = indexValue.owner.toString();
                if (!this.ownerIndex.has(ownerKey)) {
                    this.ownerIndex.set(ownerKey, new Set());
                }
                this.ownerIndex.get(ownerKey)!.add(idHash);
            }

            // Index by plan type
            if (!this.planTypeIndex.has(indexValue.planType)) {
                this.planTypeIndex.set(indexValue.planType, new Set());
            }
            this.planTypeIndex.get(indexValue.planType)!.add(idHash);

            // Index by topicId
            if (indexValue.topicId) {
                if (!this.topicIndex.has(indexValue.topicId)) {
                    this.topicIndex.set(indexValue.topicId, new Set());
                }
                this.topicIndex.get(indexValue.topicId)!.add(idHash);
            }
        }

        console.log(`[AssemblyDimension] Deserialized ${entries.length} entries`);
    }

    /**
     * Get current entry count
     */
    getEntryCount(): number {
        return this.assemblies.size;
    }
}
