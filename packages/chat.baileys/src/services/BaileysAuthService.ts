/**
 * BaileysAuthService - Session persistence in ONE.core
 *
 * Handles saving and loading Baileys authentication state to ONE.core
 * for session persistence across restarts.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { WhatsAppSession } from '../recipes/WhatsAppSessionRecipe.js';
import type { AuthStateHandler } from './BaileysClient.js';
import { initAuthCreds, type AuthenticationCreds } from '@whiskeysockets/baileys';

/**
 * Dependencies for ONE.core storage operations
 */
export interface AuthServiceDeps {
    /** Store a versioned object */
    storeVersionedObject: (obj: any) => Promise<{ hash: SHA256Hash<any>; idHash: SHA256IdHash<any> }>;
    /** Get object by ID hash */
    getObjectByIdHash: (idHash: SHA256IdHash<any>) => Promise<{ obj: any } | undefined>;
    /** Calculate ID hash for an object */
    calculateIdHashOfObj: (obj: any) => Promise<SHA256IdHash<any>>;
}

/**
 * In-memory key store for Baileys signal protocol keys
 */
interface KeyStore {
    [key: string]: any;
}

/**
 * Convert Buffers to base64 strings for JSON serialization
 */
function serializeForStorage(obj: any): any {
    if (Buffer.isBuffer(obj)) {
        return { __buffer__: true, data: obj.toString('base64') };
    }
    if (obj instanceof Uint8Array) {
        return { __uint8array__: true, data: Buffer.from(obj).toString('base64') };
    }
    if (Array.isArray(obj)) {
        return obj.map(serializeForStorage);
    }
    if (obj && typeof obj === 'object') {
        const result: any = {};
        for (const [key, value] of Object.entries(obj)) {
            result[key] = serializeForStorage(value);
        }
        return result;
    }
    return obj;
}

/**
 * Convert base64 strings back to Buffers after JSON parsing
 */
function deserializeFromStorage(obj: any): any {
    if (obj && typeof obj === 'object') {
        if (obj.__buffer__) {
            return Buffer.from(obj.data, 'base64');
        }
        if (obj.__uint8array__) {
            return new Uint8Array(Buffer.from(obj.data, 'base64'));
        }
        // Handle old-style {type: 'Buffer', data: [...]} format
        if (obj.type === 'Buffer' && Array.isArray(obj.data)) {
            return Buffer.from(obj.data);
        }
        if (Array.isArray(obj)) {
            return obj.map(deserializeFromStorage);
        }
        const result: any = {};
        for (const [key, value] of Object.entries(obj)) {
            result[key] = deserializeFromStorage(value);
        }
        return result;
    }
    return obj;
}

/**
 * BaileysAuthService manages authentication state persistence
 */
export class BaileysAuthService {
    private deps: AuthServiceDeps;
    private instanceId: string;
    private sessionIdHash: SHA256IdHash<WhatsAppSession> | null = null;

    constructor(deps: AuthServiceDeps, instanceId: string) {
        this.deps = deps;
        this.instanceId = instanceId;
    }

    /**
     * Load existing auth state from ONE.core
     */
    async loadAuthState(): Promise<{ creds: AuthenticationCreds; keys: KeyStore } | null> {
        try {
            // Calculate the ID hash for our session
            const sessionObj: WhatsAppSession = {
                $type$: 'WhatsAppSession',
                instanceId: this.instanceId,
                creds: '',
                keys: '',
                updatedAt: 0
            };

            this.sessionIdHash = await this.deps.calculateIdHashOfObj(sessionObj);

            const result = await this.deps.getObjectByIdHash(this.sessionIdHash);
            if (!result || !result.obj) {
                console.log('[BaileysAuthService] No existing session found');
                return null;
            }

            const session = result.obj as WhatsAppSession;
            if (!session.creds || !session.keys) {
                console.log('[BaileysAuthService] Session exists but has no credentials');
                return null;
            }

            console.log(`[BaileysAuthService] Loaded session for ${session.phoneNumber || 'unknown number'}`);

            return {
                creds: deserializeFromStorage(JSON.parse(session.creds)),
                keys: deserializeFromStorage(JSON.parse(session.keys))
            };
        } catch (error) {
            const msg = (error as Error).message || '';
            if (msg.includes('SB-READ2') || msg.includes('File not found') || msg.includes('not found')) {
                console.log('[BaileysAuthService] No saved session (first run or after clear)');
            } else {
                console.error('[BaileysAuthService] Failed to load auth state:', error);
            }
            return null;
        }
    }

    /**
     * Save auth state to ONE.core
     */
    async saveAuthState(creds: AuthenticationCreds, keys: KeyStore, phoneNumber?: string): Promise<void> {
        try {
            const session: WhatsAppSession = {
                $type$: 'WhatsAppSession',
                instanceId: this.instanceId,
                creds: JSON.stringify(serializeForStorage(creds)),
                keys: JSON.stringify(serializeForStorage(keys)),
                phoneNumber,
                updatedAt: Date.now()
            };

            await this.deps.storeVersionedObject(session);
            console.log(`[BaileysAuthService] Saved session${phoneNumber ? ` for ${phoneNumber}` : ''}`);
        } catch (error) {
            // Don't throw - session won't persist but connection will work
            console.warn('[BaileysAuthService] Failed to save session (will need QR on restart):', (error as Error).message);
        }
    }

    /**
     * Create a Baileys-compatible auth state handler
     *
     * This creates the state object Baileys expects with get/set methods for keys
     */
    async createAuthStateHandler(): Promise<AuthStateHandler> {
        // Try to load existing state
        const existing = await this.loadAuthState();

        // Initialize credentials (either from storage or fresh)
        let creds: AuthenticationCreds;
        let keys: KeyStore;

        if (existing) {
            creds = existing.creds;
            keys = existing.keys;
        } else {
            creds = initAuthCreds();
            keys = {};
        }

        // Create the state object with get/set methods for keys
        const state = {
            creds,
            keys: {
                get: async (type: string, ids: string[]): Promise<{ [id: string]: any }> => {
                    const result: { [id: string]: any } = {};
                    for (const id of ids) {
                        const key = `${type}-${id}`;
                        if (keys[key]) {
                            result[id] = keys[key];
                        }
                    }
                    return result;
                },
                set: async (data: { [type: string]: { [id: string]: any } }): Promise<void> => {
                    for (const [type, entries] of Object.entries(data)) {
                        for (const [id, value] of Object.entries(entries)) {
                            const key = `${type}-${id}`;
                            if (value) {
                                keys[key] = value;
                            } else {
                                delete keys[key];
                            }
                        }
                    }
                }
            }
        };

        // Create the save function that persists both creds and keys
        const saveCreds = async (): Promise<void> => {
            await this.saveAuthState(state.creds, keys, state.creds.me?.id?.split(':')[0]);
        };

        return { state, saveCreds };
    }

    /**
     * Clear stored session
     */
    async clearSession(): Promise<void> {
        // Since we can't delete in ONE.core, we store an empty session
        try {
            const session: WhatsAppSession = {
                $type$: 'WhatsAppSession',
                instanceId: this.instanceId,
                creds: '',
                keys: '',
                updatedAt: Date.now()
            };

            await this.deps.storeVersionedObject(session);
            console.log('[BaileysAuthService] Cleared session');
        } catch (error) {
            console.error('[BaileysAuthService] Failed to clear session:', error);
        }
    }
}
