import type { Recipe, Person, OneObjectTypes } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';

export interface Plan {
    $type$: 'Plan';
    id: string;
    name: string;
    description?: string;
    demandPatterns: Array<{
        keywords: string[];
        urgency?: number;
        criteria?: Record<string, unknown>;
    }>;
    supplyPatterns: Array<{
        keywords: string[];
        minTrustScore?: number;
        contextLevel?: number;
    }>;
    matchingLogic?: string;
    minMatchScore?: number;
    metadata?: Map<string, string>;
    creator?: SHA256IdHash<Person>;
    created: number;
    modified?: number;
    status?: string;
    domain?: string;
}

export const StoryRecipe: Recipe = {
    $type$: 'Recipe' as const,
    name: 'Story',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^Story$/ }
        },
        {
            itemprop: 'id',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'title',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'plan',
            itemtype: {
                type: 'referenceToId',
                allowedTypes: new Set(['Plan'])
            }
        },
        {
            itemprop: 'product',
            itemtype: {
                type: 'referenceToObj',
                allowedTypes: new Set(['*'])
            }
        },
        {
            itemprop: 'instanceVersion',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'created',
            itemtype: { type: 'integer' }
        },
        {
            itemprop: 'duration',
            itemtype: { type: 'integer' },
            optional: true
        },
        {
            itemprop: 'owner',
            itemtype: {
                type: 'referenceToId',
                allowedTypes: new Set(['Person'])
            },
            optional: true
        }
    ]
};

export interface Story {
    $type$: 'Story';
    id: string;
    title: string;
    plan: SHA256IdHash<Plan>;
    product: SHA256Hash<OneObjectTypes>;
    instanceVersion: string;
    created: number;
    duration?: number;
    owner?: SHA256IdHash<Person>;
}

export default StoryRecipe;
