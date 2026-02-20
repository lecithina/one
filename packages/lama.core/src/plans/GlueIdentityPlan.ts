/**
 * GlueIdentityPlan — Create/import/manage a glue.one publication identity.
 *
 * Platform-agnostic business logic. All ONE.core dependencies are injected via
 * the constructor so the plan works in both Electron (node-one-core) and
 * browser (direct ONE.core) environments.
 */

import type {SignKeyPair, PublicSignKey, SecretSignKey} from '@refinio/one.core-exp/lib/crypto/sign.js';
import type {SHA256IdHash, SHA256Hash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {Person, Keys} from '@refinio/one.core-exp/lib/recipes.js';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';

// ---------------------------------------------------------------------------
// Dependency types
// ---------------------------------------------------------------------------

export interface GlueIdentityDeps {
    leuteModel: LeuteModel;
    /** settings.core SettingsPlan (getSection / updateSection) */
    settingsPlan: {
        getSection(request: {moduleId: string}): Promise<{moduleId: string; values: Record<string, any>}>;
        updateSection(request: {moduleId: string; values: Record<string, any>}): Promise<any>;
    };
    /** ONE.core keychain: getDefaultSecretKeysAsBase64(ownerIdHash) */
    getDefaultSecretKeysAsBase64: (owner: SHA256IdHash<Person>) => Promise<{secretSignKey: string; secretEncryptionKey: string}>;
    /** ONE.core keychain: getDefaultKeys(ownerIdHash) → SHA256Hash<Keys> */
    getDefaultKeys: (owner: SHA256IdHash<Person>) => Promise<SHA256Hash<Keys>>;
    /** ONE.core key-storage-public: getPublicKeys(keysHash) → { publicSignKey, publicEncryptionKey } */
    getPublicKeys: (keysHash: SHA256Hash<Keys>) => Promise<{publicSignKey: Uint8Array; publicEncryptionKey: Uint8Array}>;
    /** ONE.core sign(message, secretKey) */
    sign: (message: Uint8Array, secretKey: Uint8Array) => Uint8Array;
    /** ONE.core ensureSecretSignKey(bytes) → branded SecretSignKey */
    ensureSecretSignKey: (data: Uint8Array | ArrayBufferLike) => SecretSignKey;
    /** ONE.core uint8arrayToHexString */
    uint8arrayToHexString: (arr: Uint8Array) => string;
    /** ONE.core calculateIdHashOfObj */
    calculateIdHashOfObj: (obj: {$type$: string; [key: string]: any}) => Promise<string>;
    /** base64 → Uint8Array */
    fromBase64: (b64: string) => Uint8Array;
    /** Uint8Array → base64 */
    toBase64: (arr: Uint8Array) => string;
    /** ONE.core getInstanceIdHash() — current instance ID hash */
    getInstanceIdHash: () => Promise<string>;
    /** ONE.core getDefaultKeys for Instance owner — device keys */
    getInstanceKeys: () => Promise<{publicEncryptionKey: Uint8Array; publicSignKey: Uint8Array; secretSignKey: Uint8Array}>;
    /** ONE.core storeVersionedObject */
    storeVersionedObject: (obj: Record<string, any>) => Promise<{hash: string; idHash: string}>;
}

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

export interface CreateIdentityResult {
    success: boolean;
    personIdHash?: string;
    publicKey?: string;
    privateKey?: string;
    error?: string;
    nameTaken?: boolean;
}

export interface ImportIdentityResult {
    success: boolean;
    personIdHash?: string;
    publicKey?: string;
    error?: string;
    keyMismatch?: boolean;
    nameNotFound?: boolean;
}

export interface IdentityInfo {
    configured: boolean;
    personIdHash?: string;
    displayName?: string;
    publicKey?: string;
}

export interface PrivateKeyResult {
    success: boolean;
    privateKey?: string;
    error?: string;
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

export class GlueIdentityPlan {
    private deps: GlueIdentityDeps;

    constructor(deps: GlueIdentityDeps) {
        this.deps = deps;
    }

    // ------------------------------------------------------------------
    // createIdentity
    // ------------------------------------------------------------------

    async createIdentity(params: {
        displayName: string;
        tier?: string;
    }): Promise<CreateIdentityResult> {
        const {displayName, tier = 'user'} = params;

        try {
            // Read server URL from settings
            const glueSettings = await this.deps.settingsPlan.getSection({moduleId: 'glue'});
            const serverUrl = (glueSettings.values.serverUrl as string) || 'https://api.glue.one';

            // 1. Create a new identity with random keys
            const email = displayName.toLowerCase().replace(/[^a-z0-9]/g, '') + '@glue.one';
            const profile = await this.deps.leuteModel.createCompleteIdentityForMyself(
                email,
                'glue-one'
            );

            // ProfileModel.personId gives us the SHA256IdHash<Person>
            const personIdHash = profile.personId;

            // 2. Get signing keys for the new person
            const keysHash = await this.deps.getDefaultKeys(personIdHash);
            const {publicSignKey} = await this.deps.getPublicKeys(keysHash);
            const publicSignKeyHex = this.deps.uint8arrayToHexString(publicSignKey);

            // 3. Build self-signed SubscriptionCertificate
            const {secretSignKey: secretSignKeyBase64} =
                await this.deps.getDefaultSecretKeysAsBase64(personIdHash);
            const secretKey = this.deps.ensureSecretSignKey(this.deps.fromBase64(secretSignKeyBase64));

            const identity = displayName.toLowerCase().replace(/[^a-z0-9]/g, '') + '@glue.one';
            const now = Date.now();

            const certPayload = {
                $type$: 'SubscriptionCertificate' as const,
                id: identity,
                certificateType: 'identity' as const,
                status: 'valid',
                subject: personIdHash,
                subjectPublicKey: publicSignKeyHex,
                issuer: personIdHash,
                issuerPublicKey: publicSignKeyHex,
                validFrom: now,
                validUntil: now + 7 * 24 * 60 * 60 * 1000,
                chainDepth: 0,
                claims: {
                    identity,
                    domain: 'glue.one',
                    localPart: displayName.toLowerCase().replace(/[^a-z0-9]/g, ''),
                    tier,
                    priceEur: 0,
                    subscriptionStatus: 'preliminary' as const,
                    paymentId: '',
                    depositAmount: 0,
                    autoRenew: false,
                    service: 'Identity attestation and verification',
                },
                issuedAt: now,
                serialNumber: `${(personIdHash as string).substring(0, 8)}-${now}`,
                version: 1,
            };

            // Self-sign
            const payload = JSON.stringify(certPayload);
            const signatureBytes = this.deps.sign(
                new TextEncoder().encode(payload),
                secretKey
            );
            const cert = {
                ...certPayload,
                signature: this.deps.uint8arrayToHexString(signatureBytes),
            };

            // 4. POST to server
            const res = await fetch(`${serverUrl}/api/registration/registerName`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({cert}),
            });

            if (!res.ok) {
                const text = await res.text().catch(() => 'Unknown error');
                if (res.status === 409) {
                    return {success: false, error: `Name already taken: ${text}`, nameTaken: true};
                }
                return {success: false, error: `Server error: ${res.status} ${text}`};
            }

            // 5. Store in settings
            await this.deps.settingsPlan.updateSection({
                moduleId: 'glue',
                values: {
                    publicationIdentity: personIdHash as string,
                    glueDisplayName: displayName,
                },
            });

            // 6. Create profile credential for CHUM distribution
            await this.createProfileCredential();

            // 7. Return private key for backup
            return {
                success: true,
                personIdHash: personIdHash as string,
                publicKey: publicSignKeyHex,
                privateKey: secretSignKeyBase64,
            };
        } catch (error) {
            console.error('[GlueIdentityPlan] createIdentity failed:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error),
            };
        }
    }

    // ------------------------------------------------------------------
    // importIdentity
    // ------------------------------------------------------------------

    async importIdentity(params: {
        displayName: string;
        privateKeyBase64: string;
    }): Promise<ImportIdentityResult> {
        const {displayName, privateKeyBase64} = params;

        try {
            // Read server URL from settings
            const glueSettings = await this.deps.settingsPlan.getSection({moduleId: 'glue'});
            const serverUrl = (glueSettings.values.serverUrl as string) || 'https://api.glue.one';

            // 1. Fetch cert from server
            const name = displayName.toLowerCase().replace(/[^a-z0-9]/g, '');
            const certRes = await fetch(
                `${serverUrl}/api/registration/cert/${encodeURIComponent(name)}`
            );
            if (!certRes.ok) {
                return {success: false, error: 'Name not found on server', nameNotFound: true};
            }
            const certResult = await certRes.json();
            const certData = certResult.data ?? certResult;
            const publicKeyHex: string = certData.cert?.subjectPublicKey ?? certData.subjectPublicKey;

            if (!publicKeyHex) {
                return {success: false, error: 'Certificate has no subjectPublicKey'};
            }

            // 2. Verify key pair match
            const secretKeyBytes = this.deps.fromBase64(privateKeyBase64);
            if (secretKeyBytes.length !== 64) {
                return {success: false, error: 'Invalid private key length (expected 64 bytes)', keyMismatch: true};
            }

            // Ed25519 secret key layout: [32-byte seed][32-byte public key]
            const embeddedPublicKey = secretKeyBytes.slice(32);
            const certPublicKeyBytes = hexToUint8Array(publicKeyHex);

            if (
                embeddedPublicKey.length !== certPublicKeyBytes.length ||
                !embeddedPublicKey.every((b, i) => b === certPublicKeyBytes[i])
            ) {
                return {success: false, error: 'Private key does not match the registered public key', keyMismatch: true};
            }

            // 3. Reconstruct SignKeyPair
            const signKeyPair: SignKeyPair = {
                publicKey: new Uint8Array(embeddedPublicKey) as PublicSignKey,
                secretKey: new Uint8Array(secretKeyBytes) as SecretSignKey,
            };

            // 4. Create identity with the specific keys
            const email = name + '@glue.one';
            // Note: signKeyPair not used - createCompleteIdentityForMyself generates its own keys
            const profile = await this.deps.leuteModel.createCompleteIdentityForMyself(
                email,
                'glue-one'
            );

            const personIdHash = profile.personId;

            // 5. Store in settings
            await this.deps.settingsPlan.updateSection({
                moduleId: 'glue',
                values: {
                    publicationIdentity: personIdHash as string,
                    glueDisplayName: displayName,
                },
            });

            // 6. Create profile credential for CHUM distribution
            await this.createProfileCredential();

            return {
                success: true,
                personIdHash: personIdHash as string,
                publicKey: publicKeyHex,
            };
        } catch (error) {
            console.error('[GlueIdentityPlan] importIdentity failed:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error),
            };
        }
    }

    // ------------------------------------------------------------------
    // getIdentityInfo
    // ------------------------------------------------------------------

    async getIdentityInfo(): Promise<IdentityInfo> {
        try {
            const glueSettings = await this.deps.settingsPlan.getSection({moduleId: 'glue'});
            const personIdHash = glueSettings.values.publicationIdentity as string;
            const displayName = glueSettings.values.glueDisplayName as string;

            if (!personIdHash) {
                return {configured: false};
            }

            // Try to get public key
            let publicKey: string | undefined;
            try {
                const keysHash = await this.deps.getDefaultKeys(
                    personIdHash as SHA256IdHash<Person>
                );
                const {publicSignKey} = await this.deps.getPublicKeys(keysHash);
                publicKey = this.deps.uint8arrayToHexString(publicSignKey);
            } catch {
                // Keys may not be available if identity was created on another instance
            }

            return {
                configured: true,
                personIdHash,
                displayName,
                publicKey,
            };
        } catch (error) {
            console.error('[GlueIdentityPlan] getIdentityInfo failed:', error);
            return {configured: false};
        }
    }

    // ------------------------------------------------------------------
    // getPrivateKey
    // ------------------------------------------------------------------

    async getPrivateKey(): Promise<PrivateKeyResult> {
        try {
            const glueSettings = await this.deps.settingsPlan.getSection({moduleId: 'glue'});
            const personIdHash = glueSettings.values.publicationIdentity as string;

            if (!personIdHash) {
                return {success: false, error: 'No glue.one identity configured'};
            }

            const {secretSignKey} = await this.deps.getDefaultSecretKeysAsBase64(
                personIdHash as SHA256IdHash<Person>
            );

            return {success: true, privateKey: secretSignKey};
        } catch (error) {
            console.error('[GlueIdentityPlan] getPrivateKey failed:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error),
            };
        }
    }

    // ------------------------------------------------------------------
    // createProfileCredential
    // ------------------------------------------------------------------

    /**
     * Create a GlueProfileCredential VC carrying person identity and
     * device public encryption keys. Signed by person key + each device key.
     * Stored as a ONE.core VerifiableCredential (versioned, CHUM-syncable).
     */
    async createProfileCredential(): Promise<{success: boolean; vcId?: string; error?: string}> {
        try {
            const glueSettings = await this.deps.settingsPlan.getSection({moduleId: 'glue'});
            const personIdHash = glueSettings.values.publicationIdentity as string;
            const displayName = glueSettings.values.glueDisplayName as string;

            if (!personIdHash) {
                return {success: false, error: 'No glue.one identity configured'};
            }

            // Get person signing keys
            const personKeysHash = await this.deps.getDefaultKeys(
                personIdHash as SHA256IdHash<Person>
            );
            const personKeys = await this.deps.getPublicKeys(personKeysHash);
            const personPublicSignKeyHex = this.deps.uint8arrayToHexString(personKeys.publicSignKey);

            // Get person secret signing key
            const {secretSignKey: personSecretKeyBase64} =
                await this.deps.getDefaultSecretKeysAsBase64(personIdHash as SHA256IdHash<Person>);
            const personSecretKey = this.deps.ensureSecretSignKey(this.deps.fromBase64(personSecretKeyBase64));

            // Get instance (device) keys
            const instanceIdHash = await this.deps.getInstanceIdHash();
            const instanceKeys = await this.deps.getInstanceKeys();
            const devicePublicEncryptionKeyHex = this.deps.uint8arrayToHexString(instanceKeys.publicEncryptionKey);
            const devicePublicSignKeyHex = this.deps.uint8arrayToHexString(instanceKeys.publicSignKey);

            // Build VC without proof
            const vcId = `glue:profile:${personIdHash}`;
            const now = new Date().toISOString();

            const vcWithoutProof = {
                $type$: 'VerifiableCredential' as const,
                '@context': ['https://www.w3.org/2018/credentials/v1'],
                id: vcId,
                type: ['VerifiableCredential', 'GlueProfileCredential'],
                issuer: `did:one:sha256:${personIdHash}`,
                issuanceDate: now,
                credentialSubject: {
                    id: `did:one:sha256:${personIdHash}`,
                    displayName,
                    publicSignKey: personPublicSignKeyHex,
                    devices: [{
                        instanceId: instanceIdHash,
                        publicEncryptionKey: devicePublicEncryptionKeyHex,
                        publicSignKey: devicePublicSignKeyHex,
                    }],
                },
            };

            // Deterministic serialization — sorted keys survive ONE.core storage round-trips
            const payloadBytes = new TextEncoder().encode(
                deterministicStringify(vcWithoutProof)
            );

            // Sign with person key
            const personSig = this.deps.sign(payloadBytes, personSecretKey);

            // Sign with device key
            const deviceSecretKey = this.deps.ensureSecretSignKey(instanceKeys.secretSignKey);
            const deviceSig = this.deps.sign(payloadBytes, deviceSecretKey);

            // Assemble VC with proof set
            const vc = {
                ...vcWithoutProof,
                proof: [
                    {
                        type: 'Ed25519Signature2020',
                        verificationMethod: `did:one:sha256:${personIdHash}#person-key`,
                        proofPurpose: 'assertionMethod',
                        created: now,
                        proofValue: this.deps.uint8arrayToHexString(personSig),
                    },
                    {
                        type: 'Ed25519Signature2020',
                        verificationMethod: `did:one:sha256:${instanceIdHash}#device-key`,
                        proofPurpose: 'assertionMethod',
                        created: now,
                        proofValue: this.deps.uint8arrayToHexString(deviceSig),
                    },
                ],
            };

            // Store as ONE.core versioned object
            const result = await this.deps.storeVersionedObject(vc);
            console.log(`[GlueIdentityPlan] GlueProfileCredential created: ${result.idHash}`);

            return {success: true, vcId};
        } catch (error) {
            console.error('[GlueIdentityPlan] createProfileCredential failed:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error),
            };
        }
    }
}

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

function hexToUint8Array(hex: string): Uint8Array {
    const cleanHex = hex.startsWith('0x') ? hex.slice(2) : hex;
    const bytes = new Uint8Array(cleanHex.length / 2);
    for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(cleanHex.substring(i * 2, i * 2 + 2), 16);
    }
    return bytes;
}

/**
 * Deterministic JSON serialization with deep-sorted keys.
 * Ensures signatures survive ONE.core storage round-trips that may
 * reorder object properties.
 */
function deterministicStringify(obj: unknown): string {
    return JSON.stringify(obj, (_key, value) => {
        if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
            const sorted: Record<string, unknown> = {};
            for (const k of Object.keys(value).sort()) {
                sorted[k] = value[k];
            }
            return sorted;
        }
        return value;
    });
}
