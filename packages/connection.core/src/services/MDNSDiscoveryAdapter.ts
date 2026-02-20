/**
 * MDNSDiscoveryAdapter - Adapts MDNSDiscovery to LocalDiscoveryProvider interface
 *
 * Bridges the OEvent-based MDNSDiscovery with the callback-based
 * LocalDiscoveryProvider interface used by DiscoveryService.
 */

import { MDNSDiscovery } from './MDNSDiscovery.js';
import type { LocalDiscoveryProvider, LocalPeerInfo } from '../discovery/DiscoveryService.js';

export interface MDNSDiscoveryConfig {
  deviceId: string;
  pubKey: string;
  /** Owner's email - receivers derive personId from this */
  email: string;
  displayName: string;
  /** Device type (macbook, linux, windows, esp32, ios, android, spark, etc.) */
  deviceType?: string;
  quicvcPort?: number;
  interfaceAddress?: string;
  /** Web interface port (e.g., 3000 for lama.html) */
  webPort?: number;
}

export class MDNSDiscoveryAdapter implements LocalDiscoveryProvider {
  private mdns: MDNSDiscovery;
  private config: MDNSDiscoveryConfig;
  private peerDiscoveredCallbacks: ((peer: LocalPeerInfo) => void)[] = [];
  private peerUpdatedCallbacks: ((peer: LocalPeerInfo) => void)[] = [];
  private peerLostCallbacks: ((peerId: string) => void)[] = [];
  private disconnectFns: (() => void)[] = [];

  constructor(config: MDNSDiscoveryConfig) {
    this.config = config;
    this.mdns = new MDNSDiscovery();
  }

  async initialize(): Promise<void> {
    // Wire MDNSDiscovery OEvent events to callbacks
    const disconnectDeviceDiscovered = this.mdns.onDeviceDiscovered.listen((device) => {
      const peer: LocalPeerInfo = {
        id: device.id,
        name: device.name,
        address: `${device.address}:${device.port}`,
        publicKey: device.pubKey,
        email: device.email,
        deviceType: device.deviceType,
        capabilities: device.capabilities,
        discoveredAt: device.discoveredAt,
        lastSeenAt: device.lastSeen,
      };
      for (const cb of this.peerDiscoveredCallbacks) {
        cb(peer);
      }
    });
    this.disconnectFns.push(disconnectDeviceDiscovered);

    const disconnectDeviceUpdated = this.mdns.onDeviceUpdated.listen((device) => {
      const peer: LocalPeerInfo = {
        id: device.id,
        name: device.name,
        address: `${device.address}:${device.port}`,
        publicKey: device.pubKey,
        email: device.email,
        deviceType: device.deviceType,
        capabilities: device.capabilities,
        discoveredAt: device.discoveredAt,
        lastSeenAt: device.lastSeen,
      };
      for (const cb of this.peerUpdatedCallbacks) {
        cb(peer);
      }
    });
    this.disconnectFns.push(disconnectDeviceUpdated);

    const disconnectPeerLost = this.mdns.onPeerLost.listen((peerId) => {
      for (const cb of this.peerLostCallbacks) {
        cb(peerId);
      }
    });
    this.disconnectFns.push(disconnectPeerLost);
  }

  async startListening(): Promise<void> {
    await this.mdns.start(
      this.config.deviceId,
      this.config.pubKey,
      this.config.displayName,
      this.config.quicvcPort ?? 49497,
      this.config.interfaceAddress,
      this.config.webPort,
      this.config.email,
      this.config.deviceType
    );
  }

  stopListening(): void {
    void this.mdns.stop();
  }

  async scan(_timeout: number): Promise<LocalPeerInfo[]> {
    // mDNS is event-driven with periodic browser refresh for liveness.
    // Returning the cache here would defeat DiscoveryService's expiration
    // by refreshing lastSeenAt for stale entries every scan cycle.
    // Peers are tracked via 'up' events from periodic browser refresh.
    return [];
  }

  onPeerDiscovered(callback: (peer: LocalPeerInfo) => void): void {
    this.peerDiscoveredCallbacks.push(callback);
  }

  onPeerUpdated(callback: (peer: LocalPeerInfo) => void): void {
    this.peerUpdatedCallbacks.push(callback);
  }

  onPeerLost(callback: (peerId: string) => void): void {
    this.peerLostCallbacks.push(callback);
  }

  async shutdown(): Promise<void> {
    // Disconnect all OEvent listeners
    for (const disconnect of this.disconnectFns) {
      disconnect();
    }
    this.disconnectFns = [];
    await this.mdns.stop();
  }

  /**
   * Get the underlying MDNSDiscovery instance for direct access
   */
  getMDNSDiscovery(): MDNSDiscovery {
    return this.mdns;
  }

  /**
   * Update the display name and re-advertise.
   * This updates the TXT record name field - the instance name remains stable for connections.
   */
  updateDisplayName(newName: string): void {
    this.config.displayName = newName;
    this.mdns.updateDisplayName(newName);
  }
}
