/**
 * RoleCertChain Recipe
 *
 * ONE.core recipe that bundles an entire role certificate chain (root→leaf)
 * into a single versioned object. When synced via CHUM, the acceptor receives
 * the full chain in one `onImported` callback — no reverse map queries,
 * no retry logic, no timing issues.
 *
 * Each entry in the chain enables evaluation of the next, like child plans
 * in the orchestration architecture.
 */

import type { Recipe, OneObjectTypeNames } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * A single entry in the role certificate chain.
 *
 * Ordered root→leaf: the first entry is the self-issued root (admin),
 * and each subsequent entry's issuer matches a prior entry's personId+role.
 */
export interface RoleCertChainEntry {
    personId: string;       // Person receiving this role
    role: string;           // Role assigned
    issuedBy: string;       // Person who issued it
    issuerRole: string;     // Role the issuer held when they issued
}

/**
 * RoleCertChain - Bundles the full certificate chain for a role assignment.
 *
 * Created by the inviter after pairing succeeds. Contains every role assignment
 * from root (admin) down to the target (e.g. patient), so the acceptor can
 * apply them sequentially without querying ONE.core storage for intermediate certs.
 */
export interface RoleCertChain {
    $type$: 'RoleCertChain';
    $version$: 'v1';

    id: string;                             // Unique chain ID
    subject: string;                        // Final recipient (for reverse map / handler filtering)
    entries: RoleCertChainEntry[];          // Ordered root→leaf
}

/**
 * ONE.core recipe definition for RoleCertChain
 *
 * Uses `stringifiable` for the entries array — this is the established pattern
 * for complex nested data in trust.core recipes (see TrustRelationship.permissions).
 */
export const RoleCertChainRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'RoleCertChain',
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
            itemprop: 'subject',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'entries',
            itemtype: { type: 'stringifiable' }
        }
    ]
};

/**
 * Reverse map for querying RoleCertChain objects by subject person
 */
export const RoleCertChainReverseMap: [OneObjectTypeNames, Set<string>] = [
    'RoleCertChain',
    new Set(['subject'])
];

// #### one.core interfaces ####

declare module '@OneObjectInterfaces' {
    export interface OneVersionedObjectInterfaces {
        RoleCertChain: RoleCertChain;
    }
}
