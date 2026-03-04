import type {SHA256IdHash, SHA256Hash} from '@refinio/one.core/lib/util/type-checks.js';
import type {Person} from '@refinio/one.core/lib/recipes.js';
import type {ConsentClaims} from './ConsentCertificate.js';

export type OnboardingState =
    | 'idle'
    | 'profile-created'
    | 'invite-pending'
    | 'connected'
    | 'keys-exchanged'
    | 'oob-confirmed'
    | 'root-verified'
    | 'identity-signed'
    | 'consent-signed'
    | 'complete';

export type OnboardingSide = 'issuer' | 'patient';

/**
 * Data collected during onboarding, accumulated through state transitions.
 */
export interface OnboardingData {
    /** Which side of the onboarding this instance represents */
    side: OnboardingSide;
    /** Profile created for the patient (issuer side) */
    patientProfileId?: string;
    /** Invite token for QR code */
    inviteToken?: string;
    /** Remote party's public key */
    remotePublicKey?: string;
    /** Local public key */
    localPublicKey?: string;
    /** Short hash for out-of-band confirmation */
    confirmationCode?: string;
    /** Remote party's person ID */
    remotePersonId?: SHA256IdHash<Person>;
    /** Certificate chain from admin to issuer */
    issuerCertificateChain?: SHA256Hash[];
    /** Role certificate issued for patient */
    roleCertificateId?: string;
    /** Consent certificates created by patient */
    consentCertificates?: Array<{certificateId: string; claims: ConsentClaims}>;
}

/**
 * Platform-specific callbacks for onboarding operations.
 * Injected by cube/browser layer.
 */
export interface OnboardingCallbacks {
    /** Create a patient profile placeholder (no keys) */
    createPatientProfile(name: string, metadata?: Record<string, string>): Promise<string>;
    /** Generate a QR invite token linked to a profile */
    createInvite(profileIdHash: string): Promise<{token: string; qrData: string}>;
    /** Connect to remote peer via comm server using invite token */
    connect(token: string): Promise<void>;
    /** Exchange public keys with connected peer */
    exchangeKeys(): Promise<{localPublicKey: string; remotePublicKey: string}>;
    /** Compute short confirmation hash from both public keys */
    computeConfirmationCode(localKey: string, remoteKey: string): string;
    /** Verify issuer's certificate chain against admin root key */
    verifyIssuerCertChain(chain: SHA256Hash[], adminPublicKey: string): Promise<boolean>;
    /** Sign the remote party's identity */
    signIdentity(remotePersonId: SHA256IdHash<Person>): Promise<string>;
    /** Issue a role certificate for the patient */
    issueRoleCertificate(
        patientPersonId: SHA256IdHash<Person>,
        patientPublicKey: string
    ): Promise<string>;
    /** Create a consent certificate signed by patient */
    createConsentCertificate(claims: ConsentClaims): Promise<string>;
    /** Share certificates with remote party */
    shareCertificates(certificateIds: string[]): Promise<void>;
    /** Forward patient certs to study center (doctor-onboarded patients) */
    forwardCertsToStudyCenter?(certificateIds: string[]): Promise<void>;
}

/**
 * Onboarding flow state machine.
 * Platform-agnostic — all I/O via callbacks.
 */
export class OnboardingFlow {
    private _state: OnboardingState = 'idle';
    private _data: OnboardingData;

    constructor(
        private readonly side: OnboardingSide,
        private readonly callbacks: OnboardingCallbacks
    ) {
        this._data = {side};
    }

    get state(): OnboardingState {
        return this._state;
    }

    get data(): Readonly<OnboardingData> {
        return this._data;
    }

    // --- Issuer-side transitions ---

    async createProfile(name: string, metadata?: Record<string, string>): Promise<void> {
        this.assertState('idle');
        this.assertSide('issuer');
        this._data.patientProfileId = await this.callbacks.createPatientProfile(name, metadata);
        this._state = 'profile-created';
    }

    async createInvite(): Promise<{token: string; qrData: string}> {
        this.assertState('profile-created');
        this.assertSide('issuer');
        const invite = await this.callbacks.createInvite(this._data.patientProfileId!);
        this._data.inviteToken = invite.token;
        this._state = 'invite-pending';
        return invite;
    }

    // --- Patient-side transitions ---

    async acceptInvite(token: string): Promise<void> {
        this.assertState('idle');
        this.assertSide('patient');
        this._data.inviteToken = token;
        this._state = 'invite-pending';
    }

    // --- Shared transitions ---

    async connect(): Promise<void> {
        this.assertState('invite-pending');
        await this.callbacks.connect(this._data.inviteToken!);
        this._state = 'connected';
    }

    async exchangeKeys(): Promise<{confirmationCode: string}> {
        this.assertState('connected');
        const keys = await this.callbacks.exchangeKeys();
        this._data.localPublicKey = keys.localPublicKey;
        this._data.remotePublicKey = keys.remotePublicKey;
        this._data.confirmationCode = this.callbacks.computeConfirmationCode(
            keys.localPublicKey,
            keys.remotePublicKey
        );
        this._state = 'keys-exchanged';
        return {confirmationCode: this._data.confirmationCode};
    }

    confirmOutOfBand(): void {
        this.assertState('keys-exchanged');
        this._state = 'oob-confirmed';
    }

    // --- Patient-side: verify issuer cert chain ---

    async verifyIssuerCertChain(
        chain: SHA256Hash[],
        adminPublicKey: string
    ): Promise<boolean> {
        this.assertState('oob-confirmed');
        this.assertSide('patient');
        this._data.issuerCertificateChain = chain;
        const valid = await this.callbacks.verifyIssuerCertChain(chain, adminPublicKey);
        if (valid) {
            this._state = 'root-verified';
        }
        return valid;
    }

    // --- Issuer-side: skip root verification (issuer doesn't need it) ---

    skipRootVerification(): void {
        this.assertState('oob-confirmed');
        this.assertSide('issuer');
        this._state = 'root-verified';
    }

    // --- Bilateral signing ---

    async signIdentities(remotePersonId: SHA256IdHash<Person>): Promise<void> {
        this.assertState('root-verified');
        this._data.remotePersonId = remotePersonId;

        if (this.side === 'issuer') {
            // Issuer signs patient identity and issues role certificate
            this._data.roleCertificateId = await this.callbacks.issueRoleCertificate(
                remotePersonId,
                this._data.remotePublicKey!
            );
            await this.callbacks.signIdentity(remotePersonId);
        } else {
            // Patient signs issuer identity (documentation)
            await this.callbacks.signIdentity(remotePersonId);
        }
        this._state = 'identity-signed';
    }

    // --- Patient-side: consent ---

    async createConsentCertificates(
        consentList: ConsentClaims[]
    ): Promise<void> {
        this.assertState('identity-signed');
        this.assertSide('patient');
        this._data.consentCertificates = [];
        for (const claims of consentList) {
            const certId = await this.callbacks.createConsentCertificate(claims);
            this._data.consentCertificates.push({certificateId: certId, claims});
        }
        this._state = 'consent-signed';
    }

    // --- Issuer-side: skip consent (issuer doesn't create consent) ---

    skipConsent(): void {
        this.assertState('identity-signed');
        this.assertSide('issuer');
        this._state = 'consent-signed';
    }

    // --- Final: share certs and complete ---

    async complete(): Promise<void> {
        this.assertState('consent-signed');
        const certIds: string[] = [];
        if (this._data.roleCertificateId) {
            certIds.push(this._data.roleCertificateId);
        }
        if (this._data.consentCertificates) {
            certIds.push(...this._data.consentCertificates.map(c => c.certificateId));
        }
        if (certIds.length > 0) {
            await this.callbacks.shareCertificates(certIds);
        }

        // Doctor forwarding patient certs to study center
        if (this.side === 'issuer' && this.callbacks.forwardCertsToStudyCenter) {
            await this.callbacks.forwardCertsToStudyCenter(certIds);
        }

        this._state = 'complete';
    }

    // --- Helpers ---

    private assertState(expected: OnboardingState): void {
        if (this._state !== expected) {
            throw new Error(
                `Expected state '${expected}' but current state is '${this._state}'`
            );
        }
    }

    private assertSide(expected: OnboardingSide): void {
        if (this.side !== expected) {
            throw new Error(
                `This transition is only valid for '${expected}' side`
            );
        }
    }
}
