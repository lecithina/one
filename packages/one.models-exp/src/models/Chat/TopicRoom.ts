import type {SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {SHA256Hash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {ChannelInfo} from '../../recipes/ChannelRecipes.js';
import type {
    ChatMessage as OneChatMessage,
    ChatAttachment,
    Topic
} from '../../recipes/ChatRecipes.js';
import type ChannelManager from '../ChannelManager.js';
import type {ObjectData, RawChannelEntry} from '../ChannelManager.js';
import type {HashGroup, Person} from '@refinio/one.core-exp/lib/recipes.js';
import {OEvent} from '../../misc/OEvent.js';
import {storeUnversionedObject} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import {storeFileWithBlobDescriptor} from '../../misc/storeFileWithBlobDescriptor.js';
import type {BlobDescriptor} from '../../recipes/BlobRecipes.js';
import type LeuteModel from '../Leute/LeuteModel.js';
import {getObject, getObjectWithType} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import {getIdObject, getObjectByIdHash} from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import {createAccess} from '@refinio/one.core-exp/lib/access.js';
import {SET_ACCESS_MODE} from '@refinio/one.core-exp/lib/storage-base-common.js';
import {objectEvents} from '../../misc/ObjectEventDispatcher.js';
import {calculateIdHashOfObj} from '@refinio/one.core-exp/lib/util/object.js';

/**
 * Event payload for composing state changes.
 */
export interface ComposingChangedEvent {
    personId: SHA256IdHash<Person>;
    isComposing: boolean;
    timestamp?: number;
}

/**
 * Grant access to all participants individually for CHUM sync.
 */
async function grantAccessToParticipants(
    participants: SHA256IdHash<Person>[],
    objectHashes: SHA256Hash<any>[]
): Promise<void> {
    if (participants.length === 0 || objectHashes.length === 0) return;
    await createAccess(
        objectHashes.flatMap(object =>
            participants.map(person => ({
                object,
                person: [person],
                hashGroup: [] as SHA256Hash<HashGroup<Person>>[],
                mode: SET_ACCESS_MODE.ADD
            }))
        )
    );
}

// TopicRoom now uses the ONE ChatMessage directly (no override needed)
export type {OneChatMessage as ChatMessage};

export default class TopicRoom {
    /**
     * Notify the user whenever a new chat message is received.
     */
    public onNewMessageReceived: OEvent<() => void> = new OEvent<() => void>();

    /**
     * Notify when composing state changes (someone starts/stops typing).
     * Payload includes personId, isComposing, and timestamp.
     */
    public onComposingChanged: OEvent<(event: ComposingChangedEvent) => void> = new OEvent<(event: ComposingChangedEvent) => void>();

    public topic: Topic;

    /** cache the last timestamp for queried messages **/
    private dateOfLastQueriedMessage: Date | undefined = undefined;

    private channelDisconnect: (() => void) | undefined;
    private topicVersionDisconnect: (() => void) | undefined;

    private channelManager: ChannelManager;
    private leuteModel: LeuteModel;

    /** Track previous composing state to detect changes */
    private previousComposing: Map<SHA256IdHash<Person>, number> = new Map();

    /** Cached participants hash for posting to channel */
    private cachedParticipantsHash: SHA256Hash<HashGroup<Person>> | undefined = undefined;
    /** Cached discriminator for multi-topic support */
    private cachedDiscriminator: string | undefined = undefined;
    /** Cached owner (topic creator) - all participants post to this shared channel */
    private cachedOwner: SHA256IdHash<Person> | undefined = undefined;
    private channelInfoLoaded: boolean = false;

    constructor(topic: Topic, channelManager: ChannelManager, leuteModel: LeuteModel) {
        this.topic = topic;
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;

        // Initialize previous composing state from topic
        if (topic.composing) {
            this.previousComposing = new Map(topic.composing);
        }

        this.onNewMessageReceived.onListen(() => {
            if (this.onNewMessageReceived.listenerCount() === 0) {
                this.channelDisconnect = this.channelManager.onUpdated(
                    this.emitNewMessageEvent.bind(this)
                );
            }
        });
        this.onNewMessageReceived.onStopListen(() => {
            if (
                this.onNewMessageReceived.listenerCount() === 0 &&
                this.channelDisconnect !== undefined
            ) {
                this.channelDisconnect();
            }
        });

        // Lazy subscription for composing changes
        this.onComposingChanged.onListen(() => {
            if (this.onComposingChanged.listenerCount() === 0) {
                this.topicVersionDisconnect = objectEvents.onNewVersion(
                    this.handleTopicVersionChange.bind(this),
                    'TopicRoom: composing changes',
                    'Topic'
                );
            }
        });
        this.onComposingChanged.onStopListen(() => {
            if (
                this.onComposingChanged.listenerCount() === 0 &&
                this.topicVersionDisconnect !== undefined
            ) {
                this.topicVersionDisconnect();
                this.topicVersionDisconnect = undefined;
            }
        });
    }

    /**
     * Load and cache ChannelInfo properties (participants and discriminator).
     * Uses getIdObject since we only need ID properties.
     */
    private async loadChannelInfo(): Promise<void> {
        if (!this.channelInfoLoaded) {
            // Use getIdObject since we only need participants and discriminator (ID properties)
            // When Topic is synced via CHUM, ChannelInfo may only exist as ID object
            const channelInfo = await getIdObject(this.topic.channel);
            this.cachedParticipantsHash = channelInfo.participants;
            this.cachedDiscriminator = channelInfo.discriminator;
            this.channelInfoLoaded = true;
        }
    }

    /**
     * Get the participants hash for this topic's channel.
     * Loads and caches the ChannelInfo if not already cached.
     */
    private async getParticipantsHash(): Promise<SHA256Hash<HashGroup<Person>>> {
        await this.loadChannelInfo();
        return this.cachedParticipantsHash!;
    }

    /**
     * Get the discriminator for this topic's channel.
     * Loads and caches the ChannelInfo if not already cached.
     */
    private async getDiscriminator(): Promise<string | undefined> {
        await this.loadChannelInfo();
        return this.cachedDiscriminator;
    }

    /**
     * Get the channel owner for posting messages.
     * All participants post to the same shared channel (owner: undefined).
     * Messages are distinguished by the sender field in ChatMessage.
     */
    private getChannelOwner(_author: SHA256IdHash<Person>): SHA256IdHash<Person> | undefined {
        return undefined;
    }

    /**
     * Iterator to retrieve page-sized messages from this topic's channel.
     * Uses discriminator to ensure messages are from this specific topic.
     * @param count
     */
    async *retrieveMessagesIterator(
        count: number = 25
    ): AsyncGenerator<ObjectData<OneChatMessage>[]> {
        let collectedItems = [];

        // Query by participants and discriminator to get messages for this specific topic
        const participantsHash = await this.getParticipantsHash();
        const discriminator = await this.getDiscriminator();
        for await (const entry of this.channelManager.objectIteratorWithType('ChatMessage', {
            participants: participantsHash,
            discriminator
        })) {
            collectedItems.push(entry);
            if (collectedItems.length === count) {
                yield collectedItems;
                collectedItems = [];
            }
        }

        if (collectedItems.length > 0) {
            yield collectedItems;
        }
    }

    /**
     * Retrieves the most recent chat message from this topic's channel.
     * Uses count: 1 to avoid loading all messages - O(1) vs O(M).
     * Returns undefined if no messages exist.
     */
    async getLastMessage(): Promise<ObjectData<OneChatMessage> | undefined> {
        const participantsHash = await this.getParticipantsHash();
        const discriminator = await this.getDiscriminator();

        // Use count: 1 to get only the most recent message (descending order by default)
        const result = await this.channelManager.getObjectsWithType('ChatMessage', {
            participants: participantsHash,
            discriminator,
            count: 1
        });

        // Result is reversed by getObjectsWithType, so first element is oldest
        // But with count: 1 and descending order, we get the newest
        return result.length > 0 ? result[0] : undefined;
    }

    /**
     * Retrieves all chat messages from this topic's channel.
     * Uses discriminator to ensure messages are from this specific topic.
     * Attachments are ChatAttachment objects that reference the actual data (BlobDescriptor, Certificate, etc.).
     * Use getObjectWithType(attachmentHash, 'ChatAttachment') to get metadata,
     * then fetch the actual data using the ChatAttachment.hash if needed.
     */
    async retrieveAllMessages(): Promise<ObjectData<OneChatMessage>[]> {
        // Query by participants and discriminator to get messages for this specific topic
        const start = Date.now();
        const participantsHash = await this.getParticipantsHash();
        const discriminator = await this.getDiscriminator();
        console.log(`[TopicRoom] retrieveAllMessages: got hashes in ${Date.now() - start}ms, participants=${participantsHash?.substring(0, 16)}, discriminator=${discriminator}`);

        const queryStart = Date.now();
        const result = await this.channelManager.getObjectsWithType('ChatMessage', {
            participants: participantsHash,
            discriminator
        });
        console.log(`[TopicRoom] retrieveAllMessages: query took ${Date.now() - queryStart}ms for ${result.length} messages`);
        return result;
    }

    /**
     * Sends the message with hash data in the chat room.
     *
     * @param message - The message text
     * @param attachments - Array of objects with hash and type of ONE objects (BLOB, Certificate, CLOB, etc.)
     * @param author - Message author
     */
    async sendMessageWithAttachmentAsHash(
        message: string,
        attachments: Array<{hash: SHA256Hash; type: string; metadata?: ChatAttachment['metadata']}>,
        author?: SHA256IdHash<Person>,
        channelOwner?: SHA256IdHash<Person>
    ): Promise<void> {
        if (author === undefined) {
            author = await this.leuteModel.myMainIdentity();
        }

        // Create ChatAttachment objects for each attachment
        const chatAttachmentHashes = await Promise.all(
            attachments.map(async att => {
                const chatAttachment: ChatAttachment = {
                    $type$: 'ChatAttachment',
                    hash: att.hash,
                    type: att.type,
                    metadata: att.metadata
                };
                const result = await storeUnversionedObject(chatAttachment);
                return result.hash;
            })
        );

        const participantsHash = await this.getParticipantsHash();
        const discriminator = await this.getDiscriminator();

        // Grant access to attachments for CHUM sync
        if (chatAttachmentHashes.length > 0) {
            const hashGroup = await getObject(participantsHash);
            const participants = Array.from(hashGroup.person) as SHA256IdHash<Person>[];
            const allHashes = [...attachments.map(att => att.hash), ...chatAttachmentHashes];
            await grantAccessToParticipants(participants, allHashes);
        }

        // Use provided channelOwner, or fall back to author
        const actualOwner = channelOwner ?? author;
        await this.channelManager.postToChannel(
            participantsHash,
            {
                $type$: 'ChatMessage',
                text: message,
                sender: author,
                attachments: chatAttachmentHashes
            },
            actualOwner,
            undefined,
            author,
            discriminator
        );
    }

    /**
     * Sends the message with File attachments in the chat room.
     * @param message - Message text
     * @param attachments - Array of File objects to attach
     * @param author - Message author
     * @param channelOwner - Channel owner for this post, defaults to author
     */
    async sendMessageWithAttachmentAsFile(
        message: string,
        attachments: File[],
        author?: SHA256IdHash<Person>,
        channelOwner?: SHA256IdHash<Person>
    ): Promise<void> {
        if (author === undefined) {
            author = await this.leuteModel.myMainIdentity();
        }

        // Store BlobDescriptor objects and wrap in ChatAttachment
        const chatAttachmentHashes = await Promise.all(
            attachments.map(async file => {
                // Store file as BlobDescriptor (contains BLOB hash + metadata)
                const blobDescriptorResult = await storeFileWithBlobDescriptor(file);

                // Create ChatAttachment referencing the BlobDescriptor
                const chatAttachment: ChatAttachment = {
                    $type$: 'ChatAttachment',
                    hash: blobDescriptorResult.hash,
                    type: 'BlobDescriptor',
                    metadata: {
                        name: file.name,
                        mimeType: file.type,
                        size: file.size
                    }
                };
                const result = await storeUnversionedObject(chatAttachment);
                return result.hash;
            })
        );

        const participantsHash = await this.getParticipantsHash();
        const discriminator = await this.getDiscriminator();
        // Use provided channelOwner, or fall back to author
        const actualOwner = channelOwner ?? author;
        await this.channelManager.postToChannel(
            participantsHash,
            {
                $type$: 'ChatMessage',
                text: message,
                sender: author,
                attachments: chatAttachmentHashes
            },
            actualOwner,
            undefined,
            author,
            discriminator
        );
    }

    /**
     * Sends the message with image attachments that have thumbnails.
     * @param message - Message text
     * @param attachments - Array of {original, thumbnail} File pairs
     * @param author - Message author
     * @param channelOwner - Channel owner for this post, defaults to author
     */
    async sendMessageWithThumbnailImageAttachmentAsFile(
        message: string,
        attachments: {original: File; thumbnail: File}[],
        author?: SHA256IdHash<Person>,
        channelOwner?: SHA256IdHash<Person>
    ): Promise<void> {
        if (author === undefined) {
            author = await this.leuteModel.myMainIdentity();
        }

        const chatAttachmentHashes = await Promise.all(
            attachments.map(async data => {
                // Store both files as BlobDescriptors
                const originalBlobDescriptorResult = await storeFileWithBlobDescriptor(data.original);
                const thumbnailBlobDescriptorResult = await storeFileWithBlobDescriptor(data.thumbnail);

                // Create ChatAttachment with thumbnail reference in metadata
                const chatAttachment: ChatAttachment = {
                    $type$: 'ChatAttachment',
                    hash: originalBlobDescriptorResult.hash,
                    type: 'BlobDescriptor',
                    metadata: {
                        name: data.original.name,
                        mimeType: data.original.type,
                        size: data.original.size,
                        thumbnailHash: thumbnailBlobDescriptorResult.hash
                    }
                };
                const result = await storeUnversionedObject(chatAttachment);
                return result.hash;
            })
        );

        const participantsHash = await this.getParticipantsHash();
        const discriminator = await this.getDiscriminator();
        // Use provided channelOwner, or fall back to author
        const actualOwner = channelOwner ?? author;
        await this.channelManager.postToChannel(
            participantsHash,
            {
                $type$: 'ChatMessage',
                text: message,
                sender: author,
                attachments: chatAttachmentHashes
            },
            actualOwner,
            undefined,
            author,
            discriminator
        );
    }

    /**
     * Sends the message in the chat room.
     * Each sender posts to their own channel version (owner = author by default).
     * Messages are distinguished by the sender field in ChatMessage.
     * @param message - The message text
     * @param author - Message author (who sent the message), defaults to myMainIdentity
     * @param channelOwner - Channel owner for this post, defaults to author.
     *                       Critical for AI: AI must post with owner=AI (in HashGroup),
     *                       not host user (who may not be in HashGroup).
     */
    async sendMessage(
        message: string,
        author?: SHA256IdHash<Person>,
        channelOwner?: SHA256IdHash<Person>
    ): Promise<void> {
        if (author === undefined) {
            author = await this.leuteModel.myMainIdentity();
        }

        const participantsHash = await this.getParticipantsHash();
        const discriminator = await this.getDiscriminator();
        // Use provided channelOwner, or fall back to author.
        // Critical for AI: AI must post to AI's channel (where AI is in HashGroup),
        // not to host user's channel (who may not be in HashGroup).
        const actualOwner = channelOwner ?? author;
        await this.channelManager.postToChannel(
            participantsHash,
            {
                $type$: 'ChatMessage',
                text: message,
                sender: author
            },
            actualOwner,
            undefined,
            author,
            discriminator
        );
    }

    // --------------------------------- private ---------------------------------

    /**
     * Notify the client to update the conversation list (there might be a new last message for
     * a conversation).
     * Compares by participants to handle both P2P and group chats (where each participant
     * has their own channel but all share the same participants hash).
     * @param _channelInfoIdHash
     * @param channelParticipants
     * @param _channelOwner
     * @param _timeOfEarliestChange
     * @param _data
     * @private
     */
    private async emitNewMessageEvent(
        _channelInfoIdHash: SHA256IdHash<ChannelInfo>,
        channelParticipants: SHA256Hash<HashGroup<Person>>,
        _channelOwner: SHA256IdHash<Person> | null,
        _timeOfEarliestChange: Date,
        _data: RawChannelEntry[]
    ) {
        // Compare by participants to match ANY channel with same participants
        // This handles group chats where each participant has their own channel
        const ourParticipants = await this.getParticipantsHash();
        if (channelParticipants === ourParticipants) {
            this.onNewMessageReceived.emit();
        }
    }

    /**
     * Handle Topic version changes to detect composing state updates.
     * Emits onComposingChanged for each person whose composing state changed.
     */
    private async handleTopicVersionChange(result: { obj: Topic; idHash: SHA256IdHash<Topic> }): Promise<void> {
        // Calculate our topic's idHash to compare
        const ourTopicIdHash = await calculateIdHashOfObj(this.topic);

        // Only process updates for THIS topic
        if (result.idHash !== ourTopicIdHash) {
            return;
        }

        // Update our local topic reference
        this.topic = result.obj;

        const newComposing = result.obj.composing ?? new Map();

        // Detect who started composing (in new but not in previous)
        for (const [personId, timestamp] of newComposing) {
            if (!this.previousComposing.has(personId)) {
                this.onComposingChanged.emit({
                    personId,
                    isComposing: true,
                    timestamp
                });
            }
        }

        // Detect who stopped composing (in previous but not in new)
        for (const [personId] of this.previousComposing) {
            if (!newComposing.has(personId)) {
                this.onComposingChanged.emit({
                    personId,
                    isComposing: false
                });
            }
        }

        // Update previous state
        this.previousComposing = new Map(newComposing);
    }
}
