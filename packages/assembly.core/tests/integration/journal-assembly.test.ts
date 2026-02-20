/**
 * Journal-Assembly Integration Tests
 *
 * Tests the complete journal-assembly pipeline:
 * 1. Plan creates Story → StoryFactory fires onStoryCreated
 * 2. AssemblyListener creates Assembly
 * 3. JournalPlan queries Assemblies
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AssemblyPlan } from '../../plans/AssemblyPlan.js';
import { JournalPlan } from '../../plans/JournalPlan.js';
import { AssemblyListener } from '../../listeners/AssemblyListener.js';
import { AssemblyDimension } from '../../dimensions/AssemblyDimension.js';
import type { Assembly, Story, Plan } from '../../types/Assembly.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

// Mock calculateHashOfObj to avoid needing recipe registration
vi.mock('@refinio/one.core-exp/lib/util/object.js', () => ({
    calculateHashOfObj: vi.fn(async (obj: any) => {
        return `mock-hash-${Date.now()}-${Math.random()}` as SHA256Hash<any>;
    })
}));

/**
 * Mock StoryFactory
 */
function createMockStoryFactory() {
    const listeners = new Set<(story: Story, storyIdHash: SHA256IdHash<Story>) => void>();

    return {
        onStoryCreated: (listener: (story: Story, storyIdHash: SHA256IdHash<Story>) => void) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        notifyListeners: (story: Story, storyIdHash: SHA256IdHash<Story>) => {
            for (const listener of listeners) {
                listener(story, storyIdHash);
            }
        }
    };
}

/**
 * Mock storage layer
 */
function createMockStorage() {
    const storage = new Map<string, any>();
    const idHashMap = new Map<string, string>(); // idHash → latest hash

    return {
        storeVersionedObject: vi.fn(async (obj: any) => {
            const hash = `hash-${Date.now()}-${Math.random()}` as SHA256Hash<any>;
            // For Assembly, entity is the ID property (not storyRef)
            const idHash = obj.entity || obj.id || `id-hash-${obj.$type$}-${Math.random()}` as SHA256IdHash<any>;
            const versionHash = hash;

            storage.set(hash, obj);
            idHashMap.set(idHash, hash);

            return { hash, idHash, versionHash };
        }),
        getObjectByIdHash: vi.fn(async (idHash: SHA256IdHash<any>) => {
            const hash = idHashMap.get(idHash);
            if (!hash) {
                throw new Error(`Object not found for idHash: ${idHash}`);
            }
            return storage.get(hash);
        }),
        getObject: vi.fn(async (hash: SHA256Hash<any>) => {
            const obj = storage.get(hash);
            if (!obj) {
                throw new Error(`Object not found for hash: ${hash}`);
            }
            return obj;
        }),
        getAllAssemblies: vi.fn(async () => {
            return Array.from(storage.values()).filter(
                (obj) => obj.$type$ === 'Assembly'
            );
        }),
        getStory: vi.fn(async (storyRef: SHA256IdHash<Story>) => {
            return await storage.get(storyRef) || {
                $type$: 'Story',
                id: storyRef,
                title: 'Mock Story',
                plan: 'mock-plan-id' as any,
                product: 'mock-product-hash' as any,
                instanceVersion: 'mock-instance-v1',
                created: Date.now()
            };
        }),
        getPlan: vi.fn(async (planIdHash: SHA256IdHash<Plan>) => {
            return storage.get(planIdHash) || {
                $type$: 'Plan',
                id: planIdHash,
                name: 'Mock Plan',
                demandPatterns: [],
                supplyPatterns: [],
                created: Date.now(),
                domain: 'identity'
            };
        }),
        storage,
        idHashMap
    };
}

/**
 * Create a mock Story (minimal interface)
 */
function createMockStory(overrides?: Partial<Story>): Story {
    return {
        $type$: 'Story',
        id: 'SomeonePlan.createSomeone(name:string,personId:SHA256IdHash)',
        title: 'Create Someone',
        plan: 'plan-id-hash-123' as SHA256IdHash<Plan>,
        product: '' as any, // Will be set by StoryFactory
        instanceVersion: 'instance-v1',
        created: Date.now(),
        owner: 'owner-123' as SHA256IdHash<Person>,
        ...overrides
    } as Story;
}

/**
 * Create a mock Plan (minimal interface)
 */
function createMockPlan(overrides?: Partial<Plan>): Plan {
    return {
        $type$: 'Plan',
        id: 'plan-id-hash-123',
        name: 'TestPlan',
        description: 'A test plan',
        ...overrides
    } as Plan;
}

describe('Journal-Assembly Integration', () => {
    let mockStoryFactory: ReturnType<typeof createMockStoryFactory>;
    let mockStorage: ReturnType<typeof createMockStorage>;
    let assemblyPlan: AssemblyPlan;
    let journalPlan: JournalPlan;
    let assemblyListener: AssemblyListener;
    let assemblyDimension: AssemblyDimension;

    beforeEach(async () => {
        // Create mocks
        mockStoryFactory = createMockStoryFactory();
        mockStorage = createMockStorage();

        // Create and initialize AssemblyDimension
        assemblyDimension = new AssemblyDimension();
        await assemblyDimension.init();

        // Create AssemblyPlan
        assemblyPlan = new AssemblyPlan({
            oneCore: {},
            storeVersionedObject: mockStorage.storeVersionedObject,
            getObjectByIdHash: mockStorage.getObjectByIdHash,
            getObject: mockStorage.getObject
        });

        // Create JournalPlan (uses AssemblyDimension)
        journalPlan = new JournalPlan({
            assemblyDimension
        });

        // Create AssemblyListener (indexes into AssemblyDimension)
        assemblyListener = new AssemblyListener({
            storyFactory: mockStoryFactory as any,
            assemblyPlan,
            assemblyDimension,
            getPlan: mockStorage.getPlan
        });
    });

    it('should create Assembly when Plan creates Story', async () => {
        // Initialize listener
        assemblyListener.init();
        expect(assemblyListener.isActive()).toBe(true);

        // Create Story (simulating SomeonePlan.createSomeone)
        // The listener will create an Assembly when notified
        const story = createMockStory();

        // Set Story.product to an entity ID (the entity being tracked)
        // The listener uses this as the Assembly's entity
        story.product = 'entity-123' as any;

        // Store the story so it can be retrieved
        mockStorage.storage.set(story.id as any, story);

        // Trigger StoryFactory hook (simulates Story creation)
        // The listener will CREATE an Assembly with entity = story.product
        mockStoryFactory.notifyListeners(story, story.id as SHA256IdHash<Story>);

        // Wait for async handling
        await new Promise(resolve => setTimeout(resolve, 10));

        // Verify: storeVersionedObject was called to create the Assembly
        expect(mockStorage.storeVersionedObject).toHaveBeenCalled();

        // Verify: JournalPlan can query the Assembly created by the listener
        const assemblies = await journalPlan.queryAssemblies({});
        expect(assemblies).toHaveLength(1);
        expect(assemblies[0].assembly.$type$).toBe('Assembly');
        expect(assemblies[0].assembly.entity).toBe('entity-123');
        expect(assemblies[0].story).toBeDefined();
        expect(assemblies[0].story.$type$).toBe('Story');
    });

    it('should filter Assemblies by planType', async () => {
        // Note: We index directly without the listener to have precise control over data

        // Create multiple Stories from different Plans
        const stories: Story[] = [
            createMockStory({
                id: 'SomeonePlan.createSomeone(name:string,personId:SHA256IdHash)',
                title: 'Create Someone - Alice',
                created: 1000
            }),
            createMockStory({
                id: 'OneInstancePlan.initialize(ownerId:SHA256IdHash,secret:string)',
                title: 'Initialize Instance',
                plan: 'plan-id-hash-456' as any,
                created: 2000
            }),
            createMockStory({
                id: 'SomeonePlan.updateSomeone(someoneId:SHA256IdHash,updates:object)',
                title: 'Update Someone - Bob',
                created: 3000
            })
        ];

        // Create Assemblies and index them directly (without listener)
        for (let i = 0; i < stories.length; i++) {
            const story = stories[i];
            const assemblyResult = await assemblyPlan.createAssembly({
                entity: `entity-${i}` as any,  // Each story creates a different entity
                storyRef: story.id as any
            });

            story.product = assemblyResult.idHash as any;
            mockStorage.storage.set(story.id as any, story);

            // Index directly into dimension
            const plan = createMockPlan({ id: story.plan as string });
            assemblyDimension.indexAssembly(
                assemblyResult.idHash,
                assemblyResult.hash,
                assemblyResult.assembly,
                story,
                plan
            );
        }

        // Query all Assemblies
        const allAssemblies = await journalPlan.queryAssemblies({});
        expect(allAssemblies).toHaveLength(3);

        // Filter by SomeonePlan only
        const someoneAssemblies = await journalPlan.queryAssemblies({
            planTypes: ['SomeonePlan']
        });
        expect(someoneAssemblies).toHaveLength(2);
        expect(someoneAssemblies.every(item => item.story.id.startsWith('SomeonePlan'))).toBe(true);

        // Filter by OneInstancePlan only
        const instanceAssemblies = await journalPlan.queryAssemblies({
            planTypes: ['OneInstancePlan']
        });
        expect(instanceAssemblies).toHaveLength(1);
        expect(instanceAssemblies[0].story.id).toContain('OneInstancePlan');

        // Filter by multiple planTypes
        const multipleAssemblies = await journalPlan.queryAssemblies({
            planTypes: ['SomeonePlan', 'OneInstancePlan']
        });
        expect(multipleAssemblies).toHaveLength(3);
    });

    it('should return Assemblies sorted by created timestamp', async () => {
        // Note: Index directly without listener to have precise control over timestamps

        // Create Stories with different timestamps
        const stories: Story[] = [
            createMockStory({
                id: 'SomeonePlan.createSomeone(name:string,personId:SHA256IdHash)-1',
                created: 1000
            }),
            createMockStory({
                id: 'SomeonePlan.createSomeone(name:string,personId:SHA256IdHash)-3',
                created: 3000
            }),
            createMockStory({
                id: 'SomeonePlan.createSomeone(name:string,personId:SHA256IdHash)-2',
                created: 2000
            })
        ];

        // Create Assemblies with matching timestamps and index directly
        for (let i = 0; i < stories.length; i++) {
            const story = stories[i];
            const assemblyResult = await assemblyPlan.createAssembly({
                entity: `entity-sort-${i}` as any,
                storyRef: story.id as any,
                created: story.created  // Pass created timestamp
            });

            story.product = assemblyResult.idHash as any;
            mockStorage.storage.set(story.id as any, story);

            // Index directly into dimension
            const plan = createMockPlan({ id: story.plan as string });
            assemblyDimension.indexAssembly(
                assemblyResult.idHash,
                assemblyResult.hash,
                assemblyResult.assembly,
                story,
                plan
            );
        }

        // Query with descending order (newest first - default)
        const descAssemblies = await journalPlan.queryAssemblies({
            sortBy: 'created',
            order: 'desc'
        });
        expect(descAssemblies).toHaveLength(3);
        expect(descAssemblies[0].assembly.created).toBe(3000);
        expect(descAssemblies[1].assembly.created).toBe(2000);
        expect(descAssemblies[2].assembly.created).toBe(1000);

        // Query with ascending order (oldest first)
        const ascAssemblies = await journalPlan.queryAssemblies({
            sortBy: 'created',
            order: 'asc'
        });
        expect(ascAssemblies).toHaveLength(3);
        expect(ascAssemblies[0].assembly.created).toBe(1000);
        expect(ascAssemblies[1].assembly.created).toBe(2000);
        expect(ascAssemblies[2].assembly.created).toBe(3000);
    });

    it('should limit query results', async () => {
        // Note: Index directly without listener to have precise control over data

        // Create 5 Stories
        const stories: Story[] = Array.from({ length: 5 }, (_, i) =>
            createMockStory({
                id: `SomeonePlan.createSomeone(name:string,personId:SHA256IdHash)-${i}`,
                created: 1000 + i * 100
            })
        );

        // Create Assemblies and index directly
        for (let i = 0; i < stories.length; i++) {
            const story = stories[i];
            const assemblyResult = await assemblyPlan.createAssembly({
                entity: `entity-limit-${i}` as any,
                storyRef: story.id as any,
                created: story.created
            });

            story.product = assemblyResult.idHash as any;
            mockStorage.storage.set(story.id as any, story);

            // Index directly into dimension
            const plan = createMockPlan({ id: story.plan as string });
            assemblyDimension.indexAssembly(
                assemblyResult.idHash,
                assemblyResult.hash,
                assemblyResult.assembly,
                story,
                plan
            );
        }

        // Query all
        const allAssemblies = await journalPlan.queryAssemblies({});
        expect(allAssemblies).toHaveLength(5);

        // Query with limit
        const limitedAssemblies = await journalPlan.queryAssemblies({
            limit: 2
        });
        expect(limitedAssemblies).toHaveLength(2);
    });

    it('should include both Assembly and Story in results', async () => {
        // Note: Index directly without listener to have precise control over data

        // Create Story
        const story = createMockStory();

        // Create Assembly
        const assemblyResult = await assemblyPlan.createAssembly({
            entity: 'entity-both-test' as any,
            storyRef: story.id as any
        });

        story.product = assemblyResult.idHash as any;
        mockStorage.storage.set(story.id as any, story);

        // Index directly into dimension
        const plan = createMockPlan({ id: story.plan as string });
        assemblyDimension.indexAssembly(
            assemblyResult.idHash,
            assemblyResult.hash,
            assemblyResult.assembly,
            story,
            plan
        );

        // Query
        const assemblies = await journalPlan.queryAssemblies({});
        expect(assemblies).toHaveLength(1);

        const result = assemblies[0];
        expect(result).toHaveProperty('assembly');
        expect(result).toHaveProperty('story');
        expect(result.assembly.$type$).toBe('Assembly');
        expect(result.story.$type$).toBe('Story');
        expect(result.assembly.storyRef).toBe(story.id);
        expect(result.story.id).toBe(story.id);
    });

    it('should throw error when Story.product is empty', async () => {
        // Initialize listener
        assemblyListener.init();

        // Create Story without product
        const story = createMockStory({
            product: '' as any
        });

        // Expect error when trying to create/update Assembly
        await expect(
            assemblyListener.createAssemblyForStory(story, 'test-story-id' as any)
        ).rejects.toThrow('Story.product is empty - cannot create Assembly without entity');
    });

    it('should cleanup listener when destroyed', () => {
        // Initialize listener
        assemblyListener.init();
        expect(assemblyListener.isActive()).toBe(true);

        // Destroy listener
        assemblyListener.destroy();
        expect(assemblyListener.isActive()).toBe(false);

        // Verify listener is no longer called
        const story = createMockStory();
        mockStoryFactory.notifyListeners(story, story.id as SHA256IdHash<Story>);

        // No errors should occur (listener not called)
    });
});
