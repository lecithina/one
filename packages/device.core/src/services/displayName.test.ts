import { describe, it, expect } from 'vitest';
import { computeDeviceDisplayName } from './displayName.js';
import type { NetworkDeviceInfo } from '../recipes/NetworkDeviceInfo.js';

describe('computeDeviceDisplayName', () => {
  it('should prioritize mdnsName', () => {
    const info: Partial<NetworkDeviceInfo> = {
      mac: 'AA:BB:CC:DD:EE:FF',
      networkType: 'wifi',
      mdnsName: 'my-device.local',
      hostname: 'other-name'
    };

    const result = computeDeviceDisplayName(info as NetworkDeviceInfo);
    expect(result).toBe('my-device.local');
  });

  it('should use hostname as second priority', () => {
    const info: Partial<NetworkDeviceInfo> = {
      mac: 'AA:BB:CC:DD:EE:FF',
      networkType: 'wifi',
      hostname: 'my-hostname',
      advertisedName: 'MyDevice'
    };

    const result = computeDeviceDisplayName(info as NetworkDeviceInfo);
    expect(result).toBe('my-hostname');
  });

  it('should use advertisedName as third priority', () => {
    const info: Partial<NetworkDeviceInfo> = {
      mac: 'AA:BB:CC:DD:EE:FF',
      networkType: 'btle',
      advertisedName: 'MyBTLEDevice'
    };

    const result = computeDeviceDisplayName(info as NetworkDeviceInfo);
    expect(result).toBe('MyBTLEDevice');
  });

  it('should use networkType + firmwareVersion for ESP devices', () => {
    const info: Partial<NetworkDeviceInfo> = {
      mac: 'AA:BB:CC:DD:EE:FF',
      networkType: 'esp',
      firmwareVersion: '2.1'
    };

    const result = computeDeviceDisplayName(info as NetworkDeviceInfo);
    expect(result).toBe('esp 2.1');
  });

  it('should fall back to MAC address truncated', () => {
    const info: Partial<NetworkDeviceInfo> = {
      mac: 'AA:BB:CC:DD:EE:FF',
      networkType: 'btle'
    };

    const result = computeDeviceDisplayName(info as NetworkDeviceInfo);
    expect(result).toBe('Device AA:BB:CC');
  });
});
