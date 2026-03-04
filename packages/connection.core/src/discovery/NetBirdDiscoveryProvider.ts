import type { LocalDiscoveryProvider, LocalPeerInfo } from './DiscoveryService.js';

interface NetBirdClient {
  isRunning(): Promise<boolean>;
  getConnectedPeers(): Promise<Array<{ ip: string; fqdn: string; publicKey: string }>>;
}

export class NetBirdDiscoveryProvider implements LocalDiscoveryProvider {
  private callbacks: Array<(peer: LocalPeerInfo) => void> = [];
  private lostCallbacks: Array<(peerId: string) => void> = [];

  constructor(private client: NetBirdClient) {}

  async initialize(): Promise<void> {}

  async startListening(): Promise<void> {
    // NetBird doesn't push events — we poll in scan()
  }

  stopListening(): void {}

  async scan(timeout: number): Promise<LocalPeerInfo[]> {
    const running = await this.client.isRunning();
    if (!running) return [];

    const peers = await this.client.getConnectedPeers();

    return peers.map(p => ({
      id: p.publicKey,
      name: p.fqdn,
      address: p.ip,
      publicKey: p.publicKey,
      capabilities: ['netbird', 'quicvc'],
      discoveredAt: Date.now(),
      lastSeenAt: Date.now(),
    }));
  }

  onPeerDiscovered(callback: (peer: LocalPeerInfo) => void): void {
    this.callbacks.push(callback);
  }

  onPeerLost(callback: (peerId: string) => void): void {
    this.lostCallbacks.push(callback);
  }

  async shutdown(): Promise<void> {
    this.callbacks = [];
    this.lostCallbacks = [];
  }
}
