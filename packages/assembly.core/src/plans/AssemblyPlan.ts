/**
 * AssemblyPlan - Business logic for Assembly operations
 *
 * Platform-agnostic handler for creating and managing Assemblies.
 * Assembly is an entity version history container that tracks
 * changes to a Person over time via Stories.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {
    Assembly,
    Plan,
    Story,
    CreateAssemblyParams,
    CreatePlanParams,
    CreateStoryParams
} from '../types/Assembly.js';

/**
 * Dependencies required by AssemblyPlan
 */
export interface AssemblyPlanDependencies {
    /** ONE.core instance for storage operations */
    oneCore: any;
    /** Function to store versioned objects */
    storeVersionedObject: (obj: any) => Promise<{
        hash: SHA256Hash<any>;
        idHash: SHA256IdHash<any>;
        versionHash: SHA256Hash<any>;
    }>;
    /** Function to get objects by ID hash */
    getObjectByIdHash: (idHash: SHA256IdHash<any>) => Promise<any>;
    /** Function to get objects by hash */
    getObject: (hash: SHA256Hash<any>) => Promise<any>;
}

/**
 * Type guard for legacy params (missing entity field)
 */
function isLegacyParams(params: any): boolean {
    return params.storyRef !== undefined && params.entity === undefined;
}

/**
 * AssemblyPlan - Manages Assembly lifecycle
 */
export class AssemblyPlan {
    private oneCore: any;
    private storeVersionedObject: (obj: any) => Promise<{
        hash: SHA256Hash<any>;
        idHash: SHA256IdHash<any>;
        versionHash: SHA256Hash<any>;
    }>;
    private getObjectByIdHash: (idHash: SHA256IdHash<any>) => Promise<any>;
    private getObject: (hash: SHA256Hash<any>) => Promise<any>;

    constructor(deps: AssemblyPlanDependencies) {
        this.oneCore = deps.oneCore;
        this.storeVersionedObject = deps.storeVersionedObject;
        this.getObjectByIdHash = deps.getObjectByIdHash;
        this.getObject = deps.getObject;
    }

    // ==================== Assembly Operations ====================

    /**
     * Create or update an Assembly for an entity
     *
     * Assembly is identified by entity. Each call with the same entity
     * creates a new version. Different versions can reference different Stories.
     *
     * @throws Error if called with legacy signature (storyRef only, no entity)
     */
    async createAssembly(params: CreateAssemblyParams): Promise<{
        assembly: Assembly;
        hash: SHA256Hash<Assembly>;
        idHash: SHA256IdHash<Assembly>;
    }> {
        // Detect and reject legacy usage
        if (isLegacyParams(params)) {
            throw new Error(
                'DEPRECATED: createAssembly(storyRef) signature removed. ' +
                'Use createAssembly({ entity, storyRef }) instead.'
            );
        }

        const assembly: Assembly = {
            $type$: 'Assembly',
            entity: params.entity,
            storyRef: params.storyRef,
            created: params.created ?? Date.now(),
            ...(params.title && { title: params.title })
        };

        const result = await this.storeVersionedObject(assembly);

        return {
            assembly,
            hash: result.hash as SHA256Hash<Assembly>,
            idHash: result.idHash as SHA256IdHash<Assembly>
        };
    }

    /**
     * Get Assembly by entity ID hash (returns latest version)
     */
    async getAssemblyByEntity(entity: SHA256IdHash<any>): Promise<Assembly> {
        // Entity IS the Assembly ID in the new model
        return await this.getObjectByIdHash(entity as unknown as SHA256IdHash<Assembly>);
    }

    /**
     * @deprecated Use getAssemblyByEntity instead
     */
    async getAssembly(idHash: SHA256IdHash<Assembly>): Promise<Assembly> {
        return await this.getObjectByIdHash(idHash);
    }

    /**
     * Get the Story referenced by an Assembly
     */
    async getAssemblyStory(entity: SHA256IdHash<any>): Promise<Story> {
        const assembly = await this.getAssemblyByEntity(entity);
        return await this.getStory(assembly.storyRef);
    }

    // ==================== Plan Operations ====================

    /**
     * Create a new Plan (template with domain and patterns)
     */
    async createPlan(params: CreatePlanParams): Promise<{
        plan: Plan;
        hash: SHA256Hash<Plan>;
        idHash: SHA256IdHash<Plan>;
    }> {
        const plan: Plan = {
            $type$: 'Plan',
            id: params.id,
            name: params.name,
            description: params.description,
            demandPatterns: params.demandPatterns || [],
            supplyPatterns: params.supplyPatterns || [],
            matchingLogic: params.matchingLogic,
            minMatchScore: params.minMatchScore,
            metadata: params.metadata,
            creator: params.creator,
            created: Date.now(),
            status: params.status || 'active',
            domain: params.domain
        };

        const result = await this.storeVersionedObject(plan);

        return {
            plan,
            hash: result.hash as SHA256Hash<Plan>,
            idHash: result.idHash as SHA256IdHash<Plan>
        };
    }

    /**
     * Get Plan by ID hash
     */
    async getPlan(idHash: SHA256IdHash<Plan>): Promise<Plan> {
        return await this.getObjectByIdHash(idHash);
    }

    // ==================== Story Operations ====================

    /**
     * Create a Story (immutable audit trail)
     */
    async createStory(params: CreateStoryParams): Promise<{
        story: Story;
        hash: SHA256Hash<Story>;
        idHash: SHA256IdHash<Story>;
    }> {
        const story: Story = {
            $type$: 'Story',
            id: params.id,
            title: params.title,
            plan: params.plan,
            product: params.product,
            instanceVersion: params.instanceVersion,
            created: Date.now(),
            duration: params.duration,
            owner: params.owner
        };

        const result = await this.storeVersionedObject(story);

        return {
            story,
            hash: result.hash as SHA256Hash<Story>,
            idHash: result.idHash as SHA256IdHash<Story>
        };
    }

    /**
     * Get Story by ID hash
     */
    async getStory(idHash: SHA256IdHash<Story>): Promise<Story> {
        return await this.getObjectByIdHash(idHash);
    }
}

export default AssemblyPlan;
