// packages/one.knowledge/src/types/memory.test.ts
import { describe, it, expect } from 'vitest';
import type { Memory } from './memory.js';

describe('Memory types', () => {
    it('should allow memory with required fields', () => {
        const memory: Memory = {
            subjects: ['subj1' as any, 'subj2' as any],
            title: 'Test Memory',
            artifacts: ['art1' as any]
        };
        expect(memory.subjects).toHaveLength(2);
    });

    it('should allow optional fields', () => {
        const memory: Memory = {
            subjects: ['subj1' as any],
            title: 'Test Memory',
            artifacts: [],
            description: 'A description',
            parent: 'parent1' as any,
            children: ['child1' as any]
        };
        expect(memory.description).toBe('A description');
    });
});
