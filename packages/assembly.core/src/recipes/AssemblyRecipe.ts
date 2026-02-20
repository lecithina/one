/**
 * Assembly Recipe - Entity version history container
 *
 * Assembly tracks the version history of any entity over time:
 * - entity: The ID object being tracked (ID property) - any type
 * - storyRef: The Story documenting what changed in this version
 *
 * Each store with same entity creates a new version.
 * Different versions can have different storyRef values.
 */

import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

export const AssemblyRecipe: Recipe = {
    $type$: 'Recipe' as const,
    name: 'Assembly',
    rule: [
        {
            // Entity reference - ID property (any ID object type)
            // Assembly is uniquely identified by which entity it tracks
            itemprop: 'entity',
            itemtype: {
                type: 'referenceToId',
                allowedTypes: new Set(['*']) // Accept any ID object
            },
            isId: true
        },
        {
            // Story reference - what changed in this version
            // NOT the ID - can change between versions
            itemprop: 'storyRef',
            itemtype: {
                type: 'referenceToId',
                allowedTypes: new Set(['Story'])
            }
        },
        {
            // When this assembly version was created
            itemprop: 'created',
            itemtype: { type: 'integer' }
        },
        {
            // Optional display title (overrides Story.title for display)
            // Allows app to provide context-rich titles like "Contact John created with trust level high"
            itemprop: 'title',
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};

export default AssemblyRecipe;
