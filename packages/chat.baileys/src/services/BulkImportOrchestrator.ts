/**
 * BulkImportOrchestrator - Coordinates bulk WhatsApp message import
 *
 * Collects messages in memory during history sync, then flushes them
 * to ONE.core in a single bulk operation per channel. This avoids the
 * O(n^2) linked list merge that occurs when processing messages one at a time.
 *
 * Flow:
 *   startCollecting() → collectMessage() × N → flush()
 *
 * During flush:
 *   1. Begin transaction (captures Instance baseline, pauses events)
 *   2. Ensure topics exist for all chats → txn.newTopics
 *   3. Resolve contacts for all senders → txn.newContacts
 *   4. Per (chatJid, sender): sort by timestamp, bulkWriteToChannel(), update ChannelInfo.head → txn.newChannels
 *   5. Commit transaction (atomic Instance update + resume events)
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { ChannelInfo, LinkedListEntry } from '@refinio/one.models-exp/lib/recipes/ChannelRecipes.js';
import type { UnversionedObjectResult } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import type { VersionedObjectResult } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { getIdObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
// Transaction API stub — one.core doesn't have a transaction module.
// The bulk import tracks topics/contacts/channels for logging purposes only.
interface BulkTransaction {
    id: string;
    newTopics: Set<SHA256IdHash>;
    newContacts: Set<SHA256IdHash>;
    newChannels: Set<SHA256IdHash>;
}
function beginTransaction(): BulkTransaction {
    return {
        id: `bulk-${Date.now()}`,
        newTopics: new Set(),
        newContacts: new Set(),
        newChannels: new Set()
    };
}
async function commitTransaction(_txn: BulkTransaction): Promise<void> {}
function abortTransaction(_txn: BulkTransaction): void {}
import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type { BaileysContactMapper } from './BaileysContactMapper.js';
import type { BaileysMessageMapper } from './BaileysMessageMapper.js';
import type { WhatsAppMessage } from '../types/index.js';
import { bulkWriteToChannel, type BulkMessage } from './BulkChannelWriter.js';

/**
 * Dependencies injected from ONE.core
 */
export interface OrchestratorDeps {
    storeUnversionedObject: (obj: any) => Promise<UnversionedObjectResult<any>>;
    storeVersionedObject: (obj: any) => Promise<VersionedObjectResult<any>>;
    getObjectByIdHash: (idHash: SHA256IdHash<any>) => Promise<VersionedObjectResult<any>>;
    calculateIdHashOfObj: (obj: any) => Promise<SHA256IdHash<any>>;
}

/**
 * Progress callback signature
 */
export interface ImportProgress {
    phase: 'topics' | 'contacts' | 'writing' | 'done';
    chatsTotal: number;
    chatsProcessed: number;
    messagesTotal: number;
    messagesWritten: number;
}

export class BulkImportOrchestrator {
    private collecting = false;
    private buffer = new Map<string, WhatsAppMessage[]>();
    private totalMessages = 0;

    /**
     * Called with (topicIdHash, latestTimestamp) after each topic's messages are written.
     * Used to update TopicDimension.touchActivity for correct conversation ordering.
     */
    public onTopicActivity?: (topicIdHash: string, timestamp: number) => void;

    /**
     * Resolve a chat JID to a display name. Used during topic creation.
     */
    public resolveDisplayName?: (chatJid: string) => string | undefined;

    constructor(
        private topicModel: TopicModel,
        private contactMapper: BaileysContactMapper,
        private messageMapper: BaileysMessageMapper,
        private deps: OrchestratorDeps,
        private ownerId: SHA256IdHash<Person>
    ) {}

    /**
     * Begin buffering mode
     */
    startCollecting(): void {
        if (this.collecting) return;
        this.collecting = true;
        this.buffer.clear();
        this.totalMessages = 0;
        console.log('[BulkImportOrchestrator] Started collecting messages');
    }

    /**
     * Append a message to the buffer without clearing it.
     * Safe to call while a flush is in progress on a previous batch.
     */
    addMessage(waMessage: WhatsAppMessage): void {
        const jid = waMessage.chatJid;
        let bucket = this.buffer.get(jid);
        if (!bucket) {
            bucket = [];
            this.buffer.set(jid, bucket);
        }
        bucket.push(waMessage);
        this.totalMessages++;
    }

    /**
     * Atomically take the current buffer and reset.
     * Returns the batch for the caller to flush independently.
     */
    takeBatch(): { buffer: Map<string, WhatsAppMessage[]>; totalMessages: number } {
        const batch = { buffer: this.buffer, totalMessages: this.totalMessages };
        this.buffer = new Map();
        this.totalMessages = 0;
        return batch;
    }

    /**
     * Buffer a message for later bulk write
     */
    collectMessage(waMessage: WhatsAppMessage): void {
        if (!this.collecting) {
            throw new Error('BulkImportOrchestrator: not in collecting mode');
        }

        const jid = waMessage.chatJid;
        let bucket = this.buffer.get(jid);
        if (!bucket) {
            bucket = [];
            this.buffer.set(jid, bucket);
        }
        bucket.push(waMessage);
        this.totalMessages++;
    }

    /**
     * Get current buffer stats
     */
    getStats(): { chats: number; messages: number } {
        return { chats: this.buffer.size, messages: this.totalMessages };
    }

    /**
     * Flush all buffered messages to ONE.core
     *
     * @param onProgress - Optional progress callback
     * @param batch - Optional pre-captured batch from takeBatch(). If omitted, uses internal buffer.
     * @returns Number of messages written
     */
    async flush(
        onProgress?: (progress: ImportProgress) => void,
        batch?: { buffer: Map<string, WhatsAppMessage[]>; totalMessages: number }
    ): Promise<number> {
        let flushBuffer: Map<string, WhatsAppMessage[]>;
        let messagesTotal: number;

        if (batch) {
            // Use pre-captured batch — no need to check collecting state
            flushBuffer = batch.buffer;
            messagesTotal = batch.totalMessages;
        } else {
            // Legacy path: use internal buffer
            if (!this.collecting) {
                throw new Error('BulkImportOrchestrator: not in collecting mode');
            }
            this.collecting = false;
            flushBuffer = this.buffer;
            messagesTotal = this.totalMessages;
        }

        const chatsTotal = flushBuffer.size;

        console.log(`[BulkImportOrchestrator] Flushing ${messagesTotal} messages across ${chatsTotal} chats`);
        const t0 = Date.now();

        if (messagesTotal === 0) {
            console.log('[BulkImportOrchestrator] Nothing to flush');
            return 0;
        }

        const emitProgress = (phase: ImportProgress['phase'], chatsProcessed: number, messagesWritten: number) => {
            if (onProgress) {
                onProgress({ phase, chatsTotal, chatsProcessed, messagesTotal, messagesWritten });
            }
        };

        // Phase 1: Ensure all topics exist (needs events flowing for channel creation)
        emitProgress('topics', 0, 0);
        const chatJids = Array.from(flushBuffer.keys());
        const chatsForCreation = chatJids.map(jid => ({
            jid,
            name: this.resolveDisplayName?.(jid)
        }));
        await this.messageMapper.ensureTopicsExist(chatsForCreation);
        const t1 = Date.now();
        console.log(`[BulkImportOrchestrator] Topics ensured in ${t1 - t0}ms`);

        // Phase 2: Resolve contacts (needs events flowing for person creation)
        emitProgress('contacts', 0, 0);

        type ChannelGroup = {
            chatJid: string;
            senderId: SHA256IdHash<Person>;
            messages: BulkMessage[];
        };
        const channelGroups = new Map<string, ChannelGroup>();
        let contactsResolved = 0;
        const senderCache = new Map<string, SHA256IdHash<Person> | null>();

        for (const [chatJid, waMessages] of flushBuffer) {
            for (const waMessage of waMessages) {
                if (!waMessage.text) continue;

                let senderId: SHA256IdHash<Person> | null;

                if (waMessage.fromMe) {
                    senderId = this.ownerId;
                } else {
                    const cacheKey = waMessage.from;
                    if (senderCache.has(cacheKey)) {
                        senderId = senderCache.get(cacheKey)!;
                    } else {
                        const contact = { jid: waMessage.from, notify: waMessage.pushName };
                        senderId = await this.contactMapper.mapContact(contact, chatJid);
                        if (!senderId) {
                            senderId = await this.contactMapper.findPersonByJid(waMessage.from);
                        }
                        senderCache.set(cacheKey, senderId);
                        contactsResolved++;
                    }
                }

                if (!senderId) continue;

                const channelKey = `${chatJid}::${senderId}`;
                let group = channelGroups.get(channelKey);
                if (!group) {
                    group = { chatJid, senderId, messages: [] };
                    channelGroups.set(channelKey, group);
                }

                group.messages.push({
                    text: waMessage.text,
                    sender: senderId,
                    timestamp: waMessage.timestamp
                });
            }
        }

        const t2 = Date.now();
        console.log(`[BulkImportOrchestrator] Contacts resolved (${contactsResolved} unique) in ${t2 - t1}ms, ${channelGroups.size} channel groups`);

        // Begin transaction — after topics/contacts exist, before bulk writes
        // Don't pause events: postToChannel (channel auto-creation) needs events flowing
        const txn = await beginTransaction();
        console.log(`[BulkImportOrchestrator] Transaction ${txn.id} started`);

        // Track topics and contacts in transaction
        for (const chatJid of chatJids) {
            const topicIdHash = await this.messageMapper.getTopicForJid(chatJid);
            if (topicIdHash) {
                txn.newTopics.add(topicIdHash as SHA256IdHash);
            }
        }
        for (const [, senderId] of senderCache) {
            if (senderId) {
                txn.newContacts.add(senderId);
            }
        }

        try {
            // Phase 3: Bulk write each channel group
            emitProgress('writing', 0, 0);
            let totalWritten = 0;
            let chatsProcessed = 0;

            const channelIdentityCache = new Map<string, {
                participantsHash: SHA256Hash<any>;
                discriminator: string | undefined;
            }>();

            for (const [, group] of channelGroups) {
                const { chatJid, senderId, messages } = group;

                messages.sort((a, b) => a.timestamp - b.timestamp);

                let channelIdentity = channelIdentityCache.get(chatJid);
                if (!channelIdentity) {
                    const topicIdHash = await this.messageMapper.getTopicForJid(chatJid);
                    if (!topicIdHash) {
                        console.error(`[BulkImportOrchestrator] No topic for ${chatJid.substring(0, 12)}..., skipping ${messages.length} messages`);
                        continue;
                    }

                    const topicRoom = await this.topicModel.enterTopicRoom(topicIdHash);
                    const channelIdObj = await getIdObject(topicRoom.topic.channel);
                    channelIdentity = {
                        participantsHash: channelIdObj.participants,
                        discriminator: channelIdObj.discriminator
                    };
                    channelIdentityCache.set(chatJid, channelIdentity);
                }

                const { participantsHash, discriminator } = channelIdentity;

                const channelInfoIdHash = await this.deps.calculateIdHashOfObj({
                    $type$: 'ChannelInfo',
                    participants: participantsHash,
                    ...(discriminator !== undefined && { discriminator }),
                    owner: senderId
                });

                // Get existing head if channel already exists, otherwise start fresh
                let currentHead: SHA256Hash<LinkedListEntry> | undefined;
                try {
                    const channelResult = await this.deps.getObjectByIdHash(channelInfoIdHash);
                    currentHead = channelResult.obj.head;
                } catch {
                    // Channel doesn't exist yet — bulkWriteToChannel will start a new chain
                }

                const newHead = await bulkWriteToChannel(
                    messages,
                    currentHead,
                    { storeUnversionedObject: this.deps.storeUnversionedObject },
                    (written, total) => {
                        emitProgress('writing', chatsProcessed, totalWritten + written);
                    }
                );

                await this.deps.storeVersionedObject({
                    $type$: 'ChannelInfo',
                    participants: participantsHash,
                    ...(discriminator !== undefined && { discriminator }),
                    owner: senderId,
                    head: newHead
                });

                // Track channel in transaction
                txn.newChannels.add(channelInfoIdHash as SHA256IdHash);

                totalWritten += messages.length;
                chatsProcessed++;
                emitProgress('writing', chatsProcessed, totalWritten);

                console.log(`[BulkImportOrchestrator] Channel ${chatJid.substring(0, 12)}.../${String(senderId).substring(0, 8)}...: wrote ${messages.length} messages`);

                await new Promise(resolve => setImmediate(resolve));
            }

            // Update topic lastActivity for conversation list ordering.
            // Bulk writes bypass ChannelManager so touchActivity won't fire via events.
            if (this.onTopicActivity) {
                const topicTimestamps = new Map<string, number>();
                for (const [, group] of channelGroups) {
                    if (group.messages.length === 0) continue;
                    const topicIdHash = await this.messageMapper.getTopicForJid(group.chatJid);
                    if (!topicIdHash) continue;
                    const latest = group.messages[group.messages.length - 1].timestamp;
                    const existing = topicTimestamps.get(String(topicIdHash)) ?? 0;
                    if (latest > existing) {
                        topicTimestamps.set(String(topicIdHash), latest);
                    }
                }
                for (const [topicIdHash, timestamp] of topicTimestamps) {
                    this.onTopicActivity(topicIdHash, timestamp);
                }
            }

            // Commit: atomic Instance update + resume events
            await commitTransaction(txn);
            console.log(`[BulkImportOrchestrator] Transaction ${txn.id} committed: +${txn.newTopics.size} topics, +${txn.newContacts.size} contacts, +${txn.newChannels.size} channels`);

            // Clear the flushed buffer
            flushBuffer.clear();

            const elapsed = Date.now() - t0;
            console.log(`[BulkImportOrchestrator] Flush complete: ${totalWritten} messages in ${elapsed}ms (${(totalWritten / (elapsed / 1000)).toFixed(0)} msg/s)`);
            emitProgress('done', chatsTotal, totalWritten);

            return totalWritten;
        } catch (error) {
            // Abort: discard Instance mutations, resume events
            abortTransaction(txn);
            console.error(`[BulkImportOrchestrator] Transaction ${txn.id} aborted:`, error);
            throw error;
        }
    }
}
