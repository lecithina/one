import type LeuteModel from '../models/Leute/LeuteModel.js';
import type ChannelManager from '../models/ChannelManager.js';
import type TopicModel from '../models/Chat/TopicModel.js';
import BlobCollectionModel from '../models/BlobCollectionModel.js';
import type {EasyDirectoryContent, EasyDirectoryEntry} from './utils/EasyFileSystem.js';
import EasyFileSystem from './utils/EasyFileSystem.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {OneObjectTypes} from '@refinio/one.core-exp/lib/recipes.js';
import type {ChatMessage, Topic} from '../recipes/ChatRecipes.js';
import type {ObjectData} from '../models/ChannelManager.js';
import {readUTF8TextFile} from '@refinio/one.core-exp/lib/system/storage-base.js';
import {getAllEntries} from '@refinio/one.core-exp/lib/reverse-map-query.js';
import type Notifications from '../models/Notifications.js';
import {getObject} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import {calculateIdHashOfObj} from '@refinio/one.core-exp/lib/util/object.js';

const emojiNumberMap = ['0️⃣', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟', '*️⃣'];

/**
 * This file systems provides an interface to all chats.
 */
export default class ChatFileSystem extends EasyFileSystem {
    private readonly topicModel: TopicModel;
    private readonly leuteModel: LeuteModel;
    private readonly channelManager: ChannelManager;
    private readonly objectFileSystemPath: string;
    private readonly notifications: Notifications;

    /**
     * Constructor
     *
     * @param leuteModel
     * @param topicModel
     * @param channelManager
     * @param notifications
     * @param objectFileSystemPath
     */
    constructor(
        leuteModel: LeuteModel,
        topicModel: TopicModel,
        channelManager: ChannelManager,
        notifications: Notifications,
        objectFileSystemPath: string
    ) {
        super(true);
        this.setRootDirectory(
            new Map<string, EasyDirectoryEntry>([
                [
                    '1to1_chats',
                    {type: 'directory', content: this.createOneToOneChatsFolder.bind(this)}
                ],
                ['all_topics', {type: 'directory', content: this.createAllTopicsFolder.bind(this)}]
            ])
        );
        this.topicModel = topicModel;
        this.leuteModel = leuteModel;
        this.channelManager = channelManager;
        this.notifications = notifications;
        this.objectFileSystemPath = objectFileSystemPath;
    }

    /**
     * Returns all one-to-one chats as directory structure.
     */
    private async createOneToOneChatsFolder(): Promise<EasyDirectoryContent> {
        const dir = new Map<string, EasyDirectoryEntry>();

        const topics = await this.topicModel.topics.all();

        for (const topic of topics) {
            if (!await this.topicModel.isOneToOneChatAsync(topic)) {
                continue;
            }

            const [meHash, otherHash] = await this.topicModel.getOneToOneChatParticipantsMeFirst(
                topic
            );

            const myName = await this.leuteModel.getDefaultProfileDisplayName(meHash);
            const otherName = await this.leuteModel.getDefaultProfileDisplayName(otherHash);

            // Use idHash string as notification key
            const topicIdHash = await calculateIdHashOfObj(topic);
            const notificationCount = this.notifications.getNotificationCountForTopic(topicIdHash as string);
            const notificationCountEmoji = ChatFileSystem.countToEmoji(notificationCount);
            const chatString = `${myName} - ${otherName}`;
            const chatStringWithNotification = `${notificationCountEmoji} ${myName} - ${otherName}`;

            if (dir.has(chatString)) {
                continue;
            }

            dir.set(chatString, {
                type: 'directory',
                content: this.createTopicRoomFolderFromTopic.bind(this, topic)
            });

            if (notificationCount > 0) {
                dir.set(chatStringWithNotification, {
                    type: 'regularFile',
                    content: ''
                });
            }
        }

        return dir;
    }

    /**
     * Returns all topics as directory structure.
     */
    private async createAllTopicsFolder(): Promise<EasyDirectoryContent> {
        const dir = new Map<string, EasyDirectoryEntry>();

        const topics = await this.topicModel.topics.all();

        for (const topic of topics) {
            // Use displayName or originalName for directory name
            const topicName = topic.displayName ?? topic.originalName ?? '<unnamed>';
            const topicIdHash = await calculateIdHashOfObj(topic);

            dir.set(topicName, {
                type: 'directory',
                content: this.createTopicRoomFolderFromTopic.bind(this, topic)
            });

            const notificationCount = this.notifications.getNotificationCountForTopic(topicIdHash as string);
            if (notificationCount > 0) {
                const notificationCountEmoji = ChatFileSystem.countToEmoji(notificationCount);
                dir.set(`${notificationCountEmoji} ${topicName}`, {
                    type: 'regularFile',
                    content: ''
                });
            }
        }

        return dir;
    }

    /**
     * Returns the content of a topic as folder with each message being a file.
     *
     * This creates a folder for each chat message. And each chat message contains a list of
     * attachments.
     *
     * There are two special folders: 'images' and 'attachments' that have all images and
     * attachments in them.
     *
     * @param topic - The Topic object
     */
    private async createTopicRoomFolderFromTopic(topic: Topic): Promise<EasyDirectoryContent> {
        const rootDir = new Map<string, EasyDirectoryEntry>();
        const topicIdHash = await calculateIdHashOfObj(topic) as SHA256IdHash<Topic>;

        rootDir.set('_attachments', {
            type: 'directory',
            content: this.createAttachmentsFolderFromTopic.bind(this, topic, false)
        });
        rootDir.set('_images', {
            type: 'directory',
            content: this.createAttachmentsFolderFromTopic.bind(this, topic, true)
        });

        const room = await this.topicModel.enterTopicRoom(topicIdHash);
        const messages = await room.retrieveAllMessages();
        const messagesWithAuthorName = await this.addAuthorToChatMessages(messages);

        for (const message of messagesWithAuthorName) {
            const attachmentCount = ChatFileSystem.countToEmoji(message.data.attachments?.length);

            // Fill the "/<chatmessage>" folder with all attachments including raw one objects
            const messageDirName = `${this.dateToString(message.creationTime)} ${attachmentCount} ${
                message.authorName
            }${message.data.text === '' ? '' : ': ' + message.data.text}`;
            rootDir.set(messageDirName, await this.createChatMessageFolder(message));
        }

        return rootDir;
    }

    private async createAttachmentsFolderFromTopic(
        topic: Topic,
        imagesOnly: boolean
    ): Promise<EasyDirectoryContent> {
        const topicIdHash = await calculateIdHashOfObj(topic) as SHA256IdHash<Topic>;
        const room = await this.topicModel.enterTopicRoom(topicIdHash);
        const messages = await room.retrieveAllMessages();
        //const messagesWithAuthorName = await this.addAuthorToChatMessages(messages);
        const messagesWithAttachments = await Promise.all(
            messages.map(async message => ({
                message,
                attachments: await this.loadAttachments(message.data.attachments, imagesOnly)
            }))
        );

        const attachmentsDir = new Map<string, EasyDirectoryEntry>();
        for (const messageWithAttachments of messagesWithAttachments) {
            const message = messageWithAttachments.message;
            for (const attachment of messageWithAttachments.attachments) {
                attachmentsDir.set(
                    `${this.dateToString(message.creationTime)} ${attachment.name}`,
                    attachment.dirent
                );
            }
        }

        return attachmentsDir;
    }

    private async createChatMessageFolder(
        message: ObjectData<ChatMessage> & {authorName: string}
    ): Promise<EasyDirectoryEntry> {
        const content = new Map<string, EasyDirectoryEntry>();

        // Add raw views
        const channelEntryHash = message.channelEntryHash;
        const channelEntryObject = await getObject(channelEntryHash);
        // const channelEntryMicrodata = await readUTF8TextFile(channelEntryHash);
        const dateTimeHash = channelEntryObject.data;
        // const dateTimeObject = await getObject(dateTimeHash);
        // const dateTimeMicrodata = await readUTF8TextFile(dateTimeHash);
        const chatMessageHash = message.dataHash;
        const chatMessageObject = message.data;
        const chatMessageMicrodata = await readUTF8TextFile(chatMessageHash);

        content.set('message.microdata.txt', {
            type: 'regularFile',
            content: new TextEncoder().encode(chatMessageMicrodata)
        });
        content.set('message.json', {
            type: 'regularFile',
            content: new TextEncoder().encode(JSON.stringify(chatMessageObject, null, 4))
        });

        // Add signatures
        content.set('signatures', {
            type: 'directory',
            content: this.loadSignatures.bind(this, [
                //channelEntryHash,
                dateTimeHash
                //chatMessageHash
            ])
        });

        // Add attachments
        const attachments = await this.loadAttachments(message.data.attachments, false);
        attachments.forEach(a => content.set(a.name, a.dirent));

        return {
            type: 'directory',
            content
        };
    }

    /**
     *
     * @param attachments
     * @param imagesOnly
     */
    private async loadAttachments(
        attachments: SHA256Hash[] | undefined,
        imagesOnly: boolean
    ): Promise<
        Array<{
            name: string;
            dirent: EasyDirectoryEntry;
            object: OneObjectTypes;
            hash: SHA256Hash;
        }>
    > {
        if (attachments === undefined) {
            return [];
        }
        return Promise.all(
            attachments.map(attachment => this.loadAttachment(attachment, imagesOnly))
        );
    }

    /**
     * Load the attachments
     *
     * @param attachment
     * @param _imagesOnly
     */
    private async loadAttachment(
        attachment: SHA256Hash,
        _imagesOnly: boolean
    ): Promise<{
        name: string;
        dirent: EasyDirectoryEntry;
        object: OneObjectTypes;
        hash: SHA256Hash;
    }> {
        const data = await getObject(attachment);

        if (data.$type$ === 'BlobDescriptor') {
            return {
                name: data.name,
                dirent: {
                    type: 'regularFile',
                    content: async () => {
                        const resolved = await BlobCollectionModel.resolveBlobDescriptor(data);
                        return new Uint8Array(resolved.data);
                    }
                },
                object: data,
                hash: attachment
            };
        } else {
            return {
                name: data.$type$ + '.json',
                dirent: {
                    type: 'regularFile',
                    content: JSON.stringify(data, null, 4)
                    //content: `../../../..${this.objectFileSystemPath}/${attachment}`
                },
                object: data,
                hash: attachment
            };
        }
    }

    private async loadSignatures(objects: SHA256Hash[]): Promise<EasyDirectoryContent> {
        const dir = new Map<string, EasyDirectoryEntry>();
        for (const object of objects) {
            const certificateHashes = await getAllEntries(object, 'AffirmationCertificate');
            for (const certificateHash of certificateHashes) {
                const cert = await getObject(certificateHash);
                const signatureObjectHashes = await getAllEntries(certificateHash, 'Signature');
                const signatures = await Promise.all(
                    signatureObjectHashes.map(async signatureObjectHash => {
                        const signature = await getObject(signatureObjectHash);
                        const issuer = await this.leuteModel.getDefaultProfileDisplayName(
                            signature.issuer
                        );
                        return {
                            cert,
                            signature,
                            issuer
                        };
                    })
                );
                for (const signature of signatures) {
                    dir.set(`${signature.issuer}.json`, {
                        type: 'regularFile',
                        content: JSON.stringify(signature, null, 4)
                    });
                }
            }
        }
        return dir;
    }

    private async addAuthorToChatMessages(
        chatMessages: ObjectData<ChatMessage>[]
    ): Promise<Array<ObjectData<ChatMessage> & {authorName: string}>> {
        return await Promise.all(
            chatMessages.map(async msg => {
                try {
                    return {
                        ...msg,
                        authorName: await this.leuteModel.getDefaultProfileDisplayName(
                            msg.data.sender
                        )
                    };
                } catch (_) {
                    return {
                        ...msg,
                        authorName: 'unknown'
                    };
                }
            })
        );
    }

    /**
     *
     * @param count
     * @private
     */
    private static countToEmoji(count: number | undefined = 0): string {
        return emojiNumberMap[count <= 10 ? count : 11];
    }

    /**
     * Extract date in custom string format
     * @param date
     * @returns
     */
    private dateToString(date: Date): string {
        const day = String(date.getDate()).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const year = date.getFullYear();

        const unmodifiedHour = date.getHours();
        const hour = String(unmodifiedHour >= 12 ? unmodifiedHour - 12 : unmodifiedHour).padStart(
            2,
            '0'
        );
        const minute = String(date.getMinutes()).padStart(2, '0');
        const second = String(date.getSeconds()).padStart(2, '0');

        const hourFormat = unmodifiedHour >= 12 ? 'PM' : 'AM';

        return `${year}/${month}/${day} ${hour}:${minute}:${second} ${hourFormat}`;
    }
}
