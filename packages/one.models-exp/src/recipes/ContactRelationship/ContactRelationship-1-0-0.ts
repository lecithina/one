import type {Recipe, Person} from '@refinio/one.core-exp/lib/recipes.js';
import type {SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';

// #### Typescript interfaces ####

export interface ContactRelationship {
    $type$: 'ContactRelationship';
    targetPersonId: SHA256IdHash<Person>;
    relationshipType: string;
    label?: string;
}

// #### one.core interfaces ####

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        ContactRelationship: ContactRelationship;
    }
}

// #### Recipes ####

const ContactRelationshipRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ContactRelationship',
    rule: [
        {
            itemprop: 'targetPersonId',
            itemtype: {type: 'referenceToId', allowedTypes: new Set(['Person'])},
            isId: true
        },
        {
            itemprop: 'relationshipType',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'label',
            itemtype: {type: 'string'},
            optional: true
        }
    ]
};

export default ContactRelationshipRecipe;
