/**
 * KeywordClean Recipe - Identity-only keyword
 *
 * Identity is normalizedForm. NO embedded metadata.
 * Metadata (frequency, contexts) computed from Stories via KeywordMetadataService.
 *
 * This replaces the deprecated Keyword recipe which violated content-addressed principles.
 */
import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

export const KeywordCleanRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'KeywordClean',
    rule: [
        {
            itemprop: 'normalizedForm',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'displayForm',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'type',
            itemtype: { type: 'string' }
            // Values: 'entity' | 'concept' | 'action' | 'attribute' | 'other'
        },
        {
            itemprop: 'language',
            itemtype: { type: 'string' }
            // ISO 639-1 code (e.g., 'en', 'de')
        }
    ]
};
