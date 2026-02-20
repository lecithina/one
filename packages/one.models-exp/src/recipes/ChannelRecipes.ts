import type {VersionNode} from '@refinio/one.core-exp/lib/recipes.js';
import type {OneObjectTypeNames, Person, Recipe} from '@refinio/one.core-exp/lib/recipes.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {CreationTime} from './MetaRecipes.js';
import type {HashGroup} from '@refinio/one.core-exp/lib/recipes.js';

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        LinkedListEntry: LinkedListEntry;
    }

    export interface OneIdObjectInterfaces {
        ChannelInfo: Pick<ChannelInfo, 'participants' | 'discriminator' | 'owner' | '$type$'>;
        ChannelRegistry: Pick<ChannelRegistry, 'id' | '$type$'>;
    }

    export interface OneVersionedObjectInterfaces {
        ChannelInfo: ChannelInfo;
        ChannelRegistry: ChannelRegistry;
    }
}

export interface LinkedListEntry {
    $type$: 'LinkedListEntry';
    data: SHA256Hash<CreationTime>;
    metadata?: Array<SHA256Hash>;
    previous?: SHA256Hash<LinkedListEntry>;
}

/**
 * Trust level for ABAC (Attribute-Based Access Control).
 * Determines minimum trust required to access channel content.
 */
export type ChannelTrustLevel = 'self' | 'high' | 'medium' | 'low' | 'none';

export interface ChannelInfo {
    $type$: 'ChannelInfo';
    $versionHash$?: SHA256Hash<VersionNode>;
    participants: SHA256Hash<HashGroup>;
    discriminator?: string;
    owner?: SHA256IdHash<Person>;
    head?: SHA256Hash<LinkedListEntry>;
    /**
     * ABAC: Minimum trust level required to access this channel's content.
     * - 'none': Public access (anyone can read, no trust required)
     * - 'low': Low trust contacts
     * - 'medium': Paired contacts (default for private channels)
     * - 'high': Verified contacts
     * - 'self': Only self (owner only)
     * If undefined, falls back to existing Access object system.
     */
    demandsTrustLevel?: ChannelTrustLevel;
}

export interface ChannelRegistry {
    $type$: 'ChannelRegistry';
    $versionHash$?: SHA256Hash<VersionNode>;
    id: 'ChannelRegistry';
    channels: Set<SHA256IdHash<ChannelInfo>>;
}

export const ChannelEntryRecipie: Recipe = {
    $type$: 'Recipe',
    name: 'LinkedListEntry',
    rule: [
        {
            itemprop: 'data',
            itemtype: {type: 'referenceToObj', allowedTypes: new Set(['CreationTime'])}
        },
        {
            itemprop: 'metadata',
            itemtype: {
                type: 'bag',
                item: {type: 'referenceToObj', allowedTypes: new Set(['*'])}
            },
            optional: true
        },
        {
            itemprop: 'previous',
            optional: true,
            itemtype: {type: 'referenceToObj', allowedTypes: new Set(['LinkedListEntry'])}
        }
    ]
};

export const ChannelInfoRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ChannelInfo',
    crdtConfig: new Map([['head#referenceToObj', 'LinkedListCrdtAlgorithm']]),
    rule: [
        {
            itemprop: 'participants',
            itemtype: {type: 'referenceToObj', allowedTypes: new Set(['HashGroup'])},
            isId: true
        },
        {
            itemprop: 'discriminator',
            itemtype: {type: 'string'},
            isId: true,
            optional: true
        },
        {
            itemprop: 'owner',
            itemtype: {type: 'referenceToId', allowedTypes: new Set(['Person'])},
            isId: true,
            optional: true
        },
        {
            itemprop: 'head',
            optional: true,
            itemtype: {type: 'referenceToObj', allowedTypes: new Set(['LinkedListEntry'])}
        },
        {
            // ABAC: Minimum trust level required to access channel content
            itemprop: 'demandsTrustLevel',
            optional: true,
            itemtype: {type: 'string'}
        }
    ]
};

export const ChannelRegistryRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ChannelRegistry',
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string', regexp: /^ChannelRegistry$/},
            isId: true
        },
        {
            itemprop: 'channels',
            itemtype: {
                type: 'set',
                item: {
                    type: 'referenceToId',
                    allowedTypes: new Set(['ChannelInfo'])
                }
            }
        }
    ]
};

const ChannelRecipes: Recipe[] = [ChannelEntryRecipie, ChannelInfoRecipe, ChannelRegistryRecipe];

// #### Reverse maps ####
// Track which ChannelInfo objects reference each HashGroup via their 'participants' property.
// This enables determineAccessibleHashes to find channels for a person based on HashGroup membership.
export const ChannelInfoReverseMaps: [OneObjectTypeNames, Set<string>][] = [
    ['ChannelInfo', new Set(['participants'])]
];

export default ChannelRecipes;
