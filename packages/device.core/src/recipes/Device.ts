/**
 * Device Recipe
 *
 * Represents a logical device with user-friendly identity.
 * Uses composite key (name + owner) for unique identification.
 * References one or more network interfaces (NetworkDeviceInfo or OneInstanceInfo).
 */

import type { Recipe, OneObjectTypeNames, Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { NetworkDeviceInfo } from './NetworkDeviceInfo.js';
import type { OneInstanceInfo } from './OneInstanceInfo.js';

/**
 * Device data interface
 */
export interface Device {
  $type$: 'Device';

  // ID fields - composite key (name + owner)
  name: string; // isId: true - User-given name
  owner: SHA256IdHash<Person>; // isId: true - Who owns this device

  // Network interfaces
  interfaces: Set<SHA256IdHash<NetworkDeviceInfo | OneInstanceInfo>>;

  // Display info
  displayName: string; // User-friendly display name
  manufacturer?: string; // Device manufacturer
  model?: string; // Device model
  description?: string; // User description
}

/**
 * ONE.core recipe definition for Device
 */
export const DeviceRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'Device',
  rule: [
    {
      itemprop: 'name',
      itemtype: { type: 'string' },
      isId: true
    },
    {
      itemprop: 'owner',
      itemtype: {
        type: 'referenceToId',
        allowedTypes: new Set(['Person'])
      },
      isId: true
    },
    {
      itemprop: 'interfaces',
      itemtype: {
        type: 'set',
        item: { type: 'string' } // SHA256IdHash references
      }
    },
    {
      itemprop: 'displayName',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'manufacturer',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'model',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'description',
      itemtype: { type: 'string' },
      optional: true
    }
  ]
};

/**
 * Reverse map for querying Device objects
 */
export const DeviceReverseMap: [OneObjectTypeNames, Set<string>] = [
  'Device',
  new Set(['owner']) // Index by owner for fast lookups
];
