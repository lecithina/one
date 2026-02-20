# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Package Overview

`@refinio/one.core` is a decentralized object storage and synchronization system based on content-addressable storage (SHA-256 hashes), versioned objects, and CHUM (Content-Hash Update Mechanism) synchronization protocol.

## Development Commands

### Building
```bash
npm run build           # Clean build from TypeScript source
node ./scripts/build.js # Direct build script invocation
```

The build process:
1. Runs `tsc --build --clean` to clean previous builds
2. Removes `lib/` directory and `tsconfig.*.tsbuildinfo` files
3. Rebuilds with `tsc --build --force --verbose`
4. Outputs compiled JavaScript to `lib/` directory

### Testing
```bash
npm test                                      # Run all tests
npx mocha test/build/*-test.js --exit        # Run all tests (explicit)
npx mocha test/build/instance-test.js --exit # Run single test file
```

**IMPORTANT**: Tests run against built files in `test/build/`, not source files. Always build before testing.

### Linting
```bash
npx eslint src/                    # Lint source files
npx eslint test/                   # Lint test files
npx eslint --fix src/              # Auto-fix issues
```

### Documentation
```bash
npm run make-docs  # Generate API documentation (JSDoc + TypeDoc)
```

Documentation is generated in `doc/typedoc/` and `doc/API/`.

### Communication Server (for testing)
```bash
npm run comm-server  # Start WebSocket relay server for CHUM sync testing
```

## Architecture

### Core Object Model

ONE.core uses **content-addressable storage** where every object is:
1. Stored as **microdata** (HTML-like format with strict formatting)
2. Named by its **SHA-256 hash** of the microdata representation
3. Defined by a **Recipe** (schema) that specifies properties and types
4. Either **versioned** (has ID properties, tracked via version maps) or **unversioned**

**Key Files**:
- `src/recipes.ts` - Core ONE object type definitions and recipes
- `src/object-to-microdata.ts` - Convert JS objects to microdata
- `src/microdata-to-object.ts` - Convert microdata to JS objects
- `src/microdata-imploder.ts` - Embed referenced objects as nested microdata
- `src/microdata-exploder.ts` - Extract objects from nested microdata

### Versioned Objects & ID Hashes

Versioned objects have **ID properties** marked with `isId: true` in recipes. The ID hash is computed from ONLY the ID properties and identifies ALL versions of an object.

**Example**: A `Person` object with email `foo@bar.com`:
- Concrete object hash: `e2912ff8a924...` (full object with name, etc.)
- ID hash: `400d6354a230...` (only email property, with `data-id-object="true"`)

**Version Maps** (`version-maps/` directory):
- Stored under the ID hash
- Format: `timestamp,planHash,objectHash` (one per line)
- Track all versions of an object

### Storage Layer

**Platform-specific implementations**:
- `src/system/nodejs/` - Node.js file system storage
- `src/system/browser/` - IndexedDB storage for browsers

**Storage modules**:
- `src/storage-versioned-objects.ts` - Store versioned objects (creates version nodes)
- `src/storage-unversioned-objects.ts` - Store unversioned objects (no version tracking)
- `src/storage-blob.ts` - Store binary large objects (BLOBs)
- `src/storage-base-common.ts` - Common storage functionality

**Reverse Maps** (`reverse-maps/` directory):
- Enable finding references UP the tree (from referenced to referencing objects)
- Format: `[hash].[H|I].to.[type]` where H=hash, I=ID-hash
- Content: `targetHash,referencingIdHash,referencingHash` (one per line)
- Optional, configurable per object type

### Instance & Authentication

`src/instance.ts` provides the main initialization:
```typescript
await Instance.init({
    email: 'user@example.com',
    name: 'my-instance',
    secret: 'password',
    directory: '/path/to/storage',
    initialRecipes: [...],
    wipeStorage: false,
    encryptStorage: false
});
```

Creates:
- **Person** object (owner)
- **Instance** object
- **Plan** and **PlanEnd** objects (tracks object creation)
- Version maps and reverse maps

### CHUM Synchronization

**CHUM** (Content-Hash Update Mechanism) is the protocol for synchronizing objects between peers.

**Key Files**:
- `src/chum-sync.ts` - Main CHUM sync orchestration
- `src/chum-exporter.ts` - Export objects to remote peer
- `src/chum-importer.ts` - Import objects from remote peer
- `src/chum-base.ts` - Base CHUM functionality

**Object Filtering** (NEW in v0.6.1):
```typescript
await startChumSync({
    connection: websocket,
    localPersonId: localPerson,
    remotePersonId: remotePerson,
    chumName: 'MyChum',
    objectFilter: async (hash, type) => {
        // Custom filtering logic
        if (type === 'Group' || type === 'Access') {
            return await hasValidCertificate(hash);
        }
        return true;
    }
});
```

Default behavior WITHOUT objectFilter:
- Group objects NOT shared
- Access/IdAccess objects NOT shared
- Prevents unauthorized access policy modification

**Push Notification Filtering** (Sender Skip Optimization):
When objects are imported via CHUM, they're tracked in the Chum object's `BtoA*` arrays. When storage events fire (`onVersionedObj`, `onUnversionedObj`), the system checks each peer's import log before notifying them - if the hash was imported FROM that peer, they're skipped. This prevents redundant re-sync loops where peer A imports from B, then notifies B about the "new" object.

Key functions in `chum-sync.ts`:
- `activeChums`: Map of connection ID → Chum object
- `wasImportedFrom(connId, hash)`: Checks if hash was imported from connection
- `notifyPeersWithNewContent(hash)`: Notifies only peers who didn't send the object

### CRDTs (Conflict-Free Replicated Data Types)

`src/crdts/` implements CRDT algorithms for merge conflict resolution:
- `CrdtRegister.ts` - Last-write-wins register
- `CrdtSet.ts` - Add-wins set
- `CrdtOptionalValue.ts` - Optional value CRDT
- `CrdtReferenceToObj.ts` - Reference to object CRDT
- `merge-objects.ts` - Merge multiple versions of objects
- `diff-objects.ts` - Compute differences between objects

### Cryptography

`src/crypto/` provides cryptographic operations:
- `encryption.ts` - Asymmetric encryption (NaCl/TweetNaCl)
- `sign.ts` - Digital signatures
- `CryptoApi.ts` - Platform-agnostic crypto interface

### Keychain

`src/keychain/` manages encryption/signing keys:
- `keychain.ts` - Main keychain API
- `key-storage-public.ts` - Public key storage
- `key-storage-secret.ts` - Secret key storage (encrypted)
- `master-key-manager.ts` - Master key derivation from password

## TypeScript Type System

ONE.core uses **declaration merging** for extensibility. Type definitions are in:
- `@OneObjectInterfaces.d.ts` - Interface declarations for all ONE object types

To add custom types, create your own `.d.ts` file:
```typescript
declare module '@OneObjectInterfaces' {
    export interface OneVersionedObjectInterfaces {
        MyType: MyType;
    }

    export interface MyType {
        type: 'MyType';
        idProperty: string;
        someProp: string;
    }
}
```

Include in `tsconfig.json`:
```json
{
    "include": [
        "node_modules/@refinio/one.core/@OneObjectInterfaces.d.ts",
        "your-types.d.ts"
    ]
}
```

## Versioned Object Storage Deep Dive

### Two Hash Types

Every versioned object has TWO hashes:
- **Object Hash** (`SHA256Hash<T>`): Hash of full object microdata - unique per version
- **ID Hash** (`SHA256IdHash<T>`): Hash of only ID properties (`isId: true`) - stable across ALL versions

```typescript
// Person with email as ID property
const person = { $type$: 'Person', email: 'foo@bar.com', name: 'John' };
// Object hash: e2912ff8a924... (includes name)
// ID hash: 400d6354a230... (only email, stable forever)
```

### Version Nodes

Version history is tracked via **version nodes** stored in `STORAGE.VHEADS`:

| Node Type | Purpose | Fields |
|-----------|---------|--------|
| `VersionNodeEdge` | Initial version or remote import | `depth=0`, `data`, `creationTime` |
| `VersionNodeChange` | Sequential local edit | `depth`, `data`, `prev`, `creationTime` |
| `VersionNodeMerge` | Merge of branches | `depth`, `data`, `nodes` (Set), `creationTime` |

The VHEADS map stores: `ID hash → current version node hash`

### Storage Flow

When calling `storeVersionedObject(obj, storeAs)`:

1. **Convert & Hash**: Object → microdata → SHA-256 hash
2. **Calculate ID Hash**: Extract ID properties → hash
3. **Early Exit**: If current version hash equals new hash → return existing
4. **Store Data**: Write object microdata to storage
5. **Update Version Tree**: Based on `storeAs` strategy (see below)
6. **CRDT Merge**: If versions conflict, merge via CRDT algorithms
7. **Update VHEADS**: Point ID hash to new current version node

### Storage Strategies

```typescript
import { storeVersionedObject, STORE_AS } from '@refinio/one.core';

// Local sequential change (default)
await storeVersionedObject(obj, STORE_AS.CHANGE);
// Creates VersionNodeChange pointing to current, or VersionNodeEdge if first

// Remote object to merge (sync scenarios)
await storeVersionedObject(obj, STORE_AS.MERGE);
// Creates VersionNodeEdge, then VersionNodeMerge with current

// No version tracking
await storeVersionedObject(obj, STORE_AS.NO_VERSION_MAP);
// Just stores data, no version nodes created
```

### The Merge Process

`mergeVersionWithCurrent()` handles conflict resolution:

1. **No current exists**: Store as edge, update VHEADS → done
2. **Same as current**: Return existing → done
3. **Different versions**:
   - Create version node for new object
   - Call `mergeObjects()` (CRDT merge)
   - If one contains the other: fast-forward VHEADS pointer
   - If true conflict: create `VersionNodeMerge` with both as children

### Key Invariants

- **Objects are IMMUTABLE** - never modify, create new versions
- **Results are cloned** via `cloneOneObject()` to prevent mutation
- **ID hash is stable** - same entity = same ID hash forever
- **CRDTs resolve conflicts** - deterministic merge across all peers

### VersionedObjectResult

```typescript
interface VersionedObjectResult<T> {
    readonly obj: T;           // The stored object (cloned)
    hash: SHA256Hash<T>;       // Object hash
    idHash: SHA256IdHash<T>;   // ID hash (stable)
    status: FileCreationStatus; // 'new' | 'exists'
    timestamp: number | undefined;
}
```

### Key Functions

| Function | Purpose |
|----------|---------|
| `storeVersionedObject(obj, storeAs)` | Main entry point |
| `getObjectByIdHash(idHash)` | Get latest version by ID hash |
| `getCurrentVersionNode(idHash)` | Get current version node |
| `getCurrentVersion(idHash)` | Get current object data |
| `getVersionsNodes(idHash)` | Get all version nodes |
| `calculateIdHashOfObj(obj)` | Compute ID hash from object |

## Plans

**Plans control ALL object creation**. Every versioned object MUST be created through a Plan.

Flow:
1. Create Plan with module name + arguments
2. Check if Plan already exists (by hash) → return cached results if exists
3. Execute object-creating code → returns one or more objects
4. Store objects, update version maps
5. Create PlanEnd object with results

This ensures **idempotency**: Same Plan = Same Results.

## Common Pitfalls

### Test Files Require Build
Tests run from `test/build/`, not `test/src/`. Always `npm run build` before testing.

### Microdata Strictness
Microdata format is VERY strict:
- No spaces or newlines (except in data)
- Properties MUST be in recipe-defined order
- One character wrong = invalid object

### Version Maps vs Reverse Maps
- **Version Maps**: Track all versions of ONE object (stored by ID hash)
- **Reverse Maps**: Track references UP the tree (stored by referenced hash + type)

### Recipe Property Order
Property order in recipes determines microdata order, which affects hash. Never reorder recipe properties unless you want different hashes.

### Platform-Specific Code
Check `src/system/load-browser.ts` to understand how platform-specific code is loaded:
- Import from `src/system/` (not `src/system/nodejs/` or `src/system/browser/`)
- Build script selects correct platform implementation

## Project Structure Quirks

- Uses ESM (`type: "module"` in package.json)
- CommonJS modules in scripts use `.cjs` extension
- TypeScript compiled to `lib/`, source in `src/`
- Tests compiled to `test/build/`, source in `test/src/`
- Three separate tsconfig files: root (references), src/, test/
- Platform-specific code selected at build time via `scripts/_build-common.js`
