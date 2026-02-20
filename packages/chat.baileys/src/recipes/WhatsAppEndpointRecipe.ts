/**
 * WhatsAppEndpoint Recipe for ONE.core
 *
 * Maps WhatsApp JIDs to Person IDs in LeuteModel.
 * Used to find the WhatsApp contact for a person and vice versa.
 */

import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * WhatsAppEndpoint interface
 */
export interface WhatsAppEndpoint {
    $type$: 'WhatsAppEndpoint';
    /** WhatsApp JID (e.g., "1234567890@s.whatsapp.net") - isId */
    jid: string;
    /** Reference to the Person in LeuteModel */
    personId: SHA256IdHash<Person>;
    /** WhatsApp push name (display name from profile) */
    pushName?: string;
    /** Last update timestamp */
    updatedAt: number;
}

export const WhatsAppEndpointRecipe: Recipe = {
    $type$: 'Recipe' as const,
    name: 'WhatsAppEndpoint',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^WhatsAppEndpoint$/ }
        },
        {
            itemprop: 'jid',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'personId',
            itemtype: {
                type: 'referenceToId',
                allowedTypes: new Set(['Person'])
            }
        },
        {
            itemprop: 'pushName',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'updatedAt',
            itemtype: { type: 'number' }
        }
    ]
};
