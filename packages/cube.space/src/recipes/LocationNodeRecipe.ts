/**
 * LocationNodeRecipe - Node in geohash-based spatial index
 *
 * LocationNode represents a geohash cell in the spatial hierarchy. Each node
 * corresponds to a geohash string, with longer strings representing more
 * precise locations (smaller cells).
 *
 * Geohash Precision:
 * - Level 1: ±2500 km (country level)
 * - Level 5: ±2.4 km (neighborhood)
 * - Level 9: ±2.4 m (room level, default)
 *
 * Versioning: Unversioned (spatial structure is immutable)
 * Reverse Maps: LocationNode → CubeObject (for objects in this cell)
 */

import type {Recipe} from '@refinio/one.core-exp/lib/recipes.js';

export const LocationNodeRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LocationNode',
    rule: [
        {
            itemprop: 'geohash',
            itemtype: {type: 'string'},
            isId: true,
        },
        {
            itemprop: 'level',
            itemtype: {type: 'number'},
            optional: false,
        },
        {
            itemprop: 'parentHash',
            itemtype: {type: 'string'},
            optional: true,
        },
        {
            itemprop: 'bounds',
            itemtype: {
                type: 'object',
                rules: [
                    {itemprop: 'minLat', itemtype: {type: 'number'}},
                    {itemprop: 'maxLat', itemtype: {type: 'number'}},
                    {itemprop: 'minLng', itemtype: {type: 'number'}},
                    {itemprop: 'maxLng', itemtype: {type: 'number'}}
                ]
            },
            optional: false,
        }
    ]
};
