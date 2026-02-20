/**
 * Trust Core Type Definitions
 *
 * Platform-agnostic types for trust relationships, device identity,
 * and credential management across LAMA applications.
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * Device credentials for secure communication
 */
export interface DeviceCredentials {
    deviceId: SHA256IdHash<Person>;
    secretKey: string;  // Empty string when using crypto API
    publicKey: string;
}

/**
 * Trust relationship status
 */
export type TrustStatus = 'trusted' | 'untrusted' | 'pending' | 'revoked';

/**
 * Trust relationship entry
 */
export interface TrustEntry {
    deviceId: SHA256IdHash<Person>;
    publicKey: string;
    status: TrustStatus;
    establishedAt: Date;
    lastVerified?: Date;
}

/**
 * Trust level for person-to-person trust relationships.
 *
 * Levels (ordered highest to lowest):
 * - me: Own identity / own devices (highest trust, settings sync)
 * - trusted: Verified person with established trust
 * - low: Limited trust, restricted permissions
 * - unknown: No trust established (default for newly discovered peers)
 * - ignore: Explicitly ignored, no interaction desired
 */
export type TrustLevel = 'me' | 'trusted' | 'low' | 'unknown' | 'ignore';

/**
 * Trust level ordering for ABAC comparisons.
 * Higher number = higher trust. Used for demand/supply matching.
 */
export const TRUST_LEVEL_ORDER: Record<TrustLevel, number> = {
    ignore: -1,
    unknown: 0,
    low: 1,
    trusted: 2,
    me: 3
};

/**
 * Trust evaluation result with confidence score
 */
export interface TrustEvaluation {
    level: number;          // 0.0 to 1.0
    confidence: number;     // 0.0 to 1.0
    trustLevel?: TrustLevel;
    reason?: string;
}

/**
 * Trust permissions for peer-to-peer operations
 */
export interface TrustPermissions {
    // Communication
    chat: boolean;
    voiceCall: boolean;
    videoCall: boolean;

    // Data access
    fileRead: boolean;
    fileWrite: boolean;
    syncData: boolean;

    // Presence
    seeOnlineStatus: boolean;
    seeLocation: boolean;
    seeActivity: boolean;

    // Administrative
    addToGroups: boolean;
    shareContacts: boolean;
}

/**
 * Persisted trust relationship with cryptographic proof
 */
export interface PersistedTrust {
    personId: SHA256IdHash<Person>;
    trustLevel: TrustLevel;
    permissions: TrustPermissions;
    establishedAt: Date;
    validUntil?: Date;
    reason: string;
    trustProof?: {
        ourSignature: string;
        theirSignature: string;
        agreedPermissions: string;
    };
}

/**
 * Peer identity information for trust establishment
 */
export interface PeerIdentity {
    personId: SHA256IdHash<Person>;
    publicKey: string;
    name?: string;
    metadata?: Record<string, any>;
}

/**
 * Trust establishment result
 */
export interface TrustResult {
    trusted: boolean;
    reason: string;
    trustLevel?: TrustLevel;
    permissions?: TrustPermissions;
}

/**
 * Storage adapter interface for platform-specific persistence
 */
export interface TrustStorageAdapter {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
}

/**
 * Trust chain node for visualizing trust relationships
 */
export interface TrustChainNode {
    personId: SHA256IdHash<Person>;
    name: string;
    trustLevel: TrustLevel;
    establishedAt: Date;
    establishedBy?: SHA256IdHash<Person>; // Who established this trust
    transitiveFrom?: SHA256IdHash<Person>[]; // Transitive trust path
    depth: number; // How many hops from root (self = 0)
}

/**
 * Trust chain tree for hierarchical visualization
 */
export interface TrustChain {
    root: TrustChainNode; // Starting point (usually self)
    nodes: TrustChainNode[]; // All nodes in the trust chain
    edges: Array<{
        from: SHA256IdHash<Person>;
        to: SHA256IdHash<Person>;
        trustLevel: TrustLevel;
    }>;
}

/**
 * Paranoia level controls automatic trust behavior
 *
 * Higher levels require more explicit user confirmation:
 * - 0: Trust implied on invite/group join (current default)
 * - 1: Manual confirmation for each trust relationship
 *
 * Future stages (to be defined):
 * - 2: Require re-verification of plan hashes before execution
 * - 3: Require cryptographic attestation for all operations
 */
export type ParanoiaLevel = 0 | 1;  // Start simple, extend later

/**
 * Paranoia configuration for trust operations
 */
export interface ParanoiaConfig {
    level: ParanoiaLevel;

    // Per-operation overrides (future)
    // groupJoin?: ParanoiaLevel;
    // planExecution?: ParanoiaLevel;
}

/**
 * Methods by which trust can be verified
 */
export type VerificationMethod =
    | 'qr-code'
    | 'video-call'
    | 'shared-contacts'
    | 'certificate'
    | 'notary';

/**
 * Certificate issued by external notary (e.g., refinio) verifying identity binding
 */
export interface NotaryCertificate {
    // Identity binding
    email: string;
    publicKey: Uint8Array;
    userId: string;                       // Reserved unique ID

    // Issuer
    notaryId: SHA256IdHash<Person>;       // Notary's identity
    notarySignature: Uint8Array;          // Signature over binding

    // Validity
    issuedAt: number;                     // Unix timestamp ms
    expiresAt: number;                    // End of paid period
    gracePeriodEnds: number;              // After this, ID released

    // Revocation
    revoked?: boolean;
    revokedAt?: number;
    revocationReason?: string;
}

/**
 * Tracks origin of vouched trust relationship
 */
export interface VouchedSource {
    delegate: SHA256IdHash<Person>;       // Who vouched
    originalLevel: TrustLevel;            // Their assignment
    independent: boolean;                 // User overrode, no longer synced
}

/**
 * A person designated as a trust delegate whose trust decisions propagate
 */
export interface TrustDelegate {
    person: SHA256IdHash<Person>;
    since: number;                        // Unix timestamp ms
    active: boolean;                      // Can be disabled without removing
}

/**
 * Notification when a delegate downgrades trust for a vouched contact
 */
export interface TrustDowngradeNotification {
    id: string;                           // Unique notification ID
    contact: SHA256IdHash<Person>;
    delegate: SHA256IdHash<Person>;
    previousLevel: TrustLevel;
    newLevel: TrustLevel;
    timestamp: number;
}

/**
 * Application-defined role configuration.
 * Apps provide their own role types and hierarchy rules.
 * Trust levels (me/trusted/low/unknown/ignore) remain the base layer.
 * Roles are orthogonal — they define capabilities and signing rules.
 */
export interface RoleHierarchyEntry<R extends string> {
    /** Which roles this role can create/issue */
    canIssueRole: R[];
    /** Which roles can create/issue this role */
    issuedBy: R[];
    /** Which roles this role can sign for documentation/trust */
    canSignIdentity: R[];
}

export interface RoleConfig<R extends string> {
    /** All role names in the system */
    roles: R[];
    /** The root role (verified by public key, not issued by another role) */
    rootRole: R;
    /** Hierarchy rules per role */
    hierarchy: Record<R, RoleHierarchyEntry<R>>;
}

/** Default role type when no app-specific roles are configured */
export type DefaultRole = 'default';

export const DEFAULT_ROLE_CONFIG: RoleConfig<DefaultRole> = {
    roles: ['default'],
    rootRole: 'default',
    hierarchy: {
        default: {
            canIssueRole: [],
            issuedBy: [],
            canSignIdentity: [],
        },
    },
};

/** Role assignment — in-memory cache derived from TrustRelationship objects */
export interface RoleAssignment<R extends string = string> {
    personId: SHA256IdHash<Person>;
    role: R;
    issuedBy: SHA256IdHash<Person>;
    certificateId?: string;
}

/** Device entry in a GlueProfileCredential */
export interface GlueDeviceEntry {
    instanceId: string;
    publicEncryptionKey: string;
    publicSignKey: string;
}

/** Result of GlueProfileCredential verification */
export interface GlueProfileVerification {
    valid: boolean;
    reason: string;
    personId?: string;
    displayName?: string;
    devices?: GlueDeviceEntry[];
}
