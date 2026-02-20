import type {Recipe} from '@refinio/one.core-exp/lib/recipes.js';
import type {SHA256Hash} from '@refinio/one.core-exp/lib/util/type-checks.js';

// #### Typescript interfaces ####

export interface CommunicationEvent {
    $type$: 'CommunicationEvent';
    timestamp: number;
    channelType: string;
    endpointRef?: SHA256Hash;
    assemblyRef?: SHA256Hash;
    direction: string;
    notes?: string;
    source: string;
}

// #### one.core interfaces ####

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        CommunicationEvent: CommunicationEvent;
    }
}

// #### Recipes ####

const CommunicationEventRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'CommunicationEvent',
    rule: [
        {
            itemprop: 'timestamp',
            itemtype: {type: 'number'}
        },
        {
            itemprop: 'channelType',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'endpointRef',
            itemtype: {type: 'referenceToObj', allowedTypes: new Set(['*'])},
            optional: true
        },
        {
            itemprop: 'assemblyRef',
            itemtype: {type: 'referenceToObj', allowedTypes: new Set(['*'])},
            optional: true
        },
        {
            itemprop: 'direction',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'notes',
            itemtype: {type: 'string'},
            optional: true
        },
        {
            itemprop: 'source',
            itemtype: {type: 'string'}
        }
    ]
};

export default CommunicationEventRecipe;
