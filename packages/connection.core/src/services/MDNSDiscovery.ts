/**
 * mDNS Discovery - Local network discovery using DNS-SD (Bonjour/Zeroconf)
 *
 * Uses bonjour-service for cross-platform DNS-SD:
 *   - macOS: works alongside system mDNSResponder
 *   - Linux: works alongside avahi-daemon
 *   - Windows: works standalone or alongside Bonjour service
 *
 * Advertises this instance as a _one-refinio._udp service.
 * Discovers peers by browsing for the same service type.
 * QuicVC connections happen on a separate dedicated port (49497).
 */

import os from 'os';
import { OEvent } from '@refinio/one.models-exp/lib/misc/OEvent.js';

const SERVICE_TYPE = 'one-refinio';  // bonjour-service adds _udp/_tcp prefix

// Virtual adapter prefixes to skip when auto-detecting the primary interface.
// These steal multicast routing on Windows (WSL/Hyper-V) and Linux (Docker).
const VIRTUAL_ADAPTER_PREFIXES = ['vEthernet', 'VMware', 'VirtualBox', 'docker', 'br-', 'veth'];

// bonjour-service has NO TTL-based expiration. It only removes services on
// explicit goodbye packets (TTL=0). Peers that crash, sleep, or lose network
// stay in bonjour's cache forever. We work around this by periodically
// restarting the browser (clearing its serviceMap) so active peers trigger
// fresh 'up' events, and expiring devices we haven't heard from.
const BROWSER_REFRESH_INTERVAL = 45_000; // Restart browser to re-query active peers

export interface DiscoveredDevice {
  id: string;
  name: string;
  type: string;
  address: string;
  port: number;
  pubKey?: string;
  email?: string;  // Owner's email - used to derive personId
  deviceType?: string;  // macbook, linux, windows, esp32, ios, android, spark, etc.
  capabilities: string[];
  lastSeen: number;
  discoveredAt: number;
}

export class MDNSDiscovery {
  // Platform-agnostic events using OEvent
  public readonly onDeviceDiscovered = new OEvent<(device: DiscoveredDevice) => void>();
  public readonly onDeviceUpdated = new OEvent<(device: DiscoveredDevice) => void>();
  public readonly onPeerLost = new OEvent<(deviceId: string) => void>();

  private bonjour: any = null;
  private publishedService: any = null;
  private browser: any = null;
  private discoveredDevices: Map<string, DiscoveredDevice> = new Map();

  private deviceId: string = '';
  private pubKey: string = '';
  private email: string = '';
  private displayName: string = '';
  private deviceType: string = '';
  private quicvcPort: number = 49497;
  private webPort?: number;
  private instanceName: string = '';  // Stable mDNS instance name (doesn't change)
  private refreshTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * Start mDNS discovery and advertising
   * @param email - Owner's email for identity (receivers derive personId from this)
   * @param interfaceAddress - Optional IP address of interface to bind to (e.g., '192.168.1.100')
   * @param deviceType - Device type (macbook, linux, windows, esp32, ios, android, spark, etc.)
   */
  async start(deviceId: string, pubKey: string, displayName: string, quicvcPort: number = 49497, interfaceAddress?: string, webPort?: number, email?: string, deviceType?: string): Promise<void> {
    if (!email) {
      throw new Error('email is required for mDNS discovery');
    }
    this.deviceId = deviceId;
    this.pubKey = pubKey;
    this.email = email;
    this.displayName = displayName;
    this.deviceType = deviceType || 'unknown';
    this.quicvcPort = quicvcPort;
    this.webPort = webPort;

    // Use truncated deviceId (16 chars) as stable mDNS instance name
    this.instanceName = deviceId.substring(0, 16);

    console.log(`[MDNSDiscovery] Starting - device: ${deviceId.substring(0, 8)}... instanceName: "${this.instanceName}" displayName: "${displayName}" port: ${quicvcPort}`);

    // Dynamic import of bonjour-service (ESM compatible)
    const { Bonjour } = await import('bonjour-service');

    // Auto-detect interface when not explicitly provided.
    // On Windows with WSL/Hyper-V, binding to 0.0.0.0 routes multicast IGMP
    // joins through virtual adapters, so real network peers never see our queries.
    const bindAddress = interfaceAddress || this.detectPrimaryInterface();
    const opts: any = {};
    if (bindAddress) {
      opts.interface = bindAddress;
      console.log(`[MDNSDiscovery] Binding to interface: ${bindAddress}`);
    }

    this.bonjour = new Bonjour(opts, (err: any) => {
      console.error(`[MDNSDiscovery] Bonjour error:`, err);
    });

    // Publish our service
    this.publishService();

    // Browse for peers
    this.startBrowsing();

    // Periodically restart browser to get fresh 'up' events for active peers
    this.refreshTimer = setInterval(() => this.refreshBrowser(), BROWSER_REFRESH_INTERVAL);

    console.log('[MDNSDiscovery] Started successfully');
  }

  /**
   * Stop mDNS discovery and advertising
   */
  async stop(): Promise<void> {
    if (this.browser) {
      this.browser.stop();
      this.browser = null;
    }

    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }

    if (this.bonjour) {
      this.bonjour.destroy();
      this.bonjour = null;
      this.publishedService = null;
    }

    this.discoveredDevices.clear();
    console.log('[MDNSDiscovery] Stopped');
  }

  /**
   * Get all currently discovered devices
   */
  getDiscoveredDevices(): DiscoveredDevice[] {
    return Array.from(this.discoveredDevices.values());
  }

  /**
   * Update the display name and re-advertise immediately.
   * Re-publishes the service with the updated TXT record.
   */
  updateDisplayName(newName: string): void {
    if (this.displayName === newName) return;
    console.log(`[MDNSDiscovery] Updating display name: "${this.displayName}" -> "${newName}"`);
    this.displayName = newName;
    // Unpublish and re-publish with new TXT
    if (this.publishedService && this.bonjour) {
      this.publishedService.stop?.();
      this.publishService();
    }
  }

  /**
   * Publish our service via bonjour-service DNS-SD
   */
  private publishService(): void {
    if (!this.bonjour) return;

    const txt: Record<string, string> = {
      pubkey: this.pubKey,
      deviceId: this.deviceId,
      email: this.email,
      name: this.displayName,
      deviceType: this.deviceType,
      platform: 'one',
    };
    if (this.webPort) {
      txt.webPort = String(this.webPort);
    }

    this.publishedService = this.bonjour.publish({
      name: this.instanceName,
      type: SERVICE_TYPE,
      protocol: 'udp' as any,
      port: this.quicvcPort,
      txt,
    });

    console.log(`[MDNSDiscovery] Published service: ${this.instanceName} type=${SERVICE_TYPE} port=${this.quicvcPort} (displayName="${this.displayName}")`);
  }

  /**
   * Browse for peer services
   */
  private startBrowsing(): void {
    if (!this.bonjour) return;

    this.browser = this.bonjour.find({ type: SERVICE_TYPE, protocol: 'udp' as any });

    this.browser.on('up', (service: any) => {
      this.handleServiceUp(service);
    });

    this.browser.on('down', (service: any) => {
      this.handleServiceDown(service);
    });

    console.log(`[MDNSDiscovery] Browsing for _${SERVICE_TYPE}._udp services...`);
  }

  /**
   * Handle a discovered service coming up
   */
  private handleServiceUp(service: any): void {
    const txt = service.txt || {};
    const peerDeviceId = txt.deviceId || service.name;

    // Skip self
    if (peerDeviceId === this.deviceId) return;

    // Get address: prefer IPv4 from addresses array, fallback to referer
    const address = this.getIPv4Address(service) || service.referer?.address || '';
    const port = service.port || 49497;
    const peerPubKey = txt.pubkey || '';
    const peerName = txt.name || service.name;

    if (!address || !peerPubKey) {
      console.log(`[MDNSDiscovery] Skipping service ${service.name}: no address or pubKey`);
      return;
    }

    const peerEmail = txt.email || '';
    const peerDeviceType = txt.deviceType || undefined;

    // Build capabilities
    const capabilities = ['quicvc'];
    if (txt.webPort && address) {
      capabilities.push(`http://${address}:${txt.webPort}`);
    }

    // Check if this is an update to an existing device
    const existing = this.discoveredDevices.get(peerDeviceId);
    if (existing) {
      const nameChanged = existing.name !== peerName;
      existing.lastSeen = Date.now();
      existing.name = peerName;
      existing.address = address;
      existing.port = port;
      existing.capabilities = capabilities;
      if (peerEmail) existing.email = peerEmail;
      if (peerDeviceType) existing.deviceType = peerDeviceType;

      if (nameChanged) {
        console.log(`[MDNSDiscovery] Device name updated: ${existing.name} (${peerDeviceId.substring(0, 8)}...)`);
      }
      // Always emit so DiscoveryService refreshes lastSeenAt from actual network events
      this.onDeviceUpdated.emit(existing);
    } else {
      const device: DiscoveredDevice = {
        id: peerDeviceId,
        name: peerName,
        type: 'quicvc',
        address,
        port,
        pubKey: peerPubKey,
        email: peerEmail || undefined,
        deviceType: peerDeviceType,
        capabilities,
        lastSeen: Date.now(),
        discoveredAt: Date.now(),
      };
      this.discoveredDevices.set(peerDeviceId, device);
      this.onDeviceDiscovered.emit(device);
      console.log(`[MDNSDiscovery] Discovered: ${peerName} (${peerDeviceType || 'unknown'}) at ${address}:${port}` + (peerEmail ? ` (email: ${peerEmail})` : ''));
    }
  }

  /**
   * Handle a service going down
   */
  private handleServiceDown(service: any): void {
    const txt = service.txt || {};
    const peerDeviceId = txt.deviceId || service.name;

    if (this.discoveredDevices.has(peerDeviceId)) {
      console.log(`[MDNSDiscovery] Service down: ${service.name} (${peerDeviceId.substring(0, 8)}...)`);
      this.discoveredDevices.delete(peerDeviceId);
      this.onPeerLost.emit(peerDeviceId);
    }
  }

  /**
   * Restart the bonjour browser to re-query the network.
   * bonjour-service only emits 'up' for services not in its serviceMap.
   * A fresh browser has an empty serviceMap, so all active peers that
   * respond to the PTR query trigger new 'up' events.
   */
  private refreshBrowser(): void {
    if (!this.bonjour) return;
    if (this.browser) {
      this.browser.stop();
      this.browser = null;
    }
    this.startBrowsing();
  }

  /**
   * Extract first IPv4 address from service addresses array
   */
  private getIPv4Address(service: any): string | undefined {
    if (!service.addresses || !Array.isArray(service.addresses)) return undefined;
    // Prefer IPv4 (no colons = not IPv6)
    return service.addresses.find((a: string) => !a.includes(':'));
  }

  /**
   * Detect the primary non-virtual IPv4 address for multicast binding.
   * Skips virtual adapters (WSL, Hyper-V, VMware, Docker) that steal
   * multicast routing when binding to 0.0.0.0.
   */
  private detectPrimaryInterface(): string | undefined {
    const ifaces = os.networkInterfaces();
    for (const [name, addrs] of Object.entries(ifaces)) {
      if (!addrs) continue;
      if (VIRTUAL_ADAPTER_PREFIXES.some(p => name.startsWith(p))) continue;
      for (const addr of addrs) {
        if (addr.family === 'IPv4' && !addr.internal) {
          return addr.address;
        }
      }
    }
    return undefined;
  }

}
