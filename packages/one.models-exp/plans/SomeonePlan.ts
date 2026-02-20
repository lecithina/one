/**
 * SomeonePlan - Pure business logic for Someone operations with Story tracking
 *
 * Wraps SomeoneModel operations (create/update Someone) with Story creation
 * for audit trails. When Stories are created, the onStoryCreated hook fires,
 * allowing assembly.core to create Assemblies.
 *
 * Pattern based on GroupPlan and ContactsPlan from chat.core.
 */

import type {SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {Person} from '@refinio/one.core-exp/lib/recipes.js';
import {storeVersionedObject, getObjectByIdHash} from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import {storeUnversionedObject} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import {ensureIdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import {calculateIdHashOfObj} from '@refinio/one.core-exp/lib/util/object.js';
import type {StoryFactory, ExecutionMetadata, ExecutionResult} from '@refinio/refinio.api/plan-system';
import type {Someone} from '../lib/recipes/Leute/Someone.js';
import type {Profile} from '../lib/recipes/Leute/Profile.js';
import ProfileModel from '../lib/models/Leute/ProfileModel.js';
import SomeoneModel from '../lib/models/Leute/SomeoneModel.js';
import type LeuteModel from '../src/models/Leute/LeuteModel.js';

// Request/Response types
export interface CreateSomeoneRequest {
    name: string;
    personId: SHA256IdHash<Person>;
    email?: string;
}

export interface CreateSomeoneResponse {
    success: boolean;
    someoneIdHash?: SHA256IdHash<Someone>;
    profileIdHash?: SHA256IdHash<Profile>;
    storyIdHash?: string;
    assemblyIdHash?: string;
    error?: string;
}

export interface UpdateSomeoneRequest {
    someoneId: SHA256IdHash<Someone>;
    updates: Partial<Someone>;
}

export interface UpdateSomeoneResponse {
    success: boolean;
    someoneIdHash?: SHA256IdHash<Someone>;
    storyIdHash?: string;
    assemblyIdHash?: string;
    error?: string;
}

/**
 * SomeonePlan - Pure business logic for Someone operations
 *
 * Dependencies injected via constructor:
 * - leuteModel: For accessing owner identity
 * - storyFactory: For recording execution with Story/Assembly tracking
 */
export class SomeonePlan {
    static get planName(): string { return 'Someone'; }
    static get description(): string { return 'Manages Someone objects with Story/Assembly tracking'; }
    static get version(): string { return '1.0.0'; }
    static get planId(): string { return 'SomeonePlan'; }

    private leuteModel: LeuteModel;
    private storyFactory: StoryFactory;

    constructor(leuteModel: LeuteModel, storyFactory: StoryFactory) {
        if (!leuteModel) {
            throw new Error('leuteModel is required');
        }
        if (!storyFactory) {
            throw new Error('storyFactory is required');
        }
        this.leuteModel = leuteModel;
        this.storyFactory = storyFactory;
    }

    /**
     * Get current instance version for Story/Assembly tracking
     */
    private getCurrentInstanceVersion(): string {
        // Use timestamp as fallback
        return `instance-${Date.now()}`;
    }

    /**
     * Create a Someone object
     *
     * ASSEMBLY SEMANTICS:
     * - Demand: Need to track a contact in the system
     * - Supply: Someone provides identity management and profile linking
     * - Match: Someone creation satisfies contact tracking requirements
     */
    async createSomeone(request: CreateSomeoneRequest): Promise<ExecutionResult<CreateSomeoneResponse>> {
        const owner = await this.leuteModel.myMainIdentity();

        const metadata: ExecutionMetadata = {
            title: `Create contact: ${request.name}`,
            description: `Creating Someone object for ${request.name} (${request.personId})`,
            planId: `${SomeonePlan.planId}.createSomeone`,
            owner: owner || 'unknown',
            domain: 'identity',
            instanceVersion: this.getCurrentInstanceVersion(),

            // ASSEMBLY: Demand (need contact tracking) + Supply (Someone provides identity management)
            demand: {
                domain: 'identity',
                keywords: ['identity-management', 'contact-tracking'],
                trustLevel: 'me'
            },
            supply: {
                domain: 'identity',
                keywords: ['someone', 'profile', 'contact'],
                subjects: ['identity'],
                ownerId: owner || 'unknown'
            }
        };

        const result = await this.storyFactory.recordExecution(
            metadata,
            async () => {
                // Create Profile using ProfileModel
                const profile = await ProfileModel.constructWithNewProfile(
                    ensureIdHash(request.personId),
                    ensureIdHash(owner),
                    'default',
                    [], // communicationEndpoints
                    []  // personDescriptions
                );
                await profile.saveAndLoad();

                // Update profile with PersonName if name is provided
                if (request.name) {
                    const personNameObj = {
                        $type$: 'PersonName' as const,
                        name: request.name
                    };
                    const personNameResult = await storeUnversionedObject(personNameObj);

                    // Create updated profile with PersonName
                    const updatedProfile = {
                        $type$: 'Profile' as const,
                        profileId: profile.profileId,
                        personId: profile.personId,
                        owner: profile.owner,
                        personDescription: [personNameResult.hash],
                        communicationEndpoint: profile.communicationEndpoints || []
                    };
                    await storeVersionedObject(updatedProfile);
                }

                // Create Someone using SomeoneModel
                const someone = await SomeoneModel.constructWithNewSomeone(
                    this.leuteModel,
                    request.personId,
                    profile
                );

                console.log(`[SomeonePlan] Created Someone ${someone.idHash.toString().substring(0, 8)} for ${request.name}`);

                return {
                    success: true,
                    someoneIdHash: someone.idHash,
                    profileIdHash: profile.idHash
                } as CreateSomeoneResponse;
            }
        );

        return {
            result: {
                ...result.result!,
                storyIdHash: String(result.storyId),
                assemblyIdHash: String(result.assemblyId)
            },
            storyId: result.storyId,
            assemblyId: result.assemblyId
        };
    }

    /**
     * Update a Someone object
     *
     * ASSEMBLY SEMANTICS:
     * - Demand: Need to update contact information
     * - Supply: Someone update provides updated identity data
     * - Match: Update operation satisfies contact management requirements
     */
    async updateSomeone(request: UpdateSomeoneRequest): Promise<ExecutionResult<UpdateSomeoneResponse>> {
        const owner = await this.leuteModel.myMainIdentity();

        const metadata: ExecutionMetadata = {
            title: `Update contact`,
            description: `Updating Someone object ${request.someoneId}`,
            planId: `${SomeonePlan.planId}.updateSomeone`,
            owner: owner || 'unknown',
            domain: 'identity',
            instanceVersion: this.getCurrentInstanceVersion(),

            // ASSEMBLY: Demand (need contact update) + Supply (Someone provides updated data)
            demand: {
                domain: 'identity',
                keywords: ['identity-management', 'contact-update'],
                trustLevel: 'me'
            },
            supply: {
                domain: 'identity',
                keywords: ['someone', 'profile', 'update'],
                subjects: ['identity'],
                ownerId: owner || 'unknown'
            }
        };

        const result = await this.storyFactory.recordExecution(
            metadata,
            async () => {
                // Load current Someone object using ONE.core API
                const currentVersion = await getObjectByIdHash(request.someoneId);
                const currentSomeone = currentVersion.obj;

                // Create updated Someone object with applied updates using proper ONE.core pattern
                const updatedSomeone: Someone = {
                    ...currentSomeone,
                    ...request.updates
                };

                const storeResult = await storeVersionedObject(updatedSomeone);
                const updatedIdHash = await calculateIdHashOfObj(storeResult.obj);

                console.log(`[SomeonePlan] Updated Someone ${updatedIdHash.toString().substring(0, 8)}`);

                return {
                    success: true,
                    someoneIdHash: updatedIdHash
                } as UpdateSomeoneResponse;
            }
        );

        return {
            result: {
                ...result.result!,
                storyIdHash: String(result.storyId),
                assemblyIdHash: String(result.assemblyId)
            },
            storyId: result.storyId,
            assemblyId: result.assemblyId
        };
    }
}
