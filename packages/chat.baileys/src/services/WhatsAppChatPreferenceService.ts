/**
 * WhatsAppChatPreferenceService - Manages per-chat contact import preferences
 *
 * Controls whether contacts from specific WhatsApp chats are imported as LAMA contacts.
 * Default behavior: chats are synced but contacts are NOT imported (importContacts: false).
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { WhatsAppChatPreference } from '../recipes/WhatsAppChatPreferenceRecipe.js';

/**
 * Dependencies for ONE.core storage operations
 */
export interface ChatPreferenceServiceDeps {
    /** Store a versioned object */
    storeVersionedObject: (obj: any) => Promise<{ hash: SHA256Hash<any>; idHash: SHA256IdHash<any> }>;
    /** Get object by ID hash */
    getObjectByIdHash: (idHash: SHA256IdHash<any>) => Promise<{ obj: any } | undefined>;
    /** Calculate ID hash for an object */
    calculateIdHashOfObj: (obj: any) => Promise<SHA256IdHash<any>>;
}

/**
 * WhatsAppChatPreferenceService manages per-chat contact import preferences
 */
export class WhatsAppChatPreferenceService {
    private deps: ChatPreferenceServiceDeps;

    // In-memory cache of preferences
    private preferencesCache = new Map<string, WhatsAppChatPreference>();

    // When true, new chats default to enabled: false (user must opt-in)
    private _filterMode = false;

    constructor(deps: ChatPreferenceServiceDeps) {
        this.deps = deps;
    }

    /**
     * Set filter mode — controls default `enabled` for new preferences.
     * When true, new chats default to enabled: false.
     */
    setFilterMode(enabled: boolean): void {
        this._filterMode = enabled;
    }

    get filterMode(): boolean {
        return this._filterMode;
    }

    /**
     * Get all known chat preferences (from cache)
     */
    getAllPreferences(): WhatsAppChatPreference[] {
        return Array.from(this.preferencesCache.values());
    }

    /**
     * Get preference for a specific chat
     */
    async getPreference(chatJid: string): Promise<WhatsAppChatPreference | null> {
        // Check cache first
        if (this.preferencesCache.has(chatJid)) {
            return this.preferencesCache.get(chatJid)!;
        }

        // Try to load from storage
        try {
            const prefObj: WhatsAppChatPreference = {
                $type$: 'WhatsAppChatPreference',
                chatJid,
                importContacts: false,
                enabled: true,
                isGroup: false,
                updatedAt: 0
            };

            const idHash = await this.deps.calculateIdHashOfObj(prefObj);
            const result = await this.deps.getObjectByIdHash(idHash);

            if (result && result.obj) {
                const pref = result.obj as WhatsAppChatPreference;
                this.preferencesCache.set(chatJid, pref);
                return pref;
            }
        } catch {
            // Preference not found
        }

        return null;
    }

    /**
     * Set preference for a chat
     */
    async setPreference(
        chatJid: string,
        importContacts: boolean,
        chatName?: string,
        isGroup?: boolean
    ): Promise<void> {
        // Get existing preference to preserve fields
        const existing = await this.getPreference(chatJid);

        const pref: WhatsAppChatPreference = {
            $type$: 'WhatsAppChatPreference',
            chatJid,
            importContacts,
            enabled: existing?.enabled ?? true,
            chatName: chatName ?? existing?.chatName,
            isGroup: isGroup ?? existing?.isGroup ?? false,
            updatedAt: Date.now()
        };

        await this.deps.storeVersionedObject(pref);
        this.preferencesCache.set(chatJid, pref);

        console.log(`[WhatsAppChatPreferenceService] Set preference for ${chatJid.substring(0, 12)}...: importContacts=${importContacts}`);
    }

    /**
     * @deprecated No longer used as a gate for contact creation. If a chat is enabled,
     * contacts are always created (required for message display). The `enabled` flag
     * on the chat preference is the sole gate. Kept for recipe schema compatibility.
     */
    async shouldImportContacts(chatJid: string): Promise<boolean> {
        const pref = await this.getPreference(chatJid);
        // Default to false if no preference exists
        return pref?.importContacts ?? false;
    }

    /**
     * Check if any content from this chat should be imported
     */
    async shouldImport(chatJid: string): Promise<boolean> {
        const pref = await this.getPreference(chatJid);
        if (pref) return pref.enabled;
        // No preference: in filter mode default to NOT import (user must opt-in)
        return !this._filterMode;
    }

    /**
     * Set the enabled state for a chat
     */
    async setEnabled(chatJid: string, enabled: boolean): Promise<void> {
        const existing = await this.getPreference(chatJid);

        const pref: WhatsAppChatPreference = {
            $type$: 'WhatsAppChatPreference',
            chatJid,
            importContacts: existing?.importContacts ?? false,
            enabled,
            chatName: existing?.chatName,
            isGroup: existing?.isGroup ?? chatJid.endsWith('@g.us'),
            updatedAt: Date.now()
        };

        await this.deps.storeVersionedObject(pref);
        this.preferencesCache.set(chatJid, pref);

        console.log(`[WhatsAppChatPreferenceService] Set enabled for ${chatJid.substring(0, 12)}...: enabled=${enabled}`);
    }

    /**
     * Ensure a preference exists for a chat, creating with defaults if missing
     * Default: importContacts = false
     */
    async ensurePreference(chatJid: string, chatName?: string, isGroup?: boolean): Promise<WhatsAppChatPreference> {
        const existing = await this.getPreference(chatJid);

        if (existing) {
            // Update chatName/isGroup if provided and different
            if ((chatName && chatName !== existing.chatName) || (isGroup !== undefined && isGroup !== existing.isGroup)) {
                const updated: WhatsAppChatPreference = {
                    ...existing,
                    enabled: existing.enabled ?? true,
                    chatName: chatName ?? existing.chatName,
                    isGroup: isGroup ?? existing.isGroup,
                    updatedAt: Date.now()
                };
                await this.deps.storeVersionedObject(updated);
                this.preferencesCache.set(chatJid, updated);
                return updated;
            }
            return existing;
        }

        // Create new preference with default importContacts: false
        // In filter mode, default enabled to false (user opts in); otherwise true
        const pref: WhatsAppChatPreference = {
            $type$: 'WhatsAppChatPreference',
            chatJid,
            importContacts: false, // Default: do NOT import contacts
            enabled: !this._filterMode, // Filter mode: disabled until user selects; normal: enabled
            chatName,
            isGroup: isGroup ?? chatJid.endsWith('@g.us'),
            updatedAt: Date.now()
        };

        await this.deps.storeVersionedObject(pref);
        this.preferencesCache.set(chatJid, pref);

        console.log(`[WhatsAppChatPreferenceService] Created preference for ${chatJid.substring(0, 12)}...: importContacts=false (default)`);

        return pref;
    }

    /**
     * Clear cache (useful for testing)
     */
    clearCache(): void {
        this.preferencesCache.clear();
    }
}
