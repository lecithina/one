# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

`connection.core` is a platform-agnostic P2P connection management library for the lama ecosystem. It provides business logic for managing peer-to-peer connections, device pairing (IoM - Internet of Me), partner pairing (IoP - Internet of People), and QuicVC-based device discovery. The library is designed to work across Electron, browser, and React Native platforms through dependency injection.

## Build & Test Commands

```bash
# Build (all formats: ESM, CJS, and types)
pnpm build

# Build individual formats
pnpm build:esm
pnpm build:cjs
pnpm build:types

# Clean build artifacts
pnpm clean

# Testing
pnpm test                    # Run all tests
pnpm test:watch              # Run tests in watch mode
pnpm test:integration        # Run integration tests only

# Linting & Formatting
pnpm lint                    # Check for lint errors
pnpm lint:fix                # Auto-fix lint errors
pnpm format                  # Format code with Prettier
pnpm format:check            # Check formatting without changes
```

## Core Architecture

### Main Plans (Business Logic Layer)

- **ConnectionPlan** (`src/plans/ConnectionPlan.ts`) - Main plan for connection and pairing operations. Delegates to ONE.core's ConnectionsModel and provides platform-agnostic APIs for:
  - Creating/accepting pairing invitations (IoM and IoP)
  - Getting connection status and IoM connections
  - Managing instances
  - QuicVC device discovery integration

- **DiscoveryPlan** (`src/plans/DiscoveryPlan.ts`) - Manages QuicVC device discovery through BTLE and UDP services. Handles device discovery announcements, timeouts, and cleanup.

- **CHUMMessagePlan** (`src/chum/CHUMMessagePlan.ts`) - Platform-agnostic plan for CHUM (Channel Update Messaging) sync. Processes incoming objects from CHUM: Person, Profile, ChannelInfo, and TopicMessage.

### Dependency Injection Pattern

All plans accept dependencies via constructor injection to remain platform-agnostic:

```typescript
// ConnectionPlan accepts ONE.core instance and optional storage provider
new ConnectionPlan(nodeOneCore, storageProvider, webUrl, discoveryConfig)

// CHUMMessagePlan accepts notification callbacks
new CHUMMessagePlan({ notifyUI: (event, data) => {...} })
```

Platform-specific code (filesystem, Electron IPC, IndexedDB) is injected, never imported directly.

**IMPORTANT**: ConnectionPlan automatically configures access rights via the `onProtocolStart` event (NOT `onPairingSuccess`). This happens AFTER ConnectionsModel negotiates the CHUM protocol. Listening to `onProtocolStart` prevents race conditions where both sides try to start CHUM as sender. Platforms should listen to this event for post-pairing setup (e.g., P2P topic creation).

### Type System

- **Platform Interfaces** (`src/types/platform-interfaces.ts`) - Abstractions for platform dependencies (storage, transport, UI callbacks)
- **Connection Types** (`src/types/connection-types.ts`) - Connection state, pairing requests, metadata
- **Credential Types** (`src/types/credential-types.ts`) - Verifiable credential verification and trust config
- **QuicVC Types** (`src/types/quicvc-types.ts`) - QuicVC protocol types (packet types, frame types, discovery services)

### Integration with @refinio/one.core

This library directly integrates with ONE.core models:
- **ConnectionsModel** - For pairing and connection management
- **LeuteModel** - For IoM detection and identity management
- **ChannelManager** - For channel-based communication
- **TopicModel** - For topic/chat message handling

ONE.core is accessed via `NodeOneCoreInstance` interface which requires:
- `connectionsModel: ConnectionsModel`
- `leuteModel: LeuteModel`
- `initialized: boolean`
- `ownerId?: SHA256IdHash<Person>`

## Key Concepts

### IoM vs IoP Pairing

- **IoM (Internet of Me)** - Device pairing: Connects your own devices. After pairing succeeds, the platform must create an IoMRequest via IoMManager to complete identity merging.
- **IoP (Internet of People)** - Partner pairing: Connects with other people's devices.

The `createPairingInvitation()` method accepts a `mode` parameter ('IoM' or 'IoP', defaults to 'IoP').

### P2P Channel Ownership Model

With **owner as part of ChannelInfo identity**, each participant has their own channel:
- Channel identity = `participants + discriminator + owner`
- Creator's channelIdHash ≠ Acceptor's channelIdHash
- Each side posts to their OWN channel
- Reading discovers and merges all owner channels via participantsHash

**P2P Pairing Flow:**
```
CREATOR (initiatedLocally=false)       ACCEPTOR (initiatedLocally=true)
     │                                        │
     │  1. Creates Topic                      │  1. Creates Topic (same)
     │                                        │
     │  2. Posts to OWN channel               │  2. Calculates CREATOR's
     │     (owner=CreatorId)                  │     channelIdHash
     │     → channelIdHash = A                │
     │                                        │  3. Waits for channelIdHash=A
     │ ────── CHUM syncs ChannelInfo A ────> │     to sync via CHUM
     │                                        │
     │                                        │  4. Posts to OWN channel
     │                                        │     (owner=AcceptorId)
     │                                        │     → channelIdHash = B
     │ <───── CHUM syncs ChannelInfo B ───── │
```

**Key Implementation (PairingPlan.ts):**
- `handleP2PInvitation()` calculates creator's channelIdHash including owner
- Acceptor waits for creator's specific channel before posting own
- Each side posts with `channelOwner: localPersonId` (not null)

### QuicVC Protocol

QuicVC replaces TLS with Verifiable Credentials for device authentication:

**Packet Types:**
- `INITIAL (0x00)` - Contains VC_INIT frame
- `HANDSHAKE (0x01)` - Contains VC_RESPONSE frame
- `PROTECTED (0x02)` - Encrypted data packets
- `RETRY (0x03)` - Retry with different parameters

**Frame Types:**
- `VC_INIT (0x10)` - Client credential presentation
- `VC_RESPONSE (0x11)` - Server credential response
- `DISCOVERY (0x30)` - Device discovery announcement
- `STREAM (0x08)` - Stream data
- `HEARTBEAT (0x20)` - Connection keepalive

Discovery happens via BTLE and UDP services (platform-specific implementations required).

### CHUM Object Handling

CHUM (Channel Update Messaging) syncs objects between connected peers. CHUMMessagePlan processes incoming objects by type:
- **Person** - Contact information with email
- **Profile** - User profile data (name, etc.)
- **ChannelInfo** - Channel metadata for group chats
- **TopicMessage** - Chat messages

Objects are received via ONE.core's ObjectEventDispatcher and processed asynchronously.

## Important Notes

- **NO Platform Dependencies**: Never import Electron, fs, IndexedDB, or other platform-specific modules directly in this library.
- **Fail Fast**: No fallbacks or mitigation. Throw errors immediately and fix the root cause.
- **Branded Types**: `SHA256Hash` and `SHA256IdHash` are branded string types (strings with type safety).
- **ONE.core Helpers**: Always use `@refinio/one.core` helpers when available - don't reinvent functionality.
- **Test Philosophy**: Tests are a means to an end. Priority is always fixing the code, not passing tests.
- **OEvent Subscriptions**: ONE.core events like `channelManager.onUpdated` are `OEvent` instances, NOT callable functions. Use `.listen()` to subscribe:
  ```typescript
  // ✅ CORRECT
  const unsubscribe = channelManager.onUpdated.listen((idHash) => { ... });

  // ❌ WRONG - OEvent is not callable, returns undefined
  const unsubscribe = channelManager.onUpdated((idHash) => { ... });
  ```

## Testing Structure

Integration tests (`test/integration/`) verify full end-to-end flows:
- `group-chat.test.js` - Tests 3-peer group chat with CommunicationServer, connection establishment, group creation, and message delivery

Tests spawn multiple ONE.core instances and verify CHUM sync across all peers.

## Export Structure

Public API is exported from `src/index.ts`:
- Type exports for platform integration
- Plan classes (ConnectionPlan, DiscoveryPlan, CHUMMessagePlan)
- Error classes and validation utilities
- ONE.core adapter interfaces

Build outputs three formats:
- **ESM**: `dist/esm/` - ES modules for modern environments
- **CJS**: `dist/cjs/` - CommonJS for Node.js compatibility
- **Types**: `dist/types/` - TypeScript declarations
