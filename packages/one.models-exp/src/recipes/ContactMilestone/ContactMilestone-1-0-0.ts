import type {Recipe, Person} from '@refinio/one.core-exp/lib/recipes.js';
import type {SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';

// #### Typescript interfaces ####

export interface ContactMilestone {
    $type$: 'ContactMilestone';
    milestoneType: string;
    date: string;
    label: string;
    linkedPersonId?: SHA256IdHash<Person>;
    recurring: boolean;
}

// #### one.core interfaces ####

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        ContactMilestone: ContactMilestone;
    }
}

// #### Recipes ####

const ContactMilestoneRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ContactMilestone',
    rule: [
        {
            itemprop: 'milestoneType',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'date',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'label',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'linkedPersonId',
            itemtype: {type: 'referenceToId', allowedTypes: new Set(['Person'])},
            isId: true,
            optional: true
        },
        {
            itemprop: 'recurring',
            itemtype: {type: 'boolean'}
        }
    ]
};

export default ContactMilestoneRecipe;
