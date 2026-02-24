// src/__tests__/models/clinical/SpasticityAssessment.test.ts
import { describe, it, expect } from 'vitest';
import { masGradeToNumeric, isSignificantSpasticity } from '../../../models/clinical/SpasticityAssessment.js';

describe('masGradeToNumeric', () => {
    it('converts grade 0 to 0', () => {
        expect(masGradeToNumeric('0')).toBe(0);
    });

    it('converts grade 1+ to 1.5', () => {
        expect(masGradeToNumeric('1+')).toBe(1.5);
    });

    it('converts grade 4 to 4', () => {
        expect(masGradeToNumeric('4')).toBe(4);
    });
});

describe('isSignificantSpasticity', () => {
    it('returns false for grade 1', () => {
        expect(isSignificantSpasticity('1')).toBe(false);
    });

    it('returns false for grade 1+', () => {
        expect(isSignificantSpasticity('1+')).toBe(false);
    });

    it('returns true for grade 2', () => {
        expect(isSignificantSpasticity('2')).toBe(true);
    });

    it('returns true for grade 3', () => {
        expect(isSignificantSpasticity('3')).toBe(true);
    });
});
