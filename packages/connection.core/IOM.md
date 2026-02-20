# Internet of Me (IoM) Support in connection.core

## Overview

connection.core provides platform-agnostic IoM (Internet of Me) support for detecting and managing connections between a user's own devices. IoM connections are automatically distinguished from IoP (Internet of People) connections using identity matching from one.models' LeuteModel.

## What is IoM?

**Internet of Me (IoM)** is a multi-device architecture where a single user runs multiple ONE.core instances across different devices (desktop, browser, mobile), all owned by the same identity. These instances sync via the CHUM protocol with optimized storage strategies per device.

## Implementation

### Core Components

**Location**: `connection.core/src/handlers/ConnectionHandler.ts`

### 1. IoM Detection

IoM connections are automatically detected by checking if the remote person ID matches one of the user's own identities:

```typescript
export interface ConnectionStatus {
  id: string;
  status: string;
  isInternetOfMe: boolean; // True if connection is to user's own device
}
```

**Detection Logic** (from one.models `LeuteConnectionsModule.ts:560`):
```typescript
isInternetOfMe: peerInfo ? this.myIdentities.includes(peerInfo.personId) : false
```

### 2. NodeOneCoreInstance Interface

connection.core requires access to `leuteModel` for IoM detection:

```typescript
export interface NodeOneCoreInstance {
  initialized: boolean;
  ownerId?: SHA256IdHash<Person>;
  connectionsModel: ConnectionsModel;
  leuteModel: LeuteModel; // Required for IoM detection
  getInfo(): {
    ownerId?: SHA256IdHash<Person>;
    initialized: boolean;
  };
}
```

### 3. Connection Status with IoM Flag

The `getConnectionStatus()` method automatically includes the `isInternetOfMe` flag:

```typescript
async getConnectionStatus(request: GetConnectionStatusRequest): Promise<GetConnectionStatusResponse> {
  // Returns:
  {
    connections: [
      {
        id: "connection-1",
        status: "connected",
        isInternetOfMe: true  // This is a device connection
      },
      {
        id: "connection-2",
        status: "connected",
        isInternetOfMe: false  // This is a partner connection
      }
    ],
    syncing: true
  }
}
```

### 4. Filtering IoM Connections

New convenience method for filtering only IoM connections:

```typescript
async getIoMConnections(request: GetIoMConnectionsRequest): Promise<GetIoMConnectionsResponse> {
  // Returns only connections where isInternetOfMe === true
  {
    iomConnections: [
      {
        id: "connection-1",
        status: "connected",
        isInternetOfMe: true
      }
    ]
  }
}
```

### 5. IoM Pairing

Creating an IoM pairing invitation:

```typescript
await connectionHandler.createPairingInvitation({
  mode: 'IoM',  // Device pairing
  webUrl: 'https://lama.one'
});
// Returns: /invites/inviteDevice/?invited=true#<token>
```

**NOTE**: After successful IoM pairing, platforms should:
1. Listen for `connectionsModel.pairing.onPairingSuccess` event
2. Create an `IoMRequest` to complete the IoM setup:
   ```typescript
   ioMManager.requestManager.createIoMRequest(
     localPersonId,
     remotePersonId,
     localPersonId,
     'light'
   );
   ```

This triggers `IoMManager` which:
- Generates keypairs for the remote identity
- Moves the remote identity to your `Someone` object
- Updates the IoM group membership
- Enables cross-device key access

## API Reference

### Types

```typescript
// Request/Response types
export interface GetConnectionStatusRequest {}
export interface GetConnectionStatusResponse {
  connections: ConnectionStatus[];
  syncing: boolean;
}

export interface GetIoMConnectionsRequest {}
export interface GetIoMConnectionsResponse {
  iomConnections: ConnectionStatus[];
}

export interface CreatePairingInvitationRequest {
  mode?: 'IoM' | 'IoP'; // IoM = device, IoP = partner (default)
  webUrl?: string;
}

export interface CreatePairingInvitationResponse {
  success: boolean;
  invitation?: {
    url: string;
    token: string;
    mode: 'IoM' | 'IoP';
  };
  error?: string;
}
```

### Methods

#### `getConnectionStatus(request)`

Get all active connections with IoM flags.

**Returns**: `{ connections, syncing }`

#### `getIoMConnections(request)`

Get only IoM connections (user's own devices).

**Returns**: `{ iomConnections }`

#### `createPairingInvitation(request)`

Create a pairing invitation URL.

**Parameters**:
- `mode`: `'IoM'` for device pairing, `'IoP'` for partner pairing
- `webUrl`: Base URL for invitation web app

**Returns**: `{ success, invitation, error }`

#### `acceptPairingInvitation(request)`

Accept a pairing invitation from another device or partner.

**Parameters**:
- `invitationUrl`: Full invitation URL with token

**Returns**: `{ success, message, error }`

**IoM Note**: For IoM pairing, create an IoMRequest after success (see section 5 above).

## Integration with one.models

connection.core **delegates** to one.models for all IoM logic:

### LeuteModel (`@refinio/one.models`)

Provides the identity management:
- `me()` - Returns `SomeoneModel` with all your identities
- `me().identities()` - Array of person IDs you own

### LeuteConnectionsModule (`@refinio/one.models`)

Provides connection tracking:
- `connectionsInfo()` - Returns connections with `isInternetOfMe` flag
- `getInternetOfMeEndpoints()` - Lists remote device endpoints
- `getAllRemoteEndpoints()` - Returns both IoM and IoP endpoints

### IoMManager (`@refinio/one.models`)

Handles IoM setup:
- `setupIomFromCompletedRequest()` - Merges identities after pairing
- Generates keypairs for remote identity
- Updates IoM group membership

### ConnectionsModel.pairing (`@refinio/one.models`)

Handles pairing protocol:
- `createInvitation()` - Creates pairing invitation
- `connectUsingInvitation()` - Accepts invitation
- `onPairingSuccess` - Event when pairing completes

## Platform Integration Example

### Electron Implementation

```typescript
// main/ipc/handlers/connection.ts
import { ConnectionHandler } from 'connection.core';
import nodeOneCore from '../core/node-one-core';
import { getStorageInfo } from '../storage';

const connectionHandler = new ConnectionHandler(
  nodeOneCore,
  { getNodeStorage: () => getStorageInfo() },
  'https://lama.one'
);

// IPC handlers
ipcMain.handle('connection:getStatus', async () => {
  return await connectionHandler.getConnectionStatus({});
});

ipcMain.handle('connection:getIoMConnections', async () => {
  return await connectionHandler.getIoMConnections({});
});

ipcMain.handle('connection:createInvitation', async (event, { mode }) => {
  return await connectionHandler.createPairingInvitation({ mode });
});

// IoM pairing with IoMRequest creation
ipcMain.handle('connection:acceptInvitation', async (event, { invitationUrl }) => {
  const result = await connectionHandler.acceptPairingInvitation({ invitationUrl });

  if (result.success) {
    // Listen for pairing success to create IoMRequest
    nodeOneCore.connectionsModel.pairing.onPairingSuccess(
      (initiated, localPersonId, localInstanceId, remotePersonId, remoteInstanceId, token) => {
        // Create IoMRequest to complete IoM setup
        nodeOneCore.ioMManager.requestManager.createIoMRequest(
          localPersonId,
          remotePersonId,
          localPersonId,
          'light'
        );
      }
    );
  }

  return result;
});
```

### Browser/Worker Implementation

```typescript
// worker/handlers/connection.ts
import { ConnectionHandler } from 'connection.core';
import workerOneCore from '../core/worker-one-core';

const connectionHandler = new ConnectionHandler(
  workerOneCore,
  undefined, // No storage provider in browser
  'https://lama.one'
);

// Worker message handlers
self.addEventListener('message', async (event) => {
  const { type, data } = event.data;

  switch (type) {
    case 'connection:getStatus':
      const status = await connectionHandler.getConnectionStatus({});
      self.postMessage({ type: 'connection:status', data: status });
      break;

    case 'connection:getIoMConnections':
      const iomConnections = await connectionHandler.getIoMConnections({});
      self.postMessage({ type: 'connection:iomConnections', data: iomConnections });
      break;
  }
});
```

## Architecture Principles

### Delegation Pattern

connection.core **does not duplicate** IoM logic from one.models:
- IoM detection uses `LeuteConnectionsModule.connectionsInfo()`
- Identity management uses `LeuteModel.me().identities()`
- Pairing uses `ConnectionsModel.pairing`
- Setup uses `IoMManager`

### Fail-Fast

No fallbacks or mitigation:
```typescript
if (!this.nodeOneCore.initialized) {
  throw new Error('Node instance not initialized');
}
```

### Platform-Agnostic

connection.core has **zero** platform-specific code:
- No Electron imports
- No browser APIs
- No Node.js-specific code
- Dependencies injected via constructor

## Differences: IoM vs IoP

| Aspect | IoM (Internet of Me) | IoP (Internet of People) |
|--------|---------------------|-------------------------|
| **Connection Type** | User's own devices | Connections to others |
| **Detection** | Remote person ID in myIdentities | Remote person ID not in myIdentities |
| **Invitation Path** | `/invites/inviteDevice/` | `/invites/invitePartner/` |
| **Post-Pairing** | Create IoMRequest | No additional setup |
| **Identity Merge** | Yes (same person) | No (different people) |
| **Key Generation** | Local keypairs for remote identity | Standard key exchange |
| **Trust Model** | Automatic (same owner) | Requires affirmation |

## Storage Architecture

IoM enables **hybrid storage** across devices:

### Desktop Node (Archive)
- Full storage, all versions
- Acts as backup provider
- Unlimited storage

### Browser (Smart Cache)
- Recent 30 days only
- LRU eviction strategy
- 500MB browser limit
- On-demand loading from Node

### Mobile (Minimal)
- Recent 7 days only
- 50MB storage
- Essentials only

See `IOM-ARCHITECTURE.md` for complete storage architecture details.

## Reference Implementation

See `packages/one.models/src/models/IoM/` for the complete IoM implementation in one.models:
- `IoMManager.ts` - Identity merging and setup
- `IoMRequestManager.ts` - Request negotiation
- `LeuteConnectionsModule.ts` - Connection detection (line 560)

See `lama.electron/reference/one.leute/` for a complete working example of IoM pairing and connection management.

## See Also

- [IOM-ARCHITECTURE.md](../lama.electron/IOM-ARCHITECTURE.md) - Storage architecture
- [ConnectionHandler.ts](src/handlers/ConnectionHandler.ts) - Implementation
- [LeuteConnectionsModule.ts](packages/one.models/src/misc/ConnectionEstablishment/LeuteConnectionsModule.ts) - Detection logic
- [IoMManager.ts](packages/one.models/src/models/IoM/IoMManager.ts) - Setup logic
