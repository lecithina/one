/**
 * DimensionStateReferenceRecipe - Tracks latest state hash for a dimension
 *
 * Versioned object that stores the hash of the latest DimensionState
 * for a given dimension. This allows looking up saved state on startup.
 *
 * ID = dimensionName (unique per dimension)
 */

import type {Recipe} from '@refinio/one.core-exp/lib/recipes.js';

export const DimensionStateReferenceRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'DimensionStateReference',
    rule: [
        {
            // Dimension name - serves as unique ID
            itemprop: 'dimensionName',
            itemtype: {type: 'string'},
            isId: true,
            optional: false,
        },
        {
            // Hash of the latest DimensionState object
            itemprop: 'stateHash',
            itemtype: {type: 'string'},
            optional: false,
        },
        {
            // Last updated timestamp
            itemprop: 'updated',
            itemtype: {type: 'number'},
            optional: false,
        }
    ]
};
