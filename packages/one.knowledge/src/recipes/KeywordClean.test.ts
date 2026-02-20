// packages/one.knowledge/src/recipes/KeywordClean.test.ts
import { describe, it, expect } from 'vitest';
import { KeywordCleanRecipe } from './KeywordClean.js';

describe('KeywordCleanRecipe', () => {
    it('should have correct recipe structure', () => {
        expect(KeywordCleanRecipe.$type$).toBe('Recipe');
        expect(KeywordCleanRecipe.name).toBe('KeywordClean');
    });

    it('should have normalizedForm as identity field', () => {
        const normalizedFormRule = KeywordCleanRecipe.rule.find(
            (r: any) => r.itemprop === 'normalizedForm'
        );
        expect(normalizedFormRule).toBeDefined();
        expect(normalizedFormRule.isId).toBe(true);
        expect(normalizedFormRule.itemtype.type).toBe('string');
    });

    it('should have displayForm, type, and language fields', () => {
        const fields = KeywordCleanRecipe.rule.map((r: any) => r.itemprop);
        expect(fields).toContain('displayForm');
        expect(fields).toContain('type');
        expect(fields).toContain('language');
    });

    it('should NOT have metadata fields (frequency, contexts, etc.)', () => {
        const fields = KeywordCleanRecipe.rule.map((r: any) => r.itemprop);
        expect(fields).not.toContain('frequency');
        expect(fields).not.toContain('contexts');
        expect(fields).not.toContain('tfidf');
        expect(fields).not.toContain('extractedAt');
        expect(fields).not.toContain('lastUpdated');
        expect(fields).not.toContain('subjectIds');
    });
});
