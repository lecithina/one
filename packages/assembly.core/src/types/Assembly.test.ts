/**
 * Assembly Type Tests - Entity-centric model
 */
import { describe, it, expect } from 'vitest';
import type { Assembly } from './Assembly.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Story } from './Assembly.js';

describe('Assembly type', () => {
    it('should have entity field as primary identifier', () => {
        const assembly: Assembly = {
            $type$: 'Assembly',
            entity: 'entity-id-hash' as SHA256IdHash<unknown>,
            storyRef: 'story-id-hash' as SHA256IdHash<Story>,
            created: Date.now()
        };

        expect(assembly.entity).toBe('entity-id-hash');
        expect(assembly.storyRef).toBe('story-id-hash');
    });
});
