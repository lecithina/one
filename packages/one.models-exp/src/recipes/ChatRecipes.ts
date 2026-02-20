import type {VersionNode} from '@refinio/one.core-exp/lib/recipes.js';
import type {Group, HashGroup, Person, Recipe} from '@refinio/one.core-exp/lib/recipes.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {ChannelInfo} from './ChannelRecipes.js';
import type {AffirmationCertificate} from './Certificates/AffirmationCertificate.js';

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        ChatMessage: ChatMessage;
        ChatRequest: ChatRequest;
        ChatAttachment: ChatAttachment;
        ChannelInit: ChannelInit;
    }

    export interface OneIdObjectInterfaces {
        Topic: Pick<Topic, 'participants' | 'originalName' | '$type$'>;
        TopicAppRegistry: Pick<TopicAppRegistry, 'id' | '$type$'>;
    }

    export interface OneVersionedObjectInterfaces {
        Topic: Topic;
        TopicAppRegistry: TopicAppRegistry;
    }
}

/**
 * Per-AI settings within a Topic
 */
export interface TopicAISettings {
    /** Run analytics extraction on messages */
    analyse: boolean;
    /** Generate AI responses to messages */
    respond: boolean;
    /** Skip this AI entirely for this topic */
    ignore: boolean;
    /** When this AI joined the topic (for first-AI ordering) */
    joinedAt: number;
}

export interface Topic {
    $type$: 'Topic';
    $versionHash$?: SHA256Hash<VersionNode>;
    /** Participants hash - part of identity (isId: true) */
    participants: SHA256Hash<HashGroup>;
    /** Original name used for identity computation (isId: true, optional for P2P) */
    originalName?: string;
    /** Channel containing messages */
    channel: SHA256IdHash<ChannelInfo>;
    /** Mutable display name (not part of identity) */
    displayName?: string;
    /** Per-AI participant settings (keyed by AI's Person idHash) */
    aiParticipants?: Map<SHA256IdHash<Person>, TopicAISettings>;
    /** Certificate affirming the ChannelInfo - ensures CHUM delivers cert with Topic */
    channelCertificate?: SHA256Hash<AffirmationCertificate>;
    /** Reference to Group for group conversations (undefined for P2P) */
    group?: SHA256IdHash<Group>;
    /** AI Persons currently responding (each instance adds/removes its AI) - syncs via CHUM */
    aiResponding?: Set<SHA256IdHash<Person>>;
    /** Persons currently composing a message - personId -> timestamp when started typing */
    composing?: Map<SHA256IdHash<Person>, number>;
}

export interface ChatAttachment {
    $type$: 'ChatAttachment';
    hash: SHA256Hash;           // The actual attachment object hash (BLOB, Certificate, CLOB, etc.)
    type: string;               // Object type ('BLOB', 'Certificate', 'CLOB', 'ChatMessage', etc.)
    metadata?: {                // Optional metadata for quick display without fetching the actual object
        name?: string;          // File name (for BLOBs)
        mimeType?: string;      // MIME type (for BLOBs)
        size?: number;          // File size in bytes (for BLOBs)
        preview?: string;       // Short preview text (for CLOBs)
        thumbnailHash?: SHA256Hash;  // Thumbnail BLOB hash (for images/videos)
    };
}

export interface ChatMessage {
    $type$: 'ChatMessage';
    text: string;
    attachments?: SHA256Hash<ChatAttachment>[];  // References to ChatAttachment index objects
    sender: SHA256IdHash<Person>;
    thumbnails?: SHA256Hash[];
}

export interface ChatRequest {
    $type$: 'ChatRequest';
    for: string;
}

/**
 * Channel initialization signal - creates head pointer for CHUM sync.
 * Not displayed in UI - purely a technical signal.
 */
export interface ChannelInit {
    $type$: 'ChannelInit';
    sender: SHA256IdHash<Person>;
}

type TopicChannelID = string;

export interface TopicAppRegistry {
    $type$: 'TopicAppRegistry';
    $versionHash$?: SHA256Hash<VersionNode>;
    id: 'TopicAppRegistry';
    topics: Map<TopicChannelID, SHA256IdHash<Topic>>;
}

const ChatAttachmentMetadataRules: import('@refinio/one.core-exp/lib/recipes.js').RecipeRule[] = [
    {
        itemprop: 'name',
        itemtype: {type: 'string'},
        optional: true
    },
    {
        itemprop: 'mimeType',
        itemtype: {type: 'string'},
        optional: true
    },
    {
        itemprop: 'size',
        itemtype: {type: 'number'},
        optional: true
    },
    {
        itemprop: 'preview',
        itemtype: {type: 'string'},
        optional: true
    },
    {
        itemprop: 'thumbnailHash',
        itemtype: {
            type: 'referenceToObj',
            allowedTypes: new Set(['BlobDescriptor'])
        },
        optional: true
    }
];

export const ChatAttachmentRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ChatAttachment',
    rule: [
        {
            itemprop: 'hash',
            itemtype: {type: 'referenceToClob'}
        },
        {
            itemprop: 'type',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'metadata',
            itemtype: {
                type: 'object',
                rules: ChatAttachmentMetadataRules
            },
            optional: true
        }
    ]
};

export const ChatRequestRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ChatRequest',
    rule: [
        {
            itemprop: 'for',
            itemtype: {type: 'string'}
        }
    ]
};

export const ChannelInitRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ChannelInit',
    rule: [
        {
            itemprop: 'sender',
            itemtype: {type: 'referenceToId', allowedTypes: new Set(['Person'])}
        }
    ]
};

export const ChatMessageRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ChatMessage',
    rule: [
        {
            itemprop: 'text',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'attachments',
            itemtype: {
                type: 'array',
                item: {
                    type: 'referenceToObj',
                    allowedTypes: new Set(['ChatAttachment'])  // References to ChatAttachment index objects
                }
            },
            optional: true
        },
        {
            itemprop: 'sender',
            itemtype: {type: 'referenceToId', allowedTypes: new Set(['Person'])}
        },
        {
            itemprop: 'thumbnails',
            itemtype: {
                type: 'array',
                item: {
                    type: 'referenceToObj',
                    allowedTypes: new Set(['*'])
                }
            },
            optional: true
        }
    ]
};

const TopicAISettingsRules: import('@refinio/one.core-exp/lib/recipes.js').RecipeRule[] = [
    {
        itemprop: 'analyse',
        itemtype: {type: 'boolean'}
    },
    {
        itemprop: 'respond',
        itemtype: {type: 'boolean'}
    },
    {
        itemprop: 'ignore',
        itemtype: {type: 'boolean'}
    },
    {
        itemprop: 'joinedAt',
        itemtype: {type: 'number'}
    }
];

export const TopicRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'Topic',
    rule: [
        {
            // Participants hash - identity field
            itemprop: 'participants',
            itemtype: {type: 'referenceToObj', allowedTypes: new Set(['HashGroup'])},
            isId: true
        },
        {
            // Original name for identity (undefined for P2P topics)
            itemprop: 'originalName',
            itemtype: {type: 'string'},
            isId: true,
            optional: true
        },
        {
            itemprop: 'channel',
            itemtype: {type: 'referenceToId', allowedTypes: new Set(['ChannelInfo'])}
        },
        {
            // Mutable display name (not part of identity)
            itemprop: 'displayName',
            itemtype: {type: 'string'},
            optional: true
        },
        {
            itemprop: 'aiParticipants',
            itemtype: {
                type: 'map',
                key: {type: 'referenceToId', allowedTypes: new Set(['Person'])},
                value: {type: 'object', rules: TopicAISettingsRules}
            },
            optional: true
        },
        {
            // Certificate affirming the ChannelInfo - ensures CHUM delivers cert with Topic
            itemprop: 'channelCertificate',
            itemtype: {type: 'referenceToObj', allowedTypes: new Set(['AffirmationCertificate'])},
            optional: true
        },
        {
            // Reference to Group for group conversations (undefined for P2P)
            itemprop: 'group',
            optional: true,
            itemtype: {
                type: 'referenceToId',
                allowedTypes: new Set(['Group'])
            }
        },
        {
            // AI Persons currently responding (each instance adds/removes its AI)
            itemprop: 'aiResponding',
            optional: true,
            itemtype: {
                type: 'set',
                item: {type: 'referenceToId', allowedTypes: new Set(['Person'])}
            }
        },
        {
            // Persons currently composing a message - personId -> timestamp when started
            itemprop: 'composing',
            optional: true,
            itemtype: {
                type: 'map',
                key: {type: 'referenceToId', allowedTypes: new Set(['Person'])},
                value: {type: 'number'}
            }
        }
    ]
};

export const TopicAppRegistryRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'TopicAppRegistry',
    rule: [
        {
            itemprop: 'id',
            isId: true,
            itemtype: {type: 'string', regexp: /^TopicAppRegistry$/}
        },
        {
            itemprop: 'topics',
            itemtype: {
                type: 'map',
                key: {type: 'string'},
                value: {type: 'referenceToId', allowedTypes: new Set(['Topic'])}
            }
        }
    ]
};

const ChatRecipes: Recipe[] = [
    ChatAttachmentRecipe,
    ChatMessageRecipe,
    ChatRequestRecipe,
    ChannelInitRecipe,
    TopicRecipe,
    TopicAppRegistryRecipe
];

export default ChatRecipes;
