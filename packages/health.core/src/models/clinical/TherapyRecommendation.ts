/**
 * Therapy Recommendation Data Model
 *
 * Generated automatically by the recommendation engine when
 * clinical thresholds are met. Reviewed by providers before
 * treatment is initiated.
 */

import type {BodyPart, MASGrade} from './SpasticityAssessment.js';

/**
 * Urgency level for recommendations
 */
export type RecommendationUrgency = 'routine' | 'soon' | 'urgent';

/**
 * Status of a recommendation
 */
export type RecommendationStatus =
    | 'pending'      // Awaiting provider review
    | 'accepted'     // Provider approved, treatment scheduled
    | 'deferred'     // Provider deferred for later review
    | 'rejected'     // Provider rejected recommendation
    | 'completed';   // Treatment has been administered

/**
 * Type of therapy being recommended
 */
export type TherapyType =
    | 'botulinum-toxin'   // Botulinum toxin injection
    | 'physical-therapy'  // Intensive physical therapy
    | 'medication'        // Oral anti-spasticity medication
    | 'other';            // Other intervention

/**
 * Criteria that triggered the recommendation
 */
export interface RecommendationCriteria {
    /** MAS grade that triggered recommendation */
    masGrade: MASGrade;

    /** Function loss percentage */
    functionLoss: number;

    /** Pain level */
    painLevel: number;

    /** Number of affected body parts with significant spasticity */
    affectedBodyPartCount: number;

    /** Days since stroke (if known) */
    daysSinceStroke?: number;
}

/**
 * Body part targeted for treatment
 */
export interface TargetBodyPart {
    bodyPart: BodyPart;
    side: 'left' | 'right';
    masGrade: MASGrade;
    painLevel: number;
    functionLoss: number;
}

/**
 * Therapy recommendation record
 */
export interface TherapyRecommendation {
    /** Unique identifier */
    id: string;

    /** Patient ID (SHA256IdHash) */
    patientId: string;

    /** Patient display name (for provider UI) */
    patientName?: string;

    /** Recommended therapy type */
    therapyType: TherapyType;

    /** Target body parts for treatment */
    targetBodyParts: TargetBodyPart[];

    /** Urgency level */
    urgency: RecommendationUrgency;

    /** Current status */
    status: RecommendationStatus;

    /** Human-readable rationale */
    rationale: string;

    /** Criteria that triggered this recommendation */
    criteria: RecommendationCriteria;

    /** Assessment IDs that contributed to this recommendation */
    assessmentIds: string[];

    /** Recommendation generation timestamp (ISO 8601) */
    generatedAt: string;

    /** Provider who reviewed (if reviewed) */
    reviewedBy?: string;

    /** Review timestamp (ISO 8601) */
    reviewedAt?: string;

    /** Provider notes on review */
    reviewNotes?: string;

    /** Treatment record ID (if treatment administered) */
    treatmentId?: string;
}

/**
 * Treatment record
 */
export interface TreatmentRecord {
    /** Unique identifier */
    id: string;

    /** Patient ID (SHA256IdHash) */
    patientId: string;

    /** Recommendation ID that led to this treatment */
    recommendationId?: string;

    /** Type of treatment administered */
    treatmentType: TherapyType;

    /** Body parts treated */
    treatedBodyParts: {
        bodyPart: BodyPart;
        side: 'left' | 'right';
    }[];

    /** Treatment date (ISO 8601) */
    date: string;

    /** Provider who administered treatment */
    providerId: string;

    /** Provider display name */
    providerName?: string;

    /** Treatment notes */
    notes?: string;

    /** Scheduled follow-up date (ISO 8601) */
    followUpDate?: string;

    /** Follow-up completed */
    followUpCompleted?: boolean;

    /** Creation timestamp */
    createdAt: number;
}

/**
 * Clinical thresholds for generating recommendations
 */
export interface RecommendationThresholds {
    /** Minimum MAS grade to trigger recommendation (default: '2') */
    minMasGrade: MASGrade;

    /** Minimum function loss percentage (default: 30) */
    minFunctionLoss: number;

    /** Minimum pain level (default: 5) */
    minPainLevel: number;

    /** Minimum affected body parts (default: 1) */
    minAffectedBodyParts: number;
}

/**
 * Default clinical thresholds
 * Based on clinical guidelines for botulinum toxin therapy
 */
export const DEFAULT_RECOMMENDATION_THRESHOLDS: RecommendationThresholds = {
    minMasGrade: '2',
    minFunctionLoss: 30,
    minPainLevel: 5,
    minAffectedBodyParts: 1
};

/**
 * Therapy type display names (German)
 */
export const THERAPY_TYPE_NAMES_DE: Record<TherapyType, string> = {
    'botulinum-toxin': 'Botulinumtoxin-Injektion',
    'physical-therapy': 'Intensive Physiotherapie',
    'medication': 'Medikamentöse Therapie',
    'other': 'Sonstige Intervention'
};

/**
 * Urgency level display names (German)
 */
export const URGENCY_NAMES_DE: Record<RecommendationUrgency, string> = {
    routine: 'Routinemäßig',
    soon: 'Zeitnah',
    urgent: 'Dringend'
};

/**
 * Recommendation status display names (German)
 */
export const STATUS_NAMES_DE: Record<RecommendationStatus, string> = {
    pending: 'Ausstehend',
    accepted: 'Akzeptiert',
    deferred: 'Aufgeschoben',
    rejected: 'Abgelehnt',
    completed: 'Abgeschlossen'
};
