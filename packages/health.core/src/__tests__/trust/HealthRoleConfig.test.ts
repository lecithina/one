// src/__tests__/trust/HealthRoleConfig.test.ts
import { describe, it, expect } from 'vitest';
import {
    HEALTH_BASE_ROLES,
    PATIENT_SHARED_CHANNEL_IDS,
    createHealthRoleConfig,
} from '../../trust/HealthRoleConfig.js';

describe('HEALTH_BASE_ROLES', () => {
    it('contains admin, studyCenter, doctor, therapist, patient', () => {
        expect(HEALTH_BASE_ROLES).toEqual([
            'admin', 'studyCenter', 'doctor', 'therapist', 'patient'
        ]);
    });
});

describe('PATIENT_SHARED_CHANNEL_IDS', () => {
    it('contains 6 channel discriminators', () => {
        expect(PATIENT_SHARED_CHANNEL_IDS).toHaveLength(6);
        expect(PATIENT_SHARED_CHANNEL_IDS).toContain('questionnaireResponse');
        expect(PATIENT_SHARED_CHANNEL_IDS).toContain('spasticity');
    });
});

describe('createHealthRoleConfig', () => {
    it('creates config with base roles', () => {
        const config = createHealthRoleConfig(HEALTH_BASE_ROLES);
        expect(config.rootRole).toBe('admin');
        expect(config.roles).toEqual([...HEALTH_BASE_ROLES]);
    });

    it('creates config with extra roles', () => {
        const extended = [...HEALTH_BASE_ROLES, 'preRegisteredPatient'] as const;
        const config = createHealthRoleConfig(extended);
        expect(config.roles).toContain('preRegisteredPatient');
    });

    it('admin can issue studyCenter', () => {
        const config = createHealthRoleConfig(HEALTH_BASE_ROLES);
        expect(config.hierarchy.admin.canIssueRole).toContain('studyCenter');
    });

    it('patient cannot issue any role', () => {
        const config = createHealthRoleConfig(HEALTH_BASE_ROLES);
        expect(config.hierarchy.patient.canIssueRole).toEqual([]);
    });
});
