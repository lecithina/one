// src/services/index.ts
export {
    createContactStore,
} from './ContactStoreBase.js';
export type {
    HealthContact,
    PendingRoleAcceptance,
    ContactStore,
} from './ContactStoreBase.js';

export {
    evaluateAssessments,
    hasPendingRecommendation,
    getPendingRecommendations,
    reviewRecommendation,
} from './TherapyRecommendationEngine.js';
export type {
    EvaluationResult,
} from './TherapyRecommendationEngine.js';
