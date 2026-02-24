/**
 * Cert chain store — shared authority cert chain storage.
 *
 * Stores the authority cert chain received when this entity was assigned a role.
 * When issuing a new role, append a new cert and send the bundle — no querying.
 */

import { SettingsStore } from '@refinio/one.core/lib/system/settings-store.js';
import type { RoleCertChainEntry } from '@refinio/trust.core/recipes/RoleCertChain.js';

export function createCertChainStore(prefix: string) {
    const KEY = `${prefix}.myCertChain`;

    return {
        async getMyCertChain(): Promise<RoleCertChainEntry[]> {
            const raw = await SettingsStore.getItem(KEY);
            return Array.isArray(raw) ? raw : [];
        },

        async saveMyCertChain(chain: RoleCertChainEntry[]): Promise<void> {
            await SettingsStore.setItem(KEY, chain as any);
        },
    };
}
