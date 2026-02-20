// packages/connection.btle/src/constants.ts

/**
 * GATT Service and Characteristic UUIDs for Lama app-to-app communication.
 * These must match across all platforms (iOS, Android, Electron).
 */
export const GATT_UUIDS = {
  // Primary service for LAMA app communication
  LAMA_SERVICE: '4fafc201-1fb5-459e-8fcc-c5c9c331914b',

  // Characteristics for message exchange
  MESSAGE_TX: 'beb5483e-36e1-4688-b7f5-ea07361b26a8',
  MESSAGE_RX: 'beb5483f-36e1-4688-b7f5-ea07361b26a9',

  // Characteristics for device info and pairing
  DEVICE_INFO: 'beb54840-36e1-4688-b7f5-ea07361b26aa',
  PAIRING_REQUEST: 'beb54841-36e1-4688-b7f5-ea07361b26ab',
  PAIRING_RESPONSE: 'beb54842-36e1-4688-b7f5-ea07361b26ac',

  // Characteristics for QUIC-VC handshake
  QUICVC_HANDSHAKE: 'beb54843-36e1-4688-b7f5-ea07361b26ad',
  QUICVC_CREDENTIAL: 'beb54844-36e1-4688-b7f5-ea07361b26ae',

  // Control characteristics
  CONNECTION_STATUS: 'beb54845-36e1-4688-b7f5-ea07361b26af',
  MTU_EXCHANGE: 'beb54846-36e1-4688-b7f5-ea07361b26b0',

  // ESP32 compatibility service
  ESP32_SERVICE: '4fafc202-1fb5-459e-8fcc-c5c9c331914b',
  ESP32_LED_CONTROL: 'beb54847-36e1-4688-b7f5-ea07361b26b1',
  ESP32_SENSOR_DATA: 'beb54848-36e1-4688-b7f5-ea07361b26b2',
} as const;

// Default timeouts and intervals
export const BTLE_CONFIG = {
  SCAN_TIMEOUT_MS: 10000,
  CONNECTION_TIMEOUT_MS: 30000,
  MTU_DEFAULT: 23,
  MTU_REQUESTED: 512,
  HEARTBEAT_INTERVAL_MS: 5000,
  DEVICE_EXPIRY_MS: 60000,
} as const;
