/**
 * TrustModel - Trust and identity management with ONE.core integration
 *
 * This model orchestrates trust relationships by integrating:
 * - TrustRelationship objects (ONE.core versioned storage)
 * - TrustedKeysManager (ONE.models certificate validation)
 * - Verifiable Credentials (exportable trust attestations)
 *
 * Architecture:
 * - Trust relationships stored as ONE.core versioned objects
 * - Key trust validated via TrustKeysCertificate
 * - Trust chains exportable as VCs
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TrustedKeysManager from '@refinio/one.models/lib/models/Leute/TrustedKeysManager.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { getOnlyLatestReferencingObjsHashAndId } from '@refinio/one.core/lib/reverse-map-query.js';
import {
    TRUST_LEVEL_ORDER,
    DEFAULT_ROLE_CONFIG,
    type DeviceCredentials,
    type TrustStatus,
    type TrustEntry,
    type TrustLevel,
    type TrustEvaluation,
    type TrustChain,
    type TrustChainNode,
    type NotaryCertificate,
    type VouchedSource
} from '../types/trust-types.js';
import type { RoleConfig, RoleAssignment, DefaultRole, GlueProfileVerification, GlueDeviceEntry } from '../types/trust-types.js';
import type { TrustRelationship } from '../recipes/TrustRelationship.js';
import type { TrustDelegate } from '../recipes/TrustDelegate.js';
import type { TrustDowngradeNotification } from '../recipes/TrustDowngradeNotification.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';

/**
 * StoryFactory interface for Assembly integration.
 * Matches @refinio/api StoryFactory signature.
 */
export interface StoryFactoryLike {
    registerPlan(params: {
        id: string;
        name: string;
        description?: string;
        domain?: string;
    }): Promise<SHA256IdHash<any>>;

    wrapExecution<T>(
        metadata: {
            title: string;
            planId: SHA256IdHash<any>;
            planTypeName: string;
            owner: SHA256IdHash<any>;
            instanceVersion: string;
        },
        operation: () => Promise<{ result: T; productHash: SHA256Hash<any> }>
    ): Promise<{ result: T; storyId?: SHA256IdHash<any> }>;
}

/**
 * TrustModel - Manages trust relationships with ONE.core storage
 *
 * Dependencies injected via constructor:
 * - LeuteModel (identity management)
 * - TrustedKeysManager (certificate validation)
 */
export class TrustModel<R extends string = DefaultRole> implements Model {
    public readonly onUpdated = new OEvent<() => void>();
    public readonly onTrustChanged = new OEvent<(deviceId: SHA256IdHash<Person>, status: TrustStatus) => void>();
    public readonly onCredentialsUpdated = new OEvent<(deviceId: SHA256IdHash<Person>) => void>();
    public readonly onDelegateChanged = new OEvent<(delegate: SHA256IdHash<Person>, active: boolean) => void>();
    public readonly onTrustDowngrade = new OEvent<(notification: TrustDowngradeNotification) => void>();

    public state: StateMachine<'Uninitialised' | 'Initialised', 'shutdown' | 'init'>;

    private leuteModel: LeuteModel;
    private trustedKeysManager?: TrustedKeysManager;
    private deviceCredentials?: DeviceCredentials;

    /** In-memory index of stored TrustRelationship idHashes for enumeration */
    private knownIdHashes: Set<string> = new Set();
    /** In-memory cache keyed by publicKey for fast lookup */
    private trustByPublicKey: Map<string, TrustRelationship> = new Map();
    /** In-memory cache of trust delegates keyed by person ID */
    private delegates: Map<string, TrustDelegate> = new Map();
    /** Known notary public keys (e.g., refinio) for certificate verification */
    private knownNotaryKeys: Map<string, Uint8Array> = new Map();
    /** In-memory cache of downgrade notifications keyed by contact person ID */
    private notifications: Map<string, TrustDowngradeNotification> = new Map();

    /** Resolved role configuration (app-specific or default) */
    private readonly resolvedRoleConfig: RoleConfig<R>;
    /**
     * In-memory role cache — populated during init and by setRoleForPerson().
     * Used ONLY for sync callers (CHUM sync rules, access grants) and
     * issuer validation in setRoleForPerson(). All public queries should
     * use the async methods that read from ONE.core storage.
     */
    private readonly roleCache: Map<string, RoleAssignment<R>> = new Map();

    /** Optional StoryFactory for Assembly integration */
    private storyFactory?: StoryFactoryLike;
    /** Registered TrustPlan idHash */
    private trustPlanIdHash?: SHA256IdHash<any>;
    /** Instance version for Story tracking */
    private instanceVersion?: string;
    /** Optional resolver for human-readable person names in journal entries */
    private personNameResolver?: (personId: SHA256IdHash<Person>) => Promise<string>;

    constructor(leuteModel: LeuteModel, trustedKeysManager?: TrustedKeysManager, roleConfig?: RoleConfig<R>) {
        console.log('[TrustModel] Constructor called');
        this.leuteModel = leuteModel;
        this.trustedKeysManager = trustedKeysManager;
        this.resolvedRoleConfig = (roleConfig ?? DEFAULT_ROLE_CONFIG) as RoleConfig<R>;

        // Create the StateMachine
        this.state = new StateMachine<'Uninitialised' | 'Initialised', 'shutdown' | 'init'>();

        // Set up states and transitions
        this.state.addState('Uninitialised');
        this.state.addState('Initialised');
        this.state.setInitialState('Uninitialised');
        this.state.addEvent('init');
        this.state.addEvent('shutdown');
        this.state.addTransition('init', 'Uninitialised', 'Initialised');
        this.state.addTransition('shutdown', 'Initialised', 'Uninitialised');

        console.log('[TrustModel] Constructor completed');
    }

    /**
     * Initialize the TrustModel
     */
    public async init(): Promise<void> {
        console.log('[TrustModel] Initializing...');

        if (this.state.currentState === 'Initialised') {
            console.log('[TrustModel] Already initialized');
            return;
        }

        try {
            // Initialize device credentials from keychain
            await this.initializeDeviceCredentials();

            // Load existing delegates from storage
            await this.loadDelegatesFromStorage();

            // Rebuild in-memory caches from ONE.core storage
            await this.loadTrustRelationships();

            // Load existing downgrade notifications from storage
            await this.loadNotificationsFromStorage();

            // Transition to initialized state
            this.state.triggerEvent('init');
            console.log('[TrustModel] Initialized successfully');

        } catch (error) {
            console.error('[TrustModel] Initialization failed:', error);
            throw error;
        }
    }

    /**
     * Shutdown the TrustModel
     */
    public async shutdown(): Promise<void> {
        console.log('[TrustModel] Shutting down...');

        try {
            // Clear sensitive data
            this.deviceCredentials = undefined;

            // Clear caches
            this.delegates.clear();
            this.notifications.clear();
            this.knownNotaryKeys.clear();

            // Transition to uninitialized state (only if currently initialized)
            if (this.state.currentState === 'Initialised') {
                this.state.triggerEvent('shutdown');
            }
            console.log('[TrustModel] Shutdown completed');

        } catch (error) {
            console.error('[TrustModel] Error during shutdown:', error);
            throw error;
        }
    }

    /**
     * Set StoryFactory for Assembly integration.
     * When set, trust changes will create Story/Assembly records for audit trail.
     *
     * @param factory - StoryFactory instance from @refinio/api
     * @param instanceVersion - Current instance version hash for Story tracking
     */
    public async setStoryFactory(factory: StoryFactoryLike, instanceVersion: string): Promise<void> {
        this.storyFactory = factory;
        this.instanceVersion = instanceVersion;

        // Register the TrustPlan
        this.trustPlanIdHash = await factory.registerPlan({
            id: 'TrustPlan',
            name: 'Trust Management',
            description: 'Manages trust relationships between persons',
            domain: 'trust'
        });

        console.log('[TrustModel] ✅ StoryFactory configured for Assembly tracking');
    }

    /**
     * Set a resolver function for human-readable person names in journal entry titles.
     */
    public setPersonNameResolver(resolver: (personId: SHA256IdHash<Person>) => Promise<string>): void {
        this.personNameResolver = resolver;
    }

    private async resolvePersonName(personId: SHA256IdHash<Person>): Promise<string> {
        if (this.personNameResolver) {
            try {
                return await this.personNameResolver(personId);
            } catch {
                // fall through
            }
        }
        return `Person ${(personId as string).substring(0, 8)}`;
    }

    /**
     * Get device credentials for the current device
     */
    public getDeviceCredentials(): DeviceCredentials | undefined {
        return this.deviceCredentials;
    }

    /**
     * Set device identity for external systems (like DeviceDiscoveryModel)
     */
    public async setDeviceIdentity(targetSystem: any): Promise<void> {
        if (!this.deviceCredentials) {
            throw new Error('Device credentials not initialized');
        }

        // Get crypto API for signing operations
        const cryptoApi = await this.getCryptoApi(this.deviceCredentials.deviceId);

        if (targetSystem && typeof targetSystem.setOwnIdentity === 'function') {
            console.log('[TrustModel] Setting device identity for external system (with crypto API)');

            await targetSystem.setOwnIdentity(
                this.deviceCredentials.deviceId,
                '', // No raw secret key - use crypto API
                this.deviceCredentials.publicKey
            );

            // Provide crypto API if supported
            if (typeof targetSystem.setCryptoApi === 'function') {
                await targetSystem.setCryptoApi(cryptoApi);
            }
        } else {
            throw new Error('Target system does not support setOwnIdentity method');
        }
    }

    /**
     * Add or update a trust relationship
     * Stores as ONE.core versioned object
     */
    public async setTrustStatus(
        deviceId: SHA256IdHash<Person>,
        publicKey: string,
        status: TrustStatus,
        options?: {
            trustLevel?: TrustLevel;
            permissions?: any;
            reason?: string;
            context?: string;
            verificationMethod?: string;
        }
    ): Promise<void> {
        try {
            // Check if existing relationship exists
            const existing = await this.getTrustRelationshipObject(deviceId);

            // Create TrustRelationship object
            const trustRelationship: TrustRelationship = {
                $type$: 'TrustRelationship',
                $version$: 'v1',
                id: deviceId, // Use deviceId as unique identifier for this relationship
                peer: deviceId,
                peerPublicKey: publicKey,
                status,
                trustLevel: options?.trustLevel,
                permissions: options?.permissions,
                establishedAt: existing?.establishedAt || new Date().toISOString(),
                lastVerified: new Date().toISOString(),
                reason: options?.reason,
                context: options?.context,
                verificationMethod: options?.verificationMethod
            };

            // Store as versioned object in ONE.core
            const result = await storeVersionedObject(trustRelationship);
            this.knownIdHashes.add(result.idHash);
            if (publicKey) {
                this.trustByPublicKey.set(publicKey, trustRelationship);
            }
            console.log(`[TrustModel] Stored TrustRelationship: ${result.idHash}`);

            // Emit events
            this.onTrustChanged.emit(deviceId, status);
            this.onUpdated.emit();

            console.log(`[TrustModel] Trust status updated for ${deviceId.toString().slice(0, 8)}...: ${status}`);
        } catch (error) {
            console.error('[TrustModel] Error setting trust status:', error);
            throw error;
        }
    }

    /**
     * Get trust status for a device
     * Queries ONE.core via reverse map
     */
    public async getTrustStatus(deviceId: SHA256IdHash<Person>): Promise<TrustStatus | undefined> {
        try {
            const relationship = await this.getTrustRelationshipObject(deviceId);
            return relationship?.status;
        } catch (error) {
            console.error('[TrustModel] Error getting trust status:', error);
            return undefined;
        }
    }

    /**
     * Get all trusted devices
     */
    public async getTrustedDevices(): Promise<TrustEntry[]> {
        try {
            // Query all TrustRelationship objects
            const allRelationships = await this.getAllTrustRelationships();

            // Filter for trusted status and convert to TrustEntry format
            return allRelationships
                .filter(rel => rel.status === 'trusted')
                .map(rel => ({
                    deviceId: rel.peer,
                    publicKey: rel.peerPublicKey,
                    status: rel.status,
                    establishedAt: new Date(rel.establishedAt),
                    lastVerified: rel.lastVerified ? new Date(rel.lastVerified) : undefined
                }));
        } catch (error) {
            console.error('[TrustModel] Error getting trusted devices:', error);
            return [];
        }
    }

    /**
     * Verify a device's public key
     * Checks both TrustRelationship AND TrustedKeysManager certificates
     */
    public async verifyDeviceKey(deviceId: SHA256IdHash<Person>, publicKey: string): Promise<boolean> {
        try {
            // Check TrustRelationship
            const relationship = await this.getTrustRelationshipObject(deviceId);
            const relationshipValid = relationship?.peerPublicKey === publicKey && relationship?.status === 'trusted';

            // Check TrustedKeysManager certificates (if available)
            let certificateValid = false;
            if (this.trustedKeysManager) {
                try {
                    const keyTrustInfo = await this.trustedKeysManager.getKeyTrustInfo(publicKey as any);
                    certificateValid = keyTrustInfo?.trusted || false;
                } catch (err) {
                    console.warn('[TrustModel] Could not verify key via TrustedKeysManager:', err);
                }
            }

            // Valid if EITHER relationship or certificate validates
            return relationshipValid || certificateValid;
        } catch (error) {
            console.error('[TrustModel] Error verifying device key:', error);
            return false;
        }
    }

    /**
     * Evaluate trust level for a person/device
     * Sophisticated trust scoring considering relationships AND certificates
     */
    public async evaluateTrust(
        personId: SHA256IdHash<Person>,
        context: 'general' | 'file-transfer' | 'communication' = 'general'
    ): Promise<TrustEvaluation> {
        try {
            const relationship = await this.getTrustRelationshipObject(personId);

            if (!relationship) {
                return { level: 0, confidence: 0, reason: 'unknown' };
            }

            // Base trust level from status
            let level = 0;
            let confidence = 0.5;

            switch (relationship.status) {
                case 'trusted':
                    level = 0.9;
                    confidence = 0.9;
                    break;
                case 'pending':
                    level = 0.3;
                    confidence = 0.4;
                    break;
                case 'untrusted':
                    level = 0.1;
                    confidence = 0.8;
                    break;
                case 'revoked':
                    level = 0;
                    confidence = 1.0;
                    break;
            }

            // Boost confidence if validated by TrustedKeysManager certificates
            if (this.trustedKeysManager) {
                try {
                    const keyTrustInfo = await this.trustedKeysManager.getKeyTrustInfo(
                        relationship.peerPublicKey as any
                    );
                    if (keyTrustInfo?.trusted) {
                        confidence = Math.min(1.0, confidence + 0.2);
                        console.log(`[TrustModel] Trust boosted by certificate validation`);
                    }
                } catch (err) {
                    // Certificate validation failed, reduce confidence slightly
                    confidence = Math.max(0, confidence - 0.1);
                }
            }

            // Boost confidence for recently verified entries
            if (relationship.lastVerified) {
                const daysSinceVerification =
                    (Date.now() - new Date(relationship.lastVerified).getTime()) / (1000 * 60 * 60 * 24);
                if (daysSinceVerification < 7) {
                    confidence = Math.min(1.0, confidence + 0.1);
                } else if (daysSinceVerification > 30) {
                    confidence = Math.max(0, confidence - 0.1);
                }
            }

            // Check expiration for temporary trust
            if (relationship.validUntil) {
                const expiryDate = new Date(relationship.validUntil);
                if (expiryDate < new Date()) {
                    return { level: 0, confidence: 1.0, reason: 'expired' };
                }
            }

            // Apply context modifiers
            if (context === 'file-transfer' && level < 0.7) {
                return { level, confidence, reason: 'insufficient_trust_for_file_transfer' };
            }

            return { level, confidence, reason: relationship.status, trustLevel: relationship.trustLevel };
        } catch (error) {
            console.error('[TrustModel] Error evaluating trust:', error);
            return { level: 0, confidence: 0, reason: 'error' };
        }
    }

    /**
     * Set trust level for a person
     * Convenience method for setting trust level with 'trusted' status
     * When StoryFactory is configured, creates Story/Assembly records for audit trail.
     */
    public async setTrustLevel(
        personId: SHA256IdHash<Person>,
        trustLevel: TrustLevel,
        establishedBy?: SHA256IdHash<Person>,
        reason?: string
    ): Promise<void> {
        // Get existing relationship to preserve public key
        const existing = await this.getTrustRelationshipObject(personId);
        const publicKey = existing?.peerPublicKey || '';

        // If StoryFactory is configured, wrap the trust change for Assembly tracking
        if (this.storyFactory && this.trustPlanIdHash && this.instanceVersion) {
            const owner = await this.leuteModel.myMainIdentity();
            if (!owner) {
                throw new Error('Cannot get main identity for trust operation');
            }

            await this.storyFactory.wrapExecution(
                {
                    title: `Set trust level to ${trustLevel}`,
                    planId: this.trustPlanIdHash,
                    planTypeName: 'TrustPlan',
                    owner,
                    instanceVersion: this.instanceVersion
                },
                async () => {
                    await this.setTrustStatus(personId, publicKey, 'trusted', {
                        trustLevel,
                        reason: reason || `Trust level set to ${trustLevel}`,
                        context: establishedBy ? `Established by ${establishedBy}` : undefined
                    });

                    // Return the relationship idHash as the product
                    const relationship = await this.getTrustRelationshipObject(personId);
                    const productHash = relationship
                        ? (personId as unknown as SHA256Hash<any>)
                        : ('' as SHA256Hash<any>);

                    return {
                        result: { success: true, trustLevel },
                        productHash
                    };
                }
            );

            console.log(`[TrustModel] Set trust level to ${trustLevel} for ${personId.toString().slice(0, 8)}... (with Story tracking)`);
        } else {
            // No StoryFactory - direct operation
            await this.setTrustStatus(personId, publicKey, 'trusted', {
                trustLevel,
                reason: reason || `Trust level set to ${trustLevel}`,
                context: establishedBy ? `Established by ${establishedBy}` : undefined
            });

            console.log(`[TrustModel] Set trust level to ${trustLevel} for ${personId.toString().slice(0, 8)}...`);
        }
    }

    /**
     * Get trust level for a person
     */
    public async getTrustLevel(personId: SHA256IdHash<Person>): Promise<TrustLevel | undefined> {
        const relationship = await this.getTrustRelationshipObject(personId);
        return relationship?.trustLevel;
    }

    /**
     * Get trust chain for a person (for chain of trust visualization)
     * Builds a tree of trust relationships starting from self
     */
    public async getTrustChain(
        personId: SHA256IdHash<Person>,
        maxDepth: number = 3
    ): Promise<TrustChain> {
        try {
            const mainIdentity = await this.leuteModel.myMainIdentity();
            if (!mainIdentity) {
                throw new Error('Cannot get main identity for trust chain');
            }

            // Build the trust chain tree
            const nodes: TrustChainNode[] = [];
            const edges: Array<{
                from: SHA256IdHash<Person>;
                to: SHA256IdHash<Person>;
                trustLevel: TrustLevel;
            }> = [];

            // Start with self
            const root: TrustChainNode = {
                personId: mainIdentity,
                name: 'Self',
                trustLevel: 'me',
                establishedAt: new Date(),
                depth: 0
            };
            nodes.push(root);

            // Build tree recursively
            await this.buildTrustChainRecursive(personId, mainIdentity, nodes, edges, 1, maxDepth);

            return { root, nodes, edges };
        } catch (error) {
            console.error('[TrustModel] Error getting trust chain:', error);
            throw error;
        }
    }

    /**
     * Recursively build trust chain tree
     */
    private async buildTrustChainRecursive(
        targetPersonId: SHA256IdHash<Person>,
        currentPersonId: SHA256IdHash<Person>,
        nodes: TrustChainNode[],
        edges: Array<{ from: SHA256IdHash<Person>; to: SHA256IdHash<Person>; trustLevel: TrustLevel }>,
        depth: number,
        maxDepth: number
    ): Promise<void> {
        if (depth > maxDepth) {
            return;
        }

        // Get trust relationship
        const relationship = await this.getTrustRelationshipObject(targetPersonId);
        if (!relationship) {
            return;
        }

        // Get person name from LeuteModel
        let name = 'Unknown';
        try {
            // TODO: Use proper LeuteModel API to get person name by ID
            // For now, use truncated ID
            name = targetPersonId.toString().slice(0, 8) + '...';
        } catch (err) {
            // Fallback to truncated ID
        }

        // Add node if not already present
        if (!nodes.find(n => n.personId === targetPersonId)) {
            nodes.push({
                personId: targetPersonId,
                name,
                trustLevel: relationship.trustLevel || 'low',
                establishedAt: new Date(relationship.establishedAt),
                establishedBy: currentPersonId,
                depth
            });
        }

        // Add edge
        if (relationship.trustLevel) {
            edges.push({
                from: currentPersonId,
                to: targetPersonId,
                trustLevel: relationship.trustLevel
            });
        }

        // TODO: For transitive trust, query other relationships and recurse
        // This would require iterating over all trusted contacts and building chains
    }

    /**
     * Resolve a public key to personId and trust level.
     * Returns null if the key is unknown.
     * Used by QuicVC handshake to determine connection acceptance and scope.
     */
    public async getTrustForPublicKey(publicKey: string): Promise<{
        personId: SHA256IdHash<Person>;
        trustLevel: TrustLevel;
        publicKey: string;
    } | null> {
        const rel = this.trustByPublicKey.get(publicKey);
        if (!rel || rel.status !== 'trusted') return null;
        return {
            personId: rel.peer,
            trustLevel: rel.trustLevel || 'unknown',
            publicKey
        };
    }

    /**
     * Check if a given public key has trusted status.
     */
    public async isPublicKeyTrusted(publicKey: string): Promise<boolean> {
        const info = await this.getTrustForPublicKey(publicKey);
        return info !== null;
    }

    /**
     * Set trust status for a public key discovered via network.
     * Creates or updates TrustRelationship keyed by public key.
     * @param personId - The peer's personId (SHA256IdHash<Person>) from mDNS discovery
     */
    public async setTrustForPublicKey(
        publicKey: string,
        displayName: string,
        status: TrustStatus,
        trustLevel?: TrustLevel,
        personId?: string
    ): Promise<void> {
        try {
            if (!personId) {
                throw new Error('personId is required for trust establishment');
            }

            // Check if relationship exists for this key
            const existing = await this.findByPublicKey(publicKey);

            if (existing) {
                // Update existing
                existing.status = status;
                if (trustLevel) existing.trustLevel = trustLevel;
                existing.peer = personId as SHA256IdHash<Person>;
                existing.lastVerified = new Date().toISOString();
                const result = await storeVersionedObject(existing);
                this.knownIdHashes.add(result.idHash);
                this.trustByPublicKey.set(publicKey, existing);
                console.log(`[TrustModel] Updated TrustRelationship for key ${publicKey.substring(0, 8)}...: ${result.idHash}`);
            } else {
                // Create new
                const relationship: TrustRelationship = {
                    $type$: 'TrustRelationship',
                    $version$: 'v1',
                    id: `key:${publicKey.substring(0, 16)}`,
                    peer: personId as SHA256IdHash<Person>,
                    peerPublicKey: publicKey,
                    status,
                    trustLevel: trustLevel || 'unknown',
                    establishedAt: new Date().toISOString(),
                    verificationMethod: 'discovery'
                };
                const result = await storeVersionedObject(relationship);
                this.knownIdHashes.add(result.idHash);
                this.trustByPublicKey.set(publicKey, relationship);
                console.log(`[TrustModel] Created TrustRelationship for person ${personId.substring(0, 8)}...: ${result.idHash}`);
            }

            // Emit events
            this.onTrustChanged.emit(personId as SHA256IdHash<Person>, status);
            this.onUpdated.emit();

            console.log(`[TrustModel] Trust status set to '${status}' for person ${personId.substring(0, 8)}...`);
        } catch (error) {
            console.error('[TrustModel] Error setting trust for public key:', error);
            throw error;
        }
    }

    /**
     * Find trust relationship by public key.
     */
    public async findByPublicKey(publicKey: string): Promise<TrustRelationship | undefined> {
        return this.trustByPublicKey.get(publicKey);
    }

    /**
     * Get TrustRelationship object from ONE.core storage by person ID
     */
    private async getTrustRelationshipObject(personId: SHA256IdHash<Person>): Promise<TrustRelationship | undefined> {
        // Check in-memory cache first
        for (const rel of this.trustByPublicKey.values()) {
            if (rel.peer === personId) {
                return rel;
            }
        }

        // Try loading from ONE.core by iterating known idHashes
        for (const idHash of this.knownIdHashes) {
            try {
                const result = await getObjectByIdHash(idHash as SHA256IdHash<any>);
                if (result?.obj && result.obj.$type$ === 'TrustRelationship') {
                    const rel = result.obj as TrustRelationship;
                    if (rel.peer === personId) {
                        // Update cache
                        if (rel.peerPublicKey) {
                            this.trustByPublicKey.set(rel.peerPublicKey, rel);
                        }
                        return rel;
                    }
                }
            } catch {
                // Object may have been removed
                this.knownIdHashes.delete(idHash);
            }
        }

        return undefined;
    }

    /**
     * Get all TrustRelationship objects from in-memory cache
     */
    public async getAllTrustRelationships(): Promise<TrustRelationship[]> {
        return Array.from(this.trustByPublicKey.values());
    }

    /**
     * Get trust attestations about a person (where they are the peer/subject).
     * Returns all trust relationships where this person is trusted BY others.
     *
     * @param personId - The person to query attestations about
     */
    public async getTrustAttestationsAbout(personId: SHA256IdHash<Person>): Promise<TrustRelationship[]> {
        const allRelationships = await this.getAllTrustRelationships();
        return allRelationships.filter(rel => rel.peer === personId);
    }

    /**
     * Get trust attestations by a person (where they are the issuer/establisher).
     * Returns all trust relationships that this person has established about others.
     *
     * Note: Since TrustRelationship doesn't have an explicit "issuer" field,
     * this method returns relationships where the context indicates establishment
     * by the specified person, or where vouchedSource.delegate matches.
     *
     * @param personId - The person who established the trust
     */
    public async getTrustAttestationsBy(personId: SHA256IdHash<Person>): Promise<TrustRelationship[]> {
        const allRelationships = await this.getAllTrustRelationships();
        const personIdStr = personId.toString();

        return allRelationships.filter(rel => {
            // Check if context mentions this person as establisher
            if (rel.context?.includes(personIdStr)) {
                return true;
            }
            // Check if this person is the vouched source delegate
            if (rel.vouchedSource?.delegate?.toString() === personIdStr) {
                return true;
            }
            return false;
        });
    }

    /**
     * Get all trust levels as a map of personId → trustLevel
     */
    public async getAllTrustLevels(): Promise<Record<string, TrustLevel>> {
        const relationships = await this.getAllTrustRelationships();
        const result: Record<string, TrustLevel> = {};

        for (const rel of relationships) {
            if (rel.peer && rel.trustLevel) {
                result[rel.peer.toString()] = rel.trustLevel;
            }
        }

        return result;
    }

    /**
     * Set trust level by person ID (as string)
     * Creates or updates TrustRelationship in ONE.core
     * When StoryFactory is configured, creates Story/Assembly records for audit trail.
     */
    public async setTrustLevelById(
        personId: string,
        trustLevel: TrustLevel,
        publicKey?: string
    ): Promise<void> {
        const peer = personId as SHA256IdHash<Person>;

        // Helper function to perform the actual trust update
        const performUpdate = async (): Promise<SHA256Hash<any>> => {
            const existing = await this.getTrustRelationshipObject(peer);

            if (existing) {
                existing.trustLevel = trustLevel;
                existing.lastVerified = new Date().toISOString();
                const result = await storeVersionedObject(existing);
                this.knownIdHashes.add(result.idHash);
                const cacheKey = existing.peerPublicKey || existing.peer.toString();
                this.trustByPublicKey.set(cacheKey, existing);
                console.log(`[TrustModel] Updated trust level for ${personId.substring(0, 8)}...: ${trustLevel}`);
                return result.idHash as unknown as SHA256Hash<any>;
            } else {
                const key = publicKey || '';
                const relationship: TrustRelationship = {
                    $type$: 'TrustRelationship',
                    $version$: 'v1',
                    id: personId,
                    peer,
                    peerPublicKey: key,
                    status: 'trusted',
                    trustLevel,
                    establishedAt: new Date().toISOString(),
                    verificationMethod: 'manual'
                };

                const result = await storeVersionedObject(relationship);
                this.knownIdHashes.add(result.idHash);
                const cacheKey = key || personId;
                this.trustByPublicKey.set(cacheKey, relationship);
                console.log(`[TrustModel] Created trust level for ${personId.substring(0, 8)}...: ${trustLevel}`);
                return result.idHash as unknown as SHA256Hash<any>;
            }
        };

        // If StoryFactory is configured, wrap the trust change for Assembly tracking
        if (this.storyFactory && this.trustPlanIdHash && this.instanceVersion) {
            const owner = await this.leuteModel.myMainIdentity();
            if (!owner) {
                throw new Error('Cannot get main identity for trust operation');
            }

            await this.storyFactory.wrapExecution(
                {
                    title: `Set trust level to ${trustLevel}`,
                    planId: this.trustPlanIdHash,
                    planTypeName: 'TrustPlan',
                    owner,
                    instanceVersion: this.instanceVersion
                },
                async () => {
                    const productHash = await performUpdate();
                    return {
                        result: { success: true, trustLevel },
                        productHash
                    };
                }
            );

            console.log(`[TrustModel] Trust change tracked via Story for ${personId.substring(0, 8)}...`);
        } else {
            await performUpdate();
        }

        this.onTrustChanged.emit(peer, 'trusted');
        this.onUpdated.emit();
    }

    /**
     * Get trust level by person ID (as string)
     */
    public async getTrustLevelById(personId: string): Promise<TrustLevel | undefined> {
        const peer = personId as SHA256IdHash<Person>;
        const rel = await this.getTrustRelationshipObject(peer);
        return rel?.trustLevel;
    }

    // ========================================
    // Delegate Management Methods
    // ========================================

    /**
     * Designate a person as a trust delegate whose trust decisions propagate.
     */
    public async addTrustDelegate(person: SHA256IdHash<Person>): Promise<void> {
        const id = `delegate-${person}`;
        const delegate: TrustDelegate = {
            $type$: 'TrustDelegate',
            $version$: 'v1',
            id,
            person,
            since: Date.now(),
            active: true
        };

        await storeVersionedObject(delegate);
        this.delegates.set(person, delegate);
        this.onDelegateChanged.emit(person, true);
        console.log(`[TrustModel] Added trust delegate: ${person.toString().slice(0, 8)}...`);
    }

    /**
     * Remove a trust delegate. Vouched contacts become independent.
     */
    public async removeTrustDelegate(person: SHA256IdHash<Person>): Promise<void> {
        const delegate = this.delegates.get(person);
        if (!delegate) return;

        // Mark all vouched contacts from this delegate as independent
        await this.makeAllVouchedIndependent(person);

        // Update delegate to inactive
        const updated: TrustDelegate = { ...delegate, active: false };
        await storeVersionedObject(updated);
        this.delegates.delete(person);
        this.onDelegateChanged.emit(person, false);
        console.log(`[TrustModel] Removed trust delegate: ${person.toString().slice(0, 8)}...`);
    }

    /**
     * Get all active trust delegates.
     */
    public async getTrustDelegates(): Promise<TrustDelegate[]> {
        return Array.from(this.delegates.values()).filter(d => d.active);
    }

    /**
     * Load existing TrustDelegate objects from ONE.core storage into cache.
     * Called during init() to restore persisted delegates.
     *
     * Uses reverse maps on the `person` field to find TrustDelegate objects
     * referencing each known person.
     */
    private async loadDelegatesFromStorage(): Promise<void> {
        try {
            const personIds = await this.collectPersonIds();

            let loaded = 0;
            for (const personId of personIds) {
                try {
                    const entries = await getOnlyLatestReferencingObjsHashAndId(personId, 'TrustDelegate');
                    for (const entry of entries) {
                        const result = await getObjectByIdHash(entry.idHash);
                        if (result?.obj) {
                            const delegate = result.obj as TrustDelegate;
                            if (delegate.active) {
                                this.delegates.set(delegate.person, delegate);
                                loaded++;
                            }
                        }
                    }
                } catch {
                    // No reverse map entries for this person — normal
                }
            }
            console.log(`[TrustModel] Loaded ${loaded} trust delegate(s) from ONE.core`);
        } catch (error) {
            console.error('[TrustModel] Failed to load delegates:', error);
        }
    }

    /**
     * Load existing TrustDowngradeNotification objects from ONE.core storage into cache.
     * Called during init() to restore persisted notifications.
     *
     * Uses reverse maps on the `contact` field to find notifications
     * referencing each known person.
     */
    private async loadNotificationsFromStorage(): Promise<void> {
        try {
            const personIds = await this.collectPersonIds();

            let loaded = 0;
            for (const personId of personIds) {
                try {
                    const entries = await getOnlyLatestReferencingObjsHashAndId(personId, 'TrustDowngradeNotification');
                    for (const entry of entries) {
                        const result = await getObjectByIdHash(entry.idHash);
                        if (result?.obj) {
                            const notification = result.obj as TrustDowngradeNotification;
                            if (!notification.dismissed) {
                                this.notifications.set(notification.contact.toString(), notification);
                                loaded++;
                            }
                        }
                    }
                } catch {
                    // No reverse map entries for this person — normal
                }
            }
            console.log(`[TrustModel] Loaded ${loaded} downgrade notification(s) from ONE.core`);
        } catch (error) {
            console.error('[TrustModel] Failed to load notifications:', error);
        }
    }

    /**
     * Make all contacts vouched by a delegate independent (break sync).
     * Called when a delegate is removed.
     */
    private async makeAllVouchedIndependent(delegate: SHA256IdHash<Person>): Promise<void> {
        const relationships = await this.getAllTrustRelationships();
        const delegateStr = delegate.toString();
        for (const rel of relationships) {
            if (rel.vouchedSource?.delegate?.toString() === delegateStr && !rel.vouchedSource.independent) {
                await this.makeIndependent(rel.peer);
            }
        }
    }

    /**
     * Make a vouched relationship independent (break sync with delegate).
     */
    public async makeIndependent(person: SHA256IdHash<Person>): Promise<void> {
        const relationship = await this.getTrustRelationshipObject(person);
        if (!relationship?.vouchedSource) return;

        const updated: TrustRelationship = {
            ...relationship,
            vouchedSource: {
                ...relationship.vouchedSource,
                independent: true
            }
        };

        await storeVersionedObject(updated);
        // Update cache
        if (relationship.peerPublicKey) {
            this.trustByPublicKey.set(relationship.peerPublicKey, updated);
        }
        this.onUpdated.emit();
        console.log(`[TrustModel] Made relationship independent: ${person.toString().slice(0, 8)}...`);
    }

    // ========================================
    // Vouched Propagation Methods
    // ========================================

    /**
     * Propagate trust from a delegate's contact to local trust store.
     * Called when delegate's trust changes are detected.
     *
     * - Caps trust at 'trusted' (never propagate 'me')
     * - Checks for downgrades and queues notification instead of auto-applying
     * - Skips independent relationships
     */
    public async propagateVouchedTrust(
        delegate: SHA256IdHash<Person>,
        contact: SHA256IdHash<Person>,
        trustLevel: TrustLevel,
        publicKey: string
    ): Promise<void> {
        // Check if we have this delegate
        const delegateEntry = this.delegates.get(delegate);
        if (!delegateEntry?.active) return;

        // Check existing relationship
        const existing = await this.getTrustRelationshipObject(contact);

        // If independent, don't update
        if (existing?.vouchedSource?.independent) return;

        // Cap at 'trusted' (never propagate 'me')
        const cappedLevel = trustLevel === 'me' ? 'trusted' : trustLevel;

        // Check for downgrade
        if (existing && existing.trustLevel) {
            const currentOrder = TRUST_LEVEL_ORDER[existing.trustLevel as TrustLevel];
            const newOrder = TRUST_LEVEL_ORDER[cappedLevel];

            if (newOrder < currentOrder) {
                // Queue notification for downgrade
                await this.queueDowngradeNotification(contact, delegate, existing.trustLevel as TrustLevel, cappedLevel);
                return; // Don't auto-apply downgrade
            }
        }

        // Apply vouched trust
        const status: TrustStatus = cappedLevel === 'ignore' ? 'untrusted' : 'trusted';
        await this.setTrustStatus(contact, publicKey, status, {
            trustLevel: cappedLevel,
            reason: `Vouched by delegate`,
            verificationMethod: 'shared-contacts'
        });

        // Update relationship with vouched source info
        const updated = await this.getTrustRelationshipObject(contact);
        if (updated) {
            const withVouchedSource: TrustRelationship = {
                ...updated,
                vouchedSource: {
                    delegate: delegate.toString(),
                    originalLevel: trustLevel,
                    independent: false
                }
            };
            await storeVersionedObject(withVouchedSource);
            if (updated.peerPublicKey) {
                this.trustByPublicKey.set(updated.peerPublicKey, withVouchedSource);
            }
        }

        console.log(`[TrustModel] Propagated vouched trust for ${contact.toString().slice(0, 8)}... from delegate ${delegate.toString().slice(0, 8)}...`);
    }

    /**
     * Create a downgrade notification for user review.
     * Stores TrustDowngradeNotification versioned object and emits onTrustDowngrade event.
     */
    private async queueDowngradeNotification(
        contact: SHA256IdHash<Person>,
        delegate: SHA256IdHash<Person>,
        previousLevel: TrustLevel,
        newLevel: TrustLevel
    ): Promise<void> {
        const notification: TrustDowngradeNotification = {
            $type$: 'TrustDowngradeNotification',
            $version$: 'v1',
            id: `downgrade-${contact}-${Date.now()}`,
            contact,
            delegate,
            previousLevel,
            newLevel,
            timestamp: Date.now()
        };

        await storeVersionedObject(notification);
        // Add to in-memory cache
        this.notifications.set(contact.toString(), notification);
        this.onTrustDowngrade.emit(notification);
        console.log(`[TrustModel] Queued downgrade notification for ${contact.toString().slice(0, 8)}... (${previousLevel} -> ${newLevel})`);
    }

    /**
     * Get the vouched source for a trust relationship if present.
     * Returns VouchedSource with delegate, originalLevel, and independent flag.
     */
    public async getVouchedSource(person: SHA256IdHash<Person>): Promise<VouchedSource | undefined> {
        const relationship = await this.getTrustRelationshipObject(person);
        if (!relationship?.vouchedSource) return undefined;

        return {
            delegate: relationship.vouchedSource.delegate as SHA256IdHash<Person>,
            originalLevel: relationship.vouchedSource.originalLevel as TrustLevel,
            independent: relationship.vouchedSource.independent
        };
    }

    // ========================================
    // Notification Management Methods
    // ========================================

    /**
     * Get all pending (undismissed) downgrade notifications.
     * Returns notifications from the in-memory cache that haven't been dismissed.
     *
     * NOTE: Like delegates, notifications are currently kept in-memory only.
     * For persistence across restarts, a proper enumeration mechanism needs
     * to be implemented.
     */
    public async getPendingDowngradeNotifications(): Promise<TrustDowngradeNotification[]> {
        const pending = Array.from(this.notifications.values()).filter(n => !n.dismissed);
        console.log(`[TrustModel] Found ${pending.length} pending downgrade notification(s)`);
        return pending;
    }

    /**
     * Dismiss a downgrade notification with user's action.
     *
     * @param contact - The contact whose notification to dismiss
     * @param action - 'mirror' to apply the downgrade, 'keep' to make independent and keep current level
     */
    public async dismissNotification(
        contact: SHA256IdHash<Person>,
        action: 'mirror' | 'keep'
    ): Promise<void> {
        const notifications = await this.getPendingDowngradeNotifications();
        const notification = notifications.find(n => n.contact === contact && !n.dismissed);

        if (!notification) {
            console.warn(`[TrustModel] No pending notification found for contact ${contact.toString().slice(0, 8)}...`);
            return;
        }

        if (action === 'mirror') {
            // Apply the downgrade - set trust level to the new (lower) level
            const relationship = await this.getTrustRelationshipObject(contact);
            if (relationship) {
                await this.setTrustLevel(contact, notification.newLevel as TrustLevel);
                console.log(`[TrustModel] Applied downgrade for ${contact.toString().slice(0, 8)}... to ${notification.newLevel}`);
            }
        } else {
            // Keep current level, make independent (break sync with delegate)
            await this.makeIndependent(contact);
            console.log(`[TrustModel] Made ${contact.toString().slice(0, 8)}... independent, keeping current trust level`);
        }

        // Mark notification as dismissed
        const updated: TrustDowngradeNotification = {
            ...notification,
            dismissed: true,
            dismissedAction: action
        };
        await storeVersionedObject(updated);
        // Update in-memory cache
        this.notifications.set(contact.toString(), updated);
        console.log(`[TrustModel] Dismissed notification for ${contact.toString().slice(0, 8)}... with action '${action}'`);
    }

    // ========================================
    // Notary Verification Methods
    // ========================================

    /**
     * Register a known notary's public key for certificate verification.
     * Notaries (e.g., refinio) issue certificates that verify identity binding.
     */
    public registerNotaryKey(notaryId: SHA256IdHash<Person>, publicKey: Uint8Array): void {
        this.knownNotaryKeys.set(notaryId, publicKey);
        console.log(`[TrustModel] Registered notary key: ${notaryId.toString().slice(0, 8)}...`);
    }

    /**
     * Verify a notary certificate is valid and properly signed.
     *
     * Checks:
     * 1. Notary is known (registered via registerNotaryKey)
     * 2. Certificate is not revoked
     * 3. Current time is within grace period
     * 4. Signature is valid over the binding data
     */
    public async verifyNotaryCertificate(cert: NotaryCertificate): Promise<boolean> {
        // Check notary is known
        const notaryKey = this.knownNotaryKeys.get(cert.notaryId);
        if (!notaryKey) {
            console.warn(`[TrustModel] Unknown notary: ${cert.notaryId.toString().slice(0, 8)}...`);
            return false;
        }

        // Check not revoked
        if (cert.revoked) {
            console.warn(`[TrustModel] Certificate is revoked: ${cert.userId}`);
            return false;
        }

        // Check validity period (within grace period)
        const now = Date.now();
        if (now < cert.issuedAt) {
            console.warn(`[TrustModel] Certificate not yet valid: ${cert.userId}`);
            return false;
        }
        if (now > cert.gracePeriodEnds) {
            console.warn(`[TrustModel] Certificate grace period expired: ${cert.userId}`);
            return false;
        }

        // Verify signature over binding (email + publicKey + userId + issuedAt + expiresAt)
        const publicKeyBase64 = typeof cert.publicKey === 'string'
            ? cert.publicKey
            : this.uint8ArrayToBase64(cert.publicKey);
        const bindingData = new TextEncoder().encode(
            `${cert.email}|${publicKeyBase64}|${cert.userId}|${cert.issuedAt}|${cert.expiresAt}`
        );

        // Convert notarySignature if it's a string
        const signature = typeof cert.notarySignature === 'string'
            ? this.base64ToUint8Array(cert.notarySignature)
            : cert.notarySignature;

        try {
            const isValid = await this.verifySignature(notaryKey, signature, bindingData);
            if (!isValid) {
                console.warn(`[TrustModel] Invalid notary signature for: ${cert.userId}`);
            }
            return isValid;
        } catch (error) {
            console.error(`[TrustModel] Signature verification error:`, error);
            return false;
        }
    }

    /**
     * Verify a GlueProfileCredential (VerifiableCredential with type GlueProfileCredential).
     *
     * Checks:
     * 1. VC has type 'GlueProfileCredential'
     * 2. credentialSubject has publicSignKey and devices[]
     * 3. Person signature matches credentialSubject.publicSignKey
     * 4. Each device signature matches its devices[].publicSignKey
     * 5. Every device has a matching proof, every proof has a matching device
     * 6. issuanceDate is not in the future
     */
    public async verifyGlueProfileCredential(vc: Record<string, any>): Promise<GlueProfileVerification> {
        const fail = (reason: string): GlueProfileVerification => {
            console.warn(`[TrustModel] GlueProfileCredential invalid: ${reason}`);
            return { valid: false, reason };
        };

        // 1. Check type
        const types: string[] = vc.type ?? [];
        if (!types.includes('GlueProfileCredential')) {
            return fail('missing GlueProfileCredential type');
        }

        // 2. Check credentialSubject structure
        const subject = vc.credentialSubject;
        if (!subject?.publicSignKey || !Array.isArray(subject?.devices) || subject.devices.length === 0) {
            return fail('credentialSubject missing publicSignKey or devices[]');
        }

        // 3. Require issuanceDate
        if (!vc.issuanceDate) {
            return fail('missing issuanceDate');
        }
        const issued = new Date(vc.issuanceDate).getTime();
        if (Number.isNaN(issued)) {
            return fail('invalid issuanceDate format');
        }
        if (issued > Date.now() + 60_000) {
            return fail('issuanceDate is in the future');
        }

        // 4. Check proof array exists
        const proofs: any[] = Array.isArray(vc.proof) ? vc.proof : (vc.proof ? [vc.proof] : []);
        if (proofs.length === 0) {
            return fail('no proof entries');
        }

        // 5. Build payload (VC without proof) — deterministic key order
        const { proof: _proof, ...vcWithoutProof } = vc;
        const payloadBytes = new TextEncoder().encode(
            JSON.stringify(vcWithoutProof, (_key, value) => {
                if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
                    const sorted: Record<string, unknown> = {};
                    for (const k of Object.keys(value).sort()) {
                        sorted[k] = (value as Record<string, unknown>)[k];
                    }
                    return sorted;
                }
                return value;
            })
        );

        // 6. Verify person signature
        const personProof = proofs.find((p: any) =>
            p.verificationMethod?.includes('#person-key')
        );
        if (!personProof) {
            return fail('no person-key proof');
        }

        try {
            const personKeyBytes = this.hexToUint8Array(subject.publicSignKey);
            const personSigBytes = this.hexToUint8Array(personProof.proofValue);
            const personValid = await this.verifySignature(personKeyBytes, personSigBytes, payloadBytes);
            if (!personValid) {
                return fail('person signature invalid');
            }
        } catch (error) {
            console.error('[TrustModel] Person signature verification error:', error);
            return fail('person signature verification failed');
        }

        // 7. Verify each device signature
        const devices: GlueDeviceEntry[] = subject.devices;
        for (const device of devices) {
            const deviceProof = proofs.find((p: any) =>
                p.verificationMethod?.includes(device.instanceId)
            );
            if (!deviceProof) {
                return fail(`no proof for device ${device.instanceId}`);
            }
            try {
                const deviceKeyBytes = this.hexToUint8Array(device.publicSignKey);
                const deviceSigBytes = this.hexToUint8Array(deviceProof.proofValue);
                const deviceValid = await this.verifySignature(deviceKeyBytes, deviceSigBytes, payloadBytes);
                if (!deviceValid) {
                    return fail(`device signature invalid for ${device.instanceId}`);
                }
            } catch (error) {
                console.error(`[TrustModel] Device signature verification error for ${device.instanceId}:`, error);
                return fail(`device signature verification failed for ${device.instanceId}`);
            }
        }

        // 8. Check no orphan proofs (proofs without matching device or person)
        const expectedProofCount = 1 + devices.length; // person + each device
        const relevantProofs = proofs.filter((p: any) =>
            p.verificationMethod?.includes('#person-key') ||
            devices.some(d => p.verificationMethod?.includes(d.instanceId))
        );
        if (relevantProofs.length !== expectedProofCount) {
            return fail(`proof count mismatch: ${relevantProofs.length} vs expected ${expectedProofCount}`);
        }

        return {
            valid: true,
            reason: 'verified',
            personId: subject.id,
            displayName: subject.displayName,
            devices,
        };
    }

    /**
     * Helper to convert hex string to Uint8Array.
     */
    private hexToUint8Array(hex: string): Uint8Array {
        const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
        if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
            throw new Error(`Invalid hex string: ${hex.substring(0, 20)}...`);
        }
        const bytes = new Uint8Array(clean.length / 2);
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16);
        }
        return bytes;
    }

    /**
     * Verify an Ed25519 signature using Web Crypto API.
     */
    private async verifySignature(publicKey: Uint8Array, signature: Uint8Array, data: Uint8Array): Promise<boolean> {
        // Use crypto API for Ed25519 verification
        const cryptoKey = await crypto.subtle.importKey(
            'raw',
            publicKey,
            { name: 'Ed25519' },
            false,
            ['verify']
        );
        return crypto.subtle.verify('Ed25519', cryptoKey, signature, data);
    }

    /**
     * Helper to convert Uint8Array to base64 string.
     */
    private uint8ArrayToBase64(arr: Uint8Array): string {
        // Use Buffer in Node.js environment, or btoa in browser
        if (typeof Buffer !== 'undefined') {
            return Buffer.from(arr).toString('base64');
        }
        // Browser fallback
        let binary = '';
        for (let i = 0; i < arr.length; i++) {
            binary += String.fromCharCode(arr[i]);
        }
        return btoa(binary);
    }

    /**
     * Helper to convert base64 string to Uint8Array.
     */
    private base64ToUint8Array(base64: string): Uint8Array {
        // Use Buffer in Node.js environment, or atob in browser
        if (typeof Buffer !== 'undefined') {
            return new Uint8Array(Buffer.from(base64, 'base64'));
        }
        // Browser fallback
        const binary = atob(base64);
        const arr = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            arr[i] = binary.charCodeAt(i);
        }
        return arr;
    }

    /**
     * Get the notary certificate for a person if present.
     * Returns the NotaryCertificate from their TrustRelationship.
     */
    public async getNotaryCertificate(person: SHA256IdHash<Person>): Promise<NotaryCertificate | undefined> {
        const relationship = await this.getTrustRelationshipObject(person);
        if (!relationship?.notaryCertificate) return undefined;

        return {
            email: relationship.notaryCertificate.email,
            publicKey: this.base64ToUint8Array(relationship.notaryCertificate.publicKey),
            userId: relationship.notaryCertificate.userId,
            notaryId: relationship.notaryCertificate.notaryId as SHA256IdHash<Person>,
            notarySignature: this.base64ToUint8Array(relationship.notaryCertificate.notarySignature),
            issuedAt: relationship.notaryCertificate.issuedAt,
            expiresAt: relationship.notaryCertificate.expiresAt,
            gracePeriodEnds: relationship.notaryCertificate.gracePeriodEnds,
            revoked: relationship.notaryCertificate.revoked,
            revokedAt: relationship.notaryCertificate.revokedAt,
            revocationReason: relationship.notaryCertificate.revocationReason
        };
    }

    /**
     * Establish trust from a verified notary certificate.
     * Grants 'low' trust level (identity verified, not personal trust).
     *
     * @param person - The person whose trust is being established
     * @param publicKey - The person's public key
     * @param certificate - The notary certificate to verify and store
     * @throws Error if certificate is invalid
     */
    public async setTrustFromNotary(
        person: SHA256IdHash<Person>,
        publicKey: string,
        certificate: NotaryCertificate
    ): Promise<void> {
        const isValid = await this.verifyNotaryCertificate(certificate);
        if (!isValid) {
            throw new Error('Invalid notary certificate');
        }

        // Convert certificate fields to storage format
        const publicKeyBase64 = typeof certificate.publicKey === 'string'
            ? certificate.publicKey
            : this.uint8ArrayToBase64(certificate.publicKey);
        const signatureBase64 = typeof certificate.notarySignature === 'string'
            ? certificate.notarySignature
            : this.uint8ArrayToBase64(certificate.notarySignature);

        // Create TrustRelationship with notary verification
        const trustRelationship: TrustRelationship = {
            $type$: 'TrustRelationship',
            $version$: 'v1',
            id: person, // Use personId as unique identifier
            peer: person,
            peerPublicKey: publicKey,
            status: 'trusted',
            trustLevel: 'low', // Notary grants 'low' - identity verified, not personal trust
            establishedAt: new Date().toISOString(),
            lastVerified: new Date().toISOString(),
            reason: `Notary verified: ${certificate.userId}`,
            verificationMethod: 'notary',
            notaryCertificate: {
                email: certificate.email,
                publicKey: publicKeyBase64,
                userId: certificate.userId,
                notaryId: certificate.notaryId.toString(),
                notarySignature: signatureBase64,
                issuedAt: certificate.issuedAt,
                expiresAt: certificate.expiresAt,
                gracePeriodEnds: certificate.gracePeriodEnds,
                revoked: certificate.revoked,
                revokedAt: certificate.revokedAt,
                revocationReason: certificate.revocationReason
            }
        };

        // Store as versioned object in ONE.core
        const result = await storeVersionedObject(trustRelationship);
        this.knownIdHashes.add(result.idHash);
        if (publicKey) {
            this.trustByPublicKey.set(publicKey, trustRelationship);
        }

        // Emit events
        this.onTrustChanged.emit(person, 'trusted');
        this.onUpdated.emit();

        console.log(`[TrustModel] Trust established via notary for ${person.toString().slice(0, 8)}... (userId: ${certificate.userId})`);
    }

    // ========================================
    // Role Management Methods
    // ========================================

    /**
     * Check if signerRole is allowed to issue targetRole per the hierarchy config.
     */
    canIssueRole(signerRole: R, targetRole: R): boolean {
        const entry = this.resolvedRoleConfig.hierarchy[signerRole];
        if (!entry) return false;
        return entry.canIssueRole.includes(targetRole);
    }

    /**
     * Check if signerRole is allowed to sign targetRole's identity.
     */
    canSignIdentity(signerRole: R, targetRole: R): boolean {
        const entry = this.resolvedRoleConfig.hierarchy[signerRole];
        if (!entry) return false;
        return entry.canSignIdentity.includes(targetRole);
    }

    /**
     * Assign a role to a person. Validates that the issuer's role has permission.
     * Persists the role on the person's TrustRelationship in ONE.core.
     * Creates a journal entry via Story/Assembly when StoryFactory is configured.
     */
    async setRoleForPerson(
        personId: SHA256IdHash<Person>,
        role: R,
        issuedBy: SHA256IdHash<Person>,
        certificateId?: string
    ): Promise<void> {
        const issuerRole = this.roleCache.get(issuedBy as string)?.role;

        // Root role has no issuer — it's verified by public key
        if (role !== this.resolvedRoleConfig.rootRole) {
            if (!issuerRole) {
                throw new Error(`Issuer ${issuedBy} has no role assigned`);
            }
            if (!this.canIssueRole(issuerRole, role)) {
                throw new Error(
                    `Role '${issuerRole}' cannot issue role '${role}'`
                );
            }
        }

        const doAssignment = async () => {
            const assignment: RoleAssignment<R> = {
                personId,
                role,
                issuedBy,
                certificateId,
            };
            this.roleCache.set(personId as string, assignment);
            await this.persistRoleToTrustRelationship(personId, role, issuedBy);
        };

        if (this.storyFactory && this.trustPlanIdHash && this.instanceVersion) {
            const personName = await this.resolvePersonName(personId);
            await this.storyFactory.wrapExecution(
                {
                    title: `Assign role '${role}' to ${personName}`,
                    planId: this.trustPlanIdHash,
                    planTypeName: 'TrustPlan',
                    owner: issuedBy,
                    instanceVersion: this.instanceVersion
                },
                async () => {
                    await doAssignment();
                    return {
                        result: { success: true, role },
                        productHash: personId as unknown as SHA256Hash<any>
                    };
                }
            );
        } else {
            await doAssignment();
        }

        this.onUpdated.emit();
    }

    /**
     * Store the role on the person's TrustRelationship in ONE.core.
     * Updates existing relationship or creates a new one.
     */
    private async persistRoleToTrustRelationship(
        personId: SHA256IdHash<Person>,
        role: R,
        issuedBy: SHA256IdHash<Person>
    ): Promise<void> {
        try {
            const existing = await this.getTrustRelationshipObject(personId);

            if (existing) {
                // Update existing relationship with role data
                const updated: TrustRelationship = {
                    ...existing,
                    role: role as string,
                    roleIssuedBy: issuedBy as string,
                };
                const result = await storeVersionedObject(updated);
                this.knownIdHashes.add(result.idHash);
                if (updated.peerPublicKey) {
                    this.trustByPublicKey.set(updated.peerPublicKey, updated);
                }
            } else {
                // No existing relationship — create a minimal one for role storage.
                // The public key and full trust data get filled in during trust establishment.
                const peerPublicKey = this.deviceCredentials?.deviceId === personId
                    ? (this.deviceCredentials as any)?.publicSignKey || ''
                    : '';

                const trustRelationship: TrustRelationship = {
                    $type$: 'TrustRelationship',
                    $version$: 'v1',
                    id: personId as string,
                    peer: personId,
                    peerPublicKey,
                    status: 'trusted',
                    establishedAt: new Date().toISOString(),
                    role: role as string,
                    roleIssuedBy: issuedBy as string,
                };
                const result = await storeVersionedObject(trustRelationship);
                this.knownIdHashes.add(result.idHash);
                if (peerPublicKey) {
                    this.trustByPublicKey.set(peerPublicKey, trustRelationship);
                }
            }
        } catch (error) {
            console.error(`[TrustModel] Failed to persist role for ${(personId as string).slice(0, 8)}:`, error);
        }
    }

    // ── Sync cache API (for sync callers only: CHUM sync rules, access grants) ──

    /**
     * Get the role assigned to a person from the in-memory cache.
     * For sync callers only (CHUM sync rules, access grants).
     * Async callers should use getRoleForPersonAsync().
     */
    getRoleForPersonCached(personId: SHA256IdHash<Person>): R | undefined {
        return this.roleCache.get(personId as string)?.role;
    }

    /**
     * Get all persons with a specific role from the in-memory cache.
     * For sync callers only (CHUM sync rules, access grants).
     * Async callers should use getPersonsWithRoleAsync().
     */
    getPersonsWithRoleCached(role: R): SHA256IdHash<Person>[] {
        const result: SHA256IdHash<Person>[] = [];
        for (const assignment of this.roleCache.values()) {
            if (assignment.role === role) {
                result.push(assignment.personId);
            }
        }
        return result;
    }

    // ── Async public API (queries ONE.core storage) ──

    /**
     * Get the role assigned to a person, falling back to ONE.core storage
     * if the in-memory cache misses. Updates the cache on hit.
     */
    async getRoleForPersonAsync(personId: SHA256IdHash<Person>): Promise<R | undefined> {
        const cached = this.roleCache.get(personId as string)?.role;
        if (cached) return cached;

        // Fall back to ONE.core storage
        const loaded = await this.loadRoleFromStorage(personId);
        return loaded;
    }

    /**
     * Get all persons with a specific role. Reloads from ONE.core storage
     * to ensure fresh data, then filters by role.
     */
    async getPersonsWithRoleAsync(role: R): Promise<SHA256IdHash<Person>[]> {
        await this.loadTrustRelationships();
        return this.getPersonsWithRoleCached(role);
    }

    /**
     * Get the role configuration.
     */
    getRoleConfig(): RoleConfig<R> {
        return this.resolvedRoleConfig;
    }

    /**
     * Collect all known person IDs from LeuteModel (self + contacts).
     * Used by loadDelegatesFromStorage and loadNotificationsFromStorage
     * as reverse map query anchors.
     */
    private async collectPersonIds(): Promise<SHA256IdHash<Person>[]> {
        const personIds: SHA256IdHash<Person>[] = [];
        try {
            personIds.push(await this.leuteModel.myMainIdentity());
        } catch {
            // May not be available yet
        }
        try {
            const others = await this.leuteModel.others();
            for (const someone of others) {
                try {
                    personIds.push(await someone.mainIdentity());
                } catch {
                    // Skip persons whose identity can't be resolved
                }
            }
        } catch {
            // others() may fail if leute not initialized
        }
        return personIds;
    }

    /**
     * Rebuild all in-memory caches from ONE.core storage.
     *
     * Enumerates known persons from LeuteModel, computes each person's
     * TrustRelationship idHash, loads the latest version from ONE.core,
     * and populates knownIdHashes, trustByPublicKey, and roleCache.
     */
    private async loadTrustRelationships(): Promise<void> {
        try {
            // Collect all person IDs: self + contacts
            const personIds: SHA256IdHash<Person>[] = [];
            try {
                personIds.push(await this.leuteModel.myMainIdentity());
            } catch {
                // May not be available yet
            }
            try {
                const others = await this.leuteModel.others();
                for (const someone of others) {
                    try {
                        personIds.push(await someone.mainIdentity());
                    } catch {
                        // Skip persons whose identity can't be resolved
                    }
                }
            } catch {
                // others() may fail if leute not initialized
            }

            let loaded = 0;
            let rolesLoaded = 0;
            for (const personId of personIds) {
                try {
                    // Only `id` is isId:true — the rest is ignored by calculateIdHashOfObj,
                    // but TypeScript demands the full shape, so we cast.
                    const idHash = await calculateIdHashOfObj({
                        $type$: 'TrustRelationship',
                        id: personId as string,
                    } as TrustRelationship);
                    const result = await getObjectByIdHash(idHash);
                    if (result?.obj && result.obj.$type$ === 'TrustRelationship') {
                        const rel = result.obj as TrustRelationship;
                        this.knownIdHashes.add(idHash as string);
                        if (rel.peerPublicKey) {
                            this.trustByPublicKey.set(rel.peerPublicKey, rel);
                        }
                        if (rel.role) {
                            this.roleCache.set(personId as string, {
                                personId,
                                role: rel.role as R,
                                issuedBy: (rel.roleIssuedBy || personId) as SHA256IdHash<Person>,
                                certificateId: undefined,
                            });
                            rolesLoaded++;
                        }
                        loaded++;
                    }
                } catch {
                    // No TrustRelationship stored for this person — normal
                }
            }
            console.log(`[TrustModel] Loaded ${loaded} trust relationships (${rolesLoaded} with roles) from ONE.core`);
        } catch (error) {
            console.error('[TrustModel] Failed to load trust relationships:', error);
        }
    }

    /**
     * Load a single person's role from ONE.core storage and update the in-memory cache.
     * Returns the role if found, undefined otherwise.
     */
    private async loadRoleFromStorage(personId: SHA256IdHash<Person>): Promise<R | undefined> {
        try {
            const idHash = await calculateIdHashOfObj({
                $type$: 'TrustRelationship',
                id: personId as string,
            } as TrustRelationship);
            const result = await getObjectByIdHash(idHash);
            if (result?.obj && result.obj.$type$ === 'TrustRelationship') {
                const rel = result.obj as TrustRelationship;
                this.knownIdHashes.add(idHash as string);
                if (rel.peerPublicKey) {
                    this.trustByPublicKey.set(rel.peerPublicKey, rel);
                }
                if (rel.role) {
                    const assignment: RoleAssignment<R> = {
                        personId,
                        role: rel.role as R,
                        issuedBy: (rel.roleIssuedBy || personId) as SHA256IdHash<Person>,
                    };
                    this.roleCache.set(personId as string, assignment);
                    console.log(`[TrustModel] Loaded role '${rel.role}' from storage for ${(personId as string).substring(0, 8)}`);
                    return rel.role as R;
                }
            }
        } catch {
            // No TrustRelationship stored for this person
        }
        return undefined;
    }

    /**
     * Initialize device credentials from one.core's secure keychain
     */
    private async initializeDeviceCredentials(): Promise<void> {
        try {
            console.log('[TrustModel] Initializing device credentials from secure keychain...');

            // Get the current user's identity
            const mainIdentity = await this.leuteModel.myMainIdentity();
            if (!mainIdentity) {
                throw new Error('Cannot get main identity for device credentials');
            }

            // Get device credentials from keychain
            const credentials = await this.getDeviceCredentialsFromKeychain(mainIdentity);

            this.deviceCredentials = {
                deviceId: mainIdentity,
                ...credentials
            };

            console.log('[TrustModel] Device credentials initialized successfully');
            this.onCredentialsUpdated.emit(mainIdentity);

        } catch (error) {
            console.error('[TrustModel] Error initializing device credentials:', error);
            throw error;
        }
    }

    /**
     * Get device credentials from one.core's secure keychain
     */
    private async getDeviceCredentialsFromKeychain(
        personId: SHA256IdHash<Person>
    ): Promise<{ secretKey: string, publicKey: string }> {
        console.log('[TrustModel] Getting device credentials from secure keychain');

        const { getLocalInstanceOfPerson } = await import('@refinio/one.models/lib/misc/instance.js');
        const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
        const { getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');

        const defaultInstance = await getLocalInstanceOfPerson(personId);
        const keysHash = await getDefaultKeys(defaultInstance);

        if (!keysHash) {
            throw new Error('No default keys found in keychain for person');
        }

        const keyObject = await getObject(keysHash);
        if (!keyObject || !keyObject.publicSignKey) {
            throw new Error('Could not retrieve public keys from keychain');
        }

        return {
            secretKey: '', // Not exposed - use crypto API for signing
            publicKey: keyObject.publicSignKey
        };
    }

    /**
     * Get crypto API for signing operations
     */
    public async getCryptoApi(personId: SHA256IdHash<Person>): Promise<any> {
        const { createCryptoApiFromDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');

        console.log('🔑 [KEY_DEBUG] TrustModel.getCryptoApi() - PersonId:', personId);

        return await createCryptoApiFromDefaultKeys(personId);
    }

    /**
     * Share topic access with participants
     *
     * After creating a group topic, this method ensures all participants can access it via CHUM by:
     * 1. Getting the access Group that controls topic visibility
     * 2. Granting each participant access to that Group via Certificates
     * 3. Sharing the Group and Certificates via CHUM
     *
     * @param topicId - The topic ID (also used as channelId)
     * @param participants - Array of participant personIds
     */
    public async shareTopicAccessWithParticipants(
        topicId: string,
        participants: SHA256IdHash<Person>[]
    ): Promise<void> {
        try {
            console.log(`[TrustModel] Sharing topic access with ${participants.length} participant(s)`);

            // Get the access Group for this topic from TopicModel
            const accessGroup = await this.getTopicAccessGroup(topicId);

            if (!accessGroup) {
                console.warn('[TrustModel] No access group found for topic - may not use Group-based access control');
                return;
            }

            console.log(`[TrustModel] Found access group for topic: ${accessGroup}`);

            // Grant each participant access to the Group via Certificates
            for (const participantId of participants) {
                await this.grantGroupAccess(accessGroup, participantId);
            }

            console.log('[TrustModel] ✅ Topic access granted to all participants');

        } catch (error) {
            console.error('[TrustModel] Error sharing topic access:', error);
            throw error;
        }
    }

    /**
     * Get the access Group for a topic
     *
     * Topics use Groups to control who can see them. This method retrieves
     * the Group ID that was created when addPersonsToTopic was called.
     */
    private async getTopicAccessGroup(topicId: string): Promise<string | undefined> {
        try {
            // Import ONE.models APIs
            const { getIdObject } = await import('@refinio/one.core/lib/storage-versioned-objects.js');

            // Try to get the Topic object to find its access control Group
            // Topics are versioned objects identified by their ID
            const topicObj = await getIdObject(topicId as SHA256IdHash<any>);

            if (!topicObj) {
                console.warn(`[TrustModel] Topic object not found: ${topicId}`);
                return undefined;
            }

            console.log('[TrustModel] Topic object keys:', Object.keys(topicObj));

            // Check for access control Group in various possible locations
            // The Group might be in: group, accessGroup, readers, or another field
            const groupId = (topicObj as any).group ||
                          (topicObj as any).accessGroup ||
                          (topicObj as any).readers;

            if (groupId) {
                console.log(`[TrustModel] Found access group in topic: ${groupId}`);
                return groupId;
            }

            // If not in the Topic object itself, it might be in the channel
            const channelId = (topicObj as any).channel;
            if (channelId) {
                const channelObj = await getIdObject(channelId);
                const channelGroupId = (channelObj as any)?.group || (channelObj as any)?.accessGroup;
                if (channelGroupId) {
                    console.log(`[TrustModel] Found access group in channel: ${channelGroupId}`);
                    return channelGroupId;
                }
            }

            console.warn('[TrustModel] No access group found in topic or channel');
            return undefined;

        } catch (error) {
            console.error('[TrustModel] Error getting topic access group:', error);
            return undefined;
        }
    }

    /**
     * Grant a person access to a Group via Certificate
     *
     * Creates a Certificate that proves the person is a member of the Group.
     * The Certificate is automatically shared via CHUM.
     *
     * TODO: Re-implement using CAModel certificate issuance
     */
    private async grantGroupAccess(
        _groupId: string,
        personId: SHA256IdHash<Person>
    ): Promise<void> {
        try {
            console.log(`[TrustModel] Granting group access to ${personId.toString().slice(0, 8)}...`);

            if (!this.trustedKeysManager) {
                console.warn('[TrustModel] TrustedKeysManager not available - cannot create certificates');
                return;
            }

            // Get the person's public key for the certificate
            const relationship = await this.getTrustRelationshipObject(personId);
            const publicKey = relationship?.peerPublicKey;

            if (!publicKey) {
                console.warn(`[TrustModel] No public key found for ${personId.toString().slice(0, 8)} - cannot create certificate`);
                return;
            }

            // TODO: Implement certificate issuance via CAModel
            // const caModel = new CAModel(oneCore);
            // await caModel.issueDeviceCertificate(personId, publicKey, { ... });

            console.log(`[TrustModel] ⚠️ Certificate issuance not yet implemented - use CAModel`);

        } catch (error) {
            console.error('[TrustModel] Error granting group access:', error);
            // Don't throw - allow other participants to still get access
        }
    }
}
