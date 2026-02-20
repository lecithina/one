/**
 * AssemblyDimension Tests - Entity indexing
 *
 * CRITICAL: Index is keyed by idHash. Same entity = same idHash = replaces existing.
 * Only latest version per entity is stored.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { AssemblyDimension } from './AssemblyDimension.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Assembly, Story, Plan } from '../types/Assembly.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

describe('AssemblyDimension entity indexing', () => {
    let dimension: AssemblyDimension;
    let story1: Story;
    let story2: Story;
    let plan1: Plan;

    beforeEach(async () => {
        dimension = new AssemblyDimension();
        await dimension.init();

        // Setup test data
        story1 = {
            $type$: 'Story',
            id: 'test.story1',
            title: 'Test Story 1',
            plan: 'plan-1' as SHA256IdHash<Plan>,
            product: 'product-1' as SHA256Hash<any>,
            instanceVersion: 'instance-1',
            created: 1000,
            owner: 'owner-1' as SHA256IdHash<Person>
        };

        story2 = {
            $type$: 'Story',
            id: 'test.story2',
            title: 'Test Story 2',
            plan: 'plan-1' as SHA256IdHash<Plan>,
            product: 'product-2' as SHA256Hash<any>,
            instanceVersion: 'instance-1',
            created: 2000,
            owner: 'owner-1' as SHA256IdHash<Person>
        };

        plan1 = {
            $type$: 'Plan',
            id: 'test-plan',
            name: 'Test Plan',
            demandPatterns: [],
            supplyPatterns: [],
            created: 1000,
            domain: 'test-domain'
        };
    });

    it('should index assemblies by entity', async () => {
        const assembly = {
            $type$: 'Assembly' as const,
            entity: 'entity-1' as SHA256IdHash<unknown>,
            storyRef: 'story-1' as SHA256IdHash<Story>,
            created: 1000
        };

        // idHash is passed first, then assemblyHash
        dimension.indexAssembly(
            'id-hash-1' as SHA256IdHash<Assembly>,
            'hash-1' as SHA256Hash<Assembly>,
            assembly,
            story1,
            plan1
        );

        const results = dimension.query({ entities: ['entity-1' as SHA256IdHash<unknown>] });
        expect(results).toHaveLength(1);
        expect(results[0].assembly.entity).toBe('entity-1');
        expect(results[0].idHash).toBe('id-hash-1');
    });

    it('should replace entry when same idHash is indexed (latest version wins)', async () => {
        const assembly1 = {
            $type$: 'Assembly' as const,
            entity: 'entity-1' as SHA256IdHash<unknown>,
            storyRef: 'story-1' as SHA256IdHash<Story>,
            created: 1000
        };
        const assembly2 = {
            $type$: 'Assembly' as const,
            entity: 'entity-1' as SHA256IdHash<unknown>,
            storyRef: 'story-2' as SHA256IdHash<Story>,
            created: 2000
        };

        // Same idHash = same entity = replaces
        dimension.indexAssembly(
            'id-hash-1' as SHA256IdHash<Assembly>,
            'hash-1' as SHA256Hash<Assembly>,
            assembly1,
            story1,
            plan1
        );
        dimension.indexAssembly(
            'id-hash-1' as SHA256IdHash<Assembly>,  // Same idHash
            'hash-2' as SHA256Hash<Assembly>,       // Different version hash
            assembly2,
            story2,
            plan1
        );

        const results = dimension.query({ entities: ['entity-1' as SHA256IdHash<unknown>] });
        // Only 1 result - latest version replaced the first
        expect(results).toHaveLength(1);
        expect(results[0].assembly.created).toBe(2000);  // Latest version
        expect(results[0].assemblyHash).toBe('hash-2');
    });

    it('should filter by multiple entities', async () => {
        const assembly1 = {
            $type$: 'Assembly' as const,
            entity: 'entity-1' as SHA256IdHash<unknown>,
            storyRef: 'story-1' as SHA256IdHash<Story>,
            created: 1000
        };
        const assembly2 = {
            $type$: 'Assembly' as const,
            entity: 'entity-2' as SHA256IdHash<unknown>,
            storyRef: 'story-2' as SHA256IdHash<Story>,
            created: 2000
        };
        const assembly3 = {
            $type$: 'Assembly' as const,
            entity: 'entity-3' as SHA256IdHash<unknown>,
            storyRef: 'story-1' as SHA256IdHash<Story>,
            created: 3000
        };

        dimension.indexAssembly('id-hash-1' as SHA256IdHash<Assembly>, 'hash-1' as SHA256Hash<Assembly>, assembly1, story1, plan1);
        dimension.indexAssembly('id-hash-2' as SHA256IdHash<Assembly>, 'hash-2' as SHA256Hash<Assembly>, assembly2, story2, plan1);
        dimension.indexAssembly('id-hash-3' as SHA256IdHash<Assembly>, 'hash-3' as SHA256Hash<Assembly>, assembly3, story1, plan1);

        const results = dimension.query({
            entities: ['entity-1' as SHA256IdHash<unknown>, 'entity-2' as SHA256IdHash<unknown>]
        });
        expect(results).toHaveLength(2);
        expect(results.map(r => r.assembly.entity).sort()).toEqual(['entity-1', 'entity-2']);
    });

    it('should combine entity filter with other filters', async () => {
        const assembly1 = {
            $type$: 'Assembly' as const,
            entity: 'entity-1' as SHA256IdHash<unknown>,
            storyRef: 'story-1' as SHA256IdHash<Story>,
            created: 1000
        };
        const assembly2 = {
            $type$: 'Assembly' as const,
            entity: 'entity-2' as SHA256IdHash<unknown>,
            storyRef: 'story-2' as SHA256IdHash<Story>,
            created: 2000
        };

        const plan2: Plan = {
            $type$: 'Plan',
            id: 'other-plan',
            name: 'Other Plan',
            demandPatterns: [],
            supplyPatterns: [],
            created: 1000,
            domain: 'other-domain'
        };

        dimension.indexAssembly('id-hash-1' as SHA256IdHash<Assembly>, 'hash-1' as SHA256Hash<Assembly>, assembly1, story1, plan1);
        dimension.indexAssembly('id-hash-2' as SHA256IdHash<Assembly>, 'hash-2' as SHA256Hash<Assembly>, assembly2, story2, plan2);

        // Filter by entity AND domain
        const results = dimension.query({
            entities: ['entity-1' as SHA256IdHash<unknown>, 'entity-2' as SHA256IdHash<unknown>],
            domains: ['test-domain']
        });
        expect(results).toHaveLength(1);
        expect(results[0].assembly.created).toBe(1000);
    });

    it('should return empty array for non-existent entity', async () => {
        const assembly = {
            $type$: 'Assembly' as const,
            entity: 'entity-1' as SHA256IdHash<unknown>,
            storyRef: 'story-1' as SHA256IdHash<Story>,
            created: 1000
        };

        dimension.indexAssembly('id-hash-1' as SHA256IdHash<Assembly>, 'hash-1' as SHA256Hash<Assembly>, assembly, story1, plan1);

        const results = dimension.query({ entities: ['entity-999' as SHA256IdHash<unknown>] });
        expect(results).toHaveLength(0);
    });

    it('should sort different entities by created timestamp', async () => {
        // Different entities (different idHashes)
        const assembly1 = {
            $type$: 'Assembly' as const,
            entity: 'entity-1' as SHA256IdHash<unknown>,
            storyRef: 'story-1' as SHA256IdHash<Story>,
            created: 3000
        };
        const assembly2 = {
            $type$: 'Assembly' as const,
            entity: 'entity-2' as SHA256IdHash<unknown>,
            storyRef: 'story-2' as SHA256IdHash<Story>,
            created: 1000
        };
        const assembly3 = {
            $type$: 'Assembly' as const,
            entity: 'entity-3' as SHA256IdHash<unknown>,
            storyRef: 'story-1' as SHA256IdHash<Story>,
            created: 2000
        };

        dimension.indexAssembly('id-hash-1' as SHA256IdHash<Assembly>, 'hash-1' as SHA256Hash<Assembly>, assembly1, story1, plan1);
        dimension.indexAssembly('id-hash-2' as SHA256IdHash<Assembly>, 'hash-2' as SHA256Hash<Assembly>, assembly2, story2, plan1);
        dimension.indexAssembly('id-hash-3' as SHA256IdHash<Assembly>, 'hash-3' as SHA256Hash<Assembly>, assembly3, story1, plan1);

        // Default order is desc
        const resultsDesc = dimension.query({});
        expect(resultsDesc[0].assembly.created).toBe(3000);
        expect(resultsDesc[1].assembly.created).toBe(2000);
        expect(resultsDesc[2].assembly.created).toBe(1000);

        // Ascending order
        const resultsAsc = dimension.query({ order: 'asc' });
        expect(resultsAsc[0].assembly.created).toBe(1000);
        expect(resultsAsc[1].assembly.created).toBe(2000);
        expect(resultsAsc[2].assembly.created).toBe(3000);
    });
});
