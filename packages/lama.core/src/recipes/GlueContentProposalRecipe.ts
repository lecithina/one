// packages/lama.core/src/recipes/GlueContentProposalRecipe.ts
import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

export const GlueContentProposalRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'GlueContentProposal',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^GlueContentProposal$/ }
        },
        {
            itemprop: 'sourceUrl',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'sourceType',
            itemtype: { type: 'string', regexp: /^(rss|youtube|document)$/ }
        },
        {
            itemprop: 'sourceTitle',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'originalContent',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'rewrittenContent',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'memoryHash',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'createdAt',
            itemtype: { type: 'integer' }
        },
        {
            itemprop: '$versionHash$',
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};
