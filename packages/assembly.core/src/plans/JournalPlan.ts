/**
 * JournalPlan - Query facade for AssemblyDimension
 *
 * Provides a simple query API over AssemblyDimension.
 * All indexing and querying is delegated to AssemblyDimension.
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { Assembly, Story, Plan } from '../types/Assembly.js';
import type { AssemblyDimension, IndexedAssembly, AssemblyDimensionQuery } from '../dimensions/AssemblyDimension.js';

/**
 * Query options for JournalPlan (mirrors AssemblyDimensionQuery)
 */
export interface AssemblyQueryOptions {
    /** Filter by entity IDs (any ID object type) */
    entities?: SHA256IdHash<any>[];
    /** Filter by domain (from Plan.domain) */
    domains?: string[];
    /** Filter by plan types (matches Story.id prefix) */
    planTypes?: string[];
    /** Filter by owner (Story.owner) */
    owner?: SHA256IdHash<Person>;
    /** Filter by topic/conversation ID */
    topicId?: string;
    /** Sort field */
    sortBy?: 'created';
    /** Sort order */
    order?: 'asc' | 'desc';
    /** Maximum number of results */
    limit?: number;
    /** If true, return only latest version per entity (default: false) */
    groupByEntity?: boolean;
}

/**
 * Assembly with its related Story (for backward compatibility)
 */
export interface AssemblyWithStory {
    assembly: Assembly;
    story: Story;
}

/**
 * Full journal entry with Assembly, Story, and Plan
 */
export interface JournalEntry {
    assembly: Assembly;
    story: Story;
    plan: Plan;
}

/**
 * Dependencies required by JournalPlan
 */
export interface JournalPlanDependencies {
    /** AssemblyDimension instance for indexing and querying */
    assemblyDimension: AssemblyDimension;
}

/**
 * JournalPlan - Query facade for AssemblyDimension
 *
 * All queries are delegated to AssemblyDimension which maintains
 * the indices and stores full Assembly+Story+Plan data.
 */
export class JournalPlan {
    private dimension: AssemblyDimension;

    constructor(deps: JournalPlanDependencies) {
        this.dimension = deps.assemblyDimension;
    }

    /**
     * Query Assemblies with filtering, sorting, and limiting
     */
    async queryAssemblies(options: AssemblyQueryOptions = {}): Promise<AssemblyWithStory[]> {
        const results = this.dimension.query(options as AssemblyDimensionQuery);
        return results.map(r => ({
            assembly: r.assembly,
            story: r.story
        }));
    }

    /**
     * Query full journal entries (Assembly + Story + Plan)
     */
    async queryJournalEntries(options: AssemblyQueryOptions = {}): Promise<JournalEntry[]> {
        const results = this.dimension.query(options as AssemblyDimensionQuery);
        return results.map(r => ({
            assembly: r.assembly,
            story: r.story,
            plan: r.plan
        }));
    }

    /**
     * Get indexed assemblies (returns full IndexedAssembly with all data)
     */
    queryIndexed(options: AssemblyQueryOptions = {}): IndexedAssembly[] {
        return this.dimension.query(options as AssemblyDimensionQuery);
    }

    /**
     * Get assemblies by domain
     */
    async getByDomain(domain: string, options: Omit<AssemblyQueryOptions, 'domains'> = {}): Promise<AssemblyWithStory[]> {
        return this.queryAssemblies({ ...options, domains: [domain] });
    }

    /**
     * Get assemblies by owner
     */
    async getByOwner(owner: SHA256IdHash<Person>, options: Omit<AssemblyQueryOptions, 'owner'> = {}): Promise<AssemblyWithStory[]> {
        return this.queryAssemblies({ ...options, owner });
    }

    /**
     * Get assemblies by plan type
     */
    async getByPlanType(planType: string, options: Omit<AssemblyQueryOptions, 'planTypes'> = {}): Promise<AssemblyWithStory[]> {
        return this.queryAssemblies({ ...options, planTypes: [planType] });
    }

    /**
     * Get assemblies by entity (any ID object)
     */
    async getByEntity(
        entity: SHA256IdHash<any>,
        options: Omit<AssemblyQueryOptions, 'entities'> = {}
    ): Promise<AssemblyWithStory[]> {
        return this.queryAssemblies({ ...options, entities: [entity] });
    }

    /**
     * Get timeline for an entity (all Assembly versions, oldest first)
     */
    async getEntityTimeline(entity: SHA256IdHash<any>): Promise<AssemblyWithStory[]> {
        return this.queryAssemblies({
            entities: [entity],
            sortBy: 'created',
            order: 'asc'
        });
    }

    /**
     * Get most recent assemblies
     */
    async getRecent(limit: number): Promise<AssemblyWithStory[]> {
        return this.queryAssemblies({ limit, order: 'desc' });
    }

    /**
     * Get assembly count by domain
     */
    async countByDomain(): Promise<Map<string, number>> {
        return this.dimension.countByDomain();
    }

    /**
     * Get assembly count by plan type
     */
    async countByPlanType(): Promise<Map<string, number>> {
        return this.dimension.countByPlanType();
    }

    /**
     * Get index statistics
     */
    getStats() {
        return this.dimension.getStats();
    }
}
