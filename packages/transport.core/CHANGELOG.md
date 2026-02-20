# Changelog - @transport/core

## [0.1.0] - 2025-11-21

### Added
- Initial release of platform-agnostic transport layer interfaces
- **Transport Interface**: Core abstraction with `connect()`, `listen()`, and optional `sendDatagram()` methods
- **Connection Interface**: Bidirectional peer-to-peer connection with event emitters (data, close, error)
- **Listener Interface**: Incoming connection listener with connection and error events
- **SignalingChannel Interface**: Pluggable WebRTC signaling abstraction for SDP/ICE exchange
- **Type Definitions**:
  - `TransportAddress` - Host and port with optional protocol hint
  - `TransportCredentials` - API keys, TURN credentials, rotating keys
  - `ListenOptions` - Port, host, backlog configuration
  - `SignalingMessage` - WebRTC offer/answer/ice-candidate/close messages
- **Error Handling**:
  - `TransportError` class for all transport-layer exceptions
  - `TransportErrorCode` enum with standard error codes (CONNECTION_REFUSED, TIMEOUT, ADDRESS_IN_USE, etc.)

### Design Principles
- **Platform Agnostic**: No Node.js or browser-specific dependencies
- **Dumb Byte Pipes**: Transport handles only I/O, no protocol logic
- **Type Safe**: Full TypeScript support with branded types where applicable
- **Fail Fast**: No fallbacks, errors propagate up for proper handling

### Architecture
- All interfaces use EventEmitter for event-driven architecture
- Async/await patterns for non-blocking operations
- Transport types: 'udp', 'webrtc', 'websocket'

### Next Steps
- Browser implementation (@transport/browser) with WebRTC
- WebRTC support in @transport/node using werift
- Integration tests with QuicVC protocol
- Performance benchmarking across transport types
