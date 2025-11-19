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
import type {Person} from '@refinio/one.core-exp/lib/recipes.js';
import {OEvent} from '../../misc/OEvent.js';
import {storeUnversionedObject} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import {storeFileWithBlobDescriptor} from '../../misc/storeFileWithBlobDescriptor.js';
import type {BlobDescriptor} from '../../recipes/BlobRecipes.js';
import type LeuteModel from '../Leute/LeuteModel.js';
import {getObject, getObjectWithType} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';

// TopicRoom now uses the ONE ChatMessage directly (no override needed)
export type {OneChatMessage as ChatMessage};

export default class TopicRoom {
    /**
     * Notify the user whenever a new chat message is received.
     */
    public onNewMessageReceived: OEvent<() => void> = new OEvent<() => void>();

    public topic: Topic;

    /** cache the last timestamp for queried messages **/
    private dateOfLastQueriedMessage: Date | undefined = undefined;

    private channelDisconnect: (() => void) | undefined;

    private channelManager: ChannelManager;
    private leuteModel: LeuteModel;

    constructor(topic: Topic, channelManager: ChannelManager, leuteModel: LeuteModel) {
        this.topic = topic;
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;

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
    }

    /**
     * Iterator to retrieved page-sized messages.
     * @param count
     */
    async *retrieveMessagesIterator(
        count: number = 25
    ): AsyncGenerator<ObjectData<OneChatMessage>[]> {
        let collectedItems = [];

        for await (const entry of this.channelManager.objectIteratorWithType('ChatMessage', {
            channelId: this.topic.id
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
     * Retrieves all chat messages.
     * Attachments are ChatAttachment objects that reference the actual data (BlobDescriptor, Certificate, etc.).
     * Use getObjectWithType(attachmentHash, 'ChatAttachment') to get metadata,
     * then fetch the actual data using the ChatAttachment.hash if needed.
     */
    async retrieveAllMessages(): Promise<ObjectData<OneChatMessage>[]> {
        return await this.channelManager.getObjectsWithType('ChatMessage', {
            channelId: this.topic.id
        });
    }

    /**
     * Sends the message with hash data in the chat room.
     *
     * @param message - The message text
     * @param attachments - Array of objects with hash and type of ONE objects (BLOB, Certificate, CLOB, etc.)
     * @param author - Message author
     * @param channelOwner - Channel owner
     */
    async sendMessageWithAttachmentAsHash(
        message: string,
        attachments: Array<{hash: SHA256Hash; type: string; metadata?: ChatAttachment['metadata']}>,
        author?: SHA256IdHash<Person>,
        channelOwner?: SHA256IdHash<Person> | null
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

        await this.channelManager.postToChannel(
            this.topic.id,
            {
                $type$: 'ChatMessage',
                text: message,
                sender: author,
                attachments: chatAttachmentHashes
            },
            channelOwner,
            undefined,
            author
        );
    }

    /**
     * Sends the message with File attachments in the chat room.
     * @param message - Message text
     * @param attachments - Array of File objects to attach
     * @param author - Message author
     * @param channelOwner - Channel owner
     */
    async sendMessageWithAttachmentAsFile(
        message: string,
        attachments: File[],
        author?: SHA256IdHash<Person>,
        channelOwner?: SHA256IdHash<Person> | null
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

        await this.channelManager.postToChannel(
            this.topic.id,
            {
                $type$: 'ChatMessage',
                text: message,
                sender: author,
                attachments: chatAttachmentHashes
            },
            channelOwner,
            undefined,
            author
        );
    }

    /**
     * Sends the message with image attachments that have thumbnails.
     * @param message - Message text
     * @param attachments - Array of {original, thumbnail} File pairs
     * @param author - Message author
     * @param channelOwner - Channel owner
     */
    async sendMessageWithThumbnailImageAttachmentAsFile(
        message: string,
        attachments: {original: File; thumbnail: File}[],
        author?: SHA256IdHash<Person>,
        channelOwner?: SHA256IdHash<Person> | null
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

        await this.channelManager.postToChannel(
            this.topic.id,
            {
                $type$: 'ChatMessage',
                text: message,
                sender: author,
                attachments: chatAttachmentHashes
            },
            channelOwner,
            undefined,
            author
        );
    }

    /**
     * Sends the message in the chat room.
     * @param message
     * @param author
     */
    async sendMessage(
        message: string,
        author?: SHA256IdHash<Person>,
        channelOwner?: SHA256IdHash<Person> | null
    ): Promise<void> {
        if (author === undefined) {
            author = await this.leuteModel.myMainIdentity();
        }

        await this.channelManager.postToChannel(
            this.topic.id,
            {
                $type$: 'ChatMessage',
                text: message,
                sender: author
            },
            channelOwner,
            undefined,
            author
        );
    }

    // --------------------------------- private ---------------------------------

    /**
     * Notify the client to update the conversation list (there might be a new last message for
     * a conversation).
     * @param _channelInfoIdHash
     * @param channelId
     * @param _channelOwner
     * @param timeOfEarliestChange
     * @param _data
     * @private
     */
    private async emitNewMessageEvent(
        _channelInfoIdHash: SHA256IdHash<ChannelInfo>,
        channelId: string,
        _channelOwner: SHA256IdHash<Person> | null,
        timeOfEarliestChange: Date,
        _data: RawChannelEntry[]
    ) {
        if (channelId === this.topic.id) {
            this.onNewMessageReceived.emit();
        }
    }
}
