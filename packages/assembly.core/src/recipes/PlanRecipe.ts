import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

export const PlanRecipe: Recipe = {
    $type$: 'Recipe' as const,
    name: 'Plan',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^Plan$/ }
        },
        {
            itemprop: 'id',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'name',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'description',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'demandPatterns',
            itemtype: {
                type: 'array',
                item: {
                    type: 'object',
                    rules: [
                        {
                            itemprop: 'keywords',
                            itemtype: {
                                type: 'array',
                                item: { type: 'string' }
                            }
                        },
                        {
                            itemprop: 'urgency',
                            itemtype: { type: 'integer' },
                            optional: true
                        },
                        {
                            itemprop: 'criteria',
                            itemtype: { type: 'stringifiable' },
                            optional: true
                        }
                    ]
                }
            }
        },
        {
            itemprop: 'supplyPatterns',
            itemtype: {
                type: 'array',
                item: {
                    type: 'object',
                    rules: [
                        {
                            itemprop: 'keywords',
                            itemtype: {
                                type: 'array',
                                item: { type: 'string' }
                            }
                        },
                        {
                            itemprop: 'minTrustScore',
                            itemtype: { type: 'number' },
                            optional: true
                        },
                        {
                            itemprop: 'contextLevel',
                            itemtype: { type: 'integer' },
                            optional: true
                        }
                    ]
                }
            }
        },
        {
            itemprop: 'matchingLogic',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'minMatchScore',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'metadata',
            itemtype: {
                type: 'map',
                key: { type: 'string' },
                value: { type: 'string' }
            },
            optional: true
        },
        {
            itemprop: 'creator',
            itemtype: {
                type: 'referenceToId',
                allowedTypes: new Set(['Person'])
            },
            optional: true
        },
        {
            itemprop: 'created',
            itemtype: { type: 'integer' }
        },
        {
            itemprop: 'modified',
            itemtype: { type: 'integer' },
            optional: true
        },
        {
            itemprop: 'status',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'domain',
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};

export default PlanRecipe;
