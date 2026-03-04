# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

### Build
```bash
npm run build      # Full build: cleans lib/, removes build cache, runs tsc --build
npm run build:src  # Build source only (tsc --build src/tsconfig.json)
npm run build:test # Build tests only (tsc --build test/tsconfig.json)
```

### Test
```bash
npm test                                    # Build tests and run all tests
npm run testcov                             # Run tests with code coverage
npx mocha --exit 'test/**/*-test.js'       # Run compiled tests directly
npx mocha --exit test/ChannelManager-test.js  # Run a single test file
```

### Bundle Tools
```bash
npm run bundle  # Bundle standalone tools (CommServer, PasswordRecoveryServer, GenerateIdentity)
```

### Start Services
```bash
npm run start-comm-server    # Start communication server on localhost:8000
npm run start-state-machine  # Start state machine tool
```

### Dependency Management
```bash
npm run cpcore  # Copy one.core dependencies locally for development
npm run cpall   # Copy all refinio dependencies
```

## Architecture

### Core Structure
The codebase implements models and infrastructure for the ONE platform, built on `@refinio/one.core`.

**Key directories:**
- `/src/models/` - Domain models for various data types (health data, documents, chat, etc.)
- `/src/api/` - High-level API layer with sub-APIs for different domains
- `/src/fileSystems/` - Virtual filesystem implementations for different data types
- `/src/recipes/` - Data serialization/deserialization recipes for ONE objects
- `/src/misc/` - Supporting utilities (connections, crypto, state machines, etc.)

### Key Models
- **ChannelManager** - Core component managing channel operations (note: multiple versions exist)
- **LeuteModel** - User/person management and profiles
- **TopicModel** - Chat/messaging functionality
- **ConnectionsModel** - Network connection management
- **Various health models** - ECG, BloodGlucose, HeartEvent, etc.

### Channel Ownership Pattern (CRITICAL)

Channels use **owner-specific versioning** for encryption and offline support. This pattern applies to both P2P and group chats.

#### Write Pattern
- Each participant posts to their **own owner channel** (owner = myMainId)
- This enables independent encryption per participant
- Participants can post even when others are offline
- Owner is determined by `calculateDefaultOwner()` which uses `leuteModel.myMainIdentity()`

#### Read Pattern
- `getMatchingChannelInfos()` discovers **ALL owner channels** via version node traversal
- `multiChannelObjectIterator()` creates iterators for each owner's channel
- `mergeIteratorMostCurrent()` merges all channels into chronological order
- Deduplication ensures each message appears once

#### Key Rules
1. **Never use shared channels** (owner = undefined/null) - each participant needs their own
2. `calculateDefaultOwner()` throws if no identity available - catch this early
3. `createChannel()` throws if owner is null - owner is required
4. **Channel identity = `participants + discriminator + owner`** (owner IS part of identity)
5. Each participant has their own ChannelInfo with their own idHash

#### Example Flow
```
Cube creates channel → ChannelInfo with owner=CubeId → idHash=ABC
Browser creates channel → ChannelInfo with owner=BrowserId → idHash=DEF
These are DIFFERENT channels (different idHashes)
Reading discovers both via participantsHash reverse maps
Reading merges both → chronologically sorted stream of all messages
```

#### P2P Pairing Channel Flow
```
CREATOR (lama.cube)                    ACCEPTOR (lama.browser)
     │                                        │
     │  Creates Topic + own channel           │  Creates Topic + calculates
     │  (owner=CubeId, idHash=A)              │  creator's idHash=A
     │                                        │
     │  Posts init to channel A               │  Waits for channel A to sync
     │                                        │
     │ ────── CHUM syncs ChannelInfo A ────> │
     │                                        │  Creates own channel
     │                                        │  (owner=BrowserId, idHash=B)
     │                                        │
     │                                        │  Posts init to channel B
     │ <───── CHUM syncs ChannelInfo B ───── │
```

### Recipe System
Recipes define how data types are serialized/stored in the ONE object system:
- Stable recipes in `recipes-stable.ts`
- Experimental recipes in `recipes-experimental.ts`
- Each model type has corresponding recipe definitions
- Reverse maps provide type lookup functionality

### Connection Infrastructure
Complex connection management system in `/src/misc/ConnectionEstablishment/`:
- WebSocket-based connections with plugin architecture
- Communication server for relaying connections
- Multiple protocol implementations for handshakes and data exchange
- Encryption and fragmentation plugins

### Pairing Architecture (Demand-Driven)

PairingManager uses **demand-driven listener management**. The listener is NOT started during init() - it's started on-demand when `createInvitation()` is called.

#### Why Demand-Driven?
Previous architecture had race conditions:
- `ConnectionsModel.init()` set up listeners during initialization
- Listener setup depended on identity being ready
- If identity wasn't ready → no listener → pairing broken

New architecture eliminates these issues:
- `createInvitation()` **ensures** listener is active before returning
- No "hope" that init() happened correctly
- Fail-fast with clear errors if identity missing

#### Pairing Flow (Creator Side - e.g., lama.cube)
1. User clicks "Create Invite"
2. `PairingManager.createInvitation()` called
3. `ensureListening()` checks/starts listener:
   - If already listening → fast path
   - If starting → wait for completion
   - If stopped → start listener (requires identity)
4. Listener confirmed active on commserver
5. Invitation created with listener's publicKey
6. Return invitation URL

#### Pairing Flow (Acceptor Side - e.g., lama.browser)
1. User scans QR code / pastes URL
2. `PairingManager.connectUsingInvitation()` called
3. `connectToInstance()` handles:
   - Connect to commserver
   - Encryption handshake
   - Exchange group name ('pairing')
   - Sync step
   - Exchange person IDs
   - Exchange instance IDs
4. Pairing protocol: exchange token and identities
5. `onPairingSuccess` event fires
6. Connection closed, CHUM creates dedicated connection

#### Protocol Sequence (Critical for Implementation)
```
Browser (Initiator)              Cube (Listener)
       │                              │
       │──── connect to commserver ───>│
       │<─── encryption handshake ────>│
       │                              │
       │──── 'pairing' group name ────>│ exchangeConnectionGroupName
       │<──── sync message ───────────│ sync(conn, false)
       │                              │
       │──── person_id_object ────────>│ verifyAndExchangePersonId
       │<─── person_id_object ────────│
       │                              │
       │──── instance_id_object ──────>│ exchangeInstanceIdObjects
       │<─── instance_id_object ──────│
       │                              │
       │──── authentication_token ────>│ acceptInvitation
       │<─── identity ────────────────│
       │──── identity ────────────────>│
       │                              │
       │     onPairingSuccess fires    │
```

#### Access Rights (Required for Contact Sync)

**The pairing protocol alone is NOT sufficient for contact sync** - you must grant access rights to Person/Profile/Keys objects after pairing succeeds.

After `onPairingSuccess` fires, you MUST:
1. Listen to the event and retrieve the remote person's Keys object
2. Create a Profile for the remote person with their sign key
3. Create a `TrustKeysCertificate` for that profile
4. This grants the necessary access rights for Person/Profile/Keys to sync via CHUM

#### Key Implementation Notes
- PairingManager owns its own `IncomingConnectionManager` (separate from CHUM routes)
- ConnectionsModel no longer sets up 'pairing' routes - PairingManager handles everything
- The `sync` step is **required** between group name exchange and person ID exchange
- Without sync, the protocol will fail with "Expected type 'sync'" error

#### Configuration Note
`acceptUnknownPersons: false` is the recommended production setting - it does NOT prevent pairing. Pairing uses its own dedicated listener, separate from the catch-all routes that `acceptUnknownPersons` controls.

## TypeScript Configuration

- **Target:** ESNext with NodeNext module system
- **Strict mode enabled** with all strict checks
- **Composite project** with separate src/ and test/ builds
- **Import extensions required** - use `.js` in imports
- **Verbatim module syntax** enabled

## Code Style Rules (from .cursorrules)

- Use TypeScript for all code; prefer types over interfaces
- Avoid enums; use maps instead
- Use `function` keyword for pure functions (not arrow functions)
- Always write TSDoc for functions and components
- Use specific prefixes: `is` for type guards, `get`/`set` for accessors, `create`/`update`/`delete` for operations
- Import order: node_modules → @refinio packages → local → CSS
- Use `.js` extension in import paths

## Testing

- **Framework:** Mocha with Chai and Chai-as-promised
- **Test files:** Located in `/test/` with `-test.ts` suffix
- Tests compile to JavaScript before execution
- Source maps enabled for debugging
- Test utilities available in `/test/utils/`

## Important Notes

- The package is private and published to GitHub's npm registry
- Multiple ChannelManager implementations exist (original, new, newer) - verify which is active
- Known race condition in ChannelManager: cache updates after async object post - see CHANNEL_MANAGER_FIX.md
- AssertionVerifier recently added with proper recipe integration
- Build process removes `exports` field from package.json to use Node's default resolution
- Project uses ESM modules (`"type": "module"` in package.json)

## FileSystem Layer

Virtual filesystem implementations in `/src/fileSystems/`:
- **IFileSystem** - Base interface for all filesystem implementations
- **PairingFileSystem** - Generates invite files (txt/PNG QR) for device pairing on-demand
- **ChatFileSystem** - Chat/topic data access
- **JournalFileSystem** - Journal entry storage
- **ObjectsFileSystem** - Direct object storage access
- **ProfilesFileSystem** - User profile data
- **QuestionnairesFileSystem** - Questionnaire data
- **PersistentFileSystem** - Persistent storage layer
- **TemporaryFileSystem** - Temporary file storage
- **TypesFileSystem** - Type information access

FileSystem features:
- Common interface: `stat()`, `readDir()`, `readFile()`, `writeFile()`, `unlink()`, `mkdir()`, `rmdir()`
- Error types in FileSystemErrors.ts: FileNotFoundError, FileExistsError, etc.
- Helper utilities in FileSystemHelpers.ts
- Date-based hierarchical directory structures with caching (Years/Months/Days)

## API Layer

High-level API in `/src/api/One.ts` with domain-specific sub-APIs:
- **AIApi** - AI integration functionality
- **ChatApi** - Chat/messaging operations
- **DataApi** - General data operations
- **InternetOfMeApi** - IoM functionality
- **InternetOfPeopleApi** - IoP functionality
- **LeuteApi** - Person/user management
- **TrustApi** - Trust and certificate management

## Authenticator System

Multiple authentication strategies in `/src/models/Authenticator/`:
- **SingleUser** - Single user with password authentication
- **SingleUserNoAuth** - Single user without authentication
- **MultiUser** - Multiple user support with authentication
- Factory function `createAuthenticator()` selects appropriate strategy

## Connection Plugin Architecture

Connection plugins provide layered functionality for WebSocket connections:
- **EncryptionPlugin** - End-to-end encryption for connection data
- **FragmentationPlugin** - Handles message fragmentation for large payloads
- **KeepAlivePlugin** - Maintains connection liveness
- **NetworkPlugin** - Network-level connection management
- **PingPongPlugin** - Connection health monitoring
- **PromisePlugin** - Promise-based request/response pattern
- **StatisticsPlugin** - Connection statistics tracking
- **WebSocketPlugin** - WebSocket transport layer

## Contact Creation: Use addProfile Hook, Not Low-Level Storage

When creating contacts programmatically (e.g. during data import), **never** manually assemble Someone/Profile objects with `storeVersionedObject`. Use the existing `ProfileModel` + `LeuteModel.addProfile()` pattern instead.

**Wrong** (manual low-level assembly):
```typescript
// DON'T: manually create Profile + Someone + call addSomeoneElse
const profileResult = await storeVersionedObject({ $type$: 'Profile', ... });
const someoneResult = await storeVersionedObject({ $type$: 'Someone', ... });
await leuteModel.addSomeoneElse(someoneResult.idHash);
```

**Right** (use model APIs):
```typescript
const profile = await ProfileModel.constructWithNewProfile(
    personId, ownerId, [], [personDescriptions]
);
await leuteModel.addProfile(profile.idHash);
```

**Why**: `addProfile` triggers the `addProfileFromResult` hook which:
1. Checks if a Someone already exists in `leute.other` for this person
2. If not, creates one via `SomeoneModel.constructWithNewSomeone` + `addSomeoneElse`
3. If yes, adds the profile to the existing Someone
4. Emits `onProfileUpdate` and `onNewOneInstanceEndpoint` events

This is the same code path used by CHUM sync. Manual assembly bypasses all of this — objects end up in storage but invisible to the contact list because they're never added to `leute.other`.

For fully idempotent contact creation (Person + Profile + Someone), see also `LeuteModel.createSomeoneWithShallowIdentity(email)`.