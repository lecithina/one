/**
 * AssemblyRecipe Tests - Entity-centric model
 */
import { describe, it, expect } from 'vitest';
import { AssemblyRecipe } from './AssemblyRecipe.js';

describe('AssemblyRecipe', () => {
    it('should have entity as ID property', () => {
        const entityRule = AssemblyRecipe.rule.find(
            (r: any) => r.itemprop === 'entity'
        );
        expect(entityRule).toBeDefined();
        expect(entityRule?.isId).toBe(true);
    });

    it('should have storyRef as non-ID reference', () => {
        const storyRefRule = AssemblyRecipe.rule.find(
            (r: any) => r.itemprop === 'storyRef'
        );
        expect(storyRefRule).toBeDefined();
        expect(storyRefRule?.isId).toBeUndefined();
    });

    it('should allow any ID object type for entity', () => {
        const entityRule = AssemblyRecipe.rule.find(
            (r: any) => r.itemprop === 'entity'
        );
        // allowedTypes: new Set(['*']) = any ID object
        expect(entityRule?.itemtype?.type).toBe('referenceToId');
        expect(entityRule?.itemtype?.allowedTypes).toBeInstanceOf(Set);
        expect(entityRule?.itemtype?.allowedTypes?.has('*')).toBe(true);
    });
});
