// packages/connection.btle/src/types.ts

/**
 * Platform adapter interface for BTLE operations.
 * Implementations exist for Node.js (noble/bleno) and React Native (ble-plx).
 */
export interface BLEPlatformAdapter {
  // Central mode (scanning for devices)
  startScan(serviceUUIDs: string[]): Promise<void>;
  stopScan(): Promise<void>;
  onDeviceDiscovered(callback: (device: DiscoveredBLEDevice) => void): void;
  connectToDevice(deviceId: string): Promise<ConnectedDevice>;

  // Peripheral mode (advertising as a device)
  startAdvertising(config: AdvertisingConfig): Promise<void>;
  stopAdvertising(): Promise<void>;
  onCentralConnected(callback: (centralId: string) => void): void;
  onCentralDisconnected(callback: (centralId: string) => void): void;
  notifyCharacteristic(charUUID: string, data: Uint8Array): Promise<void>;

  // State management
  getState(): Promise<BLEState>;
  onStateChange(callback: (state: BLEState) => void): void;
  destroy(): Promise<void>;
}

export type BLEState = 'unknown' | 'resetting' | 'unsupported' | 'unauthorized' | 'poweredOff' | 'poweredOn';

export interface DiscoveredBLEDevice {
  id: string;
  name: string | null;
  rssi: number;
  serviceUUIDs: string[];
  manufacturerData?: Uint8Array;
  discoveredAt: number;
}

export interface ConnectedDevice {
  id: string;
  name: string | null;
  mtu: number;
  readCharacteristic(serviceUUID: string, charUUID: string): Promise<Uint8Array>;
  writeCharacteristic(serviceUUID: string, charUUID: string, data: Uint8Array, withResponse?: boolean): Promise<void>;
  subscribeToCharacteristic(serviceUUID: string, charUUID: string, callback: (data: Uint8Array) => void): Promise<() => void>;
  disconnect(): Promise<void>;
}

export interface AdvertisingConfig {
  localName: string;
  serviceUUIDs: string[];
  characteristics: CharacteristicDefinition[];
}

export interface CharacteristicDefinition {
  uuid: string;
  properties: CharacteristicProperties;
  onRead?: () => Uint8Array | null;
  onWrite?: (data: Uint8Array, withResponse: boolean) => void;
}

export interface CharacteristicProperties {
  read?: boolean;
  write?: boolean;
  writeWithoutResponse?: boolean;
  notify?: boolean;
  indicate?: boolean;
}

// Message types for GATT communication
export enum MessageType {
  HANDSHAKE = 0x01,
  TEXT_MESSAGE = 0x02,
  BINARY_DATA = 0x03,
  CREDENTIAL_EXCHANGE = 0x04,
  PAIRING_REQUEST = 0x05,
  PAIRING_RESPONSE = 0x06,
  HEARTBEAT = 0x07,
  DISCOVERY_ANNOUNCE = 0x08,
  QUICVC_INIT = 0x09,
  CONNECTION_CLOSE = 0x0A,
}

export interface GATTMessage {
  type: MessageType;
  payload: Uint8Array;
  timestamp: number;
  deviceId: string;
}

export interface PeerDevice {
  id: string;
  name: string;
  isConnected: boolean;
  rssi?: number;
  mtu: number;
  lastSeen: number;
  credentials?: unknown;
}
