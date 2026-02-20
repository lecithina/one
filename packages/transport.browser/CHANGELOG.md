# Changelog - @transport/browser

## [0.1.0] - 2025-11-21

### Added
- Initial release of browser WebRTC transport implementation
- **WebRTCTransport Class**: Full implementation of Transport interface using native RTCPeerConnection
- **WebRTCConnection Class**: Bidirectional WebRTC data channel wrapper with Connection interface compliance
- **WebRTCListener Class**: WebRTC listener for accepting incoming peer connections
- **Features**:
  - Native browser RTCPeerConnection and RTCDataChannel support
  - Callback-based abstract signaling via SignalingChannel interface
  - Symmetric P2P API with collision detection support
  - ICE server configuration with priority ordering
  - Reliable data channel communication (ordered, with retransmits)

### Configuration
- **ICE Server Priority Order**:
  1. Explicit `TransportCredentials.turnCredentials` (TURN server with auth)
  2. Environment variables (`WEBRTC_STUN_URLS`, `WEBRTC_TURN_URLS`, `WEBRTC_TURN_USERNAME`, `WEBRTC_TURN_CREDENTIAL`)
  3. Default public STUN server (`stun:stun.l.google.com:19302`)

### Implementation Details
- Uses browser native `RTCPeerConnection` with SDP signaling
- Promise-based async API matching @transport/core design
- EventEmitter-based event handling for connections and listeners
- Proper error handling with TransportError exceptions
- ICE candidate gathering and exchange via signaling channel
- Automatic timeout handling (30s for signaling, channel open)

### Error Handling
- `CONNECTION_REFUSED` for failed offer/answer negotiation
- `TIMEOUT` for signaling or channel open timeouts
- `INVALID_ADDRESS` for malformed addresses
- `NETWORK_UNREACHABLE` for send failures
- `CONNECTION_CLOSED` for operations on closed connections
- `CONNECTION_RESET` for data channel errors

### Dependencies
- `@transport/core` - Interface and type definitions
- Node.js 18.0.0+ (for testing/build)

### Limitations
- No connectionless datagram support (WebRTC is connection-oriented)
- Requires signaling channel implementation
- TURN credentials must be passed explicitly or via environment

### Next Steps
- Create signaling implementations (CHUM, WebSocket, UDP broadcast)
- Add unit tests with RTCPeerConnection mocking
- Add integration tests for browser ↔ browser connections
- Add performance metrics and monitoring
