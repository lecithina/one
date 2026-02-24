// src/trust/index.ts
export {
    AdminKeyCeremony,
} from './AdminKeyCeremony.js';
export type {
    AdminKeyPair,
    AdminKeyCeremonyCallbacks,
    AdminKeyCeremonyState,
} from './AdminKeyCeremony.js';

export {
    OnboardingFlow,
} from './OnboardingFlow.js';
export type {
    OnboardingState,
    OnboardingSide,
    OnboardingData,
    OnboardingCallbacks,
} from './OnboardingFlow.js';

export {
    buildConsentClaims,
    isConsentClaims,
} from './ConsentCertificate.js';
export type {
    ConsentPurpose,
    ConsentClaims,
} from './ConsentCertificate.js';

export {
    HEALTH_BASE_ROLES,
    PATIENT_SHARED_CHANNEL_IDS,
    createHealthRoleConfig,
    createAutoSharedChannels,
} from './HealthRoleConfig.js';
export type {
    HealthBaseRole,
    PatientSharedChannelId,
} from './HealthRoleConfig.js';
