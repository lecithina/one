import type { LocalDiscoveryProvider, LocalPeerInfo } from './DiscoveryService.js';

/**
 * Wraps multiple LocalDiscoveryProviders into one.
 *
 * DiscoveryService accepts exactly one LocalDiscoveryProvider.
 * This composite allows mDNS + NetBird (+ future providers) to work together.
 */
export class CompositeLocalDiscoveryProvider implements LocalDiscoveryProvider {
  private providers: LocalDiscoveryProvider[] = [];
  private discoveredCallbacks: Array<(peer: LocalPeerInfo) => void> = [];
  private updatedCallbacks: Array<(peer: LocalPeerInfo) => void> = [];
  private lostCallbacks: Array<(peerId: string) => void> = [];

  addProvider(provider: LocalDiscoveryProvider): void {
    this.providers.push(provider);
  }

  async initialize(): Promise<void> {
    await Promise.all(this.providers.map(p => p.initialize()));

    // Wire each provider's events to our aggregate callbacks
    for (const provider of this.providers) {
      provider.onPeerDiscovered((peer) => {
        for (const cb of this.discoveredCallbacks) cb(peer);
      });

      provider.onPeerUpdated?.((peer) => {
        for (const cb of this.updatedCallbacks) cb(peer);
      });

      provider.onPeerLost((peerId) => {
        for (const cb of this.lostCallbacks) cb(peerId);
      });
    }
  }

  async startListening(): Promise<void> {
    await Promise.all(this.providers.map(p => p.startListening()));
  }

  stopListening(): void {
    for (const provider of this.providers) {
      provider.stopListening();
    }
  }

  async scan(timeout: number): Promise<LocalPeerInfo[]> {
    const results = await Promise.all(this.providers.map(p => p.scan(timeout)));
    // Merge results, dedup by peer id (first provider wins)
    const seen = new Set<string>();
    const merged: LocalPeerInfo[] = [];
    for (const peerList of results) {
      for (const peer of peerList) {
        if (!seen.has(peer.id)) {
          seen.add(peer.id);
          merged.push(peer);
        }
      }
    }
    return merged;
  }

  onPeerDiscovered(callback: (peer: LocalPeerInfo) => void): void {
    this.discoveredCallbacks.push(callback);
  }

  onPeerUpdated(callback: (peer: LocalPeerInfo) => void): void {
    this.updatedCallbacks.push(callback);
  }

  onPeerLost(callback: (peerId: string) => void): void {
    this.lostCallbacks.push(callback);
  }

  async shutdown(): Promise<void> {
    await Promise.all(this.providers.map(p => p.shutdown()));
    this.discoveredCallbacks = [];
    this.updatedCallbacks = [];
    this.lostCallbacks = [];
  }

  /**
   * Delegate updateDisplayName to providers that support it (mDNS).
   */
  updateDisplayName(newName: string): void {
    for (const provider of this.providers) {
      if ('updateDisplayName' in provider && typeof (provider as any).updateDisplayName === 'function') {
        (provider as any).updateDisplayName(newName);
      }
    }
  }
}
