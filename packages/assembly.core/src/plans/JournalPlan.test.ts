/**
 * JournalPlan Tests
 *
 * Tests for Assembly query methods using AssemblyDimension
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { JournalPlan } from './JournalPlan.js';
import { AssemblyDimension } from '../dimensions/AssemblyDimension.js';
import type { Assembly, Plan, Story } from '../types/Assembly.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

describe('JournalPlan', () => {
    let journalPlan: JournalPlan;
    let assemblyDimension: AssemblyDimension;

    // Mock plans
    const plan1: Plan = {
        $type$: 'Plan',
        id: 'someone-plan',
        name: 'SomeonePlan',
        demandPatterns: [],
        supplyPatterns: [],
        created: 1000,
        domain: 'identity'
    };

    const plan2: Plan = {
        $type$: 'Plan',
        id: 'instance-plan',
        name: 'OneInstancePlan',
        demandPatterns: [],
        supplyPatterns: [],
        created: 1000,
        domain: 'system'
    };

    // Mock stories
    const story1: Story = {
        $type$: 'Story',
        id: 'SomeonePlan.createSomeone(name:string,personId:SHA256IdHash)',
        title: 'Create Someone',
        plan: 'plan1-id-hash' as SHA256IdHash<Plan>,
        product: 'product1-hash' as SHA256Hash<any>,
        instanceVersion: 'instance1',
        created: 1000,
        owner: 'owner1' as SHA256IdHash<Person>
    };

    const story2: Story = {
        $type$: 'Story',
        id: 'OneInstancePlan.initialize(ownerId:SHA256IdHash,secret:string)',
        title: 'Initialize Instance',
        plan: 'plan2-id-hash' as SHA256IdHash<Plan>,
        product: 'product2-hash' as SHA256Hash<any>,
        instanceVersion: 'instance1',
        created: 2000,
        owner: 'owner2' as SHA256IdHash<Person>
    };

    const story3: Story = {
        $type$: 'Story',
        id: 'SomeonePlan.updateSomeone(someoneId:SHA256IdHash,updates:object)',
        title: 'Update Someone',
        plan: 'plan1-id-hash' as SHA256IdHash<Plan>,
        product: 'product3-hash' as SHA256Hash<any>,
        instanceVersion: 'instance1',
        created: 3000,
        owner: 'owner1' as SHA256IdHash<Person>
    };

    // Mock assemblies
    const assembly1: Assembly = {
        $type$: 'Assembly',
        entity: 'entity1-id-hash' as SHA256IdHash<unknown>,
        storyRef: 'story1-id-hash' as SHA256IdHash<Story>,
        created: 1000
    };

    const assembly2: Assembly = {
        $type$: 'Assembly',
        entity: 'entity2-id-hash' as SHA256IdHash<unknown>,
        storyRef: 'story2-id-hash' as SHA256IdHash<Story>,
        created: 2000
    };

    const assembly3: Assembly = {
        $type$: 'Assembly',
        entity: 'entity3-id-hash' as SHA256IdHash<unknown>,
        storyRef: 'story3-id-hash' as SHA256IdHash<Story>,
        created: 3000
    };

    beforeEach(async () => {
        // Create AssemblyDimension and initialize
        assemblyDimension = new AssemblyDimension();
        await assemblyDimension.init();

        // Index assemblies with their Story and Plan data
        // New signature: indexAssembly(idHash, assemblyHash, assembly, story, plan)
        assemblyDimension.indexAssembly(
            'assembly1-id-hash' as SHA256IdHash<Assembly>,
            'assembly1-hash' as SHA256Hash<Assembly>,
            assembly1,
            story1,
            plan1
        );
        assemblyDimension.indexAssembly(
            'assembly2-id-hash' as SHA256IdHash<Assembly>,
            'assembly2-hash' as SHA256Hash<Assembly>,
            assembly2,
            story2,
            plan2
        );
        assemblyDimension.indexAssembly(
            'assembly3-id-hash' as SHA256IdHash<Assembly>,
            'assembly3-hash' as SHA256Hash<Assembly>,
            assembly3,
            story3,
            plan1
        );

        // Create JournalPlan with AssemblyDimension
        journalPlan = new JournalPlan({
            assemblyDimension
        });
    });

    describe('queryAssemblies', () => {
        it('should return all assemblies when no filters specified', async () => {
            const result = await journalPlan.queryAssemblies({});

            expect(result).toHaveLength(3);
            // Should be sorted by created desc by default
            expect(result[0].assembly.created).toBe(3000);
            expect(result[1].assembly.created).toBe(2000);
            expect(result[2].assembly.created).toBe(1000);
        });

        it('should filter by planTypes using Story.id prefix', async () => {
            const result = await journalPlan.queryAssemblies({
                planTypes: ['SomeonePlan']
            });

            expect(result).toHaveLength(2);
            expect(result[0].story.id).toContain('SomeonePlan');
            expect(result[1].story.id).toContain('SomeonePlan');
        });

        it('should filter by multiple planTypes', async () => {
            const result = await journalPlan.queryAssemblies({
                planTypes: ['SomeonePlan', 'OneInstancePlan']
            });

            expect(result).toHaveLength(3);
        });

        it('should filter by domain', async () => {
            const result = await journalPlan.queryAssemblies({
                domains: ['identity']
            });

            expect(result).toHaveLength(2);
        });

        it('should filter by owner', async () => {
            const result = await journalPlan.queryAssemblies({
                owner: 'owner1' as SHA256IdHash<Person>
            });

            expect(result).toHaveLength(2);
            expect(result.every(r => r.story.owner === 'owner1')).toBe(true);
        });

        it('should sort by created timestamp descending by default', async () => {
            const result = await journalPlan.queryAssemblies({});

            expect(result[0].assembly.created).toBe(3000);
            expect(result[1].assembly.created).toBe(2000);
            expect(result[2].assembly.created).toBe(1000);
        });

        it('should sort by created timestamp ascending when specified', async () => {
            const result = await journalPlan.queryAssemblies({
                sortBy: 'created',
                order: 'asc'
            });

            expect(result[0].assembly.created).toBe(1000);
            expect(result[1].assembly.created).toBe(2000);
            expect(result[2].assembly.created).toBe(3000);
        });

        it('should limit results', async () => {
            const result = await journalPlan.queryAssemblies({
                limit: 2
            });

            expect(result).toHaveLength(2);
            expect(result[0].assembly.created).toBe(3000); // Newest
            expect(result[1].assembly.created).toBe(2000);
        });

        it('should combine filters, sorting, and limit', async () => {
            const result = await journalPlan.queryAssemblies({
                planTypes: ['SomeonePlan'],
                sortBy: 'created',
                order: 'desc',
                limit: 1
            });

            expect(result).toHaveLength(1);
            expect(result[0].story.id).toContain('SomeonePlan');
            expect(result[0].assembly.created).toBe(3000);
        });

        it('should return empty array when no assemblies match filter', async () => {
            const result = await journalPlan.queryAssemblies({
                planTypes: ['NonExistentPlan']
            });

            expect(result).toHaveLength(0);
        });

        it('should include both assembly and story in results', async () => {
            const result = await journalPlan.queryAssemblies({
                limit: 1
            });

            expect(result[0]).toHaveProperty('assembly');
            expect(result[0]).toHaveProperty('story');
            expect(result[0].assembly.$type$).toBe('Assembly');
            expect(result[0].story.$type$).toBe('Story');
        });
    });

    describe('queryJournalEntries', () => {
        it('should return entries with assembly, story, and plan', async () => {
            const result = await journalPlan.queryJournalEntries({ limit: 1 });

            expect(result).toHaveLength(1);
            expect(result[0]).toHaveProperty('assembly');
            expect(result[0]).toHaveProperty('story');
            expect(result[0]).toHaveProperty('plan');
            expect(result[0].plan.$type$).toBe('Plan');
        });
    });

    describe('helper methods', () => {
        it('getByDomain should filter by domain', async () => {
            const result = await journalPlan.getByDomain('identity');

            expect(result).toHaveLength(2);
        });

        it('getByOwner should filter by owner', async () => {
            const result = await journalPlan.getByOwner('owner1' as SHA256IdHash<Person>);

            expect(result).toHaveLength(2);
        });

        it('getByPlanType should filter by plan type', async () => {
            const result = await journalPlan.getByPlanType('SomeonePlan');

            expect(result).toHaveLength(2);
        });

        it('getRecent should return limited results', async () => {
            const result = await journalPlan.getRecent(2);

            expect(result).toHaveLength(2);
            expect(result[0].assembly.created).toBe(3000);
        });

        it('getByEntity should filter by entity', async () => {
            const result = await journalPlan.getByEntity('entity1-id-hash' as SHA256IdHash<unknown>);

            expect(result).toHaveLength(1);
            expect(result[0].assembly.entity).toBe('entity1-id-hash');
        });

        it('getEntityTimeline returns latest version only (index stores one entry per entity)', async () => {
            // With new idHash keying, same entity = replaces existing
            // To get full version history, use ONE.core's getVersionsNodes()
            assemblyDimension.indexAssembly(
                'assembly1-id-hash' as SHA256IdHash<Assembly>,  // Same idHash as beforeEach
                'assembly4-hash' as SHA256Hash<Assembly>,
                {
                    $type$: 'Assembly',
                    entity: 'entity1-id-hash' as SHA256IdHash<unknown>,
                    storyRef: 'story4-id-hash' as SHA256IdHash<Story>,
                    created: 500  // Earlier, but this REPLACES entity1's entry
                },
                {
                    $type$: 'Story',
                    id: 'SomeonePlan.createSomeone(name:string,personId:SHA256IdHash)-4',
                    title: 'Create Someone - Earlier',
                    plan: 'plan1-id-hash' as SHA256IdHash<Plan>,
                    product: 'product4-hash' as SHA256Hash<any>,
                    instanceVersion: 'instance-v4',
                    created: 500
                },
                plan1
            );

            const result = await journalPlan.getEntityTimeline('entity1-id-hash' as SHA256IdHash<unknown>);

            // Only 1 entry - the latest indexed version
            expect(result).toHaveLength(1);
            expect(result[0].assembly.created).toBe(500);
        });
    });

    describe('countByDomain', () => {
        it('should return counts grouped by domain', async () => {
            const counts = await journalPlan.countByDomain();

            expect(counts.get('identity')).toBe(2);
            expect(counts.get('system')).toBe(1);
        });
    });

    describe('countByPlanType', () => {
        it('should return counts grouped by plan type', async () => {
            const counts = await journalPlan.countByPlanType();

            expect(counts.get('SomeonePlan')).toBe(2);
            expect(counts.get('OneInstancePlan')).toBe(1);
        });
    });

    describe('getStats', () => {
        it('should return index statistics', () => {
            const stats = journalPlan.getStats();

            expect(stats.totalAssemblies).toBe(3);
            expect(stats.domains).toBe(2);
            expect(stats.owners).toBe(2);
            expect(stats.planTypes).toBe(2);
        });
    });
});
