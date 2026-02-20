/**
 * NetworkDeviceInfo Recipe
 *
 * Stores network-specific discovery information for physical devices.
 * MAC address is universal ID across all physical device types (BTLE, WiFi, Ethernet, ESP).
 */

import type { Recipe, OneObjectTypeNames } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Device } from './Device.js';

/**
 * Network types
 */
export type NetworkType = 'btle' | 'wifi' | 'ethernet' | 'esp';

/**
 * Discovery status - tracks user's relationship with discovered device
 */
export type DiscoveryStatus = 'new' | 'dismissed' | 'queried' | 'connected' | 'owned';

/**
 * NetworkDeviceInfo data interface
 */
export interface NetworkDeviceInfo {
  $type$: 'NetworkDeviceInfo';

  // ID field
  mac: string; // isId: true - MAC address

  // Network type
  networkType: NetworkType;

  // Discovery metadata (varies by network type)
  // BTLE-specific
  advertisedName?: string;
  rssi?: number;
  serviceUuids?: string[];
  manufacturerData?: string;

  // IP-based network specific
  ip?: string;
  hostname?: string;
  mdnsName?: string;

  // ESP-specific
  deviceId?: string;
  firmwareVersion?: string;

  // Link to logical device (if paired)
  device?: SHA256IdHash<Device>;

  // Lifecycle tracking
  lastSeen?: number;

  // Discovery state (versioned via ONE.core)
  discoveryStatus?: DiscoveryStatus;
  blocked?: boolean;
}

/**
 * ONE.core recipe definition for NetworkDeviceInfo
 */
export const NetworkDeviceInfoRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'NetworkDeviceInfo',
  rule: [
    {
      itemprop: 'mac',
      itemtype: { type: 'string' },
      isId: true
    },
    {
      itemprop: 'networkType',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'advertisedName',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'rssi',
      itemtype: { type: 'number' },
      optional: true
    },
    {
      itemprop: 'serviceUuids',
      itemtype: {
        type: 'bag',
        item: { type: 'string' }
      },
      optional: true
    },
    {
      itemprop: 'manufacturerData',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'ip',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'hostname',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'mdnsName',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'deviceId',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'firmwareVersion',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'device',
      itemtype: {
        type: 'referenceToId',
        allowedTypes: new Set(['Device'])
      },
      optional: true
    },
    {
      itemprop: 'lastSeen',
      itemtype: { type: 'number' },
      optional: true
    },
    {
      itemprop: 'discoveryStatus',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'blocked',
      itemtype: { type: 'boolean' },
      optional: true
    }
  ]
};

/**
 * Reverse map for querying NetworkDeviceInfo objects
 */
export const NetworkDeviceInfoReverseMap: [OneObjectTypeNames, Set<string>] = [
  'NetworkDeviceInfo',
  new Set(['device']) // Index by device for fast lookups
];
