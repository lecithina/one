/**
 * Spasticity Assessment Data Model
 *
 * Used to record clinical assessments of muscle tone/spasticity
 * for post-stroke patients. Assessments are typically performed
 * by therapists or doctors using the Modified Ashworth Scale (MAS).
 */

/**
 * Body parts that can be assessed for spasticity
 */
export type BodyPart =
    | 'shoulder'
    | 'elbow'
    | 'wrist'
    | 'fingers'
    | 'thumb'
    | 'hip'
    | 'knee'
    | 'ankle';

/**
 * Movement types for assessment
 */
export type MovementType =
    | 'flexion'
    | 'extension'
    | 'abduction'
    | 'adduction'
    | 'plantarflexion'
    | 'dorsiflexion'
    | 'inversion';

/**
 * Modified Ashworth Scale grades
 * 0: No increase in muscle tone
 * 1: Slight increase; catch and release at end of ROM
 * 1+: Slight increase; catch followed by minimal resistance
 * 2: More marked increase through most of ROM
 * 3: Considerable increase; passive movement difficult
 * 4: Rigid in flexion or extension
 */
export type MASGrade = '0' | '1' | '1+' | '2' | '3' | '4';

/**
 * MRC (Medical Research Council) scale for muscle strength
 * 0: No contraction
 * 1: Flicker or trace of contraction
 * 2: Active movement, gravity eliminated
 * 3: Active movement against gravity
 * 4: Active movement against resistance
 * 5: Normal power
 */
export type MRCGrade = '0' | '1' | '2' | '3' | '4' | '5';

/**
 * Who performed the assessment
 */
export type AssessorType = 'patient' | 'therapist' | 'doctor';

/**
 * Spasticity assessment record
 */
export interface SpasticityAssessment {
    /** Unique identifier */
    id: string;

    /** Patient ID (SHA256IdHash) */
    patientId: string;

    /** Body part being assessed */
    bodyPart: BodyPart;

    /** Movement type being assessed */
    movementType: MovementType;

    /** Which side of the body */
    side: 'left' | 'right';

    /** Modified Ashworth Scale grade (primary spasticity measure) */
    masGrade: MASGrade;

    /** MRC grade for muscle strength (optional) */
    mrcGrade?: MRCGrade;

    /** Function loss percentage (0-100) */
    functionLoss: number;

    /** Pain level on movement (0-10) */
    painLevel: number;

    /** Who performed the assessment */
    assessedBy: AssessorType;

    /** Assessor's person ID */
    assessorId?: string;

    /** Assessment date (ISO 8601) */
    date: string;

    /** Additional clinical notes */
    notes?: string;

    /** Creation timestamp */
    createdAt: number;
}

/**
 * Summary of assessments for a patient
 */
export interface SpasticityAssessmentSummary {
    patientId: string;
    totalAssessments: number;
    latestAssessmentDate: string;
    affectedBodyParts: {
        bodyPart: BodyPart;
        side: 'left' | 'right';
        latestMasGrade: MASGrade;
        latestPainLevel: number;
        latestFunctionLoss: number;
    }[];
    highestMasGrade: MASGrade;
    averagePainLevel: number;
}

/**
 * Convert MAS grade to numeric value for comparison
 */
export function masGradeToNumeric(grade: MASGrade): number {
    const gradeMap: Record<MASGrade, number> = {
        '0': 0,
        '1': 1,
        '1+': 1.5,
        '2': 2,
        '3': 3,
        '4': 4
    };
    return gradeMap[grade];
}

/**
 * Check if MAS grade indicates clinically significant spasticity
 * Grade 2 or higher is typically considered clinically significant
 */
export function isSignificantSpasticity(grade: MASGrade): boolean {
    return masGradeToNumeric(grade) >= 2;
}

/**
 * Body part display names (German)
 */
export const BODY_PART_NAMES_DE: Record<BodyPart, string> = {
    shoulder: 'Schulter',
    elbow: 'Ellbogen',
    wrist: 'Handgelenk',
    fingers: 'Finger',
    thumb: 'Daumen',
    hip: 'Hüfte',
    knee: 'Knie',
    ankle: 'Sprunggelenk'
};

/**
 * Movement type display names (German)
 */
export const MOVEMENT_TYPE_NAMES_DE: Record<MovementType, string> = {
    flexion: 'Flexion',
    extension: 'Extension',
    abduction: 'Abduktion',
    adduction: 'Adduktion',
    plantarflexion: 'Plantarflexion',
    dorsiflexion: 'Dorsalextension',
    inversion: 'Inversion'
};
