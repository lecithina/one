/**
 * AssemblyListener - Listens to StoryFactory and creates Assemblies when Stories are created
 *
 * This bridges the gap between refinio.api's StoryFactory and assembly.core's Assembly system.
 * When a Story is created via StoryFactory, we automatically create the corresponding Assembly.
 *
 * Flow:
 * 1. Plan executes operation and produces a product (e.g., Someone)
 * 2. StoryFactory.wrapExecution creates a Story with product = productHash
 * 3. StoryFactory notifies listeners with (story, storyIdHash)
 * 4. AssemblyListener CREATES Assembly with:
 *    - entity = story.product (the entity being tracked, often an idHash passed as content hash)
 *    - storyRef = storyIdHash (reference to the Story documenting this change)
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Story, Plan, Assembly } from '../types/Assembly.js';

export interface StoryFactory {
    onStoryCreated(listener: (story: Story, storyIdHash: SHA256IdHash<Story>) => void): () => void;
}
import type { AssemblyPlan } from '../plans/AssemblyPlan.js';
import type { AssemblyDimension } from '../dimensions/AssemblyDimension.js';

/**
 * Dependencies required by AssemblyListener
 */
export interface AssemblyListenerDependencies {
    /** StoryFactory to listen to */
    storyFactory: StoryFactory;
    /** AssemblyPlan to create/update assemblies */
    assemblyPlan: AssemblyPlan;
    /** AssemblyDimension to index assemblies (optional) */
    assemblyDimension?: AssemblyDimension;
    /** Function to get Plan by ID hash (required if assemblyDimension is provided) */
    getPlan?: (idHash: SHA256IdHash<Plan>) => Promise<Plan>;
    /** Callback when an assembly is indexed - use for persistence */
    onIndexed?: (idHash: SHA256IdHash<Assembly>) => void | Promise<void>;
}

/**
 * AssemblyListener - Registers with StoryFactory and creates Assemblies
 *
 * Usage:
 * ```typescript
 * const listener = new AssemblyListener({
 *   storyFactory,
 *   assemblyPlan
 * });
 *
 * listener.init();  // Start listening
 *
 * // Later, when done:
 * listener.destroy();  // Stop listening
 * ```
 */
export class AssemblyListener {
    private storyFactory: StoryFactory;
    private assemblyPlan: AssemblyPlan;
    private assemblyDimension?: AssemblyDimension;
    private getPlan?: (idHash: SHA256IdHash<Plan>) => Promise<Plan>;
    private onIndexed?: (idHash: SHA256IdHash<Assembly>) => void | Promise<void>;
    private unsubscribe?: () => void;

    constructor(deps: AssemblyListenerDependencies) {
        this.storyFactory = deps.storyFactory;
        this.assemblyPlan = deps.assemblyPlan;
        this.assemblyDimension = deps.assemblyDimension;
        this.getPlan = deps.getPlan;
        this.onIndexed = deps.onIndexed;
    }

    /**
     * Initialize the listener and start listening to Story creation events
     */
    init(): void {
        console.log('[AssemblyListener] 🟢 Initializing - registering with StoryFactory...');
        // Register callback with StoryFactory BEFORE any Stories might be created
        // Callback now receives both story and storyIdHash for Assembly creation
        this.unsubscribe = this.storyFactory.onStoryCreated(async (story, storyIdHash) => {
            console.log(`[AssemblyListener] 🔔 Received Story notification: ${storyIdHash.toString().substring(0, 16)}... (title: ${story.title})`);
            await this.handleStoryCreated(story, storyIdHash);
        });
        console.log('[AssemblyListener] 🟢 Registered with StoryFactory');
    }

    /**
     * Stop listening to Story creation events and cleanup
     */
    destroy(): void {
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = undefined;
        }
    }

    /**
     * Handle Story creation by creating an Assembly
     *
     * This is called automatically when StoryFactory creates a Story.
     *
     * @param story - The Story that was just created
     * @param storyIdHash - The Story's idHash (for Assembly.storyRef)
     */
    private async handleStoryCreated(story: Story, storyIdHash: SHA256IdHash<Story>): Promise<void> {
        await this.createAssemblyForStory(story, storyIdHash);
    }

    /**
     * Create an Assembly for a Story
     *
     * Assembly is created with:
     * - entity = story.product (the entity being tracked, typically an idHash passed as content hash)
     * - storyRef = storyIdHash (reference to the Story documenting this change)
     *
     * @param story - The Story that was just created
     * @param storyIdHash - The Story's idHash
     * @returns The Assembly with its hashes
     */
    async createAssemblyForStory(story: Story, storyIdHash: SHA256IdHash<Story>): Promise<{
        assembly: Assembly;
        hash: SHA256Hash<Assembly>;
        idHash: SHA256IdHash<Assembly>;
    }> {
        // Story.product is the entity being tracked (often an idHash passed as content hash)
        // We cast to any because story.product is a SHA256Hash but we treat it as an idHash
        const entity = story.product as unknown as SHA256IdHash<any>;
        if (!entity) {
            throw new Error('Story.product is empty - cannot create Assembly without entity');
        }

        // CREATE the Assembly (not retrieve it)
        // entity = what entity this Assembly tracks (from story.product)
        // storyRef = reference to the Story documenting this change
        // title = inherit from Story.title for display
        const result = await this.assemblyPlan.createAssembly({
            entity,
            storyRef: storyIdHash,
            title: story.title
        });

        const { assembly, hash, idHash } = result;

        console.log(`[AssemblyListener] Created Assembly ${idHash.toString().substring(0, 8)}... for entity ${entity.toString().substring(0, 8)}...`);

        // Index into AssemblyDimension if provided
        if (this.assemblyDimension) {
            try {
                let plan: any = null;
                if (this.getPlan && story.plan) {
                    try {
                        plan = await this.getPlan(story.plan);
                    } catch (planErr) {
                        console.warn(`[AssemblyListener] Could not fetch Plan ${story.plan?.toString().substring(0, 8)}...: ${planErr}`);
                        // Continue without plan - indexing still works
                    }
                }
                this.assemblyDimension.indexAssembly(
                    idHash,
                    hash,
                    assembly,
                    story as any,
                    plan
                );
                console.log(`[AssemblyListener] ✅ Indexed Assembly ${idHash.toString().substring(0, 8)}... into AssemblyDimension`);

                // Notify listener for persistence
                if (this.onIndexed) {
                    try {
                        await this.onIndexed(idHash);
                    } catch (persistErr) {
                        console.error(`[AssemblyListener] ❌ Failed to persist after indexing: ${persistErr}`);
                    }
                }
            } catch (indexErr) {
                console.error(`[AssemblyListener] ❌ Failed to index Assembly: ${indexErr}`);
            }
        }

        return {
            assembly,
            hash,
            idHash
        };
    }

    /**
     * Check if the listener is currently active
     */
    isActive(): boolean {
        return this.unsubscribe !== undefined;
    }
}
