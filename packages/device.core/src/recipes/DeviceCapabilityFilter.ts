/**
 * DeviceCapabilityFilter Recipe
 *
 * Defines per-user, per-device capability restrictions. Separate from trust levels.
 * Allows fine-grained control over what capabilities a specific device can use for a specific user.
 */

import type { Recipe, OneObjectTypeNames } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Device } from './Device.js';

/**
 * DeviceCapabilityFilter data interface
 */
export interface DeviceCapabilityFilter {
  $type$: 'DeviceCapabilityFilter';

  // ID fields (calculated by system) - composite key
  device: SHA256IdHash<Device>; // isId: true
  user: SHA256IdHash<any>; // isId: true - Will be Person once defined

  // Filter rules
  allowedCapabilities?: string[];
  blockedCapabilities?: string[];
  allowedNetworks?: string[];
}

/**
 * ONE.core recipe definition for DeviceCapabilityFilter
 */
export const DeviceCapabilityFilterRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'DeviceCapabilityFilter',
  rule: [
    {
      itemprop: 'device',
      itemtype: {
        type: 'referenceToId',
        allowedTypes: new Set(['Device'])
      },
      isId: true
    },
    {
      itemprop: 'user',
      itemtype: {
        type: 'referenceToId',
        allowedTypes: new Set(['Person'])
      },
      isId: true
    },
    {
      itemprop: 'allowedCapabilities',
      itemtype: {
        type: 'bag',
        item: { type: 'string' }
      },
      optional: true
    },
    {
      itemprop: 'blockedCapabilities',
      itemtype: {
        type: 'bag',
        item: { type: 'string' }
      },
      optional: true
    },
    {
      itemprop: 'allowedNetworks',
      itemtype: {
        type: 'bag',
        item: { type: 'string' }
      },
      optional: true
    }
  ]
};

/**
 * Reverse map for querying DeviceCapabilityFilter objects
 */
export const DeviceCapabilityFilterReverseMap: [OneObjectTypeNames, Set<string>] = [
  'DeviceCapabilityFilter',
  new Set(['device', 'user']) // Index by device and user for fast lookups
];
