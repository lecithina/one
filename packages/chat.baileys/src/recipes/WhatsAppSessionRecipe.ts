/**
 * WhatsAppSession Recipe for ONE.core
 *
 * Stores Baileys authentication credentials for session persistence.
 * Allows reconnecting to WhatsApp without re-scanning QR code.
 */

import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * WhatsAppSession interface
 */
export interface WhatsAppSession {
    $type$: 'WhatsAppSession';
    /** Instance ID - links to lama instance (isId) */
    instanceId: string;
    /** Baileys credentials (JSON serialized) */
    creds: string;
    /** Baileys signal keys (JSON serialized) */
    keys: string;
    /** Connected phone number */
    phoneNumber?: string;
    /** Last update timestamp */
    updatedAt: number;
}

export const WhatsAppSessionRecipe: Recipe = {
    $type$: 'Recipe' as const,
    name: 'WhatsAppSession',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^WhatsAppSession$/ }
        },
        {
            itemprop: 'instanceId',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'creds',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'keys',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'phoneNumber',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'updatedAt',
            itemtype: { type: 'number' }
        }
    ]
};
