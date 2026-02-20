# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with assembly.core.

## Purpose

`assembly.core` provides a **Demand/Supply/Assembly/Plan/Story** system for ONE.core - a platform-agnostic foundation for matching systems where **Assemblies** (Products) are created by satisfying **Demands** with **Supplies**.

**CRITICAL**: The Assembly version hash IS the complete memory state for an LLM.

## Core Architecture

### The Five Types

1. **Supply** - What is offered/available (e.g., capabilities, previous state)
2. **Demand** - What is needed/requested (each user prompt creates a Demand)
3. **Assembly (Product)** - Outcome of matching Demand + Supply
4. **Plan** - LEARNED patterns from executed Assemblies (generated AFTER execution)
5. **Story** - Audit trail documenting Plan execution

### Critical Concepts

**Bottom-Up Control**: Instance v1 DRIVES creation of Instance v2. System behavior emerges from execution results, not top-down planning. Each Instance determines the next based on what actually happened.

**Assembly as LLM Memory**: A single Assembly version hash contains complete LLM context:
- Complete history (via parent chain to previous Assemblies)
- Current prompt/task (via Demand)
- Instance context (via instanceVersion)
- Cryptographic proof of entire state (hash chain)

**Plans are Learning**: Plans are NOT templates. They are GENERATED after Assemblies are evaluated, capturing learned patterns for future use.

## Data Model

```typescript
// Supply - What is available
interface Supply {
    $type$: 'AssemblySupply';
    id: string;  // ID property
    keywords: string[];
    contextLevel: number;
    conversationId: string;
    creatorId: string;
    trustScore: number;
    isRecursive: boolean;
}

// Demand - What is needed
interface Demand {
    $type$: 'AssemblyDemand';
    id: string;  // ID property
    keywords: string[];
    urgency: number;
    context: string;
    requesterId: string;
}

// Assembly - Entity version history container
interface Assembly {
    $type$: 'Assembly';
    entity: SHA256IdHash<unknown>;       // ID property - tracks any entity over time
    storyRef: SHA256IdHash<Story>;       // Story documenting what changed in this version
    created: number;                     // Creation timestamp
}
```

## Key Files

- `types/Assembly.ts` - TypeScript interfaces + extensive architecture documentation
- `recipes/` - ONE.core recipe definitions (SupplyRecipe, DemandRecipe, AssemblyRecipe, PlanRecipe, StoryRecipe)
- `handlers/AssemblyHandler.ts` - Platform-agnostic business logic
- `index.ts` - Package exports

## Architecture Principles

### 1. Platform-Agnostic

**NO platform dependencies** (no Node.js, no browser APIs). All dependencies injected via constructor. Pure business logic that runs anywhere.

### 2. Versioned Objects

All types (Supply, Demand, Assembly, Plan, Story) are **versioned ONE.core objects**:
- Have `id` property with `isId: true` in recipe
- Create version DAG
- Support `getObjectByIdHash()` for latest version
- Each update creates a new version

### 3. Assembly Temporal Chain

Assembly uses Instance **VERSION HASH** (not object hash) to make it contextual. Each Assembly can reference its parent Assembly, forming a temporal chain. **Content-addressed systems can ONLY reference backward in time** (child → parent), like Git commits.

## Usage Pattern

### 1. Register Recipes

```typescript
import { AssemblyCoreRecipes } from '@assembly/core';
import { registerRecipes } from '@refinio/one.core/lib/recipes.js';

await registerRecipes(AssemblyCoreRecipes);
```

### 2. Create Handler

```typescript
import { AssemblyHandler } from '@assembly/core';

const plan = new AssemblyHandler({
    oneCore,
    storeVersionedObject,
    getObjectByIdHash,
    getObject
});
```

### 3. User Prompt → Assembly Flow

```typescript
// User enters prompt → Create Demand
const { demand, idHash: demandId } = await plan.createDemand({
    id: `demand-${Date.now()}`,
    keywords: ['explain', 'merkle', 'tree'],
    urgency: 5,
    context: 'User asks: How does a Merkle tree work?',
    requesterId: userId
});

// System has capability → Create Supply
const { supply, idHash: supplyId } = await plan.createSupply({
    id: 'llm-assistant',
    keywords: ['explain', 'technical', 'concepts'],
    contextLevel: 1,
    conversationId,
    creatorId: assistantId,
    trustScore: 0.95,
    isRecursive: false
});

// Match Demand + Supply → Create Assembly
const { assembly, versionHash } = await plan.createAssembly({
    supply: supplyId,
    demand: demandId,
    instanceVersion: currentInstanceVersionHash,
    matchScore: 0.92,
    status: 'active'
});

// Pass Assembly version hash to LLM
// → LLM now has complete memory context in single hash
await llm.generateResponse({
    memoryHash: versionHash,
    prompt: userPrompt
});
```

## Critical Details

### Assembly Identity

**Assembly is identified by entity** (entity reference is the ID property). This means:
- Same entity → Same Assembly ID → Version chain
- Different entity → Different Assembly → Separate version chain
- Assembly tracks any entity's version history over time (e.g., a Person, a Conversation)
- Each Assembly version can reference a different Story documenting what changed

### Hash Types

- `hash` - Object content hash (ONE specific version)
- `idHash` - ID hash (ALL versions of this object)
- `versionHash` - Also object content hash (used for Assembly parent references)

### Instance Version Lifecycle

1. Instance v1 has Demand (pending steps)
2. Assemblies created (satisfying Demand)
3. Assemblies evaluated/analyzed
4. Plans generated (learned from Assemblies)
5. Cube updated (with new Assemblies + Plans)
6. Instance v2 created BY Instance v1:
   - Supply = Instance v1 (what was available)
   - Demand = New pending steps
   - Parent = Instance v1 version hash (temporal chain)

### Storage Requirements

**CRITICAL**: Must call `storeVersionedObject()` to:
1. Store the object data
2. Create version nodes
3. Create vheads files for retrieval by ID hash

Without `storeVersionedObject()`, you cannot use `getObjectByIdHash()`.

## Development Commands

```bash
# Build TypeScript
pnpm build

# Watch mode for development
pnpm watch

# Clean build artifacts
pnpm clean
```

## Key Principles

1. **Fail fast** - No fallbacks, no mitigations (from global CLAUDE.md)
2. **Platform-agnostic** - No platform dependencies, dependency injection only
3. **Bottom-up control** - System behavior emerges from execution results
4. **Assembly is versioned** - Every update creates new version, never mutate
5. **Plans are learning** - Generated AFTER execution, not templates
6. **Assembly = LLM memory** - Single hash contains complete context

## ONE.core Versioning (CRITICAL)

Assembly uses ONE.core's versioned object model. Understanding this is essential:

### Object Hash vs ID Hash

```
Person { email: 'foo@bar.com', name: 'John' }  →  hash: e2912ff8...
Person { email: 'foo@bar.com', name: 'Jane' }  →  hash: 7a4bc123...
                                                   idHash: 400d6354... (SAME - only email)
```

- **Object Hash** (`SHA256Hash<T>`): Hash of COMPLETE object = ONE specific version
- **ID Hash** (`SHA256IdHash<T>`): Hash of ONLY `isId: true` properties = ALL versions

For Assembly, `entity` has `isId: true`:
- Same entity → Same Assembly idHash → All versions share same identity
- Different entity → Different Assembly idHash → Separate version chains

### Querying Versions

```typescript
// Get LATEST version of an entity
const latest = await getObjectByIdHash(assemblyIdHash);

// Get SPECIFIC version
const specific = await getObject(versionHash);

// Get ALL versions (via cube.core)
const versions = await cube.getVersionsNodes(assemblyIdHash);
```

### Indexing Implications

**DO**: Index by idHash (or entity). Same entity replaces existing entry.
**DON'T**: Index by version hash. Creates duplicate entries per version.

```typescript
// CORRECT: Key by idHash - latest version wins
private assemblies = new Map<SHA256IdHash<Assembly>, IndexedAssembly>();

// WRONG: Key by version hash - multiple entries per entity
private assemblies = new Map<SHA256Hash<Assembly>, IndexedAssembly>();
```

When storing/retrieving versioned objects, result includes BOTH hashes:
```typescript
const result = await storeVersionedObject(assembly);
// result.hash = version hash (this specific version)
// result.idHash = ID hash (all versions of this entity)
```

## Common Pitfalls

1. **Assembly is identified by entity** - Not by storyRef, but by the `entity` property (any ID object)
2. **createAssembly requires entity** - Use `createAssembly({ entity, storyRef })`, old signature throws
3. **Must store before referencing** - Call `storeVersionedObject()` first
4. **ID hash vs version hash** - `idHash` = ALL versions, `versionHash`/`hash` = ONE version
5. **Plans are results** - Don't create Plans before execution, create them AFTER
6. **Temporal direction** - Children reference parents (backward in time), never forward
7. **Index by idHash** - Never index by version hash or you'll get duplicates per version
8. **Use getObjectByIdHash for latest** - ONE.core already tracks latest version
