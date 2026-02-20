/**
 * Display Name Generation
 *
 * Computes human-readable device names from metadata.
 */

import type { NetworkDeviceInfo } from '../recipes/NetworkDeviceInfo.js';
import type { OneInstanceInfo } from '../recipes/OneInstanceInfo.js';

/**
 * Compute display name from NetworkDeviceInfo
 *
 * Priority: mdnsName > hostname > advertisedName > networkType + firmwareVersion > MAC address
 */
export function computeDeviceDisplayName(
  info: NetworkDeviceInfo
): string {
  // Priority 1: mDNS name
  if (info.mdnsName) {
    return info.mdnsName;
  }

  // Priority 2: Hostname
  if (info.hostname) {
    return info.hostname;
  }

  // Priority 3: Advertised name (BTLE)
  if (info.advertisedName) {
    return info.advertisedName;
  }

  // Priority 4: Network type + firmware version (ESP)
  if (info.firmwareVersion) {
    return `${info.networkType} ${info.firmwareVersion}`;
  }

  // Fallback: Truncated MAC address
  return `Device ${info.mac.substring(0, 8)}`;
}

/**
 * Compute display name from OneInstanceInfo
 *
 * For ONE instances, we'll need to resolve the Instance object to get name
 * For now, just use instance ID truncated
 */
export function computeInstanceDisplayName(
  info: OneInstanceInfo
): string {
  // In full implementation, would resolve Instance object
  // For now, truncate instance ID
  return `Instance ${info.instanceId.substring(0, 16)}...`;
}
