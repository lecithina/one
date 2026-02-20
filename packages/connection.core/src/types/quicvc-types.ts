/**
 * QuicVC Types - QUIC with Verifiable Credentials
 *
 * Platform-agnostic type definitions for QuicVC protocol.
 * Implements QUIC-style transport with VC-based authentication replacing TLS.
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * Device Identity Credential
 *
 * Carries the device's Ed25519 public key during QuicVC handshake.
 * Trust is resolved via TrustRelationship: publicKey → personId → trustLevel.
 */
export interface DeviceIdentityCredential {
  id: string;
  credentialSubject: {
    id: string;
    publicKeyHex: string;
  };
}

import type { TrustLevel } from '@refinio/trust.core/types/trust-types.js';

/**
 * Peer Trust Information
 *
 * Result of trust verification for a peer's public key.
 * Resolved from TrustRelationship objects: publicKey → personId → trustLevel.
 */
export interface PeerTrustInfo {
  personId: SHA256IdHash<Person>;
  trustLevel: TrustLevel;
  publicKey: string;
}

/**
 * Discovered Device
 *
 * Represents a device discovered via BTLE or UDP.
 * Contains network info and credentials for establishing connection.
 */
export interface DiscoveredDevice {
  deviceId: string;
  address: string;
  port: number;
  credential: DeviceIdentityCredential;
  discoveryMethod: 'btle' | 'udp' | 'mdns' | 'manual';
  rssi?: number; // Signal strength (BTLE only)
  discoveredAt: number; // Timestamp
  lastSeen: number; // Timestamp
}

/**
 * QuicVC Packet Types
 *
 * Different packet types in the QuicVC protocol.
 */
export enum QuicVCPacketType {
  INITIAL = 0x00,      // Contains VC_INIT frame
  HANDSHAKE = 0x01,    // Contains VC_RESPONSE frame
  PROTECTED = 0x02,    // Regular data packets (encrypted)
  RETRY = 0x03         // Retry with different parameters
}

/**
 * QuicVC Frame Types
 *
 * Different frame types that can be embedded in packets.
 */
export enum QuicVCFrameType {
  VC_INIT = 0x10,      // Client credential presentation
  VC_RESPONSE = 0x11,  // Server credential response
  VC_ACK = 0x12,       // Acknowledge VC exchange
  STREAM = 0x08,       // Stream data (QUIC standard)
  ACK = 0x02,          // Acknowledgment (QUIC standard)
  HEARTBEAT = 0x20,    // Custom heartbeat frame
  DISCOVERY = 0x30,    // Device discovery announcement
  CONNECTION_CLOSE = 0x1C // Connection close frame
}

/**
 * QuicVC Connection State
 *
 * Lifecycle states of a QuicVC connection.
 */
export type QuicVCConnectionState =
  | 'initial'     // Connection created, not yet authenticated
  | 'handshake'   // Exchanging credentials
  | 'established' // Authenticated and encrypted
  | 'closed';     // Connection terminated

/**
 * QuicVC Connection Info
 *
 * Metadata about an active QuicVC connection.
 */
export interface QuicVCConnectionInfo {
  deviceId: string;
  address: string;
  port: number;
  state: QuicVCConnectionState;
  isServer: boolean;
  peerTrust: PeerTrustInfo | null;
  createdAt: number;
  lastActivity: number;
}

/**
 * Discovery Service Interface
 *
 * Platform-agnostic interface for device discovery.
 * Implemented by connection.btle and connection.udp packages.
 */
export interface DiscoveryService {
  /**
   * Start scanning/announcing for devices
   */
  start(): Promise<void>;

  /**
   * Stop scanning/announcing
   */
  stop(): Promise<void>;

  /**
   * Get currently discovered devices
   */
  getDiscoveredDevices(): Promise<DiscoveredDevice[]>;

  /**
   * Register callback for new device discoveries
   */
  onDeviceDiscovered(callback: (device: DiscoveredDevice) => void): void;

  /**
   * Register callback for device lost/timeout
   */
  onDeviceLost(callback: (deviceId: string) => void): void;
}

/**
 * BTLE Discovery Service Interface
 *
 * Bluetooth Low Energy discovery for local devices.
 * Implemented by connection.btle package.
 */
export interface BLTEDiscoveryService extends DiscoveryService {
  /**
   * Start BLE scanning for advertising devices
   */
  startScanning(): Promise<void>;

  /**
   * Stop BLE scanning
   */
  stopScanning(): Promise<void>;

  /**
   * Start advertising this device via BLE
   */
  startAdvertising(credential: DeviceIdentityCredential): Promise<void>;

  /**
   * Stop advertising
   */
  stopAdvertising(): Promise<void>;

  /**
   * Get signal strength for a device
   */
  getDeviceRSSI(deviceId: string): number | undefined;
}


/**
 * QuicVC Transport Interface
 *
 * Low-level transport for sending/receiving QuicVC packets.
 * Implemented by platform-specific UDP socket implementations.
 */
export interface QuicVCTransport {
  /**
   * Send packet to address:port
   */
  send(packet: Uint8Array, address: string, port: number): Promise<void>;

  /**
   * Register callback for received packets
   */
  onPacket(callback: (packet: Uint8Array, rinfo: { address: string; port: number }) => void): void;

  /**
   * Close transport
   */
  close(): Promise<void>;
}

/**
 * Credential Verifier Interface
 *
 * Validates device identity credentials.
 * Injected by platform to verify ownership and authenticity.
 */
/**
 * Trust Verifier
 *
 * Resolves a peer's public key to identity and trust level.
 * Backed by TrustRelationship objects: publicKey → personId → trustLevel.
 */
export interface TrustVerifier {
  getTrustForPublicKey(publicKey: string): Promise<PeerTrustInfo | null>;
}

/**
 * Discovery Request/Response Types
 */

export interface StartDiscoveryRequest {
  methods?: ('btle' | 'udp')[]; // Which discovery methods to use
  timeout?: number; // Discovery timeout in ms
}

export interface StartDiscoveryResponse {
  success: boolean;
  methods: ('btle' | 'udp' | 'mdns')[];
  error?: string;
}

export interface StopDiscoveryRequest {}

export interface StopDiscoveryResponse {
  success: boolean;
  error?: string;
}

export interface GetDiscoveredDevicesRequest {}

export interface GetDiscoveredDevicesResponse {
  devices: DiscoveredDevice[];
}

export interface ConnectToDeviceRequest {
  deviceId: string;
}

export interface ConnectToDeviceResponse {
  success: boolean;
  connectionInfo?: QuicVCConnectionInfo;
  error?: string;
}

export interface SendQuicVCDataRequest {
  deviceId: string;
  data: Uint8Array;
}

export interface SendQuicVCDataResponse {
  success: boolean;
  error?: string;
}

export interface GetQuicVCConnectionsRequest {}

export interface GetQuicVCConnectionsResponse {
  connections: QuicVCConnectionInfo[];
}

export interface DisconnectDeviceRequest {
  deviceId: string;
}

export interface DisconnectDeviceResponse {
  success: boolean;
  error?: string;
}
