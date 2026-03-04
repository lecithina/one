// src/trust/HealthRoleConfig.ts
import type { RoleConfig } from '@refinio/trust.core/types';

/**
 * Base health roles shared by all health platform variants.
 */
export const HEALTH_BASE_ROLES = [
    'admin',
    'studyCenter',
    'doctor',
    'therapist',
    'patient',
] as const;

export type HealthBaseRole = (typeof HEALTH_BASE_ROLES)[number];

/**
 * Patient shared channel discriminators.
 * When a patient is onboarded, these channels are shared with their care providers.
 */
export const PATIENT_SHARED_CHANNEL_IDS = [
    'questionnaireResponse',
    'bodyTemperature',
    'diary',
    'wbc',
    'document',
    'spasticity',
] as const;

export type PatientSharedChannelId = (typeof PATIENT_SHARED_CHANNEL_IDS)[number];

/**
 * Base hierarchy for health roles. Variants can extend by adding roles
 * to the returned config (e.g. preRegisteredPatient for flexibel).
 */
export function createHealthRoleConfig<R extends string>(
    roles: readonly R[]
): RoleConfig<R> {
    // Build hierarchy from the base structure.
    // Extra roles beyond the base 5 get empty hierarchy entries by default.
    const hierarchy: Record<string, any> = {
        admin: {
            canIssueRole: ['studyCenter'],
            issuedBy: [],
            canSignIdentity: ['studyCenter'],
        },
        studyCenter: {
            canIssueRole: roles.filter(r =>
                ['doctor', 'therapist', 'patient', 'preRegisteredPatient'].includes(r)
            ),
            issuedBy: ['admin'],
            canSignIdentity: roles.filter(r =>
                ['doctor', 'therapist', 'patient'].includes(r)
            ),
        },
        doctor: {
            canIssueRole: roles.filter(r =>
                ['therapist', 'patient', 'preRegisteredPatient'].includes(r)
            ),
            issuedBy: ['studyCenter'],
            canSignIdentity: roles.filter(r =>
                ['studyCenter', 'therapist', 'patient'].includes(r)
            ),
        },
        therapist: {
            canIssueRole: ['patient'],
            issuedBy: ['studyCenter', 'doctor', 'patient'],
            canSignIdentity: ['studyCenter', 'doctor', 'patient'],
        },
        patient: {
            canIssueRole: ['therapist'],
            issuedBy: ['studyCenter', 'doctor', 'therapist'],
            canSignIdentity: ['studyCenter', 'doctor', 'therapist'],
        },
    };

    // Add empty hierarchy entries for any extra roles not covered above
    for (const role of roles) {
        if (!(role in hierarchy)) {
            hierarchy[role] = {
                canIssueRole: [],
                issuedBy: [],
                canSignIdentity: [],
            };
        }
    }

    return {
        roles: [...roles],
        rootRole: 'admin' as R,
        hierarchy: hierarchy as RoleConfig<R>['hierarchy'],
    };
}

/**
 * Default auto-sharing: which channels each role receives on pairing.
 * studyCenter/doctor get all channels. Others get none.
 */
export function createAutoSharedChannels<R extends string>(
    roles: readonly R[]
): Record<R, readonly PatientSharedChannelId[]> {
    const result: Record<string, readonly PatientSharedChannelId[]> = {};
    for (const role of roles) {
        if (role === 'studyCenter' || role === 'doctor') {
            result[role] = PATIENT_SHARED_CHANNEL_IDS;
        } else {
            result[role] = [];
        }
    }
    return result as Record<R, readonly PatientSharedChannelId[]>;
}
