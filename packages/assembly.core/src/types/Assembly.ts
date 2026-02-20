/**
 * TypeScript type definitions for Plan/Story/Assembly architecture
 *
 * Architecture:
 * - Plan: Template with domain, patterns, and metadata
 * - Story: Immutable record of what happened (who, what, when)
 * - Assembly: Authority/compliance wrapper for Stories
 *
 * Relationships:
 * - Story.plan → Plan (which plan was executed)
 * - Story.product → any object (what was created)
 * - Story.owner → Person (who created it)
 * - Assembly.storyRef → Story (1:1 wrapper)
 * - Subject → Assembly (subjects reference assemblies)
 *
 * Domain and owner info come from Plan and Story respectively.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * Demand pattern for Plans
 */
export interface DemandPattern {
    keywords: string[];
    urgency?: number;
    criteria?: Record<string, unknown>;
}

/**
 * Supply pattern for Plans
 */
export interface SupplyPattern {
    keywords: string[];
    minTrustScore?: number;
    contextLevel?: number;
}

/**
 * Plan - Template with domain and learned patterns
 *
 * Plans contain:
 * - domain: What category this plan belongs to
 * - demandPatterns/supplyPatterns: Learned matching patterns
 * - creator: Who created this plan
 */
export interface Plan {
    $type$: 'Plan';
    id: string;  // ID property
    name: string;
    description?: string;
    demandPatterns: DemandPattern[];
    supplyPatterns: SupplyPattern[];
    matchingLogic?: string;
    minMatchScore?: number;
    metadata?: Map<string, string>;
    creator?: SHA256IdHash<Person>;
    created: number;
    modified?: number;
    status?: string;
    domain?: string;  // Domain this plan applies to
}

/**
 * Story - Immutable audit record of what happened
 *
 * Story documents:
 * - plan: Which Plan was executed
 * - product: What was created (any ONE object)
 * - owner: Who created this
 * - created/duration: When and how long
 */
export interface Story {
    $type$: 'Story';
    id: string;  // ID property
    title: string;
    plan: SHA256IdHash<Plan>;
    product: SHA256Hash<any>;  // The actual result object
    instanceVersion: string;
    created: number;
    duration?: number;
    owner?: SHA256IdHash<Person>;
}

/**
 * Assembly - Entity version history container
 *
 * Assembly provides:
 * - entity: The entity being tracked (ID property) - any ID object type
 * - storyRef: The Story documenting what changed in this version
 *
 * Each update creates a new Assembly version with the same entity
 * but potentially different storyRef.
 */
export interface Assembly {
    $type$: 'Assembly';

    /** Entity reference - ID property (tracks any ID object over time) */
    entity: SHA256IdHash<any>;

    /** Story reference - what changed in this version */
    storyRef: SHA256IdHash<Story>;

    /** Creation timestamp */
    created: number;

    /** Optional display title (overrides Story.title for display) */
    title?: string;
}

/**
 * Extend ONE.core's type system
 */
declare module '@OneObjectInterfaces' {
    export interface OneVersionedObjectInterfaces {
        Plan: Plan;
        Assembly: Assembly;
        Story: Story;
    }
}

/**
 * Plan creation parameters
 */
export interface CreatePlanParams {
    id: string;
    name: string;
    description?: string;
    demandPatterns?: DemandPattern[];
    supplyPatterns?: SupplyPattern[];
    matchingLogic?: string;
    minMatchScore?: number;
    metadata?: Map<string, string>;
    creator?: SHA256IdHash<Person>;
    status?: string;
    domain?: string;
}

/**
 * Assembly creation parameters
 */
export interface CreateAssemblyParams {
    /** Entity being tracked (any ID object) */
    entity: SHA256IdHash<any>;
    /** Story documenting what changed */
    storyRef: SHA256IdHash<Story>;
    /** Optional creation timestamp (defaults to Date.now()) */
    created?: number;
    /** Optional display title (overrides Story.title) */
    title?: string;
}

/**
 * Story creation parameters
 */
export interface CreateStoryParams {
    id: string;
    title: string;
    plan: SHA256IdHash<Plan>;
    product: SHA256Hash<any>;
    instanceVersion: string;
    duration?: number;
    owner?: SHA256IdHash<Person>;
}
