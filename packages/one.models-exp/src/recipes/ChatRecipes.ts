import type {VersionNode} from '@refinio/one.core-exp/lib/recipes.js';
import type {Person, Recipe} from '@refinio/one.core-exp/lib/recipes.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {ChannelInfo} from './ChannelRecipes.js';

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        ChatMessage: ChatMessage;
        ChatRequest: ChatRequest;
        ChatAttachment: ChatAttachment;
        Topic: Topic;
    }

    export interface OneIdObjectInterfaces {
        TopicAppRegistry: Pick<TopicAppRegistry, 'id' | '$type$'>;
    }

    export interface OneVersionedObjectInterfaces {
        TopicAppRegistry: TopicAppRegistry;
    }
}

export interface Topic {
    $type$: 'Topic';
    // one-to-one relationship between the id and the channelID
    id: string;
    channel: SHA256IdHash<ChannelInfo>;
    name?: string;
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

type TopicChannelID = string;

export interface TopicAppRegistry {
    $type$: 'TopicAppRegistry';
    $versionHash$?: SHA256Hash<VersionNode>;
    id: 'TopicAppRegistry';
    topics: Map<TopicChannelID, SHA256Hash<Topic>>;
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
            itemtype: {
                type: 'referenceToObj',
                allowedTypes: new Set(['*'])  // Any ONE object type
            }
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

export const TopicRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'Topic',
    rule: [
        {
            itemprop: 'name',
            itemtype: {type: 'string'},
            optional: true
        },
        {
            itemprop: 'id',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'channel',
            itemtype: {type: 'referenceToId', allowedTypes: new Set(['ChannelInfo'])}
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
                value: {type: 'referenceToObj', allowedTypes: new Set(['Topic'])}
            }
        }
    ]
};

const ChatRecipes: Recipe[] = [
    ChatAttachmentRecipe,
    ChatMessageRecipe,
    ChatRequestRecipe,
    TopicRecipe,
    TopicAppRegistryRecipe
];

export default ChatRecipes;
