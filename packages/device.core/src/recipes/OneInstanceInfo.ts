/**
 * OneInstanceInfo Recipe
 *
 * Stores ONE.core instance references. Links Instance objects to Device objects.
 */

import type { Recipe, OneObjectTypeNames, Instance } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Device } from './Device.js';

/**
 * OneInstanceInfo data interface
 */
export interface OneInstanceInfo {
  $type$: 'OneInstanceInfo';

  // ID field - references Instance (which has name + owner)
  instanceId: SHA256IdHash<Instance>; // isId: true

  // Link to logical device
  device?: SHA256IdHash<Device>;
}

/**
 * ONE.core recipe definition for OneInstanceInfo
 */
export const OneInstanceInfoRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'OneInstanceInfo',
  rule: [
    {
      itemprop: 'instanceId',
      itemtype: { type: 'string' },
      isId: true
    },
    {
      itemprop: 'device',
      itemtype: {
        type: 'referenceToId',
        allowedTypes: new Set(['Device'])
      },
      optional: true
    }
  ]
};

/**
 * Reverse map for querying OneInstanceInfo objects
 */
export const OneInstanceInfoReverseMap: [OneObjectTypeNames, Set<string>] = [
  'OneInstanceInfo',
  new Set(['device']) // Index by device for fast lookups
];
