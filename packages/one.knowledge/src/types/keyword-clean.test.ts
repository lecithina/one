// packages/one.knowledge/src/types/keyword-clean.test.ts
import { describe, it, expect, expectTypeOf } from 'vitest';
import type { KeywordClean, KeywordType } from './keyword-clean.js';

describe('KeywordClean types', () => {
    it('should have correct structure', () => {
        const keyword: KeywordClean = {
            normalizedForm: 'test',
            displayForm: 'Test',
            type: 'concept',
            language: 'en'
        };
        expect(keyword.normalizedForm).toBe('test');
    });

    it('should enforce KeywordType values', () => {
        const validTypes: KeywordType[] = ['entity', 'concept', 'action', 'attribute', 'other'];
        expect(validTypes).toHaveLength(5);
    });
});
