// src/__tests__/services/ContactStoreBase.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createContactStore } from '../../services/ContactStoreBase.js';

// Mock SettingsStore
vi.mock('@refinio/one.core/lib/system/settings-store.js', () => ({
    SettingsStore: {
        getItem: vi.fn().mockResolvedValue(null),
        setItem: vi.fn().mockResolvedValue(undefined),
    },
}));

import { SettingsStore } from '@refinio/one.core/lib/system/settings-store.js';
const mockGet = vi.mocked(SettingsStore.getItem);
const mockSet = vi.mocked(SettingsStore.setItem);

describe('createContactStore', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('uses domain prefix for storage keys', () => {
        const store = createContactStore('edda');
        expect(store.CONTACTS_KEY).toBe('edda.emailContacts');
        expect(store.TOKEN_MAP_KEY).toBe('edda.tokenToStubMap');
    });

    it('getContacts returns empty array when no data', async () => {
        const store = createContactStore('edda');
        const contacts = await store.getContacts();
        expect(contacts).toEqual([]);
        expect(mockGet).toHaveBeenCalledWith('edda.emailContacts');
    });

    it('saveContacts stores data with correct key', async () => {
        const store = createContactStore('edda');
        const contacts = [{ contactId: '1', name: 'Test', role: 'patient', status: 'connected' as const, createdAt: '' }];
        await store.saveContacts(contacts);
        expect(mockSet).toHaveBeenCalledWith('edda.emailContacts', contacts);
    });

    it('flexibel prefix produces different keys', () => {
        const store = createContactStore('flexibel');
        expect(store.CONTACTS_KEY).toBe('flexibel.emailContacts');
    });
});
