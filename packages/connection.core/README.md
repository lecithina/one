# connection.core

Platform-agnostic P2P connection management for the lama ecosystem.

## Overview

`connection.core` provides platform-agnostic business logic for managing peer-to-peer connections, device pairing, and QuicVC-based device discovery. It's designed to work across Electron, browser, and React Native platforms through dependency injection.

## Features

- **Connection Management**: Platform-agnostic connection lifecycle management
- **Device Pairing**: Support for both IoM (Internet of Me - device pairing) and IoP (Internet of People - partner pairing)
- **QuicVC Discovery**: Device discovery via BTLE and UDP with Verifiable Credentials
- **ONE.core Integration**: Direct integration with @refinio/one.core and @refinio/one.models
- **Type Safety**: Full TypeScript support with comprehensive type definitions
- **Dependency Injection**: Platform-specific implementations injected at runtime

## Installation

```bash
npm install connection.core
```

## Quick Start

### Basic Connection Handler

```typescript
import { ConnectionHandler } from 'connection.core';

// Initialize with ONE.core instance
const connectionHandler = new ConnectionHandler(
  nodeOneCore,           // ONE.core instance
  storageProvider,       // Optional: platform storage adapter
  'https://lama.one'     // Base URL for invitation web app
);

// Create pairing invitation
const invitation = await connectionHandler.createPairingInvitation({
  mode: 'IoP'  // 'IoM' for device pairing, 'IoP' for partner pairing
});

console.log('Share this URL:', invitation.invitation.url);

// Accept invitation
const result = await connectionHandler.acceptPairingInvitation({
  invitationUrl: 'https://lama.one/invites/...'
});

// Get connection status
const status = await connectionHandler.getConnectionStatus({});
console.log('Active connections:', status.connections);
```

## Architecture

```
connection.core/
├── src/
│   ├── handlers/
│   │   ├── ConnectionHandler.ts      # Main connection & pairing logic
│   │   └── DiscoveryHandler.ts       # QuicVC device discovery
│   ├── types/
│   │   ├── platform-interfaces.ts    # Platform abstraction interfaces
│   │   ├── connection-types.ts       # Connection & pairing types
│   │   ├── credential-types.ts       # Verifiable credential types
│   │   └── quicvc-types.ts          # QuicVC protocol types
│   ├── connections/
│   │   ├── Connection.ts             # Connection state machine
│   │   ├── ConnectionState.ts        # State management
│   │   └── PairingHandler.ts         # Pairing logic
│   └── index.ts                      # Public API exports
└── README.md
```

## Transport Layer

As of version 0.1.0, connection.core uses the transport layer abstraction from `@transport/core`.

### Architecture

The QuicVC protocol (INITIAL, HANDSHAKE, PROTECTED packets) runs on top of pluggable transport implementations:

```
Application:  [Connection Logic + Pairing]
                    |
Protocol:     [QuicVC Protocol]
                    |
              ---------------
              |             |
Transport:  [UDP]      [WebRTC]
          (available)  (future)
```

### Available Transports

- **`@transport/node`** - UDP transport for Node.js using `dgram` module
  - Used in Electron main process
  - Provides low-latency device discovery and direct connections
  - Implements full `Transport` interface from `@transport/core`

- **`@transport/browser`** - WebRTC transport for browsers (coming soon)
  - Browser-based peer-to-peer connections
  - STUN/TURN for NAT traversal
  - Implements full `Transport` interface from `@transport/core`

### Integration with Node.js Runtime

In the Node.js runtime (e.g., Electron main process):

```typescript
import { UDPTransport } from '@transport/node'
import { ConnectionsModel } from '@refinio/one.models'

// Create and initialize UDP transport
const transport = new UDPTransport()
const listener = await transport.listen({ port: 5000 })

// Transport is now ready for QuicVC connections
// ConnectionsModel and other protocols use this transport automatically
```

See `@transport/core` for complete interface documentation.

---

## Core Components

### ConnectionHandler

Main handler for connection and pairing operations. Delegates to ONE.core's ConnectionsModel and provides platform-agnostic APIs.

**Key Methods:**
- `getInstances()` - Get connected instances
- `createPairingInvitation()` - Create IoM or IoP invitation
- `acceptPairingInvitation()` - Accept invitation with retry logic
- `getConnectionStatus()` - Get active connections
- `getIoMConnections()` - Get IoM (device) connections only

**CHUM Role Assignment and Connection Flow (CRITICAL):**

After pairing succeeds, the CHUM (Content-Hash Update Mechanism) protocol is used for data synchronization. Understanding the complete flow is essential:

**1. Invitation Phase:**
- Alice calls `createInvitation()` → Alice is the **invitation creator**
- Bob calls `connectUsingInvitation()` → Bob is the **invitation acceptor**

**2. Role Assignment (INVERTED from invitation!):**
- **Invitation creator (Alice)** → `initiatedLocally=false` → becomes **CHUM exporter/sender**
  - Waits for CHUM connection to be initiated
- **Invitation acceptor (Bob)** → `initiatedLocally=true` → becomes **CHUM importer/receiver**
  - Actively initiates CHUM protocol on pairing connection

**3. Key Understanding:**
- `initiatedLocally` refers to **CHUM connection initiation**, NOT invitation creation
- The acceptor (Bob) initiates the CHUM connection to the creator (Alice)
- This is why the values appear "inverted" from the invitation perspective

**4. Outgoing Connections:**
- Both peers can have `establishOutgoingConnections: true` (like one.leute)
- After Profile exchange, BOTH discover each other's endpoints
- BOTH may try to create outgoing connections to discovered endpoints
- ONE.models' `isOutgoingWebsocketRouteExisting()` prevents actual duplicates
- First peer's connection succeeds, second peer's attempt is skipped
- **This duplicate attempt is NORMAL and EXPECTED** (not a bug!)

**IMPORTANT PROTOCOL NOTES:**
- ConnectionPlan listens to `onPairingSuccess` callback from ONE.models
- The `initiatedLocally` flag is set by ONE.models and is reliable
- Connection.core trusts this value from ONE.models - no separate tracking needed
- **DO NOT** pass a CHUM starter callback to PairingManager - this competes with ConnectionsModel's built-in CHUM handling
- Only ONE side starts CHUM as sender (the invitation creator/exporter)

### DiscoveryHandler

Manages QuicVC device discovery through BTLE and UDP services.

**Key Methods:**
- `startDiscovery()` - Start device discovery
- `stopDiscovery()` - Stop device discovery
- `getDiscoveredDevices()` - List discovered devices
- `onDeviceDiscovered()` - Register discovery callback
- `onDeviceLost()` - Register device timeout callback

---

# QuicVC Discovery Integration

Platform-agnostic device discovery for QuicVC (QUIC with Verifiable Credentials) connections.

## Overview

QuicVC replaces TLS with Verifiable Credentials for device authentication. This module provides platform-agnostic interfaces for discovering devices via BTLE and UDP, and connecting to them using the QuicVC protocol.

## Architecture

```
connection.core (Platform-Agnostic Interfaces)
├── types/quicvc-types.ts - Type definitions
├── handlers/DiscoveryHandler.ts - Discovery logic
└── handlers/ConnectionHandler.ts - Integration

Platform-Specific Implementations (Future)
├── connection.btle - Bluetooth Low Energy discovery
└── connection.udp - UDP multicast discovery
```

## QuicVC Protocol

### Authentication Flow

1. **Discovery Phase**
   - Devices announce themselves via BTLE or UDP
   - Announcements include DeviceIdentityCredential
   - Credentials contain device public key and owner signature

2. **Connection Phase**
   - Client sends INITIAL packet with VC_INIT frame
   - Server responds with HANDSHAKE packet containing VC_RESPONSE
   - Both verify credentials (ownership + authenticity)
   - Connection established with encrypted channel

3. **Data Transfer Phase**
   - PROTECTED packets carry encrypted data
   - STREAM frames contain application data
   - Heartbeat frames maintain connection

### Packet Types

```typescript
enum QuicVCPacketType {
  INITIAL = 0x00,      // Contains VC_INIT frame
  HANDSHAKE = 0x01,    // Contains VC_RESPONSE frame
  PROTECTED = 0x02,    // Regular data packets (encrypted)
  RETRY = 0x03         // Retry with different parameters
}
```

### Frame Types

```typescript
enum QuicVCFrameType {
  VC_INIT = 0x10,           // Client credential presentation
  VC_RESPONSE = 0x11,       // Server credential response
  VC_ACK = 0x12,            // Acknowledge VC exchange
  STREAM = 0x08,            // Stream data (QUIC standard)
  ACK = 0x02,               // Acknowledgment (QUIC standard)
  HEARTBEAT = 0x20,         // Custom heartbeat frame
  DISCOVERY = 0x30,         // Device discovery announcement
  CONNECTION_CLOSE = 0x1C   // Connection close frame
}
```

## Usage

### 1. Configure Discovery Services

```typescript
import { ConnectionHandler } from 'connection.core';
import { BLTEDiscoveryService } from 'connection.btle'; // Future
import { UDPDiscoveryService } from 'connection.udp';   // Future

// Create discovery services (platform-specific)
const blteService = new BLTEDiscoveryService();
const udpService = new UDPDiscoveryService();

// Create ConnectionHandler with discovery
const connectionHandler = new ConnectionHandler(
  nodeOneCore,
  storageProvider,
  webUrl,
  {
    blteService,    // Optional
    udpService,     // Optional
    deviceTimeout: 30000,   // 30s
    cleanupInterval: 5000   // 5s
  }
);
```

### 2. Start Discovery

```typescript
// Start both BTLE and UDP discovery
const result = await connectionHandler.startDiscovery({
  methods: ['btle', 'udp']
});

if (result.success) {
  console.log('Discovery started:', result.methods);
} else {
  console.error('Discovery failed:', result.error);
}
```

### 3. Get Discovered Devices

```typescript
const { devices } = await connectionHandler.getDiscoveredDevices({});

for (const device of devices) {
  console.log('Device:', {
    id: device.deviceId,
    address: device.address,
    port: device.port,
    method: device.discoveryMethod,
    rssi: device.rssi,
    lastSeen: new Date(device.lastSeen)
  });
}
```

### 4. Connect to Device

```typescript
const result = await connectionHandler.connectToDevice({
  deviceId: 'device-123'
});

if (result.success) {
  console.log('Connected:', result.connectionInfo);
} else {
  console.error('Connection failed:', result.error);
}
```

### 5. Send Data

```typescript
const data = new TextEncoder().encode('Hello, device!');

const result = await connectionHandler.sendQuicVCData({
  deviceId: 'device-123',
  data
});

if (result.success) {
  console.log('Data sent');
} else {
  console.error('Send failed:', result.error);
}
```

### 6. Monitor Connections

```typescript
const { connections } = await connectionHandler.getQuicVCConnections({});

for (const conn of connections) {
  console.log('Connection:', {
    deviceId: conn.deviceId,
    state: conn.state,
    isServer: conn.isServer,
    lastActivity: new Date(conn.lastActivity)
  });
}
```

### 7. Cleanup

```typescript
// Stop discovery
await connectionHandler.stopDiscovery({});

// Disconnect all
await connectionHandler.disposeQuicVC();
```

## Platform-Specific Implementation

### Implementing BTLE Discovery (connection.btle)

```typescript
import { BLTEDiscoveryService, DeviceIdentityCredential } from 'connection.core';

export class MyBLTEDiscovery implements BLTEDiscoveryService {
  async start(): Promise<void> {
    await this.startScanning();
    await this.startAdvertising(this.myCredential);
  }

  async stop(): Promise<void> {
    await this.stopScanning();
    await this.stopAdvertising();
  }

  async startScanning(): Promise<void> {
    // Use platform-specific BTLE API (e.g., noble, CoreBluetooth)
    // Look for service UUID: 'quicvc' or similar
    // Parse advertisement data for DeviceIdentityCredential
    // Call onDeviceDiscovered callbacks
  }

  async startAdvertising(credential: DeviceIdentityCredential): Promise<void> {
    // Advertise with service UUID and credential in advertisement data
  }

  // ... implement other methods
}
```

### Implementing UDP Discovery (connection.udp)

```typescript
import { UDPDiscoveryService, DeviceIdentityCredential } from 'connection.core';
import dgram from 'dgram';

export class MyUDPDiscovery implements UDPDiscoveryService {
  private socket?: dgram.Socket;
  private multicastGroup = '239.255.255.250'; // Example
  private port = 5353; // Example

  async start(): Promise<void> {
    await this.startListening(this.port);
    await this.startAnnouncing(this.myCredential, this.port);
  }

  async startListening(port: number): Promise<void> {
    this.socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

    this.socket.on('message', (msg, rinfo) => {
      // Parse discovery packet (frame type 0x30)
      const device = this.parseDiscoveryPacket(msg, rinfo);
      if (device) {
        this.onDeviceDiscoveredCallback(device);
      }
    });

    this.socket.bind(port, () => {
      this.socket!.addMembership(this.multicastGroup);
    });
  }

  async startAnnouncing(credential: DeviceIdentityCredential, port: number, interval = 5000): Promise<void> {
    // Send discovery packets every `interval` ms
    // Include frame type 0x30 and credential
  }

  // ... implement other methods
}
```

## Discovery Packet Format

### UDP Discovery Packet (Frame Type 0x30)

```
0                   1                   2                   3
0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|    Frame Type (0x30)          |         Port                  |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|                       Device ID Length                        |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|                       Device ID (variable)                    |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|                    Credential JSON Length                     |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|                   Credential JSON (variable)                  |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
```

## Security Considerations

### Credential Verification

```typescript
import { CredentialVerifier, DeviceIdentityCredential } from 'connection.core';

export class MyCredentialVerifier implements CredentialVerifier {
  async verifyCredential(
    credential: DeviceIdentityCredential,
    subjectId: string
  ): Promise<VerifiedVCInfo | null> {
    // 1. Verify credential structure
    if (!credential.credentialSubject?.publicKeyHex) {
      return null;
    }

    // 2. Verify proof signature
    if (!this.verifyProofSignature(credential)) {
      return null;
    }

    // 3. Extract issuer (owner) Person ID
    const issuerPersonId = await this.getIssuerPersonId(credential);

    // 4. Verify issuer is trusted (e.g., in contacts or own identity)
    if (!await this.isTrustedIssuer(issuerPersonId)) {
      return null;
    }

    return {
      issuerPersonId,
      subjectDeviceId: credential.credentialSubject.id,
      subjectPublicKeyHex: credential.credentialSubject.publicKeyHex,
      vc: credential
    };
  }

  async createCredential(
    deviceId: string,
    publicKey: string
  ): Promise<DeviceIdentityCredential> {
    // Create and sign credential for this device
    // Sign with Person's private key from one.core
  }
}
```

### Trust Model

1. **Device Credentials**: Signed by device owner (Person)
2. **Owner Trust**: Verify issuer is in your contacts or own identity
3. **Connection Trust**: Only connect to devices with trusted owner credentials
4. **Revocation**: Check credential revocation lists (future)

## API Reference

### Types
- `connection.core/src/types/quicvc-types.ts` - Complete QuicVC type definitions
- `connection.core/src/types/connection-types.ts` - Connection types
- `connection.core/src/types/credential-types.ts` - Credential types
- `connection.core/src/types/platform-interfaces.ts` - Platform interfaces

### Handlers
- `connection.core/src/handlers/ConnectionHandler.ts` - Main connection handler
- `connection.core/src/handlers/DiscoveryHandler.ts` - Discovery logic

## Roadmap

### Phase 1: Platform-Agnostic Interfaces (Current)
- ✅ QuicVC type definitions
- ✅ DiscoveryHandler for device management
- ✅ ConnectionHandler integration
- ✅ Documentation

### Phase 2: Platform Implementations (Future)
- **connection.btle package**
  - BTLE scanning/advertising
  - Device discovery via BLE
  - Platform-specific bindings (noble, CoreBluetooth, etc.)

- **connection.udp package**
  - UDP multicast discovery
  - Discovery packet handling
  - Platform-specific sockets

### Phase 3: QuicVC Protocol (Future)
- **connection.quicvc package**
  - QuicVC handshake implementation
  - Credential verification
  - Encrypted data transfer
  - Native QUIC bindings

### Phase 4: Integration (Future)
- Integrate with lama.electron
- Integrate with lama.browser (WebRTC fallback)
- Integrate with lama.app (React Native)

## Examples

See:
- `lama.electron/src/main/services/QuicVCConnectionManager.ts` - Electron implementation reference
- `lama.core/node_modules/@refinio/one.core/src/recipes/QuicVC.ts` - Protocol reference

## Contributing

When implementing platform-specific discovery services:

1. Implement the `BLTEDiscoveryService` or `UDPDiscoveryService` interface
2. Call `onDeviceDiscovered(device)` when a device is found
3. Call `onDeviceLost(deviceId)` when a device times out
4. Handle errors gracefully (throw on fatal errors only)
5. Add tests for your implementation

## Testing

```typescript
import { DiscoveryHandler } from 'connection.core';

// Create mock services for testing
const mockBLTE = {
  start: jest.fn(),
  stop: jest.fn(),
  getDiscoveredDevices: jest.fn(),
  onDeviceDiscovered: jest.fn(),
  onDeviceLost: jest.fn(),
  // ... implement other methods
};

const handler = new DiscoveryHandler({
  blteService: mockBLTE
});

// Test discovery
await handler.startDiscovery({ methods: ['btle'] });
// ... assertions
```

## License

See project root LICENSE file.
