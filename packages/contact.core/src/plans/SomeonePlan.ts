/**
 * SomeonePlan - Someone operations with Story/Assembly tracking
 *
 * This wraps Someone creation/update operations with StoryFactory integration
 * so that Assemblies are created for audit trail and journal visibility.
 *
 * Key difference from one.models/SomeoneModel:
 * - SomeoneModel directly stores objects (no Assembly)
 * - SomeonePlan wraps operations with storyFactory.recordExecution() (creates Assembly)
 */

import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js'
import type { Person, OneObjectTypes } from '@refinio/one.core-exp/lib/recipes.js'
import type { StoryFactory, ExecutionMetadata, ExecutionResult, OperationResult, Plan } from '@refinio/api/plan-system'

// Types for Someone and Profile (from one.models recipes)
export interface Someone {
    $type$: 'Someone'
    someoneId: string
    mainProfile: SHA256IdHash<any>
    identities: Map<SHA256IdHash<Person>, Set<SHA256IdHash<any>>>
}

export interface Profile {
    $type$: 'Profile'
    profileId: string
    personId: SHA256IdHash<Person>
    owner: SHA256IdHash<Person>
    personDescription?: SHA256Hash<any>[]
    communicationEndpoint?: SHA256Hash<any>[]
}

// Request/Response types
export interface CreateOwnerSomeoneRequest {
    someoneId: string
    personId: SHA256IdHash<Person>
    displayName?: string
}

export interface CreateOwnerSomeoneResponse {
    success: boolean
    someoneIdHash?: SHA256IdHash<Someone>
    profileIdHash?: SHA256IdHash<any>
    storyIdHash?: string
    assemblyIdHash?: string
    error?: string
}

/**
 * Dependencies required by SomeonePlan
 * Uses dependency injection for testability and platform independence
 */
export interface SomeonePlanDependencies {
    /** Store a versioned object - returns { hash, idHash, versionHash } */
    storeVersionedObject: (obj: any) => Promise<{ hash: SHA256Hash<any>; idHash: SHA256IdHash<any>; versionHash?: SHA256Hash<any> }>
    /** Store an unversioned object - returns { hash } */
    storeUnversionedObject: (obj: any) => Promise<{ hash: SHA256Hash<any> }>
    /** Calculate idHash of an object */
    calculateIdHashOfObj: (obj: any) => Promise<SHA256IdHash<any>>
    /** Get default keys for a person/instance */
    getDefaultKeys?: (idHash: SHA256IdHash<any>) => Promise<any>
    /** Get instance ID hash */
    getInstanceIdHash?: () => SHA256IdHash<any> | undefined
}

/**
 * SomeonePlan - Creates Someone with Story/Assembly tracking
 *
 * Usage:
 * ```typescript
 * const someonePlan = new SomeonePlan(dependencies, storyFactory);
 * const result = await someonePlan.createOwnerSomeone({
 *     someoneId: 'me',
 *     personId: ownerPersonId,
 *     displayName: 'Demo User'
 * });
 * // result.assemblyIdHash contains the Assembly for journal display
 * ```
 */
export class SomeonePlan {
    static readonly PLAN_ID = 'SomeonePlan'
    static readonly PLAN_NAME = 'Someone Plan'
    static readonly PLAN_DESCRIPTION = 'Manages Someone objects with Story/Assembly tracking'
    static readonly PLAN_DOMAIN = 'identity'

    private deps: SomeonePlanDependencies
    private storyFactory: StoryFactory | null = null
    /** Cached Plan idHash - populated when storyFactory is set */
    private planIdHash: SHA256IdHash<Plan> | null = null

    constructor(deps: SomeonePlanDependencies) {
        this.deps = deps
        // Note: call setStoryFactory() after construction to register the Plan
    }

    /**
     * Set the StoryFactory and register the Plan ONE object.
     * This stores the Plan and caches its real SHA256IdHash.
     */
    async setStoryFactory(factory: StoryFactory): Promise<void> {
        this.storyFactory = factory

        // Register the Plan ONE object and get its real hash
        this.planIdHash = await factory.registerPlan({
            id: SomeonePlan.PLAN_ID,
            name: SomeonePlan.PLAN_NAME,
            description: SomeonePlan.PLAN_DESCRIPTION,
            domain: SomeonePlan.PLAN_DOMAIN,
            demandPatterns: [
                { keywords: ['owner', 'identity-management', 'self'] },
                { keywords: ['contact', 'someone', 'profile'] }
            ],
            supplyPatterns: [
                { keywords: ['someone', 'owner', 'profile', 'me'] },
                { keywords: ['identity', 'contact', 'person'] }
            ]
        })

        console.log(`[SomeonePlan] Registered Plan with hash: ${this.planIdHash.substring(0, 8)}...`)
    }

    /**
     * Get the Plan's real SHA256IdHash (must be initialized first)
     */
    getPlanIdHash(): SHA256IdHash<Plan> {
        if (!this.planIdHash) {
            throw new Error('[SomeonePlan] Plan not registered - call setStoryFactory first')
        }
        return this.planIdHash
    }

    /**
     * Create the owner Someone with Assembly tracking
     *
     * This is the main entry point for creating the owner identity.
     * It creates:
     * 1. A Profile with optional PersonName
     * 2. A Someone object linking to the Profile
     * 3. A Story and Assembly for audit trail
     *
     * ASSEMBLY SEMANTICS:
     * - Demand: System needs an owner identity
     * - Supply: Someone provides the owner identity
     * - Match: Owner creation satisfies identity requirements
     */
    async createOwnerSomeone(request: CreateOwnerSomeoneRequest): Promise<ExecutionResult<CreateOwnerSomeoneResponse>> {
        console.log(`[SomeonePlan] Creating owner Someone: ${request.someoneId}`)

        // If no StoryFactory, fall back to direct creation (no Assembly)
        if (!this.storyFactory) {
            console.warn('[SomeonePlan] No StoryFactory - creating without Assembly')
            return this.createOwnerSomeoneWithoutStory(request)
        }

        // Story metadata - just tracks "what Plan ran, what product was created"
        // Assembly (demand/supply) is a separate concern created by application code
        const displayName = request.displayName || 'Me';
        const metadata: ExecutionMetadata = {
            title: `Identity "${displayName}" created`,
            planId: this.getPlanIdHash(),
            planTypeName: SomeonePlan.PLAN_ID,
            owner: request.personId,
            instanceVersion: `instance-${Date.now()}`
        }

        // Use wrapExecution to execute operation and create Story atomically
        const result = await this.storyFactory.wrapExecution(
            metadata,
            async (): Promise<OperationResult<CreateOwnerSomeoneResponse>> => {
                const createResult = await this.createOwnerSomeoneInternal(request)
                return {
                    result: createResult,
                    // The Someone's idHash is the product (as a hash for Story.product)
                    productHash: createResult.someoneIdHash as unknown as SHA256Hash<OneObjectTypes>
                }
            }
        )

        console.log(`[SomeonePlan] ✅ Created owner Someone with Story: ${result.storyId?.toString().substring(0, 8)}...`)

        return {
            result: {
                ...result.result,
                storyIdHash: String(result.storyId),
                assemblyIdHash: result.assemblyId ? String(result.assemblyId) : undefined
            },
            storyId: result.storyId,
            assemblyId: result.assemblyId
        }
    }

    /**
     * Internal implementation of owner Someone creation
     */
    private async createOwnerSomeoneInternal(request: CreateOwnerSomeoneRequest): Promise<CreateOwnerSomeoneResponse> {
        const { storeVersionedObject, storeUnversionedObject, calculateIdHashOfObj } = this.deps

        // 1. Create PersonName description (if displayName provided)
        const personDescriptions: SHA256Hash<any>[] = []
        if (request.displayName) {
            const personNameResult = await storeUnversionedObject({
                $type$: 'PersonName',
                name: request.displayName
            })
            personDescriptions.push(personNameResult.hash)
        }

        // 2. Create Profile for the owner
        const profile: Profile = {
            $type$: 'Profile',
            profileId: 'default',
            personId: request.personId,
            owner: request.personId,
            personDescription: personDescriptions,
            communicationEndpoint: []
        }

        const profileResult = await storeVersionedObject(profile)
        console.log(`[SomeonePlan] Created Profile ${profileResult.idHash.toString().substring(0, 8)}...`)

        // 3. Create Someone object
        const someone: Someone = {
            $type$: 'Someone',
            someoneId: request.someoneId,
            mainProfile: profileResult.idHash,
            identities: new Map([[request.personId, new Set([profileResult.idHash])]])
        }

        const someoneResult = await storeVersionedObject(someone)
        const someoneIdHash = await calculateIdHashOfObj(someoneResult)
        console.log(`[SomeonePlan] Created Someone ${someoneIdHash.toString().substring(0, 8)}...`)

        return {
            success: true,
            someoneIdHash: someoneIdHash as SHA256IdHash<Someone>,
            profileIdHash: profileResult.idHash
        }
    }

    /**
     * Fallback creation without Story/Assembly (when StoryFactory not available)
     */
    private async createOwnerSomeoneWithoutStory(request: CreateOwnerSomeoneRequest): Promise<ExecutionResult<CreateOwnerSomeoneResponse>> {
        const response = await this.createOwnerSomeoneInternal(request)
        return {
            result: response,
            storyId: undefined,
            assemblyId: undefined
        }
    }

    /**
     * Record an existing Someone as an Assembly (for retroactive tracking)
     *
     * Use this when a Someone was created by leuteModel.init() without Assembly.
     * This creates an Assembly pointing to the existing Someone.
     */
    async recordExistingSomeone(
        someoneIdHash: SHA256IdHash<Someone>,
        personId: SHA256IdHash<Person>,
        displayName?: string
    ): Promise<ExecutionResult<{ success: boolean; assemblyIdHash?: string }>> {
        console.log(`[SomeonePlan] Recording existing Someone ${someoneIdHash.toString().substring(0, 8)}... as Assembly`)

        if (!this.storyFactory) {
            console.warn('[SomeonePlan] No StoryFactory - cannot record existing Someone')
            return {
                result: { success: false },
                storyId: undefined,
                assemblyId: undefined
            }
        }

        // Story metadata - just tracks "what Plan ran, what product was created"
        // Assembly (demand/supply) is a separate concern created by application code
        const name = displayName || 'Me';
        const metadata: ExecutionMetadata = {
            title: `Identity "${name}" established`,
            planId: this.getPlanIdHash(),
            planTypeName: SomeonePlan.PLAN_ID,
            owner: personId,
            instanceVersion: `instance-${Date.now()}`
        }

        // Use wrapExecution to create Story for the existing Someone
        const result = await this.storyFactory.wrapExecution(
            metadata,
            async (): Promise<OperationResult<{ success: boolean; someoneIdHash: string }>> => {
                return {
                    result: { success: true, someoneIdHash: someoneIdHash as unknown as string },
                    // The existing Someone's idHash is the product
                    productHash: someoneIdHash as unknown as SHA256Hash<OneObjectTypes>
                }
            }
        )

        console.log(`[SomeonePlan] ✅ Recorded existing Someone with Story: ${result.storyId?.toString().substring(0, 8)}...`)

        return {
            result: {
                success: true,
                assemblyIdHash: result.assemblyId ? String(result.assemblyId) : undefined
            },
            storyId: result.storyId,
            assemblyId: result.assemblyId
        }
    }
}
