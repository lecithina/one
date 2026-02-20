/**
 * WhatsAppTopicMapping Recipe for ONE.core
 *
 * Maps WhatsApp chat JIDs to ONE.core Topic IDs.
 * Enables bidirectional lookup between WA chats and Topics.
 */

import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Topic } from '@refinio/one.models-exp/lib/recipes/ChatRecipes.js';

/**
 * WhatsAppTopicMapping interface
 */
export interface WhatsAppTopicMapping {
    $type$: 'WhatsAppTopicMapping';
    /** WhatsApp chat JID - isId */
    chatJid: string;
    /** ONE.core Topic ID */
    topicIdHash: SHA256IdHash<Topic>;
    /** Chat name (for groups, or contact name for individuals) */
    chatName?: string;
    /** Whether this is a group chat */
    isGroup: boolean;
    /** Last update timestamp */
    updatedAt: number;
}

export const WhatsAppTopicMappingRecipe: Recipe = {
    $type$: 'Recipe' as const,
    name: 'WhatsAppTopicMapping',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^WhatsAppTopicMapping$/ }
        },
        {
            itemprop: 'chatJid',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'topicIdHash',
            itemtype: {
                type: 'referenceToId',
                allowedTypes: new Set(['Topic'])
            }
        },
        {
            itemprop: 'chatName',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'isGroup',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'updatedAt',
            itemtype: { type: 'number' }
        }
    ]
};
