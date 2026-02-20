# Changelog - @transport/node

## [0.2.0] - 2025-11-21

### Added
- **WebRTC transport via node-webrtc (wrtc)**: Cross-platform WebRTC support for Node.js
- **WebRTCTransport Class**: WebRTC transport implementation using wrtc library
- **WebRTCConnection Class**: RTCDataChannel wrapper implementing Connection interface
- **WebRTCListener Class**: Listener for accepting incoming WebRTC connections
- **Features**:
  - Same callback-based signaling as @transport/browser
  - Cross-platform support (Node.js ↔ Browser WebRTC connections)
  - Symmetric P2P API
  - ICE server configuration with environment variable support
  - Reliable data channel communication

### Implementation Details
- Uses `wrtc` library (node-webrtc) for RTCPeerConnection and RTCDataChannel
- Drop-in replacement for browser WebRTC implementation
- Same promise-based async API as @transport/browser
- Compatible with browser signaling channel implementations

### Dependencies Added
- `wrtc` (^0.4.7) - Node.js WebRTC implementation

### Next Steps
- Integration tests with browser WebRTC
- Fallback logic for transport selection (UDP for local, WebRTC for remote)
- Performance benchmarking

---

## [0.1.0] - 2025-11-21

### Added
- Initial release of Node.js transport implementation
- **UDPTransport Class**: Full implementation of Transport interface using Node.js dgram module
- **UDPConnection Class**: Bidirectional UDP connection wrapper with Connection interface compliance
- **UDPListener Class**: UDP socket listener that creates UDPConnection instances for incoming messages
- **Features**:
  - Connectionless UDP datagram support via `sendDatagram()`
  - Automatic port binding with random port selection
  - Connection-level event handling (data, close, error)
  - Listener-level connection acceptance and error handling
  - Full compliance with @transport/core interfaces

### Implementation Details
- Uses Node.js `dgram.createSocket('udp4')` for IPv4 UDP operations
- Promise-based async API matching @transport/core design
- EventEmitter-based event handling for all connection types
- Proper error handling with TransportError exceptions
- Memory management with automatic listener cleanup

### Error Handling
- `CONNECTION_REFUSED` for unreachable addresses
- `ADDRESS_IN_USE` for port binding conflicts
- `NETWORK_UNREACHABLE` for send failures
- `INVALID_ADDRESS` for malformed addresses
- `ALREADY_LISTENING` for duplicate listen attempts

### Dependencies
- `@transport/core` - Interface and type definitions
- `@types/node` - TypeScript node types
- Node.js 18.0.0+

### Next Steps
- Add WebRTC transport support using werift library
- Add unit tests for UDP operations
- Add integration tests with QuicVC protocol
- Performance optimization and benchmarking
- Connection pooling and lifecycle management improvements
