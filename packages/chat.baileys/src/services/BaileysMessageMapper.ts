/**
 * BaileysMessageMapper - Bridges WhatsApp messages to TopicModel
 *
 * Handles message routing between WhatsApp chats and ONE.core Topics.
 * Creates new topics for WA chats and posts incoming messages to channels.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { Topic } from '@refinio/one.models-exp/lib/recipes/ChatRecipes.js';
import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type { BaileysContactMapper } from './BaileysContactMapper.js';
import type { WhatsAppChatPreferenceService } from './WhatsAppChatPreferenceService.js';
import type { WhatsAppMessage } from '../types/index.js';
import type { WhatsAppTopicMapping } from '../recipes/WhatsAppTopicMappingRecipe.js';

/**
 * Dependencies for ONE.core storage operations
 */
export interface MessageMapperDeps {
    /** Store a versioned object */
    storeVersionedObject: (obj: any) => Promise<{ hash: SHA256Hash<any>; idHash: SHA256IdHash<any> }>;
    /** Get object by ID hash */
    getObjectByIdHash: (idHash: SHA256IdHash<any>) => Promise<{ obj: any } | undefined>;
    /** Calculate ID hash */
    calculateIdHashOfObj: (obj: any) => Promise<SHA256IdHash<any>>;
}

/**
 * BaileysMessageMapper handles message routing
 */
export class BaileysMessageMapper {
    private topicModel: TopicModel;
    private channelManager: ChannelManager;
    private contactMapper: BaileysContactMapper;
    private chatPreferenceService?: WhatsAppChatPreferenceService;
    private deps: MessageMapperDeps;
    private ownerId: SHA256IdHash<Person>;

    // Cache chat JID -> Topic ID Hash mappings
    private jidToTopicCache = new Map<string, SHA256IdHash<Topic>>();
    // Reverse cache for sending
    private topicToJidCache = new Map<SHA256IdHash<Topic>, string>();

    // Cache TopicRoom instances to avoid repeated storage lookups during bulk import
    private topicRoomCache = new Map<string, any>();

    // Message counter for log throttling
    private messageCount = 0;

    // Callback for new topic creation (set by BaileysModule)
    public onNewTopic?: (topicId: string) => void;

    constructor(
        topicModel: TopicModel,
        channelManager: ChannelManager,
        contactMapper: BaileysContactMapper,
        deps: MessageMapperDeps,
        ownerId: SHA256IdHash<Person>
    ) {
        this.topicModel = topicModel;
        this.channelManager = channelManager;
        this.contactMapper = contactMapper;
        this.deps = deps;
        this.ownerId = ownerId;
    }

    /**
     * Set the chat preference service for tracking chat preferences
     */
    setChatPreferenceService(service: WhatsAppChatPreferenceService): void {
        this.chatPreferenceService = service;
    }

    /**
     * Pre-create topics for a batch of discovered chats.
     * Returns the number of newly created topics.
     */
    async ensureTopicsExist(chats: Array<{ jid: string; name?: string }>): Promise<number> {
        let created = 0;
        for (const chat of chats) {
            const normalizedJid = this.normalizeJid(chat.jid);
            // Skip if already cached
            if (this.jidToTopicCache.has(normalizedJid)) continue;
            // getOrCreateTopic handles storage check + creation
            await this.getOrCreateTopic(chat.jid, chat.name);
            created++;
        }
        return created;
    }

    /**
     * Check if a JID is a group chat
     */
    private isGroupChat(jid: string): boolean {
        return jid.endsWith('@g.us');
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
     * Get or create a Topic for a WhatsApp chat
     */
    async getOrCreateTopic(chatJid: string, chatName?: string): Promise<SHA256IdHash<Topic>> {
        // Normalize JID to avoid duplicates from device suffixes
        const normalizedJid = this.normalizeJid(chatJid);

        // Check cache first
        if (this.jidToTopicCache.has(normalizedJid)) {
            return this.jidToTopicCache.get(normalizedJid)!;
        }

        const t0 = Date.now();

        // Ensure chat preference exists (creates with importContacts: false if missing)
        const isGroup = this.isGroupChat(chatJid);
        if (this.chatPreferenceService) {
            await this.chatPreferenceService.ensurePreference(chatJid, chatName, isGroup);
        }

        // Check for existing mapping in storage (use normalized JID)
        const existingMapping = await this.findTopicMapping(normalizedJid);
        const t1 = Date.now();

        if (existingMapping) {
            this.jidToTopicCache.set(normalizedJid, existingMapping.topicIdHash);
            this.topicToJidCache.set(existingMapping.topicIdHash, normalizedJid);
            console.log(`[BaileysMessageMapper] getOrCreateTopic cache-miss findMapping=${t1-t0}ms (found)`);
            return existingMapping.topicIdHash;
        }

        // Create new topic

        let topicIdHash: SHA256IdHash<Topic>;

        if (isGroup) {
            topicIdHash = await this.createGroupTopic(chatJid, chatName || 'WhatsApp Group');
        } else {
            // Compute deterministic Person ID from phone number (same as contactMapper)
            const normalizedJid = this.normalizeJid(chatJid);
            const phoneNumber = normalizedJid.split('@')[0];
            const personId = await this.deps.calculateIdHashOfObj({
                $type$: 'Person', email: `${phoneNumber}@lama.one`
            }) as SHA256IdHash<Person>;
            topicIdHash = await this.createP2PTopic(personId);
        }
        const t2 = Date.now();

        // Save mapping (use normalized JID)
        await this.saveTopicMapping(normalizedJid, topicIdHash, chatName, isGroup);
        const t3 = Date.now();

        // Update caches (use normalized JID)
        this.jidToTopicCache.set(normalizedJid, topicIdHash);
        this.topicToJidCache.set(topicIdHash, normalizedJid);

        console.log(`[BaileysMessageMapper] getOrCreateTopic NEW findMapping=${t1-t0}ms create=${t2-t1}ms save=${t3-t2}ms`);

        // Notify that a new topic was created (for UI refresh)
        if (this.onNewTopic) {
            this.onNewTopic(topicIdHash);
        }

        return topicIdHash;
    }

    /**
     * Find existing topic mapping by JID
     */
    private async findTopicMapping(chatJid: string): Promise<WhatsAppTopicMapping | null> {
        try {
            // Only chatJid is an isId field — other fields are ignored by calculateIdHashOfObj
            const idHash = await this.deps.calculateIdHashOfObj({
                $type$: 'WhatsAppTopicMapping',
                chatJid
            } as WhatsAppTopicMapping);
            const result = await this.deps.getObjectByIdHash(idHash);

            if (result && result.obj) {
                return result.obj as WhatsAppTopicMapping;
            }
        } catch {
            // Mapping not found
        }
        return null;
    }

    /**
     * Save a topic mapping
     */
    private async saveTopicMapping(
        chatJid: string,
        topicIdHash: SHA256IdHash<Topic>,
        chatName: string | undefined,
        isGroup: boolean
    ): Promise<void> {
        const mapping: WhatsAppTopicMapping = {
            $type$: 'WhatsAppTopicMapping',
            chatJid,
            topicIdHash,
            chatName,
            isGroup,
            updatedAt: Date.now()
        };

        await this.deps.storeVersionedObject(mapping);
        console.log(`[BaileysMessageMapper] Saved topic mapping: ${chatJid.substring(0, 12)}... -> ${topicIdHash.substring(0, 8)}...`);
    }

    /**
     * Create a P2P topic with a contact
     */
    private async createP2PTopic(contactPersonId: SHA256IdHash<Person>): Promise<SHA256IdHash<Topic>> {
        // Use TopicModel's built-in P2P topic creation
        const topic = await this.topicModel.createOneToOneTopic(this.ownerId, contactPersonId);
        const topicIdHash = await this.deps.calculateIdHashOfObj(topic);
        return topicIdHash as SHA256IdHash<Topic>;
    }

    /**
     * Create a group topic (placeholder for now)
     */
    private async createGroupTopic(chatJid: string, name: string): Promise<SHA256IdHash<Topic>> {
        // For groups, create a topic with just the owner initially
        // Members will be added as messages come in
        // Use the chat JID as a stable identifier
        const topic = await this.topicModel.createTopic(name, [this.ownerId]);
        const topicIdHash = await this.deps.calculateIdHashOfObj(topic);
        return topicIdHash as SHA256IdHash<Topic>;
    }

    /**
     * Create a placeholder topic for unmapped contacts
     */
    private async createPlaceholderTopic(chatJid: string, name?: string): Promise<SHA256IdHash<Topic>> {
        // Create a topic with just the owner
        // The contact will be added when they're mapped
        const displayName = name || chatJid.split('@')[0];
        const topic = await this.topicModel.createTopic(displayName, [this.ownerId]);
        const topicIdHash = await this.deps.calculateIdHashOfObj(topic);
        return topicIdHash as SHA256IdHash<Topic>;
    }

    /**
     * Map an incoming WhatsApp message to ONE.core
     *
     * 1. Get/create topic for the chat
     * 2. Map the sender to a Person
     * 3. Post the message to the topic's channel
     */
    async mapIncomingMessage(waMessage: WhatsAppMessage): Promise<void> {
        const { id, from, chatJid, text, timestamp, fromMe, pushName } = waMessage;
        const t0 = Date.now();

        // Drop messages from chats where enabled === false
        if (this.chatPreferenceService) {
            const shouldImport = await this.chatPreferenceService.shouldImport(chatJid);
            if (!shouldImport) return;
        }

        // Always ensure topic exists (even for non-text messages)
        const t1 = Date.now();
        const topicIdHash = await this.getOrCreateTopic(chatJid, pushName);
        const t2 = Date.now();

        // Skip posting for messages without text content
        if (!text) {
            return;
        }

        // Determine the sender
        let senderId: SHA256IdHash<Person> | null;
        if (fromMe) {
            senderId = this.ownerId;
        } else {
            // Map the sender contact, passing chatJid for preference checking
            const contact = {
                jid: from,
                notify: pushName
            };
            senderId = await this.contactMapper.mapContact(contact, chatJid);

            // If senderId is null, contact creation was blocked by preference
            // Use ownerId as fallback to still store the message (but not create contact)
            if (!senderId) {
                console.log(`[BaileysMessageMapper] Contact import disabled for chat ${chatJid.substring(0, 12)}..., message from ${from.substring(0, 12)}...`);
                // We still want to store the message, use a fallback approach
                // Check if contact already exists (without creating)
                senderId = await this.contactMapper.findPersonByJid(from);
                if (!senderId) {
                    // No existing contact and import disabled - skip message
                    console.log(`[BaileysMessageMapper] Skipping message from unknown contact (import disabled)`);
                    return;
                }
            }
        }
        const t3 = Date.now();

        // Post the message to the topic
        try {
            // Cache TopicRoom to avoid repeated storage lookups during bulk import
            const topicKey = topicIdHash as string;
            let topicRoom = this.topicRoomCache.get(topicKey);
            if (!topicRoom) {
                topicRoom = await this.topicModel.enterTopicRoom(topicIdHash);
                this.topicRoomCache.set(topicKey, topicRoom);
            }
            const t4 = Date.now();
            // Post with senderId as author and channelOwner (peer owns their channel)
            await topicRoom.sendMessage(text, senderId, senderId);
            const t5 = Date.now();

            this.messageCount++;
            // Only log every 100th message or when total time exceeds 200ms
            if (this.messageCount % 100 === 0 || (t5 - t0) > 200) {
                console.log(`[BaileysMessageMapper] msg #${this.messageCount} ${id.substring(0, 6)} total=${t5-t0}ms topic=${t2-t1}ms contact=${t3-t2}ms enterRoom=${t4-t3}ms send=${t5-t4}ms`);
            }
        } catch (error) {
            console.error(`[BaileysMessageMapper] Failed to post message to topic:`, error);
            throw error;
        }
    }

    /**
     * Get WhatsApp JID for a topic
     */
    async getJidForTopic(topicIdHash: SHA256IdHash<Topic>): Promise<string | null> {
        // Check cache
        if (this.topicToJidCache.has(topicIdHash)) {
            return this.topicToJidCache.get(topicIdHash)!;
        }

        // Search all mappings (this is inefficient, but works for now)
        // In production, you'd want a reverse index
        return null;
    }

    /**
     * Check if a topic is from WhatsApp (based on cache)
     * Note: Only checks in-memory cache, not storage
     */
    isWhatsAppTopic(topicIdHash: SHA256IdHash<Topic>): boolean {
        return this.topicToJidCache.has(topicIdHash);
    }

    /**
     * Get all known WhatsApp topic IDs (from cache)
     */
    getAllWhatsAppTopicIds(): SHA256IdHash<Topic>[] {
        return Array.from(this.topicToJidCache.keys());
    }

    /**
     * Get all known chat JIDs with their topic mappings (from cache)
     */
    getAllKnownChats(): Array<{ chatJid: string; topicIdHash: SHA256IdHash<Topic>; isGroup: boolean }> {
        return Array.from(this.jidToTopicCache.entries()).map(([chatJid, topicIdHash]) => ({
            chatJid,
            topicIdHash,
            isGroup: chatJid.endsWith('@g.us')
        }));
    }

    /**
     * Get topic ID hash for a chat JID
     */
    async getTopicForJid(chatJid: string): Promise<SHA256IdHash<Topic> | null> {
        // Normalize JID to avoid duplicates from device suffixes
        const normalizedJid = this.normalizeJid(chatJid);

        // Check cache
        if (this.jidToTopicCache.has(normalizedJid)) {
            return this.jidToTopicCache.get(normalizedJid)!;
        }

        // Check storage
        const mapping = await this.findTopicMapping(normalizedJid);
        if (mapping) {
            this.jidToTopicCache.set(normalizedJid, mapping.topicIdHash);
            this.topicToJidCache.set(mapping.topicIdHash, normalizedJid);
            return mapping.topicIdHash;
        }

        return null;
    }

    /**
     * Clear caches (useful for testing)
     */
    clearCaches(): void {
        this.jidToTopicCache.clear();
        this.topicToJidCache.clear();
        this.topicRoomCache.clear();
    }

    /**
     * Update a topic's display name when we learn a contact's name
     *
     * This is called when contact info arrives with a proper name after
     * a topic was created with just a phone number.
     *
     * @param chatJid - The WhatsApp chat JID
     * @param displayName - The new display name to set
     * @returns true if the topic was updated, false if not found or no change needed
     */
    async updateTopicDisplayName(chatJid: string, displayName: string): Promise<boolean> {
        // Normalize JID to avoid duplicates from device suffixes
        const normalizedJid = this.normalizeJid(chatJid);
        console.log(`[BaileysMessageMapper] updateTopicDisplayName called: jid=${normalizedJid.substring(0, 15)}..., name=${displayName}`);

        // Skip groups - they have their own names
        if (this.isGroupChat(normalizedJid)) {
            console.log(`[BaileysMessageMapper] updateTopicDisplayName: skipping group chat`);
            return false;
        }

        // Find the topic for this JID
        const topicIdHash = await this.getTopicForJid(normalizedJid);
        if (!topicIdHash) {
            console.log(`[BaileysMessageMapper] updateTopicDisplayName: no topic found for JID`);
            return false;
        }

        try {
            // Get the current topic
            const result = await this.deps.getObjectByIdHash(topicIdHash);
            if (!result || !result.obj) {
                return false;
            }

            const topic = result.obj as Topic;

            // Skip if already has a proper name (not just a phone number or empty)
            const currentName = topic.displayName ?? topic.originalName ?? '';
            if (currentName) {
                const looksLikePhoneNumber = /^\+?\d+$/.test(currentName.replace(/[\s-]/g, ''));
                if (!looksLikePhoneNumber) {
                    return false;
                }
            }

            // Update the displayName
            const updatedTopic: Topic = {
                ...topic,
                displayName
            };

            await this.deps.storeVersionedObject(updatedTopic);
            console.log(`[BaileysMessageMapper] Updated topic displayName: ${currentName} -> ${displayName}`);

            // Also update the mapping's chatName for consistency
            await this.saveTopicMapping(normalizedJid, topicIdHash, displayName, false);

            return true;
        } catch (error) {
            console.error(`[BaileysMessageMapper] Failed to update topic displayName:`, error);
            return false;
        }
    }
}
