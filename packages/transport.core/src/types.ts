/**
 * Transport address for connecting to peers
 */
export interface TransportAddress {
  /** Host or IP address */
  host: string
  /** Port number */
  port: number
  /** Optional protocol hint */
  protocol?: 'udp' | 'tcp' | 'webrtc' | 'btle'
  /** BTLE device identifier (required for btle protocol) */
  deviceId?: string
  /** BTLE service UUID (optional, defaults to LAMA_GATT.SERVICE) */
  serviceUUID?: string
}

/**
 * Transport-specific credentials (API keys, TURN credentials, etc.)
 * NOT application-level identity - that's handled by connection layer
 */
export interface TransportCredentials {
  /** API keys for signaling servers, etc. */
  apiKeys?: Record<string, string>
  /** TURN server credentials for WebRTC */
  turnCredentials?: {
    urls: string[]
    username?: string
    credential?: string
  }
  /**
   * Rotating keys for secure channels
   * TODO: Define proper type once key rotation mechanism is implemented
   */
  rotatingKeys?: unknown
}

/**
 * Options for listening on a transport
 */
export interface ListenOptions {
  /** Port to listen on (0 for random) */
  port?: number
  /** Host to bind to (default: 0.0.0.0) */
  host?: string
  /** Backlog for connection queue */
  backlog?: number
}

/**
 * WebRTC signaling message types
 */
export interface SignalingMessage {
  type: 'offer' | 'answer' | 'ice-candidate' | 'close'
  payload: any  // SDP string or ICE candidate object
  timestamp: number
}
