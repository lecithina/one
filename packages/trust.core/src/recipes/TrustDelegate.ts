/**
 * TrustDelegate Recipe
 *
 * ONE.core recipe for storing trust delegates whose trust decisions propagate.
 * Versioned object indexed by person for fast lookups.
 */

import type { Recipe, OneObjectTypeNames, Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';

/**
 * TrustDelegate - A person designated as a trust delegate whose trust decisions propagate.
 *
 * When a delegate is active, their trust relationships can be automatically
 * propagated to the local user's trust store (as "vouched" relationships).
 */
export interface TrustDelegate {
    $type$: 'TrustDelegate';
    $version$: 'v1';

    id: string;                           // Unique identifier
    person: SHA256IdHash<Person>;         // The delegate
    since: number;                        // Unix timestamp ms
    active: boolean;                      // Can be disabled without removing
}

/**
 * ONE.core recipe definition for TrustDelegate
 */
export const TrustDelegateRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'TrustDelegate',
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
            itemprop: 'person',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) }
        },
        {
            itemprop: 'since',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'active',
            itemtype: { type: 'boolean' }
        }
    ]
};

/**
 * Reverse map for querying TrustDelegate objects by person
 */
export const TrustDelegateReverseMap: [OneObjectTypeNames, Set<string>] = [
    'TrustDelegate',
    new Set(['person'])
];

// #### one.core interfaces ####

declare module '@OneObjectInterfaces' {
    export interface OneVersionedObjectInterfaces {
        TrustDelegate: TrustDelegate;
    }
}
