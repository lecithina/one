import type { Connection } from '../Connection.js'
import type { SignalingChannel } from '../SignalingChannel.js'
import { URLSignalingChannel } from '../URLSignalingChannel.js'

/**
 * Result from creating a WebRTC invite
 */
export interface WebRTCInviteResult {
  /** The URL to share with peer */
  url: string
  /** Session ID for tracking */
  sessionId: string
  /** Call this with answer URL to complete connection */
  completeWithAnswer: (answerUrl: string) => Promise<Connection>
  /** Cancel pending invite */
  cancel: () => void
}

/**
 * Result from accepting a WebRTC invite
 */
export interface WebRTCAcceptResult {
  /** The answer URL to share back */
  answerUrl: string
  /** The established connection */
  connection: Connection
}

/**
 * Options for creating WebRTC invite
 */
export interface CreateWebRTCInviteOptions {
  /** Base URL for invite link (default: https://lama.one/webrtc) */
  baseUrl?: string
}

/**
 * TransportPlan - High-level transport orchestration
 *
 * Platform-agnostic plan for managing transports.
 * Implementation provided by transport.node for Node.js environments.
 */
export interface TransportPlan {
  /**
   * Create WebRTC invite (inviter side)
   * Returns URL to share and method to complete with answer
   */
  createWebRTCInvite(options?: CreateWebRTCInviteOptions): Promise<WebRTCInviteResult>

  /**
   * Accept WebRTC invite (acceptor side)
   * Decodes offer from URL, creates answer, returns connection
   */
  acceptWebRTCInvite(offerUrl: string): Promise<WebRTCAcceptResult>

  /**
   * Get active connection by session ID
   */
  getConnection(sessionId: string): Connection | undefined

  /**
   * Close all connections and cleanup
   */
  shutdown(): Promise<void>
}
