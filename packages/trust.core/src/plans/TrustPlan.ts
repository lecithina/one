/**
 * TrustPlan - RPC-style interface for trust operations
 *
 * Provides transport-agnostic access to trust functionality for:
 * - Electron IPC plans
 * - Web Workers
 * - React Native bridges
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { TrustModel } from '../models/TrustModel.js';
import type {
    DeviceCredentials,
    TrustStatus,
    TrustEntry,
    TrustEvaluation,
    TrustLevel,
    TrustChain,
    NotaryCertificate,
    VouchedSource
} from '../types/trust-types.js';
import type { TrustDelegate } from '../recipes/TrustDelegate.js';
import type { TrustDowngradeNotification } from '../recipes/TrustDowngradeNotification.js';

/**
 * Request/Response types for RPC-style communication
 */

export interface SetTrustStatusRequest {
    deviceId: SHA256IdHash<Person>;
    publicKey: string;
    status: TrustStatus;
}

export interface SetTrustStatusResponse {
    success: boolean;
    error?: string;
}

export interface GetTrustStatusRequest {
    deviceId: SHA256IdHash<Person>;
}

export interface GetTrustStatusResponse {
    status?: TrustStatus;
    error?: string;
}

export interface GetTrustedDevicesResponse {
    devices: TrustEntry[];
    error?: string;
}

export interface VerifyDeviceKeyRequest {
    deviceId: SHA256IdHash<Person>;
    publicKey: string;
}

export interface VerifyDeviceKeyResponse {
    isValid: boolean;
    error?: string;
}

export interface EvaluateTrustRequest {
    personId: SHA256IdHash<Person>;
    context?: 'general' | 'file-transfer' | 'communication';
}

export interface EvaluateTrustResponse {
    evaluation?: TrustEvaluation;
    error?: string;
}

export interface GetDeviceCredentialsResponse {
    credentials?: DeviceCredentials;
    error?: string;
}

export interface SetTrustLevelRequest {
    personId: SHA256IdHash<Person>;
    trustLevel: TrustLevel;
    establishedBy?: SHA256IdHash<Person>; // Who established this trust (defaults to self)
    reason?: string;
}

export interface SetTrustLevelResponse {
    success: boolean;
    error?: string;
}

export interface GetTrustLevelRequest {
    personId: SHA256IdHash<Person>;
}

export interface GetTrustLevelResponse {
    trustLevel?: TrustLevel;
    error?: string;
}

export interface GetTrustChainRequest {
    personId: SHA256IdHash<Person>;
    maxDepth?: number; // Maximum depth to traverse (default: 3)
}

export interface GetTrustChainResponse {
    chain?: TrustChain;
    error?: string;
}

// ============================================================================
// Delegate Management Request/Response Types
// ============================================================================

export interface AddTrustDelegateRequest {
    person: SHA256IdHash<Person>;
}

export interface AddTrustDelegateResponse {
    success: boolean;
    error?: string;
}

export interface RemoveTrustDelegateRequest {
    person: SHA256IdHash<Person>;
}

export interface RemoveTrustDelegateResponse {
    success: boolean;
    error?: string;
}

export interface GetTrustDelegatesResponse {
    delegates: TrustDelegate[];
    error?: string;
}

// ============================================================================
// Notary Verification Request/Response Types
// ============================================================================

export interface VerifyNotaryCertificateRequest {
    certificate: NotaryCertificate;
}

export interface VerifyNotaryCertificateResponse {
    valid: boolean;
    error?: string;
}

export interface SetTrustFromNotaryRequest {
    person: SHA256IdHash<Person>;
    publicKey: string;
    certificate: NotaryCertificate;
}

export interface SetTrustFromNotaryResponse {
    success: boolean;
    error?: string;
}

export interface GetNotaryCertificateRequest {
    person: SHA256IdHash<Person>;
}

export interface GetNotaryCertificateResponse {
    certificate?: NotaryCertificate;
    error?: string;
}

// ============================================================================
// Vouched Relationships Request/Response Types
// ============================================================================

export interface GetVouchedSourceRequest {
    person: SHA256IdHash<Person>;
}

export interface GetVouchedSourceResponse {
    source?: VouchedSource;
    error?: string;
}

export interface MakeIndependentRequest {
    person: SHA256IdHash<Person>;
}

export interface MakeIndependentResponse {
    success: boolean;
    error?: string;
}

// ============================================================================
// Notifications Request/Response Types
// ============================================================================

export interface GetPendingDowngradeNotificationsResponse {
    notifications: TrustDowngradeNotification[];
    error?: string;
}

export interface DismissNotificationRequest {
    contact: SHA256IdHash<Person>;
    action: 'mirror' | 'keep';
}

export interface DismissNotificationResponse {
    success: boolean;
    error?: string;
}

// ============================================================================
// Contact Detail Attestation/Certificate Query Types
// ============================================================================

export interface GetAttestationsAboutRequest {
    personId: SHA256IdHash<Person>;
}

export interface GetAttestationsAboutResponse {
    attestations: Array<{
        peer: string;
        peerPublicKey: string;
        status: string;
        trustLevel?: string;
        establishedAt: string;
        lastVerified?: string;
        reason?: string;
        verificationMethod?: string;
        vouchedSource?: {
            delegate: string;
            originalLevel: string;
            independent: boolean;
        };
    }>;
    error?: string;
}

export interface GetAttestationsRequest {
    personId: SHA256IdHash<Person>;
}

export interface GetAttestationsResponse {
    attestations: Array<{
        peer: string;
        peerPublicKey: string;
        status: string;
        trustLevel?: string;
        establishedAt: string;
        lastVerified?: string;
        reason?: string;
        verificationMethod?: string;
    }>;
    error?: string;
}

/**
 * TrustPlan - Transport-agnostic trust operations
 *
 * Follows dependency injection pattern:
 * - Platforms create plan: new TrustPlan(trustModel)
 * - Plan methods are pure business logic
 * - No platform-specific code
 */
export class TrustPlan {
    constructor(private trustModel: TrustModel) {}

    /**
     * Set trust status for a device/person
     */
    async setTrustStatus(request: SetTrustStatusRequest): Promise<SetTrustStatusResponse> {
        try {
            await this.trustModel.setTrustStatus(
                request.deviceId,
                request.publicKey,
                request.status
            );
            return { success: true };
        } catch (error) {
            console.error('[TrustPlan] Error setting trust status:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Get trust status for a device/person
     */
    async getTrustStatus(request: GetTrustStatusRequest): Promise<GetTrustStatusResponse> {
        try {
            const status = await this.trustModel.getTrustStatus(request.deviceId);
            return { status };
        } catch (error) {
            console.error('[TrustPlan] Error getting trust status:', error);
            return {
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Get all trusted devices
     */
    async getTrustedDevices(): Promise<GetTrustedDevicesResponse> {
        try {
            const devices = await this.trustModel.getTrustedDevices();
            return { devices };
        } catch (error) {
            console.error('[TrustPlan] Error getting trusted devices:', error);
            return {
                devices: [],
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Verify a device's public key
     */
    async verifyDeviceKey(request: VerifyDeviceKeyRequest): Promise<VerifyDeviceKeyResponse> {
        try {
            const isValid = await this.trustModel.verifyDeviceKey(request.deviceId, request.publicKey);
            return { isValid };
        } catch (error) {
            console.error('[TrustPlan] Error verifying device key:', error);
            return {
                isValid: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Evaluate trust level for a person
     */
    async evaluateTrust(request: EvaluateTrustRequest): Promise<EvaluateTrustResponse> {
        try {
            const evaluation = await this.trustModel.evaluateTrust(
                request.personId,
                request.context || 'general'
            );
            return { evaluation };
        } catch (error) {
            console.error('[TrustPlan] Error evaluating trust:', error);
            return {
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Get device credentials
     */
    async getDeviceCredentials(): Promise<GetDeviceCredentialsResponse> {
        try {
            const credentials = this.trustModel.getDeviceCredentials();
            return { credentials };
        } catch (error) {
            console.error('[TrustPlan] Error getting device credentials:', error);
            return {
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Set trust level for a person
     * Used when accepting invitations, manual verification, etc.
     */
    async setTrustLevel(request: SetTrustLevelRequest): Promise<SetTrustLevelResponse> {
        try {
            await this.trustModel.setTrustLevel(
                request.personId,
                request.trustLevel,
                request.establishedBy,
                request.reason
            );
            return { success: true };
        } catch (error) {
            console.error('[TrustPlan] Error setting trust level:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Get trust level for a person
     */
    async getTrustLevel(request: GetTrustLevelRequest): Promise<GetTrustLevelResponse> {
        try {
            const trustLevel = await this.trustModel.getTrustLevel(request.personId);
            return { trustLevel };
        } catch (error) {
            console.error('[TrustPlan] Error getting trust level:', error);
            return {
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Get trust chain for a person (for chain of trust visualization)
     */
    async getTrustChain(request: GetTrustChainRequest): Promise<GetTrustChainResponse> {
        try {
            const chain = await this.trustModel.getTrustChain(
                request.personId,
                request.maxDepth || 3
            );
            return { chain };
        } catch (error) {
            console.error('[TrustPlan] Error getting trust chain:', error);
            return {
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    // ========================================================================
    // Delegate Management
    // ========================================================================

    /**
     * Designate a person as a trust delegate whose trust decisions propagate
     */
    async addTrustDelegate(request: AddTrustDelegateRequest): Promise<AddTrustDelegateResponse> {
        try {
            await this.trustModel.addTrustDelegate(request.person);
            return { success: true };
        } catch (error) {
            console.error('[TrustPlan] Error adding trust delegate:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Remove a trust delegate. Vouched contacts become independent.
     */
    async removeTrustDelegate(request: RemoveTrustDelegateRequest): Promise<RemoveTrustDelegateResponse> {
        try {
            await this.trustModel.removeTrustDelegate(request.person);
            return { success: true };
        } catch (error) {
            console.error('[TrustPlan] Error removing trust delegate:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Get all active trust delegates
     */
    async getTrustDelegates(): Promise<GetTrustDelegatesResponse> {
        try {
            const delegates = await this.trustModel.getTrustDelegates();
            return { delegates };
        } catch (error) {
            console.error('[TrustPlan] Error getting trust delegates:', error);
            return {
                delegates: [],
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    // ========================================================================
    // Notary Verification
    // ========================================================================

    /**
     * Verify a notary certificate is valid and properly signed
     */
    async verifyNotaryCertificate(request: VerifyNotaryCertificateRequest): Promise<VerifyNotaryCertificateResponse> {
        try {
            const valid = await this.trustModel.verifyNotaryCertificate(request.certificate);
            return { valid };
        } catch (error) {
            console.error('[TrustPlan] Error verifying notary certificate:', error);
            return {
                valid: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Establish trust from a verified notary certificate
     */
    async setTrustFromNotary(request: SetTrustFromNotaryRequest): Promise<SetTrustFromNotaryResponse> {
        try {
            await this.trustModel.setTrustFromNotary(request.person, request.publicKey, request.certificate);
            return { success: true };
        } catch (error) {
            console.error('[TrustPlan] Error setting trust from notary:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Get the notary certificate for a person if present
     */
    async getNotaryCertificate(request: GetNotaryCertificateRequest): Promise<GetNotaryCertificateResponse> {
        try {
            const certificate = await this.trustModel.getNotaryCertificate(request.person);
            return { certificate };
        } catch (error) {
            console.error('[TrustPlan] Error getting notary certificate:', error);
            return {
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    // ========================================================================
    // Vouched Relationships
    // ========================================================================

    /**
     * Get the vouched source for a trust relationship if present
     */
    async getVouchedSource(request: GetVouchedSourceRequest): Promise<GetVouchedSourceResponse> {
        try {
            const source = await this.trustModel.getVouchedSource(request.person);
            return { source };
        } catch (error) {
            console.error('[TrustPlan] Error getting vouched source:', error);
            return {
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Make a vouched relationship independent (break sync with delegate)
     */
    async makeIndependent(request: MakeIndependentRequest): Promise<MakeIndependentResponse> {
        try {
            await this.trustModel.makeIndependent(request.person);
            return { success: true };
        } catch (error) {
            console.error('[TrustPlan] Error making relationship independent:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    // ========================================================================
    // Notifications
    // ========================================================================

    /**
     * Get all pending (undismissed) downgrade notifications
     */
    async getPendingDowngradeNotifications(): Promise<GetPendingDowngradeNotificationsResponse> {
        try {
            const notifications = await this.trustModel.getPendingDowngradeNotifications();
            return { notifications };
        } catch (error) {
            console.error('[TrustPlan] Error getting pending downgrade notifications:', error);
            return {
                notifications: [],
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Dismiss a downgrade notification with user's action
     */
    async dismissNotification(request: DismissNotificationRequest): Promise<DismissNotificationResponse> {
        try {
            await this.trustModel.dismissNotification(request.contact, request.action);
            return { success: true };
        } catch (error) {
            console.error('[TrustPlan] Error dismissing notification:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    // ========================================================================
    // Contact Detail Queries (for Contact Card sections)
    // ========================================================================

    /**
     * Get trust attestations about a person (where they are the peer/subject).
     * Returns all trust relationships where this person is trusted BY others.
     */
    async getAttestationsAbout(request: GetAttestationsAboutRequest): Promise<GetAttestationsAboutResponse> {
        try {
            const relationships = await this.trustModel.getTrustAttestationsAbout(request.personId);
            const attestations = relationships.map(rel => ({
                peer: rel.peer.toString(),
                peerPublicKey: rel.peerPublicKey,
                status: rel.status,
                trustLevel: rel.trustLevel,
                establishedAt: rel.establishedAt,
                lastVerified: rel.lastVerified,
                reason: rel.reason,
                verificationMethod: rel.verificationMethod,
                vouchedSource: rel.vouchedSource ? {
                    delegate: rel.vouchedSource.delegate.toString(),
                    originalLevel: rel.vouchedSource.originalLevel,
                    independent: rel.vouchedSource.independent
                } : undefined
            }));
            return { attestations };
        } catch (error) {
            console.error('[TrustPlan] Error getting attestations about person:', error);
            return {
                attestations: [],
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }

    /**
     * Get trust attestations by a person (where they are the issuer/establisher).
     * Returns all trust relationships that this person has established about others.
     */
    async getAttestationsBy(request: GetAttestationsRequest): Promise<GetAttestationsResponse> {
        try {
            const relationships = await this.trustModel.getTrustAttestationsBy(request.personId);
            const attestations = relationships.map(rel => ({
                peer: rel.peer.toString(),
                peerPublicKey: rel.peerPublicKey,
                status: rel.status,
                trustLevel: rel.trustLevel,
                establishedAt: rel.establishedAt,
                lastVerified: rel.lastVerified,
                reason: rel.reason,
                verificationMethod: rel.verificationMethod
            }));
            return { attestations };
        } catch (error) {
            console.error('[TrustPlan] Error getting attestations by person:', error);
            return {
                attestations: [],
                error: error instanceof Error ? error.message : 'Unknown error'
            };
        }
    }
}
