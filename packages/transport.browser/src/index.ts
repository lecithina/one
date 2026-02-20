// Main transport implementation
export { WebRTCTransport } from './WebRTCTransport.js'

// Connection and Listener implementations (for testing/advanced usage)
export { WebRTCConnection } from './WebRTCConnection.js'
export { WebRTCListener } from './WebRTCListener.js'

// ICE configuration utilities
export { getIceServers } from './ice-config.js'
export type { RTCIceServer } from './ice-config.js'

// Re-export types from transport.core for convenience
export type {
  Transport,
  Connection,
  Listener,
  SignalingChannel,
  TransportAddress,
  TransportCredentials,
  ListenOptions,
  SignalingMessage
} from '@refinio/transport.core'

export {
  TransportError,
  TransportErrorCode
} from '@refinio/transport.core'
