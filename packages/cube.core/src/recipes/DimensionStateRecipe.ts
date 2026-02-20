/**
 * DimensionStateRecipe - Bulk storage for dimension index state
 *
 * Stores the entire serialized state of a dimension index as a single
 * unversioned object. This is redundant derived data for quick dimensional
 * access - the canonical data lives in the object store.
 *
 * Unversioned: Content-addressed, same state = same hash
 * - Each save creates a new object if state changed
 * - Caller tracks the current hash per dimension
 */

import type {Recipe} from '@refinio/one.core-exp/lib/recipes.js';

export const DimensionStateRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'DimensionState',
    rule: [
        {
            // Dimension name identifier
            itemprop: 'dimensionName',
            itemtype: {type: 'string'},
            optional: false,
        },
        {
            // Serialized index state (JSON string)
            itemprop: 'state',
            itemtype: {type: 'string'},
            optional: false,
        },
        {
            // Number of entries in the index
            itemprop: 'entryCount',
            itemtype: {type: 'number'},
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
