/**
 * RoleCertificate Recipe
 *
 * ONE.core recipe for role certificates exchanged during pairing.
 * When an inviter (e.g. admin) pairs with an invitee (e.g. studyCenter),
 * a RoleCertificate is created and synced via CHUM to certify the role assignment.
 *
 * Versioned object indexed by subject person for fast lookups.
 */

import type { Recipe, OneObjectTypeNames, Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';

/**
 * RoleCertificate - Certifies that a person holds a specific role.
 *
 * Created by the role issuer (e.g. admin issues studyCenter role).
 * Synced via CHUM to the subject, who processes it in their SyncRule handler.
 */
export interface RoleCertificate {
    $type$: 'RoleCertificate';
    $version$: 'v1';

    id: string;                             // Unique cert ID (e.g. "rolecert_<personId>_<timestamp>")
    subject: SHA256IdHash<Person>;          // Person receiving the role
    role: string;                           // Role being assigned (e.g. "studyCenter")
    issuedBy: SHA256IdHash<Person>;         // Person issuing the role
    issuerRole: string;                     // Role of the issuer (e.g. "admin")
    issuedAt: string;                       // ISO 8601 timestamp
}

/**
 * ONE.core recipe definition for RoleCertificate
 */
export const RoleCertificateRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'RoleCertificate',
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
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) }
        },
        {
            itemprop: 'role',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'issuedBy',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) }
        },
        {
            itemprop: 'issuerRole',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'issuedAt',
            itemtype: { type: 'string' }
        }
    ]
};

/**
 * Reverse map for querying RoleCertificate objects by subject person
 */
export const RoleCertificateReverseMap: [OneObjectTypeNames, Set<string>] = [
    'RoleCertificate',
    new Set(['subject', 'issuedBy'])
];

// #### one.core interfaces ####

declare module '@OneObjectInterfaces' {
    export interface OneVersionedObjectInterfaces {
        RoleCertificate: RoleCertificate;
    }
}
