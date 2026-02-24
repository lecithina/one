/**
 * Therapy Recommendation Engine
 *
 * Evaluates spasticity assessments against clinical thresholds
 * and generates therapy recommendations when criteria are met.
 *
 * Based on clinical guidelines for post-stroke spasticity management
 * and botulinum toxin therapy indication criteria.
 */

import {
    type SpasticityAssessment,
    type MASGrade,
    masGradeToNumeric,
    isSignificantSpasticity,
    BODY_PART_NAMES_DE,
    MOVEMENT_TYPE_NAMES_DE
} from '../models/clinical/SpasticityAssessment.js';

import {
    type TherapyRecommendation,
    type RecommendationThresholds,
    type RecommendationUrgency,
    type TargetBodyPart,
    DEFAULT_RECOMMENDATION_THRESHOLDS
} from '../models/clinical/TherapyRecommendation.js';

/**
 * Result of evaluating assessments
 */
export interface EvaluationResult {
    /** Whether a recommendation should be generated */
    shouldRecommend: boolean;

    /** Generated recommendation (if shouldRecommend is true) */
    recommendation?: TherapyRecommendation;

    /** Reason if no recommendation */
    reason?: string;
}

/**
 * Generate a unique ID
 */
function generateId(): string {
    return `rec_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Determine urgency based on assessment severity
 */
function determineUrgency(
    highestMasGrade: MASGrade,
    maxPainLevel: number,
    affectedCount: number
): RecommendationUrgency {
    const masNumeric = masGradeToNumeric(highestMasGrade);

    // Urgent: MAS 4, or MAS 3+ with high pain, or many affected parts
    if (masNumeric >= 4 || (masNumeric >= 3 && maxPainLevel >= 8) || affectedCount >= 4) {
        return 'urgent';
    }

    // Soon: MAS 3, or MAS 2+ with moderate pain
    if (masNumeric >= 3 || (masNumeric >= 2 && maxPainLevel >= 6)) {
        return 'soon';
    }

    // Routine: MAS 2 with lower pain
    return 'routine';
}

/**
 * Generate rationale text in German
 */
function generateRationale(
    targetBodyParts: TargetBodyPart[],
    highestMasGrade: MASGrade,
    maxPainLevel: number,
    maxFunctionLoss: number
): string {
    const parts: string[] = [];

    // Describe affected body parts
    const bodyPartDescriptions = targetBodyParts.map(bp => {
        const bodyPartName = BODY_PART_NAMES_DE[bp.bodyPart];
        const sideName = bp.side === 'left' ? 'links' : 'rechts';
        return `${bodyPartName} (${sideName}, MAS ${bp.masGrade})`;
    });

    if (bodyPartDescriptions.length === 1) {
        parts.push(`Signifikante Spastizität in ${bodyPartDescriptions[0]}.`);
    } else {
        parts.push(`Signifikante Spastizität in ${bodyPartDescriptions.length} Körperregionen: ${bodyPartDescriptions.join(', ')}.`);
    }

    // Describe severity
    const masNumeric = masGradeToNumeric(highestMasGrade);
    if (masNumeric >= 3) {
        parts.push(`Höchster MAS-Grad: ${highestMasGrade} (erheblich erhöhter Muskeltonus).`);
    } else {
        parts.push(`Höchster MAS-Grad: ${highestMasGrade} (deutlich erhöhter Muskeltonus).`);
    }

    // Describe pain
    if (maxPainLevel >= 7) {
        parts.push(`Hohe Schmerzbelastung (VAS ${maxPainLevel}/10).`);
    } else if (maxPainLevel >= 5) {
        parts.push(`Moderate Schmerzbelastung (VAS ${maxPainLevel}/10).`);
    }

    // Describe function loss
    if (maxFunctionLoss >= 50) {
        parts.push(`Erhebliche Funktionseinschränkung (${maxFunctionLoss}%).`);
    } else if (maxFunctionLoss >= 30) {
        parts.push(`Moderate Funktionseinschränkung (${maxFunctionLoss}%).`);
    }

    // Add recommendation
    parts.push('Eine Botulinumtoxin-Therapie wird empfohlen.');

    return parts.join(' ');
}

/**
 * Evaluate spasticity assessments and generate recommendation if criteria met
 */
export function evaluateAssessments(
    assessments: SpasticityAssessment[],
    patientId: string,
    patientName?: string,
    thresholds: RecommendationThresholds = DEFAULT_RECOMMENDATION_THRESHOLDS
): EvaluationResult {
    if (assessments.length === 0) {
        return {
            shouldRecommend: false,
            reason: 'No assessments provided'
        };
    }

    // Filter to recent assessments (last 30 days)
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recentAssessments = assessments.filter(a => {
        const assessmentTime = new Date(a.date).getTime();
        return assessmentTime >= thirtyDaysAgo;
    });

    if (recentAssessments.length === 0) {
        return {
            shouldRecommend: false,
            reason: 'No recent assessments (within 30 days)'
        };
    }

    // Find assessments that meet MAS threshold
    const significantAssessments = recentAssessments.filter(a => {
        const masNumeric = masGradeToNumeric(a.masGrade);
        const thresholdNumeric = masGradeToNumeric(thresholds.minMasGrade);
        return masNumeric >= thresholdNumeric;
    });

    if (significantAssessments.length === 0) {
        return {
            shouldRecommend: false,
            reason: `No assessments with MAS grade >= ${thresholds.minMasGrade}`
        };
    }

    // Group by body part + side and get highest severity for each
    const bodyPartMap = new Map<string, SpasticityAssessment>();
    for (const assessment of significantAssessments) {
        const key = `${assessment.bodyPart}_${assessment.side}`;
        const existing = bodyPartMap.get(key);
        if (!existing || masGradeToNumeric(assessment.masGrade) > masGradeToNumeric(existing.masGrade)) {
            bodyPartMap.set(key, assessment);
        }
    }

    // Check if enough affected body parts
    if (bodyPartMap.size < thresholds.minAffectedBodyParts) {
        return {
            shouldRecommend: false,
            reason: `Only ${bodyPartMap.size} affected body parts (minimum: ${thresholds.minAffectedBodyParts})`
        };
    }

    // Check if any assessment meets function loss or pain threshold
    const meetsSecondaryThreshold = Array.from(bodyPartMap.values()).some(a =>
        a.functionLoss >= thresholds.minFunctionLoss ||
        a.painLevel >= thresholds.minPainLevel
    );

    if (!meetsSecondaryThreshold) {
        return {
            shouldRecommend: false,
            reason: `No assessments with function loss >= ${thresholds.minFunctionLoss}% or pain >= ${thresholds.minPainLevel}`
        };
    }

    // Build target body parts list
    const targetBodyParts: TargetBodyPart[] = Array.from(bodyPartMap.values()).map(a => ({
        bodyPart: a.bodyPart,
        side: a.side,
        masGrade: a.masGrade,
        painLevel: a.painLevel,
        functionLoss: a.functionLoss
    }));

    // Calculate summary statistics
    const highestMasGrade = targetBodyParts.reduce((highest, bp) =>
        masGradeToNumeric(bp.masGrade) > masGradeToNumeric(highest) ? bp.masGrade : highest,
        '0' as MASGrade
    );
    const maxPainLevel = Math.max(...targetBodyParts.map(bp => bp.painLevel));
    const maxFunctionLoss = Math.max(...targetBodyParts.map(bp => bp.functionLoss));

    // Determine urgency
    const urgency = determineUrgency(highestMasGrade, maxPainLevel, targetBodyParts.length);

    // Generate rationale
    const rationale = generateRationale(targetBodyParts, highestMasGrade, maxPainLevel, maxFunctionLoss);

    // Create recommendation
    const recommendation: TherapyRecommendation = {
        id: generateId(),
        patientId,
        patientName,
        therapyType: 'botulinum-toxin',
        targetBodyParts,
        urgency,
        status: 'pending',
        rationale,
        criteria: {
            masGrade: highestMasGrade,
            functionLoss: maxFunctionLoss,
            painLevel: maxPainLevel,
            affectedBodyPartCount: targetBodyParts.length
        },
        assessmentIds: Array.from(bodyPartMap.values()).map(a => a.id),
        generatedAt: new Date().toISOString()
    };

    return {
        shouldRecommend: true,
        recommendation
    };
}

/**
 * Check if a patient has any pending recommendations
 */
export function hasPendingRecommendation(
    recommendations: TherapyRecommendation[],
    patientId: string
): boolean {
    return recommendations.some(r =>
        r.patientId === patientId &&
        r.status === 'pending'
    );
}

/**
 * Get pending recommendations for a provider to review
 */
export function getPendingRecommendations(
    recommendations: TherapyRecommendation[]
): TherapyRecommendation[] {
    return recommendations
        .filter(r => r.status === 'pending')
        .sort((a, b) => {
            // Sort by urgency (urgent first), then by date
            const urgencyOrder: Record<RecommendationUrgency, number> = {
                urgent: 0,
                soon: 1,
                routine: 2
            };
            const urgencyDiff = urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
            if (urgencyDiff !== 0) return urgencyDiff;
            return new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime();
        });
}

/**
 * Update recommendation status after provider review
 */
export function reviewRecommendation(
    recommendation: TherapyRecommendation,
    status: 'accepted' | 'deferred' | 'rejected',
    reviewerId: string,
    notes?: string
): TherapyRecommendation {
    return {
        ...recommendation,
        status,
        reviewedBy: reviewerId,
        reviewedAt: new Date().toISOString(),
        reviewNotes: notes
    };
}

export default {
    evaluateAssessments,
    hasPendingRecommendation,
    getPendingRecommendations,
    reviewRecommendation
};
