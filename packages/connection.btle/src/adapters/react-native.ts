// packages/connection.btle/src/adapters/react-native.ts

import type {
  BLEPlatformAdapter,
  BLEState,
  DiscoveredBLEDevice,
  ConnectedDevice,
  AdvertisingConfig,
} from '../types.js';
import { normalizeUUID } from '../utils.js';

/**
 * React Native BLE adapter using react-native-ble-plx.
 * Used in lama.ios and lama.android for mobile BTLE support.
 *
 * Note: Peripheral mode requires native GATTPeripheralModule (iOS) or
 * react-native-ble-peripheral (Android).
 */
export function createReactNativeAdapter(bleManager: unknown, peripheralModule?: unknown): BLEPlatformAdapter {
  // Type the bleManager (from react-native-ble-plx)
  const manager = bleManager as {
    state: () => Promise<string>;
    onStateChange: (callback: (state: string) => void, emitCurrentState?: boolean) => { remove: () => void };
    startDeviceScan: (
      serviceUUIDs: string[] | null,
      options: unknown,
      callback: (error: unknown, device: unknown) => void
    ) => void;
    stopDeviceScan: () => void;
    connectToDevice: (deviceId: string, options?: unknown) => Promise<unknown>;
    destroy: () => void;
  };

  const discoveredCallbacks: ((device: DiscoveredBLEDevice) => void)[] = [];
  const centralConnectedCallbacks: ((centralId: string) => void)[] = [];
  const centralDisconnectedCallbacks: ((centralId: string) => void)[] = [];
  const stateChangeCallbacks: ((state: BLEState) => void)[] = [];

  const adapter: BLEPlatformAdapter = {
    async startScan(serviceUUIDs: string[]): Promise<void> {
      manager.startDeviceScan(
        serviceUUIDs.length > 0 ? serviceUUIDs : null,
        { allowDuplicates: true },
        (error, device) => {
          if (error || !device) return;

          const d = device as {
            id: string;
            name?: string;
            rssi?: number;
            serviceUUIDs?: string[];
            manufacturerData?: string;
          };

          const bleDevice: DiscoveredBLEDevice = {
            id: d.id,
            name: d.name || null,
            rssi: d.rssi || -100,
            serviceUUIDs: d.serviceUUIDs?.map(normalizeUUID) || [],
            manufacturerData: d.manufacturerData
              ? base64ToUint8Array(d.manufacturerData)
              : undefined,
            discoveredAt: Date.now(),
          };
          discoveredCallbacks.forEach(cb => cb(bleDevice));
        }
      );
    },

    async stopScan(): Promise<void> {
      manager.stopDeviceScan();
    },

    onDeviceDiscovered(callback: (device: DiscoveredBLEDevice) => void): void {
      discoveredCallbacks.push(callback);
    },

    async connectToDevice(deviceId: string): Promise<ConnectedDevice> {
      const device = await manager.connectToDevice(deviceId) as {
        id: string;
        name?: string;
        mtu: number;
        discoverAllServicesAndCharacteristics: () => Promise<unknown>;
        readCharacteristicForService: (serviceUUID: string, charUUID: string) => Promise<{ value?: string }>;
        writeCharacteristicWithResponseForService: (serviceUUID: string, charUUID: string, value: string) => Promise<void>;
        writeCharacteristicWithoutResponseForService: (serviceUUID: string, charUUID: string, value: string) => Promise<void>;
        monitorCharacteristicForService: (
          serviceUUID: string,
          charUUID: string,
          callback: (error: unknown, char: { value?: string } | null) => void
        ) => { remove: () => void };
        cancelConnection: () => Promise<void>;
      };

      await device.discoverAllServicesAndCharacteristics();

      return {
        id: device.id,
        name: device.name || null,
        mtu: device.mtu || 23,

        async readCharacteristic(serviceUUID: string, charUUID: string): Promise<Uint8Array> {
          const result = await device.readCharacteristicForService(serviceUUID, charUUID);
          return result.value ? base64ToUint8Array(result.value) : new Uint8Array();
        },

        async writeCharacteristic(serviceUUID: string, charUUID: string, data: Uint8Array, withResponse = true): Promise<void> {
          const base64 = uint8ArrayToBase64(data);
          if (withResponse) {
            await device.writeCharacteristicWithResponseForService(serviceUUID, charUUID, base64);
          } else {
            await device.writeCharacteristicWithoutResponseForService(serviceUUID, charUUID, base64);
          }
        },

        async subscribeToCharacteristic(
          serviceUUID: string,
          charUUID: string,
          callback: (data: Uint8Array) => void
        ): Promise<() => void> {
          const subscription = device.monitorCharacteristicForService(
            serviceUUID,
            charUUID,
            (error, char) => {
              if (!error && char?.value) {
                callback(base64ToUint8Array(char.value));
              }
            }
          );
          return () => subscription.remove();
        },

        async disconnect(): Promise<void> {
          await device.cancelConnection();
        },
      };
    },

    async startAdvertising(config: AdvertisingConfig): Promise<void> {
      if (!peripheralModule) {
        throw new Error('Peripheral mode requires GATTPeripheralModule (iOS) or ble-peripheral (Android)');
      }
      // Delegate to native peripheral module
      const pm = peripheralModule as {
        startAdvertising: (name: string, serviceUUIDs: string[]) => Promise<void>;
        setupService: (serviceUUID: string, characteristics: unknown[]) => Promise<void>;
      };

      await pm.setupService(config.serviceUUIDs[0], config.characteristics);
      await pm.startAdvertising(config.localName, config.serviceUUIDs);
    },

    async stopAdvertising(): Promise<void> {
      if (peripheralModule) {
        const pm = peripheralModule as { stopAdvertising: () => Promise<void> };
        await pm.stopAdvertising();
      }
    },

    onCentralConnected(callback: (centralId: string) => void): void {
      centralConnectedCallbacks.push(callback);
    },

    onCentralDisconnected(callback: (centralId: string) => void): void {
      centralDisconnectedCallbacks.push(callback);
    },

    async notifyCharacteristic(charUUID: string, data: Uint8Array): Promise<void> {
      if (peripheralModule) {
        const pm = peripheralModule as {
          updateValue: (charUUID: string, value: string) => Promise<void>
        };
        await pm.updateValue(charUUID, uint8ArrayToBase64(data));
      }
    },

    async getState(): Promise<BLEState> {
      const state = await manager.state();
      return state.toLowerCase().replace('powered', 'powered') as BLEState;
    },

    onStateChange(callback: (state: BLEState) => void): void {
      stateChangeCallbacks.push(callback);
      manager.onStateChange((state) => {
        callback(state.toLowerCase() as BLEState);
      }, true);
    },

    async destroy(): Promise<void> {
      manager.stopDeviceScan();
      manager.destroy();
    },
  };

  return adapter;
}

// Helper functions (inline to avoid import issues in RN)
function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
