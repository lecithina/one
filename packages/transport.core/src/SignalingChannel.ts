import type { TransportAddress, SignalingMessage } from './types.js'

/**
 * Pluggable signaling channel for WebRTC
 * Allows mix-and-match: UDP discovery, CHUM, QR code, etc.
 */
export interface SignalingChannel {
  /**
   * Send signaling message to target peer
   */
  sendSignal(
    target: TransportAddress,
    signal: SignalingMessage
  ): Promise<void>

  /**
   * Register handler for incoming signaling messages
   */
  onSignal(
    handler: (from: TransportAddress, signal: SignalingMessage) => void
  ): void
}
