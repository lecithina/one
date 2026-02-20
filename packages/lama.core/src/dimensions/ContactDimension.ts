// packages/lama.core/dimensions/ContactDimension.ts

import type { SerializableDimension } from '@refinio/cube.core';

/**
 * Lightweight contact entry stored in the dimension index.
 * Most callers just need name + personId. The few that need the full
 * SomeoneModel do one targeted getObjectByIdHash(entry.someoneIdHash).
 */
export interface ContactEntry {
    personIdHash: string;       // SHA256IdHash<Person> as string for serialization
    someoneIdHash: string;      // SHA256IdHash<Someone> as string
    name: string;               // display name
    sortName: string;           // lowercased for sorting/search
}

interface SerializedState {
    contacts: Array<[string, ContactEntry]>;  // personIdHash -> ContactEntry
    version: number;
}

/**
 * ContactDimension - O(1) contact lookups by personId, someoneId, or name
 *
 * Primary index:   personIdHash -> ContactEntry
 * Secondary index: someoneIdHash -> personIdHash
 * Secondary index: sortName (lowercased) for search
 *
 * Replaces: leuteModel.others().find() pattern across the codebase
 */
export class ContactDimension implements SerializableDimension {
    readonly dimensionName = 'contact';

    // Primary index: personIdHash -> ContactEntry
    private byPersonId = new Map<string, ContactEntry>();

    // Secondary index: someoneIdHash -> personIdHash
    private bySomeoneId = new Map<string, string>();

    // Persistence callback (throttled by caller)
    private onIndexedCallback: (() => void) | null = null;

    setOnIndexedCallback(callback: () => void): void {
        this.onIndexedCallback = callback;
    }

    /**
     * Index or update a contact
     */
    index(personIdHash: string, someoneIdHash: string, name: string): void {
        const entry: ContactEntry = {
            personIdHash,
            someoneIdHash,
            name,
            sortName: name.toLowerCase()
        };

        this.byPersonId.set(personIdHash, entry);
        this.bySomeoneId.set(someoneIdHash, personIdHash);

        this.onIndexedCallback?.();
    }

    /**
     * Update just the name for an existing contact (e.g., profile update)
     */
    updateName(personIdHash: string, name: string): void {
        const entry = this.byPersonId.get(personIdHash);
        if (entry) {
            entry.name = name;
            entry.sortName = name.toLowerCase();
            this.onIndexedCallback?.();
        }
    }

    /**
     * Get contact by Person idHash - O(1)
     */
    getByPersonId(personIdHash: string): ContactEntry | undefined {
        return this.byPersonId.get(personIdHash);
    }

    /**
     * Get contact by Someone idHash - O(1)
     */
    getBySomeoneId(someoneIdHash: string): ContactEntry | undefined {
        const personId = this.bySomeoneId.get(someoneIdHash);
        return personId ? this.byPersonId.get(personId) : undefined;
    }

    /**
     * Search contacts by name prefix (case-insensitive)
     */
    searchByName(prefix: string): ContactEntry[] {
        const lowerPrefix = prefix.toLowerCase();
        const results: ContactEntry[] = [];
        // Use Array.from for ES compatibility
        for (const entry of Array.from(this.byPersonId.values())) {
            if (entry.sortName.includes(lowerPrefix)) {
                results.push(entry);
            }
        }
        return results;
    }

    /**
     * Get all contacts sorted alphabetically
     */
    allAlphabetical(): ContactEntry[] {
        return Array.from(this.byPersonId.values())
            .sort((a, b) => a.sortName.localeCompare(b.sortName));
    }

    /**
     * Get all contacts (unsorted)
     */
    all(): ContactEntry[] {
        return Array.from(this.byPersonId.values());
    }

    /**
     * Check if a personId is indexed
     */
    has(personIdHash: string): boolean {
        return this.byPersonId.has(personIdHash);
    }

    /**
     * Remove a contact
     */
    remove(personIdHash: string): void {
        const entry = this.byPersonId.get(personIdHash);
        if (entry) {
            this.bySomeoneId.delete(entry.someoneIdHash);
            this.byPersonId.delete(personIdHash);
            this.onIndexedCallback?.();
        }
    }

    /**
     * Clear all indices
     */
    clear(): void {
        this.byPersonId.clear();
        this.bySomeoneId.clear();
    }

    // =========================================================================
    // SerializableDimension implementation
    // =========================================================================

    serialize(): string {
        const contacts: Array<[string, ContactEntry]> = Array.from(this.byPersonId.entries());
        const state: SerializedState = { contacts, version: 1 };
        return JSON.stringify(state);
    }

    deserialize(state: string): void {
        this.clear();
        const parsed: SerializedState = JSON.parse(state);

        for (const [personIdHash, entry] of parsed.contacts) {
            this.byPersonId.set(personIdHash, entry);
            this.bySomeoneId.set(entry.someoneIdHash, personIdHash);
        }

        console.log(`[ContactDimension] Deserialized ${this.byPersonId.size} contacts`);
    }

    getEntryCount(): number {
        return this.byPersonId.size;
    }
}
