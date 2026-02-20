/**
 * WhatsAppStatus Recipe for ONE.core
 *
 * Tracks WhatsApp connection status separately from credentials.
 * Used by UI to display connection state and sync progress.
 */

import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * WhatsAppStatus interface
 */
export interface WhatsAppStatus {
    $type$: 'WhatsAppStatus';
    /** Instance ID - links to lama instance (isId) */
    instanceId: string;
    /** Whether currently connected */
    connected: boolean;
    /** Connected phone number */
    phoneNumber?: string;
    /** Last successful connection timestamp */
    lastConnectedAt?: number;
    /** Last disconnection timestamp */
    lastDisconnectedAt?: number;
    /** Reason for last disconnection */
    disconnectReason?: string;
    /** Number of contacts synced */
    contactsCount: number;
    /** Number of chats synced */
    chatsCount: number;
    /** Number of messages synced */
    messagesCount: number;
    /** Earliest message timestamp synced */
    earliestMessageAt?: number;
    /** Latest message timestamp synced */
    latestMessageAt?: number;
    /** Whether filter mode is active (user must opt-in per chat) */
    filterMode?: boolean;
    /** Last status update timestamp */
    updatedAt: number;
}

export const WhatsAppStatusRecipe: Recipe = {
    $type$: 'Recipe' as const,
    name: 'WhatsAppStatus',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^WhatsAppStatus$/ }
        },
        {
            itemprop: 'instanceId',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'connected',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'phoneNumber',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'lastConnectedAt',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'lastDisconnectedAt',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'disconnectReason',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'contactsCount',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'chatsCount',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'messagesCount',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'earliestMessageAt',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'latestMessageAt',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'filterMode',
            itemtype: { type: 'boolean' },
            optional: true
        },
        {
            itemprop: 'updatedAt',
            itemtype: { type: 'number' }
        }
    ]
};
