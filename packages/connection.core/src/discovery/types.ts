/**
 * Types for multi-transport discovery broadcasting (supply side)
 */

/**
 * Transport types available for discovery
 */
export type DiscoveryTransportType = 'udp' | 'btle' | 'relay';

/**
 * Discovery identity - what we present to the outside world
 * Comes from user settings, not hardcoded instance owner
 */
export interface DiscoveryIdentity {
  /** Cryptographic public key for identity verification */
  pubKey: string;
  /** Instance/device identifier */
  deviceId: string;
  /** Human-readable display name */
  displayName: string;
}

/**
 * Provider interface for discovery identity
 * Platform implements this to supply identity from user settings
 */
export interface DiscoveryIdentityProvider {
  /** Get current discovery identity based on user settings */
  getDiscoveryIdentity(): Promise<DiscoveryIdentity>;

  /** Subscribe to identity changes (e.g., user changed profile) */
  onIdentityChanged?(callback: (identity: DiscoveryIdentity) => void): () => void;
}

/**
 * Minimal discovery packet sent on all transports
 */
export interface DiscoveryPacket {
  /** Cryptographic public key for identity verification */
  pubKey: string;
  /** Instance/device identifier */
  deviceId: string;
  /** Human-readable display name */
  deviceName: string;
  /** Available transports for connection */
  transports: DiscoveryTransportInfo[];
  /** Timestamp when packet was created */
  timestamp: number;
}

/**
 * Transport-specific connection info
 */
export interface DiscoveryTransportInfo {
  type: DiscoveryTransportType;
  address?: string;
  port?: number;
}

/**
 * Interface for transport-specific broadcast implementations
 */
export interface DiscoveryBroadcaster {
  /** Transport type identifier */
  readonly type: DiscoveryTransportType;

  /** Start broadcasting presence */
  startBroadcasting(packet: DiscoveryPacket): Promise<void>;

  /** Stop broadcasting */
  stopBroadcasting(): Promise<void>;

  /** Check if broadcasting is active */
  isBroadcasting(): boolean;
}

