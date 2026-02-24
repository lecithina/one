// src/services/ContactStoreBase.ts
import { SettingsStore } from '@refinio/one.core/lib/system/settings-store.js';
import type { RoleCertChainEntry } from '@refinio/trust.core/recipes/RoleCertChain.js';

/**
 * Contact record stored in the local settings store.
 */
export interface HealthContact {
    contactId: string;
    name: string;
    role: string;
    status: 'pending' | 'connected';
    createdAt: string;
    personId?: string;
    inviteToken?: string;
}

/**
 * Pending role acceptance (stored by acceptor during invitation parsing).
 */
export interface PendingRoleAcceptance {
    role: string;
    email?: string;
    storedAt: string;
}

/**
 * Create a contact store with a domain-specific prefix.
 * The prefix separates storage between edda/flexibel/other variants.
 */
export function createContactStore(domainPrefix: string) {
    const CONTACTS_KEY = `${domainPrefix}.emailContacts`;
    const TOKEN_MAP_KEY = `${domainPrefix}.tokenToStubMap`;
    const PENDING_ACCEPT_KEY = `${domainPrefix}.pendingRoleAcceptances`;
    const CERT_CHAIN_KEY = `${domainPrefix}.myCertChain`;

    return {
        CONTACTS_KEY,
        TOKEN_MAP_KEY,
        PENDING_ACCEPT_KEY,
        CERT_CHAIN_KEY,

        async getContacts(): Promise<HealthContact[]> {
            const raw = await SettingsStore.getItem(CONTACTS_KEY);
            return Array.isArray(raw) ? raw : [];
        },

        async saveContacts(contacts: HealthContact[]): Promise<void> {
            await SettingsStore.setItem(CONTACTS_KEY, contacts as any);
        },

        async getTokenMap(): Promise<Record<string, string>> {
            const raw = await SettingsStore.getItem(TOKEN_MAP_KEY);
            return (raw && typeof raw === 'object' && !Array.isArray(raw))
                ? raw as Record<string, string>
                : {};
        },

        async saveTokenMap(map: Record<string, string>): Promise<void> {
            await SettingsStore.setItem(TOKEN_MAP_KEY, map as any);
        },

        async getPendingAcceptances(): Promise<Record<string, PendingRoleAcceptance>> {
            const raw = await SettingsStore.getItem(PENDING_ACCEPT_KEY);
            return (raw && typeof raw === 'object' && !Array.isArray(raw))
                ? raw as Record<string, PendingRoleAcceptance>
                : {};
        },

        async savePendingAcceptances(map: Record<string, PendingRoleAcceptance>): Promise<void> {
            await SettingsStore.setItem(PENDING_ACCEPT_KEY, map as any);
        },

        async getMyCertChain(): Promise<RoleCertChainEntry[]> {
            const raw = await SettingsStore.getItem(CERT_CHAIN_KEY);
            return Array.isArray(raw) ? raw : [];
        },

        async saveMyCertChain(chain: RoleCertChainEntry[]): Promise<void> {
            await SettingsStore.setItem(CERT_CHAIN_KEY, chain as any);
        },
    };
}

export type ContactStore = ReturnType<typeof createContactStore>;
