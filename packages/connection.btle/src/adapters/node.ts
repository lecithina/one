// packages/connection.btle/src/adapters/node.ts

import type {
  BLEPlatformAdapter,
  BLEState,
  DiscoveredBLEDevice,
  ConnectedDevice,
  AdvertisingConfig,
  CharacteristicDefinition,
} from '../types.js';
import { normalizeUUID } from '../utils.js';

/**
 * Node.js BLE adapter using @abandonware/noble (central) and @abandonware/bleno (peripheral).
 * Used in Electron main process for desktop BTLE support.
 */
export function createNodeAdapter(): BLEPlatformAdapter {
  // Lazy imports to avoid requiring these in React Native
  let noble: any = null;
  let bleno: any = null;

  const discoveredCallbacks: ((device: DiscoveredBLEDevice) => void)[] = [];
  const centralConnectedCallbacks: ((centralId: string) => void)[] = [];
  const centralDisconnectedCallbacks: ((centralId: string) => void)[] = [];
  const stateChangeCallbacks: ((state: BLEState) => void)[] = [];

  let currentService: unknown = null;
  let characteristics: Map<string, unknown> = new Map();

  const adapter: BLEPlatformAdapter = {
    async startScan(serviceUUIDs: string[]): Promise<void> {
      if (!noble) {
        const nobleModule = await import('@abandonware/noble' as any);
        // Dynamic import of CJS module returns { default: ... }
        noble = nobleModule.default || nobleModule;
      }

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('BLE not powered on')), 10000);

        if (noble!.state === 'poweredOn') {
          clearTimeout(timeout);
          resolve();
        } else {
          noble!.on('stateChange', (state: any) => {
            if (state === 'poweredOn') {
              clearTimeout(timeout);
              resolve();
            }
          });
        }
      });

      noble!.on('discover', (peripheral: any) => {
        const device: DiscoveredBLEDevice = {
          id: peripheral.id,
          name: peripheral.advertisement.localName || null,
          rssi: peripheral.rssi,
          serviceUUIDs: peripheral.advertisement.serviceUuids?.map(normalizeUUID) || [],
          manufacturerData: peripheral.advertisement.manufacturerData
            ? new Uint8Array(peripheral.advertisement.manufacturerData)
            : undefined,
          discoveredAt: Date.now(),
        };
        discoveredCallbacks.forEach(cb => cb(device));
      });

      noble!.startScanning(serviceUUIDs.map(u => u.replace(/-/g, '')), true);
    },

    async stopScan(): Promise<void> {
      noble?.stopScanning();
    },

    onDeviceDiscovered(callback: (device: DiscoveredBLEDevice) => void): void {
      discoveredCallbacks.push(callback);
    },

    async connectToDevice(deviceId: string): Promise<ConnectedDevice> {
      throw new Error('connectToDevice not yet implemented for Node adapter');
    },

    async startAdvertising(config: AdvertisingConfig): Promise<void> {
      if (!bleno) {
        const blenoModule = await import('@abandonware/bleno' as any);
        // Dynamic import of CJS module returns { default: ... }
        bleno = blenoModule.default || blenoModule;
      }

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Bleno not powered on')), 10000);

        if (bleno!.state === 'poweredOn') {
          clearTimeout(timeout);
          resolve();
        } else {
          bleno!.on('stateChange', (state: any) => {
            if (state === 'poweredOn') {
              clearTimeout(timeout);
              resolve();
            }
          });
        }
      });

      // Build characteristics
      const blenoChars = config.characteristics.map(charDef => {
        const props: string[] = [];
        if (charDef.properties.read) props.push('read');
        if (charDef.properties.write) props.push('write');
        if (charDef.properties.writeWithoutResponse) props.push('writeWithoutResponse');
        if (charDef.properties.notify) props.push('notify');

        return new bleno!.Characteristic({
          uuid: charDef.uuid.replace(/-/g, ''),
          properties: props,
          onReadRequest: charDef.onRead
            ? (_offset: number, callback: (result: number, data?: Buffer) => void) => {
                const data = charDef.onRead!();
                callback(bleno!.Characteristic.RESULT_SUCCESS, data ? Buffer.from(data) : undefined);
              }
            : undefined,
          onWriteRequest: charDef.onWrite
            ? (data: Buffer, _offset: number, withResponse: boolean, callback: (result: number) => void) => {
                charDef.onWrite!(new Uint8Array(data), withResponse);
                callback(bleno!.Characteristic.RESULT_SUCCESS);
              }
            : undefined,
        });
      });

      // Create and set service
      const serviceUUID = config.serviceUUIDs[0]?.replace(/-/g, '') || '';
      currentService = new bleno!.PrimaryService({
        uuid: serviceUUID,
        characteristics: blenoChars,
      });

      bleno!.setServices([currentService as any]);
      bleno!.startAdvertising(config.localName, config.serviceUUIDs.map(u => u.replace(/-/g, '')));
    },

    async stopAdvertising(): Promise<void> {
      bleno?.stopAdvertising();
    },

    onCentralConnected(callback: (centralId: string) => void): void {
      centralConnectedCallbacks.push(callback);
      bleno?.on('accept', (clientAddress: string) => {
        callback(clientAddress);
      });
    },

    onCentralDisconnected(callback: (centralId: string) => void): void {
      centralDisconnectedCallbacks.push(callback);
      bleno?.on('disconnect', (clientAddress: string) => {
        callback(clientAddress);
      });
    },

    async notifyCharacteristic(_charUUID: string, _data: Uint8Array): Promise<void> {
      // TODO: Implement notification via stored characteristic reference
      throw new Error('notifyCharacteristic not yet implemented');
    },

    async getState(): Promise<BLEState> {
      if (noble) {
        return noble.state as BLEState;
      }
      if (bleno) {
        return bleno.state as BLEState;
      }
      return 'unknown';
    },

    onStateChange(callback: (state: BLEState) => void): void {
      stateChangeCallbacks.push(callback);
      noble?.on('stateChange', (state: any) => callback(state as BLEState));
      bleno?.on('stateChange', (state: any) => callback(state as BLEState));
    },

    async destroy(): Promise<void> {
      noble?.stopScanning();
      bleno?.stopAdvertising();
    },
  };

  return adapter;
}
