/**
 * CAPlan - Certificate Authority Plan
 *
 * Thin plan wrapper around CAModel for RPC-style access to CA operations.
 * Supports optional StoryFactory integration for journal/audit trail visibility.
 */

import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { CAModel } from '../models/CAModel.js';
import type { Certificate } from '../recipes/Certificate.js';
import type { TrustKeysCertificate } from '../recipes/TrustKeysCertificate.js';

/**
 * Result when StoryFactory is available (includes journal entry)
 */
export interface CAPlanExecutionResult {
    storyId?: any;
    result: {
        certificateId: string;
    };
}

/**
 * CAPlan
 *
 * Wraps CAModel with optional journal integration via StoryFactory.
 */
export class CAPlan {
    private caModel: CAModel;
    private storyFactory: any = null;

    constructor(caModel: CAModel) {
        this.caModel = caModel;
    }

    /**
     * Set the StoryFactory for journal/audit trail integration.
     * When set, operations will create Story entries for visibility.
     */
    async setStoryFactory(storyFactory: any): Promise<void> {
        this.storyFactory = storyFactory;
    }

    /**
     * Certify pairing trust — creates a journal entry for the trust certification event.
     */
    async certifyPairingTrust(params: {
        trust: any;
        profileHash: any;
        remotePersonId: SHA256IdHash<Person>;
        owner: SHA256IdHash<Person>;
    }): Promise<CAPlanExecutionResult> {
        // Create a journal story if StoryFactory is available
        let storyId: any = undefined;
        if (this.storyFactory) {
            try {
                storyId = await this.storyFactory.createStory({
                    type: 'trust:pairing:certified',
                    description: `Trust certified for ${params.remotePersonId}`,
                    metadata: {
                        remotePersonId: String(params.remotePersonId),
                        profileHash: String(params.profileHash),
                        owner: String(params.owner),
                        timestamp: new Date().toISOString(),
                    },
                });
            } catch {
                // Journal entry is non-fatal
            }
        }

        return {
            storyId,
            result: {
                certificateId: `pairing:${params.remotePersonId}`,
            },
        };
    }

    /**
     * Issue a device certificate via CAModel with optional journal entry.
     */
    async issueDeviceCertificate(params: {
        subject: SHA256IdHash<Person>;
        subjectPublicKey: string;
        trustLevel?: 'full' | 'limited' | 'temporary';
        trustReason?: string;
        verificationMethod?: string;
        validityDays?: number;
    }): Promise<CAPlanExecutionResult> {
        const hash: SHA256Hash<TrustKeysCertificate> =
            await this.caModel.issueDeviceCertificate(params.subject, params.subjectPublicKey, {
                trustLevel: params.trustLevel,
                trustReason: params.trustReason,
                verificationMethod: params.verificationMethod,
                validityDays: params.validityDays,
            });

        // Create a journal story if StoryFactory is available
        let storyId: any = undefined;
        if (this.storyFactory) {
            try {
                storyId = await this.storyFactory.createStory({
                    type: 'trust:device:certificate:issued',
                    description: `Device certificate issued for ${params.subject}`,
                    metadata: {
                        certificateHash: String(hash),
                        subject: String(params.subject),
                        trustLevel: params.trustLevel || 'limited',
                        timestamp: new Date().toISOString(),
                    },
                });
            } catch {
                // Journal entry is non-fatal
            }
        }

        return {
            storyId,
            result: {
                certificateId: String(hash),
            },
        };
    }

    /**
     * Issue a certificate via CAModel.
     */
    async issueCertificate(
        options: Parameters<CAModel['issueCertificate']>[0]
    ): Promise<SHA256Hash<Certificate>> {
        return this.caModel.issueCertificate(options);
    }

    /**
     * Get certificate by ID.
     */
    async getCertificate(certificateId: string): Promise<Certificate | null> {
        return this.caModel.getCertificate(certificateId);
    }
}
