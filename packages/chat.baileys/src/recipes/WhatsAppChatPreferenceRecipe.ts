/**
 * WhatsAppChatPreference Recipe for ONE.core
 *
 * Stores per-chat preference for contact import.
 * Controls whether contacts from a specific chat are imported as LAMA contacts.
 */

import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * WhatsAppChatPreference interface
 */
export interface WhatsAppChatPreference {
    $type$: 'WhatsAppChatPreference';
    /** WhatsApp chat JID - isId */
    chatJid: string;
    /** Whether to import contacts from this chat as LAMA contacts */
    importContacts: boolean;
    /** Whether ANY content from this chat enters ONE.core (messages, topics, contacts) */
    enabled: boolean;
    /** Chat name (for groups, or contact name for individuals) */
    chatName?: string;
    /** Whether this is a group chat */
    isGroup: boolean;
    /** Last update timestamp */
    updatedAt: number;
}

export const WhatsAppChatPreferenceRecipe: Recipe = {
    $type$: 'Recipe' as const,
    name: 'WhatsAppChatPreference',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^WhatsAppChatPreference$/ }
        },
        {
            itemprop: 'chatJid',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'importContacts',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'enabled',
            itemtype: { type: 'boolean' }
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
