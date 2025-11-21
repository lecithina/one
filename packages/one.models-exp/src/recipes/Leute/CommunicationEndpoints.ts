import type {
    Instance,
    Keys,
    OneObjectTypeNames,
    Person,
    Recipe
} from '@refinio/one.core-exp/lib/recipes.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';

// #### Typescript interfaces ####

/**
 * This represents a way on how to communicate with a person.
 * examples:
 * - address
 * - telephone number
 * - one instance with keys
 */
export interface OneInstanceEndpoint {
    $type$: 'OneInstanceEndpoint';
    personId: SHA256IdHash<Person>;
    instanceId: SHA256IdHash<Instance>;
    personKeys: SHA256Hash<Keys>;
    instanceKeys: SHA256Hash<Keys>;
    url?: string;
}

export interface Email {
    $type$: 'Email';
    email: string;
}

export interface PhoneNumber {
    $type$: 'PhoneNumber';
    number: string;
}

export interface Address {
    $type$: 'Address';
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
    label?: string; // e.g., "Home", "Work"
}

export interface Website {
    $type$: 'Website';
    url: string;
    label?: string; // e.g., "Personal", "Work", "Blog"
}

export interface SocialMedia {
    $type$: 'SocialMedia';
    platform: string; // e.g., "Twitter", "LinkedIn", "GitHub"
    handle: string;
    url?: string;
}

// #### type check magic ####

export type CommunicationEndpointInterfaces = {
    OneInstanceEndpoint: OneInstanceEndpoint;
    Email: Email;
    PhoneNumber: PhoneNumber;
    Address: Address;
    Website: Website;
    SocialMedia: SocialMedia;
};
export type CommunicationEndpointTypes =
    CommunicationEndpointInterfaces[keyof CommunicationEndpointInterfaces];
export type CommunicationEndpointTypeNames = keyof CommunicationEndpointInterfaces;
export const CommunicationEndpointTypeNameSet = new Set<OneObjectTypeNames | '*'>([
    'OneInstanceEndpoint',
    'Email',
    'PhoneNumber',
    'Address',
    'Website',
    'SocialMedia'
]);

/**
 * Checks if the endpoint is of a specific enpoint type.
 *
 * @param endpoint
 * @param type
 */
export function isEndpointOfType<T extends CommunicationEndpointTypeNames>(
    endpoint: CommunicationEndpointTypes,
    type: T
): endpoint is CommunicationEndpointInterfaces[T] {
    return endpoint.$type$ === type;
}

// #### Recipes ####

export const OneInstanceEndpointRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneInstanceEndpoint',
    rule: [
        {
            itemprop: 'personId',
            itemtype: {type: 'referenceToId', allowedTypes: new Set(['Person'])}
        },
        {
            itemprop: 'instanceId',
            itemtype: {type: 'referenceToId', allowedTypes: new Set(['Instance'])}
        },
        {
            itemprop: 'personKeys',
            itemtype: {type: 'referenceToObj', allowedTypes: new Set(['Keys'])}
        },
        {
            itemprop: 'instanceKeys',
            itemtype: {type: 'referenceToObj', allowedTypes: new Set(['Keys'])}
        },
        {
            itemprop: 'url',
            itemtype: {type: 'string'},
            optional: true
        }
    ]
};

export const EmailRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'Email',
    rule: [
        {
            itemprop: 'email',
            itemtype: {type: 'string'}
        }
    ]
};

export const PhoneNumberRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'PhoneNumber',
    rule: [
        {
            itemprop: 'number',
            itemtype: {type: 'string'}
        }
    ]
};

export const AddressRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'Address',
    rule: [
        {
            itemprop: 'street',
            itemtype: {type: 'string'},
            optional: true
        },
        {
            itemprop: 'city',
            itemtype: {type: 'string'},
            optional: true
        },
        {
            itemprop: 'state',
            itemtype: {type: 'string'},
            optional: true
        },
        {
            itemprop: 'postalCode',
            itemtype: {type: 'string'},
            optional: true
        },
        {
            itemprop: 'country',
            itemtype: {type: 'string'},
            optional: true
        },
        {
            itemprop: 'label',
            itemtype: {type: 'string'},
            optional: true
        }
    ]
};

export const WebsiteRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'Website',
    rule: [
        {
            itemprop: 'url',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'label',
            itemtype: {type: 'string'},
            optional: true
        }
    ]
};

export const SocialMediaRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'SocialMedia',
    rule: [
        {
            itemprop: 'platform',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'handle',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'url',
            itemtype: {type: 'string'},
            optional: true
        }
    ]
};

// #### Reverse maps ####

export const CommunicationEndpointReverseMaps: [OneObjectTypeNames, Set<string>][] = [
    ['OneInstanceEndpoint', new Set(['*'])]
];

// #### one.core interfaces ####

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        OneInstanceEndpoint: OneInstanceEndpoint;
        Email: Email;
        PhoneNumber: PhoneNumber;
        Address: Address;
        Website: Website;
        SocialMedia: SocialMedia;
    }
}

export default [
    OneInstanceEndpointRecipe,
    EmailRecipe,
    PhoneNumberRecipe,
    AddressRecipe,
    WebsiteRecipe,
    SocialMediaRecipe
];
