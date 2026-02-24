// src/index.ts
// health.core — Shared health platform logic

// Clinical models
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
} from './models/clinical/index.js';

// Trust
export {
    AdminKeyCeremony,
    OnboardingFlow,
    buildConsentClaims,
    isConsentClaims,
    HEALTH_BASE_ROLES,
    PATIENT_SHARED_CHANNEL_IDS,
    createHealthRoleConfig,
    createAutoSharedChannels,
} from './trust/index.js';
export type {
    AdminKeyPair,
    AdminKeyCeremonyCallbacks,
    AdminKeyCeremonyState,
    OnboardingState,
    OnboardingSide,
    OnboardingData,
    OnboardingCallbacks,
    ConsentPurpose,
    ConsentClaims,
    HealthBaseRole,
    PatientSharedChannelId,
} from './trust/index.js';

// Services
export {
    createContactStore,
    evaluateAssessments,
    hasPendingRecommendation,
    getPendingRecommendations,
    reviewRecommendation,
    handlePairingSuccess,
    exchangeRoleCertificates,
    handleIncomingRoleCertificate,
    handleIncomingRoleCertChain,
    storeAcceptedInviteRole,
    sharePatientChannels,
} from './services/index.js';
export type {
    HealthContact,
    PendingRoleAcceptance,
    ContactStore,
    EvaluationResult,
    PairingSuccessDeps,
    PairingSuccessResult,
    ContactStubInfo,
    PairingContactStore,
} from './services/index.js';

// Recipes
export {
    SpasticityAssessmentRecipe,
    EddaClinicalRecipes,
} from './recipes/index.js';
export type {
    SpasticityAssessmentObject,
} from './recipes/index.js';

// Import plan
export {
    createHealthImportPlan,
} from './import/index.js';
export type {
    HealthImportPlan,
    HealthImportPlanOptions,
    HealthImportDeps,
    CustomImportHandler,
    ImportProgress,
    ImportedParticipant,
    HealthImportResult,
    ImportConfig,
    ParseResult,
    ParsedParticipant,
} from './import/index.js';
