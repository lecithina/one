// src/models/clinical/index.ts
export {
    type BodyPart,
    type MovementType,
    type MASGrade,
    type MRCGrade,
    type AssessorType,
    type SpasticityAssessment,
    type SpasticityAssessmentSummary,
    masGradeToNumeric,
    isSignificantSpasticity,
    BODY_PART_NAMES_DE,
    MOVEMENT_TYPE_NAMES_DE,
} from './SpasticityAssessment.js';

export {
    type RecommendationUrgency,
    type RecommendationStatus,
    type TherapyType,
    type RecommendationCriteria,
    type TargetBodyPart,
    type TherapyRecommendation,
    type TreatmentRecord,
    type RecommendationThresholds,
    DEFAULT_RECOMMENDATION_THRESHOLDS,
    THERAPY_TYPE_NAMES_DE,
    URGENCY_NAMES_DE,
    STATUS_NAMES_DE,
} from './TherapyRecommendation.js';
