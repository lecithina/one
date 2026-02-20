/**
 * TrustDowngradeNotification Recipe
 *
 * ONE.core recipe for storing notifications when a delegate downgrades trust
 * for a vouched contact. Versioned object for persistence and dismissal tracking.
 */

import type { Recipe, OneObjectTypeNames, Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';

/**
 * TrustDowngradeNotification - Notification when a delegate downgrades trust for a vouched contact.
 *
 * When a delegate lowers the trust level for a contact that has been vouched to the
 * local user, a notification is created so the user can decide whether to mirror
 * the downgrade or keep their current trust level (making it independent).
 */
export interface TrustDowngradeNotification {
    $type$: 'TrustDowngradeNotification';
    $version$: 'v1';

    id: string;                           // Unique notification ID
    contact: SHA256IdHash<Person>;        // The contact whose trust was downgraded
    delegate: SHA256IdHash<Person>;       // The delegate who made the change
    previousLevel: string;                // TrustLevel before downgrade
    newLevel: string;                     // TrustLevel after downgrade
    timestamp: number;                    // Unix timestamp ms when notification was created
    dismissed?: boolean;                  // Whether user has acted on notification
    dismissedAction?: string;             // 'mirror' | 'keep' - action taken by user
}

/**
 * ONE.core recipe definition for TrustDowngradeNotification
 */
export const TrustDowngradeNotificationRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'TrustDowngradeNotification',
    rule: [
        {
            itemprop: '$version$',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'id',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'contact',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) }
        },
        {
            itemprop: 'delegate',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) }
        },
        {
            itemprop: 'previousLevel',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'newLevel',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'timestamp',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'dismissed',
            itemtype: { type: 'boolean' },
            optional: true
        },
        {
            itemprop: 'dismissedAction',
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};

/**
 * Reverse map for querying TrustDowngradeNotification objects by contact and delegate
 */
export const TrustDowngradeNotificationReverseMap: [OneObjectTypeNames, Set<string>] = [
    'TrustDowngradeNotification',
    new Set(['contact', 'delegate'])
];

// #### one.core interfaces ####

declare module '@OneObjectInterfaces' {
    export interface OneVersionedObjectInterfaces {
        TrustDowngradeNotification: TrustDowngradeNotification;
    }
}
