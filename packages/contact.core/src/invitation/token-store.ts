/**
 * Token store — shared token mapping and pending role acceptance storage.
 *
 * Factory function creates a store with a configurable key prefix,
 * so flexibel uses 'flexibel.tokenToStubMap' and edda uses 'edda.tokenToStubMap'.
 */

import { SettingsStore } from '@refinio/one.core/lib/system/settings-store.js';

export interface PendingRoleAcceptance {
    role: string;
    email?: string;
    storedAt: string;
}

export function createTokenStore(prefix: string) {
    const TOKEN_KEY = `${prefix}.tokenToStubMap`;
    const PENDING_KEY = `${prefix}.pendingRoleAcceptances`;

    return {
        async getTokenMap(): Promise<Record<string, string>> {
            const raw = await SettingsStore.getItem(TOKEN_KEY);
            return (raw && typeof raw === 'object' && !Array.isArray(raw))
                ? raw as Record<string, string>
                : {};
        },

        async saveTokenMap(map: Record<string, string>): Promise<void> {
            await SettingsStore.setItem(TOKEN_KEY, map as any);
        },

        async getPendingAcceptances(): Promise<Record<string, PendingRoleAcceptance>> {
            const raw = await SettingsStore.getItem(PENDING_KEY);
            return (raw && typeof raw === 'object' && !Array.isArray(raw))
                ? raw as Record<string, PendingRoleAcceptance>
                : {};
        },

        async savePendingAcceptances(map: Record<string, PendingRoleAcceptance>): Promise<void> {
            await SettingsStore.setItem(PENDING_KEY, map as any);
        },
    };
}
