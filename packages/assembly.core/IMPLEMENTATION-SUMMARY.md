# Assembly.core Implementation Summary

**Created**: 2025-10-28
**Status**: ✅ Complete - Ready for integration

## Overview

Created `assembly.core` package - a new `.core` package defining the **Assembly** data type for ONE.core. Assembly is a **versioned object that can serve as a Merkle root** for application state, solving the limitation that Instance (unversioned) cannot serve this purpose.

## What Was Created

### 1. Package Structure

```
assembly.core/
├── handlers/
│   └── AssemblyHandler.ts          # Business logic (287 lines)
├── recipes/
│   └── AssemblyRecipe.ts           # ONE.core recipe definition
├── types/
│   └── Assembly.ts                 # TypeScript types
├── models/                         # (future use)
├── services/                       # (future use)
├── index.ts                        # Package exports
├── package.json                    # Package configuration
├── tsconfig.json                   # TypeScript config
├── .gitignore                      # Git ignore rules
├── README.md                       # Documentation (250 lines)
├── CLAUDE.md                       # Claude Code guidance
└── IMPLEMENTATION-SUMMARY.md       # This file
```

### 2. Core Files

#### AssemblyRecipe.ts
- Defines Assembly as a **versioned** ONE.core object
- Has `isId: true` on the `id` property (makes it versioned)
- Includes **metadata** field (Map<string, string>) for Merkle root data
- Includes **components** array for tracking app composition
- Includes **capabilities** array for declaring what it provides
- Includes **dependencies** for linking to other assemblies

#### Assembly.ts (Types)
- `Assembly` interface - Main data type
- `AssemblyComponent` interface - Component references
- `CreateAssemblyParams` - Creation parameters
- `UpdateAssemblyParams` - Update parameters
- TypeScript declaration merging for ONE.core integration

#### AssemblyHandler.ts
- Platform-agnostic business logic (no Electron dependencies)
- Dependency injection pattern (receives all deps via constructor)
- CRUD operations:
  - `createAssembly()` - Create new versioned Assembly
  - `getAssembly()` - Get latest version by ID hash
  - `getAssemblyVersion()` - Get specific version by hash
  - `updateAssembly()` - Create new version with updates
  - `addMetadata()` - Add metadata key-value pair
  - `addComponent()` - Add component reference
  - `addCapability()` - Add capability string
  - `updateStatus()` - Update status (active/inactive/archived)
  - `getComponents()` - Get all components
  - `getCapabilities()` - Get all capabilities
  - `hasCapability()` - Check for specific capability
  - `getMetadata()` - Get metadata as object

## Key Features

### ✅ Versioned Object
- Has ID property (`id: string` with `isId: true`)
- Creates version DAG (Directed Acyclic Graph)
- Each update creates a new version (not mutation)
- All versions stored and retrievable

### ✅ Metadata Support
- `metadata: Map<string, string>` for arbitrary key-value data
- Can store Merkle root hashes, timestamps, configuration
- Makes Assembly suitable as cryptographic root

### ✅ Component Tracking
- Track what components make up the application
- Each component has: type, hash, optional metadata
- Enables application composition analysis

### ✅ Capability Declaration
- Declare what the assembly provides (e.g., 'chat', 'ai', 'p2p')
- Query capabilities before using features
- Enables dynamic feature detection

### ✅ Platform-Agnostic
- No Electron dependencies
- No browser APIs
- Can run in Node.js, browser, or worker
- Follows lama.core pattern

## Assembly vs Instance

| Feature | Instance (ONE.core) | Assembly (New) |
|---------|---------------------|----------------|
| **Versioned** | ❌ No | ✅ Yes (has ID) |
| **Metadata** | ❌ No | ✅ Yes (Map) |
| **Merkle Root** | ❌ Cannot | ✅ Can serve as root |
| **Purpose** | Configuration | Application state |
| **Updates** | Replace entire object | Create new version |
| **History** | None | Full version DAG |
| **ID Hash** | N/A | References all versions |
| **Components** | N/A | ✅ Tracked |
| **Capabilities** | N/A | ✅ Declared |

## Integration with lama.electron

### 1. Install as dependency

```json
// lama.cube/package.json
{
  "dependencies": {
    "@assembly/core": "file:../assembly.core"
  }
}
```

### 2. Register recipe during startup

```typescript
// lama.cube/main/core/node-one-core.ts
import AssemblyRecipe from '@assembly/core/recipes/AssemblyRecipe.js';
import { registerRecipes } from '@refinio/one.core/lib/recipes.js';

await registerRecipes([AssemblyRecipe]);
```

### 3. Create IPC handler

```typescript
// lama.cube/main/ipc/handlers/assembly.ts
import { AssemblyHandler } from '@assembly/core/handlers/AssemblyHandler.js';
import nodeOneCore from '../../core/node-one-core.js';

const assemblyHandler = new AssemblyHandler({
    oneCore: nodeOneCore,
    storeVersionedObject: nodeOneCore.storeVersionedObject.bind(nodeOneCore),
    getObjectByIdHash: nodeOneCore.getObjectByIdHash.bind(nodeOneCore),
    getObject: nodeOneCore.getObject.bind(nodeOneCore)
});

export default {
    'assembly:create': async (event, params) => {
        return await assemblyHandler.createAssembly(params);
    },
    'assembly:get': async (event, idHash) => {
        return await assemblyHandler.getAssembly(idHash);
    },
    'assembly:update': async (event, idHash, updates) => {
        return await assemblyHandler.updateAssembly(idHash, updates);
    },
    'assembly:addMetadata': async (event, idHash, key, value) => {
        return await assemblyHandler.addMetadata(idHash, key, value);
    },
    'assembly:addComponent': async (event, idHash, component) => {
        return await assemblyHandler.addComponent(idHash, component);
    },
    'assembly:addCapability': async (event, idHash, capability) => {
        return await assemblyHandler.addCapability(idHash, capability);
    },
    'assembly:getCapabilities': async (event, idHash) => {
        return await assemblyHandler.getCapabilities(idHash);
    },
    'assembly:hasCapability': async (event, idHash, capability) => {
        return await assemblyHandler.hasCapability(idHash, capability);
    }
};
```

### 4. Register IPC handler

```typescript
// lama.cube/main/ipc/controller.ts
import assemblyHandlers from './handlers/assembly.js';

// Register handlers
Object.entries(assemblyHandlers).forEach(([channel, handler]) => {
    ipcMain.handle(channel, handler);
});
```

## Use Cases

### 1. Application Merkle Root

```typescript
// Create Assembly as cryptographic root of app state
const appAssembly = await assemblyHandler.createAssembly({
    id: 'lama-state',
    name: 'LAMA Application State',
    version: '1.0.0',
    instance: instanceHash,
    owner: userIdHash,
    metadata: new Map([
        ['merkleRoot', stateHashRoot],
        ['timestamp', Date.now().toString()],
        ['stateVersion', '1']
    ])
});

// Update Merkle root when state changes
await assemblyHandler.addMetadata(
    appAssembly.idHash,
    'merkleRoot',
    newStateHashRoot
);
```

### 2. Capability Declaration

```typescript
// Declare what this assembly provides
const assembly = await assemblyHandler.createAssembly({
    id: 'lama-app',
    name: 'LAMA Desktop',
    version: '1.0.0',
    instance: instanceHash,
    owner: userIdHash,
    capabilities: ['chat', 'ai-assistant', 'p2p-sync', 'video-calls']
});

// Check before enabling features
if (await assemblyHandler.hasCapability(assembly.idHash, 'ai-assistant')) {
    // Enable AI features
    initializeAIAssistant();
}
```

### 3. Component Tracking

```typescript
// Track all major components
await assemblyHandler.addComponent(assemblyIdHash, {
    type: 'AIAssistantModel',
    hash: aiModelHash,
    metadata: {
        version: '2.0.0',
        provider: 'ollama',
        model: 'llama3.2'
    }
});

await assemblyHandler.addComponent(assemblyIdHash, {
    type: 'ChannelManager',
    hash: channelManagerHash,
    metadata: {
        protocol: 'CHUM',
        version: '1.0.0'
    }
});

await assemblyHandler.addComponent(assemblyIdHash, {
    type: 'LLMManager',
    hash: llmManagerHash,
    metadata: {
        providers: ['ollama', 'claude'],
        defaultProvider: 'ollama'
    }
});
```

### 4. Versioned Application State

```typescript
// Create initial version
const v1 = await assemblyHandler.createAssembly({
    id: 'lama-app',
    name: 'LAMA',
    version: '1.0.0',
    instance: instanceHash,
    owner: userIdHash
});

// Update creates new version (v1 still exists)
const v2 = await assemblyHandler.updateAssembly(v1.idHash, {
    version: '1.1.0',
    metadata: new Map([['feature', 'video-chat']])
});

// Update again (v1 and v2 still exist)
const v3 = await assemblyHandler.updateAssembly(v1.idHash, {
    version: '1.2.0'
});

// Retrieve any version
const oldVersion = await assemblyHandler.getAssemblyVersion(v2.hash);
const latestVersion = await assemblyHandler.getAssembly(v1.idHash);
```

## Why This Matters

### Problem: Instance Cannot Be Merkle Root

ONE.core's `Instance` object:
- Is **unversioned** (no ID properties)
- Has **no metadata support** for arbitrary data
- **Cannot serve as Merkle root** for cryptographic verification
- Focused on **configuration**, not state

### Solution: Assembly as Merkle Root

Assembly object:
- Is **versioned** (has ID property with `isId: true`)
- Has **metadata support** (Map<string, string>)
- **Can serve as Merkle root** with cryptographic verification
- Focused on **application state**, not just configuration
- Tracks **components** (what makes up the app)
- Declares **capabilities** (what the app can do)

## Technical Details

### Versioning

Assembly uses ONE.core's versioning system:
- Each object has an **object hash** (SHA256Hash) - specific version
- Each object has an **ID hash** (SHA256IdHash) - all versions
- Version DAG tracks relationships: Edge → Change → Merge
- `storeVersionedObject()` creates vheads files for retrieval
- `getObjectByIdHash()` returns latest version
- `getObject()` returns specific version

### Storage

CRITICAL requirements:
1. Must call `storeVersionedObject()` to:
   - Store the object data
   - Create version nodes
   - Create vheads files
2. Without vheads files, cannot use `getObjectByIdHash()`
3. Updates create NEW versions (not mutation)

### Metadata

Map-based metadata enables:
- Arbitrary key-value storage
- Merkle root hashes
- Timestamps
- Configuration data
- State checksums
- Any string-to-string mapping

## Future Extensions

The package structure supports:
- `models/` - Domain models that use Assembly
- `services/` - Services for Assembly management
- Additional handlers for specific use cases
- Integration with other .core packages

## Documentation

- **README.md** - Comprehensive usage guide (250 lines)
- **CLAUDE.md** - Claude Code guidance (200 lines)
- **IMPLEMENTATION-SUMMARY.md** - This file

## Git Repository

Initialized with first commit:
```bash
commit 68315c6
Initial commit: Assembly data type for ONE.core

- Add AssemblyRecipe with metadata support
- Add TypeScript types for Assembly
- Add AssemblyHandler for CRUD operations
- Platform-agnostic design (no Electron deps)
- Versioned object suitable as Merkle root
```

## Next Steps

To integrate with lama.cube:

1. **Install dependency**:
   ```bash
   cd lama.cube
   npm install --save ../assembly.core
   ```

2. **Register recipe** in `main/core/node-one-core.ts`:
   ```typescript
   import AssemblyRecipe from '@assembly/core/recipes/AssemblyRecipe.js';
   await registerRecipes([AssemblyRecipe]);
   ```

3. **Create IPC handler** in `main/ipc/handlers/assembly.ts`

4. **Register IPC routes** in `main/ipc/controller.ts`

5. **Use in application**:
   ```typescript
   // Create assembly as Merkle root
   const assembly = await window.electronAPI.invoke('assembly:create', {
       id: 'lama-app',
       name: 'LAMA Desktop',
       version: '1.0.0',
       instance: instanceHash,
       owner: userIdHash
   });
   ```

## Summary

✅ **Created**: Complete `assembly.core` package
✅ **Recipe**: AssemblyRecipe with metadata support
✅ **Types**: Full TypeScript type definitions
✅ **Handler**: Platform-agnostic business logic
✅ **Documentation**: README, CLAUDE.md, implementation summary
✅ **Git**: Initialized repository with first commit

**Ready for integration with lama.cube and other applications.**
