/**
 * AssemblyPlan Tests - Entity-centric model
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { AssemblyPlan } from './AssemblyPlan.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Story, Plan } from '../types/Assembly.js';

describe('AssemblyPlan', () => {
    let assemblyPlan: AssemblyPlan;
    let storedObjects: any[] = [];

    const mockDeps = {
        oneCore: {},
        storeVersionedObject: async (obj: any) => {
            storedObjects.push(obj);
            return {
                hash: 'mock-hash' as SHA256Hash<any>,
                idHash: 'mock-id-hash' as SHA256IdHash<any>,
                versionHash: 'mock-version-hash' as SHA256Hash<any>
            };
        },
        getObjectByIdHash: async () => ({}),
        getObject: async () => ({})
    };

    beforeEach(() => {
        storedObjects = [];
        assemblyPlan = new AssemblyPlan(mockDeps);
    });

    describe('createAssembly', () => {
        it('should create assembly with entity and storyRef', async () => {
            const result = await assemblyPlan.createAssembly({
                entity: 'entity-id' as SHA256IdHash<unknown>,
                storyRef: 'story-id' as SHA256IdHash<Story>
            });

            expect(result.assembly.entity).toBe('entity-id');
            expect(result.assembly.storyRef).toBe('story-id');
            expect(storedObjects[0].entity).toBe('entity-id');
        });

        it('should throw when called with legacy signature (storyRef only)', async () => {
            await expect(
                assemblyPlan.createAssembly({
                    storyRef: 'story-id' as SHA256IdHash<Story>
                } as any)
            ).rejects.toThrow('DEPRECATED');
        });
    });

    describe('getAssemblyByEntity', () => {
        it('should get assembly by entity ID', async () => {
            const mockAssembly = {
                $type$: 'Assembly',
                entity: 'entity-id',
                storyRef: 'story-id',
                created: Date.now()
            };

            assemblyPlan = new AssemblyPlan({
                ...mockDeps,
                getObjectByIdHash: async () => mockAssembly
            });

            const result = await assemblyPlan.getAssemblyByEntity(
                'entity-id' as SHA256IdHash<unknown>
            );

            expect(result.entity).toBe('entity-id');
        });
    });
});
