// Main transport implementations
export { UDPTransport } from './UDPTransport.js'
export { WebRTCTransport, isWebRTCAvailable } from './WebRTCTransport.js'

// Connection and Listener implementations (for testing/advanced usage)
export { UDPConnection } from './UDPConnection.js'
export { UDPListener } from './UDPListener.js'
export { WebRTCConnection } from './WebRTCConnection.js'
export { WebRTCListener } from './WebRTCListener.js'

// ICE configuration utilities
export { getIceServers } from './ice-config.js'
export type { RTCIceServer } from './ice-config.js'

// Plans
export { TransportPlanImpl } from './plans/TransportPlanImpl.js'

// NetBird client
export { NetBirdClient } from './netbird/NetBirdClient.js'
export type { NetBirdPeer, NetBirdLocalState, NetBirdClientOptions, ExecCommand } from './netbird/NetBirdClient.js'

// Re-export types from transport.core for convenience
export type {
  Transport,
  Connection,
  Listener,
  TransportAddress,
  TransportCredentials,
  ListenOptions
} from '@refinio/transport.core'

export {
  TransportError,
  TransportErrorCode
} from '@refinio/transport.core'
