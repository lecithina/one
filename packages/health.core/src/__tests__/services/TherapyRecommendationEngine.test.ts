// src/__tests__/services/TherapyRecommendationEngine.test.ts
import { describe, it, expect } from 'vitest';
import { evaluateAssessments } from '../../services/TherapyRecommendationEngine.js';
import type { SpasticityAssessment } from '../../models/clinical/SpasticityAssessment.js';

function makeAssessment(overrides: Partial<SpasticityAssessment> = {}): SpasticityAssessment {
    return {
        id: 'test-1',
        patientId: 'patient-1',
        bodyPart: 'elbow',
        movementType: 'flexion',
        side: 'left',
        masGrade: '2',
        functionLoss: 40,
        painLevel: 6,
        assessedBy: 'doctor',
        date: new Date().toISOString(),
        createdAt: Date.now(),
        ...overrides,
    };
}

describe('evaluateAssessments', () => {
    it('returns shouldRecommend=false for empty assessments', () => {
        const result = evaluateAssessments([], 'patient-1');
        expect(result.shouldRecommend).toBe(false);
    });

    it('returns shouldRecommend=true for MAS 2 with function loss >= 30%', () => {
        const result = evaluateAssessments([makeAssessment()], 'patient-1');
        expect(result.shouldRecommend).toBe(true);
        expect(result.recommendation).toBeDefined();
    });

    it('returns shouldRecommend=false for MAS 1 (below threshold)', () => {
        const result = evaluateAssessments(
            [makeAssessment({ masGrade: '1', functionLoss: 10, painLevel: 2 })],
            'patient-1'
        );
        expect(result.shouldRecommend).toBe(false);
    });

    it('urgency is "urgent" for MAS 4', () => {
        const result = evaluateAssessments(
            [makeAssessment({ masGrade: '4' })],
            'patient-1'
        );
        expect(result.recommendation?.urgency).toBe('urgent');
    });

    it('ignores assessments older than 30 days', () => {
        const oldDate = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
        const result = evaluateAssessments(
            [makeAssessment({ date: oldDate })],
            'patient-1'
        );
        expect(result.shouldRecommend).toBe(false);
    });
});
