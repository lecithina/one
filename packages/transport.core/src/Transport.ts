import type { Connection } from './Connection.js'
import type { Listener } from './Listener.js'
import type { TransportAddress, TransportCredentials, ListenOptions } from './types.js'

/**
 * Platform-agnostic transport abstraction
 * Provides "dumb byte pipes" - no protocol logic, no identity verification
 */
export interface Transport {
  /** Transport type identifier */
  readonly type: 'udp' | 'webrtc' | 'websocket' | 'btle'

  /**
   * Create outbound connection to peer
   * @throws TransportError if connection fails
   */
  connect(
    address: TransportAddress,
    credentials?: TransportCredentials
  ): Promise<Connection>

  /**
   * Listen for inbound connections
   * @throws TransportError if already listening or port in use
   */
  listen(options?: ListenOptions): Promise<Listener>

  /**
   * Send connectionless datagram (optional - UDP supports, WebRTC doesn't)
   * @throws TransportError if not supported or network error
   */
  sendDatagram?(
    data: Uint8Array,
    address: TransportAddress
  ): Promise<void>
}
