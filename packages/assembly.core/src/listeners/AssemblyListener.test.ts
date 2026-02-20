/**
 * AssemblyListener Tests
 *
 * Basic tests to verify AssemblyListener functionality
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AssemblyListener } from './AssemblyListener.js';
import type { Story } from '../types/Assembly.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';

// Mock calculateHashOfObj to avoid needing recipe registration
vi.mock('@refinio/one.core-exp/lib/util/object.js', () => ({
    calculateHashOfObj: vi.fn(async (obj: any) => {
        return `mock-hash-${Date.now()}-${Math.random()}` as SHA256Hash<any>;
    })
}));

// Mock dependencies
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

function createMockAssemblyPlan() {
    const assemblies = new Map();

    return {
        createAssembly: async (params: any) => {
            const assembly = {
                ...params,
                $type$: 'Assembly',
                created: Date.now()
            };
            // entity is the ID property - determines Assembly identity
            const idHash = params.entity || `mock-assembly-id-${Date.now()}`;
            assemblies.set(idHash, assembly);

            return {
                assembly,
                hash: `mock-hash-${Date.now()}` as any,
                idHash: idHash as any
            };
        },
        getAssembly: async (idHash: any) => {
            const assembly = assemblies.get(idHash);
            if (!assembly) {
                throw new Error(`Assembly not found: ${idHash}`);
            }
            return assembly;
        }
    };
}

function createMockStory(overrides?: Partial<Story>): Story {
    return {
        $type$: 'Story',
        id: 'test-story-123',
        title: 'Test Story',
        description: 'A test story',
        plan: 'mock-plan-id' as any,
        product: 'mock-assembly-id' as any,
        instanceVersion: 'mock-instance-v1',
        outcome: 'success',
        success: true,
        created: Date.now(),
        owner: 'mock-owner-id',
        domain: 'test',
        ...overrides
    } as Story;
}

describe('AssemblyListener', () => {
    it('should register with StoryFactory on init', () => {
        const mockFactory = createMockStoryFactory();
        const mockPlan = createMockAssemblyPlan();

        const listener = new AssemblyListener({
            storyFactory: mockFactory as any,
            assemblyPlan: mockPlan as any
        });

        expect(listener.isActive()).toBe(false);

        listener.init();

        expect(listener.isActive()).toBe(true);
    });

    it('should unregister when destroyed', () => {
        const mockFactory = createMockStoryFactory();
        const mockPlan = createMockAssemblyPlan();

        const listener = new AssemblyListener({
            storyFactory: mockFactory as any,
            assemblyPlan: mockPlan as any
        });

        listener.init();
        expect(listener.isActive()).toBe(true);

        listener.destroy();
        expect(listener.isActive()).toBe(false);
    });

    it('should handle Story creation events', async () => {
        const mockFactory = createMockStoryFactory();
        const mockPlan = createMockAssemblyPlan();

        // Pre-populate an assembly that StoryFactory would have created
        const storyId = 'mock-assembly-id' as any;
        await mockPlan.createAssembly({
            storyRef: storyId,
            supply: { domain: 'test', subjects: [], keywords: [], ownerId: 'owner1' },
            demand: { domain: 'test', keywords: [], trustLevel: 'me' },
            instanceVersion: 'v1',
            status: 'active'
        });

        const listener = new AssemblyListener({
            storyFactory: mockFactory as any,
            assemblyPlan: mockPlan as any
        });

        listener.init();

        const story = createMockStory({
            product: storyId
        });

        // Simulate Story creation (StoryFactory calls this AFTER Assembly is created)
        mockFactory.notifyListeners(story, storyId as SHA256IdHash<Story>);

        // Wait for async handling
        await new Promise(resolve => setTimeout(resolve, 10));

        // Verify Assembly was retrieved (since story.product is set)
        const assembly = await mockPlan.getAssembly(story.product);
        expect(assembly).toBeDefined();
    });

    it('should create or update Assembly when Story has product set', async () => {
        const mockFactory = createMockStoryFactory();
        const mockPlan = createMockAssemblyPlan();

        // Pre-populate an assembly
        const storyId = 'mock-assembly-id' as any;
        await mockPlan.createAssembly({
            storyRef: storyId,
            supply: { domain: 'test', subjects: [], keywords: [], ownerId: 'owner1' },
            demand: { domain: 'test', keywords: [], trustLevel: 'me' },
            instanceVersion: 'v1',
            status: 'active'
        });

        const listener = new AssemblyListener({
            storyFactory: mockFactory as any,
            assemblyPlan: mockPlan as any
        });

        const story = createMockStory({
            product: storyId
        });

        const result = await listener.createAssemblyForStory(story, storyId);

        expect(result).toBeDefined();
        expect(result.assembly).toBeDefined();
        expect(result.idHash).toBeDefined();
    });

    it('should throw error when Story.product is empty', async () => {
        const mockFactory = createMockStoryFactory();
        const mockPlan = createMockAssemblyPlan();

        const listener = new AssemblyListener({
            storyFactory: mockFactory as any,
            assemblyPlan: mockPlan as any
        });

        const story = createMockStory({
            product: '' as any // Empty product field
        });

        await expect(listener.createAssemblyForStory(story, 'test-story-id' as any)).rejects.toThrow(
            'Story.product is empty - cannot create Assembly without entity'
        );
    });
});
