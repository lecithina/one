import type { Connection } from '@refinio/transport.core';

export interface NetBirdConnectorOptions {
  /** NetBird IP of the peer (100.x.x.x) */
  netbirdIp: string;
  /** QuicVC port (default 49497) */
  port?: number;
  /** Connect function — caller provides platform-specific transport (e.g. UDPTransport) */
  connect: (host: string, port: number) => Promise<Connection>;
}

/**
 * Creates a connector function for the TransportMatcher.
 *
 * "NetBird transport" = QuicVC over WireGuard tunnel.
 * NetBird handles encryption at the network layer; we piggyback
 * QuicVC on top for authenticated framing.
 *
 * Flow:
 * 1. NetBird provides a WireGuard tunnel to the peer's 100.x.x.x IP
 * 2. We connect QuicVC to that IP on port 49497
 * 3. Return the QuicVC Connection
 */
export function createNetBirdConnector(options: NetBirdConnectorOptions): () => Promise<Connection> {
  const port = options.port ?? 49497;

  return async () => {
    return await options.connect(options.netbirdIp, port);
  };
}
