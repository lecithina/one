/**
 * BaileysContactMapper - Maps WhatsApp contacts to LeuteModel profiles
 *
 * Handles bidirectional mapping between WhatsApp JIDs and ONE.core Person IDs.
 * Creates new profiles for unknown contacts and adds WhatsApp endpoints to existing ones.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type { CommunicationEndpointTypes } from '@refinio/one.models-exp/lib/recipes/Leute/CommunicationEndpoints.js';
import type { WhatsAppContact } from '../types/index.js';
import type { WhatsAppEndpoint } from '../recipes/WhatsAppEndpointRecipe.js';
import type { WhatsAppChatPreferenceService } from './WhatsAppChatPreferenceService.js';

// Pre-import modules for contact creation (avoid dynamic imports in hot path)
import { createPersonIfNotExist } from '@refinio/one.models-exp/lib/misc/person.js';
import { createDefaultKeysIfNotExist } from '@refinio/one.core-exp/lib/keychain/keychain.js';
import ProfileModel from '@refinio/one.models-exp/lib/models/Leute/ProfileModel.js';

// Profiling utilities
const PROFILE_CONTACTS = true; // Set to false to disable profiling

interface TimingStats {
    count: number;
    totalMs: number;
    minMs: number;
    maxMs: number;
}

const timings: Record<string, TimingStats> = {};

function recordTiming(label: string, ms: number): void {
    if (!PROFILE_CONTACTS) return;
    if (!timings[label]) {
        timings[label] = { count: 0, totalMs: 0, minMs: Infinity, maxMs: 0 };
    }
    timings[label].count++;
    timings[label].totalMs += ms;
    timings[label].minMs = Math.min(timings[label].minMs, ms);
    timings[label].maxMs = Math.max(timings[label].maxMs, ms);
}

async function timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
    if (!PROFILE_CONTACTS) return fn();
    const start = performance.now();
    try {
        return await fn();
    } finally {
        recordTiming(label, performance.now() - start);
    }
}

export function printContactTimings(): void {
    console.log('\n=== Contact Creation Timing Profile ===');
    const sorted = Object.entries(timings).sort((a, b) => b[1].totalMs - a[1].totalMs);
    for (const [label, stats] of sorted) {
        const avgMs = stats.totalMs / stats.count;
        console.log(
            `${label.padEnd(35)} | count: ${String(stats.count).padStart(5)} | ` +
            `total: ${stats.totalMs.toFixed(1).padStart(8)}ms | ` +
            `avg: ${avgMs.toFixed(2).padStart(7)}ms | ` +
            `min: ${stats.minMs.toFixed(2).padStart(7)}ms | ` +
            `max: ${stats.maxMs.toFixed(2).padStart(7)}ms`
        );
    }
    console.log('=======================================\n');
}

export function resetContactTimings(): void {
    for (const key of Object.keys(timings)) {
        delete timings[key];
    }
}

/**
 * Dependencies for ONE.core storage operations
 */
export interface ContactMapperDeps {
    /** Store a versioned object */
    storeVersionedObject: (obj: any) => Promise<{ hash: SHA256Hash<any>; idHash: SHA256IdHash<any> }>;
    /** Get object by ID hash */
    getObjectByIdHash: (idHash: SHA256IdHash<any>) => Promise<{ obj: any } | undefined>;
    /** Calculate ID hash */
    calculateIdHashOfObj: (obj: any) => Promise<SHA256IdHash<any>>;
    /** JournalPlan for recording contact creation (optional) */
    journalPlan?: {
        recordContactCreation: (entry: any) => Promise<void>;
    };
}

/**
 * BaileysContactMapper maps WhatsApp contacts to LeuteModel
 */
export class BaileysContactMapper {
    private leuteModel: LeuteModel;
    private deps: ContactMapperDeps;
    private ownerId: SHA256IdHash<Person>;
    private chatPreferenceService?: WhatsAppChatPreferenceService;

    // Cache JID -> PersonId mappings
    private jidToPersonCache = new Map<string, SHA256IdHash<Person>>();
    // Cache PersonId -> JID mappings
    private personToJidCache = new Map<SHA256IdHash<Person>, string>();
    // Cache normalized phone -> PersonId (built once, avoids O(n²) search)
    private phoneToPersonCache = new Map<string, SHA256IdHash<Person>>();
    private phoneIndexBuilt = false;

    /**
     * Callback when a contact's display name is learned or updated.
     * Used to update topic display names.
     */
    public onContactNameLearned?: (jid: string, displayName: string) => void;

    constructor(leuteModel: LeuteModel, deps: ContactMapperDeps, ownerId: SHA256IdHash<Person>) {
        this.leuteModel = leuteModel;
        this.deps = deps;
        this.ownerId = ownerId;
    }

    /**
     * Check if a contact has already been mapped (JID is in cache)
     */
    hasContact(jid: string): boolean {
        return this.jidToPersonCache.has(this.normalizeJid(jid));
    }

    /**
     * Set the chat preference service for contact import filtering
     */
    setChatPreferenceService(service: WhatsAppChatPreferenceService): void {
        this.chatPreferenceService = service;
    }

    /**
     * Build phone number index from existing contacts (called once)
     */
    private async buildPhoneIndex(): Promise<void> {
        if (this.phoneIndexBuilt) return;

        const indexStart = performance.now();
        try {
            const others = await timed('buildPhoneIndex.leuteModel.others', () =>
                this.leuteModel.others()
            );
            let profileCount = 0;
            for (const someone of others) {
                const profiles = await someone.profiles();
                profileCount += profiles.length;
                for (const profile of profiles) {
                    try {
                        const endpoints = profile.communicationEndpoints as CommunicationEndpointTypes[];
                        for (const endpoint of endpoints) {
                            if (endpoint.$type$ === 'PhoneNumber') {
                                const phone = this.normalizePhoneNumber((endpoint as any).number);
                                this.phoneToPersonCache.set(phone, profile.personId);
                            }
                        }
                    } catch {
                        // Skip profiles with issues
                    }
                }
            }
            this.phoneIndexBuilt = true;
            recordTiming('buildPhoneIndex.total', performance.now() - indexStart);
            console.log(`[BaileysContactMapper] Built phone index with ${this.phoneToPersonCache.size} entries from ${profileCount} profiles in ${(performance.now() - indexStart).toFixed(1)}ms`);
        } catch (error) {
            console.error('[BaileysContactMapper] Failed to build phone index:', error);
        }
    }

    /**
     * Normalize a JID by removing device suffix
     * e.g., "123456:0@s.whatsapp.net" -> "123456@s.whatsapp.net"
     */
    private normalizeJid(jid: string): string {
        const parts = jid.split('@');
        if (parts.length !== 2) return jid;
        const local = parts[0].split(':')[0]; // Remove device suffix
        return `${local}@${parts[1]}`;
    }

    /**
     * Extract phone number from WhatsApp JID
     *
     * JID format: "1234567890@s.whatsapp.net" or "1234567890:123@s.whatsapp.net"
     */
    private extractPhoneNumber(jid: string): string {
        // Remove @s.whatsapp.net suffix
        let number = jid.split('@')[0];
        // Remove device suffix (e.g., :123)
        number = number.split(':')[0];
        // Add + prefix if not present
        if (!number.startsWith('+')) {
            number = '+' + number;
        }
        return number;
    }

    /**
     * Normalize phone number for comparison
     */
    private normalizePhoneNumber(phone: string): string {
        // Remove all non-digit characters except +
        return phone.replace(/[^\d+]/g, '');
    }

    /**
     * Map a WhatsApp contact to a Person in LeuteModel
     *
     * Person ID is deterministic: calculated from phone number email (+491234@lama.one).
     * This allows us to compute the ID without lookups.
     *
     * @param waContact - The WhatsApp contact to map
     * @param chatJid - Optional chat JID to check import preferences
     * @returns The Person ID hash, or null if contact creation is disabled for this chat
     */
    async mapContact(waContact: WhatsAppContact, chatJid?: string): Promise<SHA256IdHash<Person> | null> {
        const mapStart = performance.now();
        const { jid, name, notify } = waContact;

        // Normalize JID to avoid duplicates from device suffixes
        const normalizedJid = this.normalizeJid(jid);

        // Extract phone number and calculate deterministic Person ID
        const phoneNumber = this.extractPhoneNumber(normalizedJid);
        const personEmail = `${phoneNumber}@lama.one`;
        const personId = await timed('mapContact.calculateIdHash', () =>
            this.deps.calculateIdHashOfObj({ $type$: 'Person', email: personEmail })
        );

        // Check cache - if we've already processed this JID, still update name if better
        if (this.jidToPersonCache.has(normalizedJid)) {
            const displayName = name || notify;
            if (displayName && displayName !== phoneNumber && !displayName.startsWith('+')) {
                // We have a real name — update contact profile + topic name
                const cachedId = this.jidToPersonCache.get(normalizedJid)!;
                this.updateContactName(cachedId, displayName).catch(() => {});
            }
            recordTiming('mapContact.cacheHit', performance.now() - mapStart);
            return this.jidToPersonCache.get(normalizedJid)!;
        }

        // Contact creation is required for any enabled chat — if messages are synced,
        // the contact must exist for display. The upstream `enabled` flag on the chat
        // preference already controls whether messages/contacts are processed at all.
        // (shouldImportContacts check removed: it was a secondary gate that caused
        // contacts to be missing even when their chats were enabled and messages synced.)

        // Ensure person exists with keys (idempotent - same email = same ID)
        const displayName = name || notify || phoneNumber;
        await this.ensurePersonExists(personId, personEmail, displayName, phoneNumber, normalizedJid);

        // Cache the mapping (use normalized JID)
        this.jidToPersonCache.set(normalizedJid, personId);
        this.personToJidCache.set(personId, normalizedJid);

        recordTiming('mapContact.total', performance.now() - mapStart);
        return personId;
    }

    /**
     * Ensure a Person exists with keys and profile.
     * Idempotent - safe to call multiple times.
     * Updates PersonName if we have a better name than the phone number.
     */
    private async ensurePersonExists(
        personId: SHA256IdHash<Person>,
        email: string,
        displayName: string,
        phoneNumber: string,
        jid: string
    ): Promise<void> {
        // Check if person already exists
        try {
            const existing = await timed('ensurePersonExists.getByIdHash', () =>
                this.deps.getObjectByIdHash(personId)
            );
            if (existing) {
                // Person exists, update endpoint mapping
                await timed('ensurePersonExists.saveEndpoint', () =>
                    this.saveEndpoint(jid, personId, displayName)
                );

                // Update PersonName if we have a real name (not just phone number)
                if (displayName && displayName !== phoneNumber && !displayName.startsWith('+')) {
                    await timed('ensurePersonExists.updateName', () =>
                        this.updateContactName(personId, displayName)
                    );
                }
                recordTiming('ensurePersonExists.existingPerson', 0);
                return;
            }
        } catch {
            // Person doesn't exist, create it
        }

        // Create new person with keys and profile
        recordTiming('ensurePersonExists.newPerson', 0);
        await this.createNewContact(jid, displayName, phoneNumber);

        // If the new contact has a real name, update the topic too
        // (topic may have been created earlier with just a phone number)
        if (displayName && displayName !== phoneNumber && !displayName.startsWith('+') && this.onContactNameLearned) {
            this.onContactNameLearned(jid, displayName);
        }
    }

    /**
     * Update a contact's PersonName in their profile
     */
    private async updateContactName(personId: SHA256IdHash<Person>, newName: string): Promise<void> {
        try {
            const someone = await this.leuteModel.getSomeone(personId);
            if (!someone) return;

            const profile = await someone.mainProfile();
            if (!profile) return;

            // Check current name
            let currentName = '';
            try {
                const personNames = profile.descriptionsOfType('PersonName');
                if (personNames && personNames.length > 0) {
                    currentName = (personNames[0] as any).name || '';
                }
            } catch {
                // No PersonName found
            }

            // Only update if current name looks like a phone number and new name is better
            if (currentName.startsWith('+') || currentName.match(/^\d+$/) || !currentName) {
                // Remove existing PersonName descriptions
                if (profile.personDescriptions) {
                    profile.personDescriptions = profile.personDescriptions.filter(
                        (desc: any) => desc.$type$ !== 'PersonName'
                    );
                } else {
                    profile.personDescriptions = [];
                }

                // Add new PersonName
                profile.personDescriptions.push({
                    $type$: 'PersonName' as const,
                    name: newName
                });

                await profile.saveAndLoad();
                console.log(`[BaileysContactMapper] Updated contact name: ${currentName || '(none)'} -> ${newName}`);

                // Notify listener so topic display names can be updated
                const jid = this.personToJidCache.get(personId);
                if (jid && this.onContactNameLearned) {
                    this.onContactNameLearned(jid, newName);
                }
            }
        } catch (error) {
            console.warn(`[BaileysContactMapper] Failed to update contact name:`, error);
        }
    }

    /**
     * Find a WhatsAppEndpoint by JID
     */
    private async findEndpointByJid(jid: string): Promise<WhatsAppEndpoint | null> {
        try {
            const endpointObj: WhatsAppEndpoint = {
                $type$: 'WhatsAppEndpoint',
                jid,
                personId: '' as SHA256IdHash<Person>,
                updatedAt: 0
            };

            const idHash = await this.deps.calculateIdHashOfObj(endpointObj);
            const result = await this.deps.getObjectByIdHash(idHash);

            if (result && result.obj) {
                return result.obj as WhatsAppEndpoint;
            }
        } catch {
            // Endpoint not found
        }
        return null;
    }

    /**
     * Create a new contact profile for a WhatsApp contact.
     *
     * Uses the LeuteModel pattern from one.leute: build the full object graph
     * (Person → Profile → Someone → Leute update) through the model layer.
     * The addProfileFromResult hook handles Someone creation and Leute update
     * in a single serialized path, eliminating race conditions from concurrent
     * contact creation.
     *
     * Note: Every Person needs default keys for ONE.core operations like
     * signing, access control, and CHUM sync - even external contacts.
     */
    private async createNewContact(
        jid: string,
        displayName: string,
        phoneNumber: string
    ): Promise<SHA256IdHash<Person>> {
        const contactStart = performance.now();

        // 1. Create Person with keys (idempotent - handles race conditions)
        const personEmail = `${phoneNumber}@lama.one`;
        const { personId } = await timed('1.createPersonIfNotExist', () =>
            createPersonIfNotExist(personEmail)
        );
        await timed('2.createDefaultKeys', () =>
            createDefaultKeysIfNotExist(personId, 'owner')
        );

        // 2. Build Profile with all data in memory, single write via ProfileModel.
        //    constructWithNewProfile builds PersonName + PhoneNumber + Profile in memory
        //    and stores them in one saveAndLoad() call.
        const profileModel = await timed('3.constructProfile', () =>
            ProfileModel.constructWithNewProfile(
                personId,
                this.ownerId,
                `wa:${jid.split('@')[0]}`,
                [{ $type$: 'PhoneNumber' as const, number: phoneNumber }],
                [{ $type$: 'PersonName' as const, name: displayName }]
            )
        );

        // 3. addProfile triggers the addProfileFromResult hook which:
        //    - Creates Someone (versioned) referencing this profile
        //    - Adds Someone to Leute.other via addSomeoneElse
        //    - All serialized under serializeWithType('addProfile')
        await timed('4.addProfile', () =>
            this.leuteModel.addProfile(profileModel.idHash)
        );

        // 4. Record contact creation in journal (fire-and-forget)
        if (this.deps.journalPlan) {
            const someone = await this.leuteModel.getSomeone(personId);
            this.deps.journalPlan.recordContactCreation({
                contactType: 'whatsapp',
                personId: personId.toString(),
                displayName,
                createdBy: this.ownerId.toString(),
                source: 'whatsapp-sync',
                phoneNumber,
                jid,
                objects: {
                    person: personId.toString(),
                    profile: profileModel.idHash.toString(),
                    someone: someone ? someone.idHash.toString() : 'unknown'
                }
            }).catch((err: any) => {
                console.warn('[BaileysContactMapper] Failed to record contact creation in journal:', err);
            });
        }

        recordTiming('createNewContact.total', performance.now() - contactStart);
        console.log(`[BaileysContactMapper] Created contact: ${displayName} (${personId.substring(0, 8)}...)`);
        return personId;
    }

    /**
     * Save a WhatsAppEndpoint mapping
     */
    private async saveEndpoint(
        jid: string,
        personId: SHA256IdHash<Person>,
        pushName?: string
    ): Promise<void> {
        const endpoint: WhatsAppEndpoint = {
            $type$: 'WhatsAppEndpoint',
            jid,
            personId,
            pushName,
            updatedAt: Date.now()
        };

        await this.deps.storeVersionedObject(endpoint);
        console.log(`[BaileysContactMapper] Saved endpoint mapping: ${jid.substring(0, 8)}... -> ${personId.substring(0, 8)}...`);
    }

    /**
     * Get WhatsApp JID for a person
     */
    async getJidForPerson(personId: SHA256IdHash<Person>): Promise<string | null> {
        // Check cache first
        if (this.personToJidCache.has(personId)) {
            return this.personToJidCache.get(personId)!;
        }

        // Search through all endpoints (this is inefficient but works for now)
        // In production, you'd want a reverse index
        // For now, return null and let caller handle it
        return null;
    }

    /**
     * Find person by WhatsApp JID
     * Person ID is deterministic from phone number - just calculate it
     */
    async findPersonByJid(jid: string): Promise<SHA256IdHash<Person> | null> {
        const findStart = performance.now();

        // Normalize JID to avoid duplicates from device suffixes
        const normalizedJid = this.normalizeJid(jid);

        // Check cache
        if (this.jidToPersonCache.has(normalizedJid)) {
            recordTiming('findPersonByJid.cacheHit', performance.now() - findStart);
            return this.jidToPersonCache.get(normalizedJid)!;
        }

        // Calculate deterministic Person ID from phone number
        const phoneNumber = this.extractPhoneNumber(normalizedJid);
        const personEmail = `${phoneNumber}@lama.one`;
        const personId = await timed('findPersonByJid.calculateIdHash', () =>
            this.deps.calculateIdHashOfObj({ $type$: 'Person', email: personEmail })
        );

        // Check if person exists
        try {
            const existing = await timed('findPersonByJid.getByIdHash', () =>
                this.deps.getObjectByIdHash(personId)
            );
            if (existing) {
                this.jidToPersonCache.set(normalizedJid, personId);
                this.personToJidCache.set(personId, normalizedJid);
                recordTiming('findPersonByJid.found', performance.now() - findStart);
                return personId;
            }
        } catch {
            // Person doesn't exist
        }

        recordTiming('findPersonByJid.notFound', performance.now() - findStart);
        return null;
    }

    /**
     * Clear caches (useful for testing)
     */
    clearCaches(): void {
        this.jidToPersonCache.clear();
        this.personToJidCache.clear();
    }

    /**
     * Bulk update contacts from WhatsApp contact list
     * Processes in parallel with concurrency limit
     * Note: This syncs contacts without chat context, so all contacts are imported
     */
    async syncContacts(contacts: WhatsAppContact[]): Promise<Map<string, SHA256IdHash<Person>>> {
        const syncStart = performance.now();
        const result = new Map<string, SHA256IdHash<Person>>();

        console.log(`[BaileysContactMapper] Starting sync of ${contacts.length} contacts...`);

        // Build phone index once before processing
        await this.buildPhoneIndex();

        // Process in parallel batches
        const BATCH_SIZE = 10;
        let batchNum = 0;
        for (let i = 0; i < contacts.length; i += BATCH_SIZE) {
            const batchStart = performance.now();
            batchNum++;
            const batch = contacts.slice(i, i + BATCH_SIZE);
            const promises = batch.map(async (contact) => {
                try {
                    // No chatJid context for bulk sync - creates contacts
                    const personId = await this.mapContact(contact);
                    return personId ? { jid: contact.jid, personId } : null;
                } catch (error) {
                    console.error(`[BaileysContactMapper] Failed to map contact ${contact.jid}:`, error);
                    return null;
                }
            });

            const results = await Promise.all(promises);
            for (const r of results) {
                if (r) result.set(r.jid, r.personId);
            }
            recordTiming('syncContacts.batch', performance.now() - batchStart);

            // Log progress every 10 batches
            if (batchNum % 10 === 0) {
                console.log(`[BaileysContactMapper] Progress: ${Math.min(i + BATCH_SIZE, contacts.length)}/${contacts.length} contacts`);
            }
        }

        const totalMs = performance.now() - syncStart;
        recordTiming('syncContacts.total', totalMs);
        console.log(`[BaileysContactMapper] Sync complete: ${result.size} contacts in ${totalMs.toFixed(1)}ms (${(totalMs / Math.max(result.size, 1)).toFixed(2)}ms/contact)`);

        // Print detailed timing breakdown
        printContactTimings();

        return result;
    }
}
