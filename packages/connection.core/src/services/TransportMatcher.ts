export interface TransportCandidate {
  transport: string;
  priority: number;
}

export type TransportConnector = () => Promise<any>;

/**
 * Transport priority (lower = better):
 * 1. quicvc      — LAN, direct UDP, lowest latency
 * 2. websocket   — LAN, direct TCP
 * 3. netbird     — Mesh VPN, direct WireGuard
 * 4. webrtc      — P2P via DTLS/SCTP, needs signaling
 * 5. commserver-relay — Relayed through commserver, last resort
 */
const TRANSPORT_PRIORITY: Record<string, number> = {
  'quicvc': 1,
  'websocket': 2,
  'netbird': 3,
  'webrtc': 4,
  'commserver-relay': 5,
};

export class TransportMatcher {
  private connectors = new Map<string, TransportConnector>();

  registerConnector(transport: string, connector: TransportConnector): void {
    this.connectors.set(transport, connector);
  }

  async connectToPeer(
    myCapabilities: string[],
    peerCapabilities: string[],
  ): Promise<any> {
    const candidates = this.findMutualTransports(myCapabilities, peerCapabilities);

    for (const candidate of candidates) {
      const connector = this.connectors.get(candidate.transport);
      if (!connector) continue;

      try {
        return await connector();
      } catch {
        continue;
      }
    }

    throw new Error('No transport available');
  }

  getTransportPriority(transport: string): number {
    return TRANSPORT_PRIORITY[transport] ?? 999;
  }

  findMutualTransports(
    myCapabilities: string[],
    peerCapabilities: string[],
  ): TransportCandidate[] {
    const peerSet = new Set(peerCapabilities);

    return myCapabilities
      .filter(t => peerSet.has(t))
      .map(t => ({ transport: t, priority: this.getTransportPriority(t) }))
      .sort((a, b) => a.priority - b.priority);
  }
}
