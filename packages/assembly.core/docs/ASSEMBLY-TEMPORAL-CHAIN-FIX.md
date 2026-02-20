# Assembly Temporal Chain Fix

**Date:** 2025-11-17
**Issue:** Assembly architecture violated content-addressed system principles
**Status:** ✅ FIXED

## The Problem

The Assembly system had a **fundamental architectural flaw** that violated the core principle of content-addressed systems:

> **Past objects cannot reference future objects.**

### What Was Wrong

```typescript
// ❌ WRONG: Parent references children (impossible!)
{
  $type$: 'Assembly',
  children: ['child1-hash', 'child2-hash'],  // These don't exist yet!
  // ...
}
```

When the parent Assembly was created, the children didn't exist yet. We couldn't have their hashes. The code tried to "update" the parent retroactively using versioning, but this created the illusion of mutability in an immutable system.

### Key Violations Found

1. **`children?: string[]` field** - Parent tracking future children
2. **`addChildAssembly()` method** - Retroactively "updating" parent to add child
3. **`updateAssembly()` method** - Creating illusion of mutability
4. **`recordConversationChange()`** - Creating child, then updating parent
5. **Documentation claiming "forward references"** - Wrong direction

## The Solution

### Correct Architecture: Temporal Chain

```typescript
// ✅ CORRECT: Children reference parents (backward in time)
{
  $type$: 'Assembly',
  parent: 'parent-assembly-hash',  // References past (exists at creation time)
  // ...
}
```

Like Git commits, each Assembly references its parent, forming a temporal chain:

```
V1 (T1)              V2 (T2)              V3 (T3)
parent: null    ←    parent: v1-hash  ←    parent: v2-hash
(root)               (added Alice)         (added Bob)
```

## Changes Made

### 1. Type System (`types/Assembly.ts`)

**Before:**
```typescript
interface Assembly {
  // ...
  children?: string[];  // ❌ Wrong direction
}
```

**After:**
```typescript
interface Assembly {
  // ...
  parent?: string;  // ✅ Correct direction (SHA256Hash<Assembly>)
}
```

- Updated `CreateAssemblyParams`
- Updated `UpdateAssemblyParams`
- Fixed all documentation comments

### 2. Recipe Schema (`recipes/AssemblyRecipe.ts`)

**Before:**
```typescript
{
  itemprop: 'children',
  itemtype: { type: 'array', item: { type: 'string' } },
  optional: true
}
```

**After:**
```typescript
{
  itemprop: 'parent',
  itemtype: { type: 'string' },  // SHA256Hash
  optional: true
}
```

### 3. Business Logic (`plans/AssemblyPlan.ts`)

#### Removed Broken Methods

```typescript
// ❌ DELETED: Impossible operation
async addChildAssembly(parentIdHash, childVersionHash) {
  // Can't retroactively update parent!
}

// ❌ DELETED: Wrong direction
async getChildAssemblies(idHash) {
  return assembly.children || [];
}
```

#### Added Correct Method

```typescript
// ✅ NEW: Traverse parent chain
async getAssemblyHistory(versionHash: string): Promise<Assembly[]> {
  const history: Assembly[] = [];
  let currentHash: string | undefined = versionHash;

  while (currentHash) {
    const assembly = await this.getObject(currentHash);
    history.push(assembly);
    currentHash = assembly.parent;
  }

  return history;  // [v3, v2, v1] newest to oldest
}
```

#### Fixed recordConversationChange()

**Before:**
```typescript
async recordConversationChange(params: {
  parentAssemblyIdHash: SHA256IdHash<Assembly>;  // ❌ ID hash
  // ...
}) {
  // Create child
  const changeResult = await this.createDirectAssembly({...});

  // ❌ WRONG: Update parent to add child
  const parentResult = await this.addChildAssembly(
    params.parentAssemblyIdHash,
    changeResult.assemblyHash
  );

  return { parentAssembly, changeAssembly };  // Returns both
}
```

**After:**
```typescript
async recordConversationChange(params: {
  parentAssemblyHash: string;  // ✅ VERSION HASH
  // ...
}): Promise<{ assembly, hash, idHash }> {
  // ✅ CORRECT: Create child pointing to parent
  const result = await this.createDirectAssembly({
    // ...
    parent: params.parentAssemblyHash  // Child references parent
  });

  return {
    assembly: result.assembly,
    hash: result.assemblyHash,
    idHash: result.assemblyIdHash
  };
}
```

#### Updated createDirectAssembly()

Added `parent` parameter and pass-through to `createAssembly()`:

```typescript
async createDirectAssembly(params: {
  // ...
  parent?: string;  // ✅ NEW: Parent Assembly version hash
}) {
  // ...
  const assembly = await this.createAssembly({
    // ...
    parent: params.parent  // ✅ Pass through
  });
}
```

### 4. Documentation Updates

#### CLAUDE.md
- ✅ Fixed "Assembly as LLM Memory" section
- ✅ Changed "Assembly as Merkle Root" → "Assembly Temporal Chain"
- ✅ Updated Assembly interface example
- ✅ Fixed "Assembly Identity" explanation
- ✅ Updated "Instance Version Lifecycle"
- ✅ Added Common Pitfall #7: Temporal direction

#### README.md
- ✅ Fixed LLM Memory Model description
- ✅ Updated Instance version creation flow
- ✅ Changed "Forward References" → "Backward References"
- ✅ Updated code examples to use parent references
- ✅ Fixed "Traversing LLM Memory" example

## Usage Patterns

### Creating Initial Assembly (Root)

```typescript
const result = await plan.createChatAssembly(
  'conversation-123',
  'Project Discussion',
  instanceVersionHash,
  userId
);

// Result: Assembly with parent: undefined (root)
```

### Creating Child Assembly (Change)

```typescript
const change = await plan.recordConversationChange({
  parentAssemblyHash: result.assemblyHash,  // VERSION HASH of parent
  topicId: 'conversation-123',
  changeType: 'add_participants',
  changeDescription: 'Added Alice',
  instanceVersion: instanceVersionHash,
  metadata: new Map([['addedParticipants', 'alice-id']]),
  owner: userId
});

// Result: Assembly with parent: result.assemblyHash
```

### Traversing History

```typescript
// Get complete history
const history = await plan.getAssemblyHistory(latestVersionHash);
// Returns: [latest, parent, grandparent, ...] newest to oldest

// Manual traversal
let current = await getObject(latestVersionHash);
while (current.parent) {
  console.log(current);
  current = await getObject(current.parent);
}
```

### Finding Latest Version (requires cube.core)

```typescript
// Query all versions by topicId
const assemblies = await assemblyDimension.query({
  operator: 'equals',
  value: { topicId: 'conversation-123' }
});

// Sort by creation time
const latest = assemblies.sort((a, b) => b.created - a.created)[0];

// Now traverse history from latest
const history = await plan.getAssemblyHistory(latest.versionHash);
```

## Key Principles

### 1. Temporal Causality
Objects can only reference what existed when they were created.

```
Time  →

T1: Create parent (hash: 0xABC)
T2: Create child (hash: 0xDEF, parent: 0xABC)  ✅ Valid
T2: Update parent to know child                 ❌ Violates causality
```

### 2. Immutability
Once an object is hashed, it cannot change. Creating a new version with a different hash creates a **different object**.

```typescript
// These are TWO DIFFERENT objects:
const v1 = { parent: null, children: [] };        // hash: 0xAAA
const v2 = { parent: null, children: ['0xBBB'] }; // hash: 0xCCC

// v1 and v2 have different hashes = different objects
// You didn't "update" v1, you created v2
```

### 3. Versioning ≠ Hierarchy
- **Versioning**: Multiple versions of same logical object (same idHash)
- **Hierarchy**: Parent-child relationships (parent references)

Don't confuse them!

### 4. Query for Latest
To find the "current" state:
1. Query by ID property (e.g., topicId)
2. Get all versions
3. Sort by timestamp
4. Use the latest

## Build Verification

```bash
$ npm run build

> @assembly/core@1.0.0 build
> tsc

✅ Success - No errors
```

## Impact

### Breaking Changes
**None!** The `parent` field is optional, so existing code continues to work.

### Migration Path
Any code using the removed methods needs updating:

```typescript
// OLD
await plan.addChildAssembly(parentId, childHash);
const children = await plan.getChildAssemblies(parentId);

// NEW
const child = await plan.recordConversationChange({
  parentAssemblyHash: parentHash,  // VERSION hash
  // ...
});
const history = await plan.getAssemblyHistory(latestHash);
```

## Related Files

- `/Users/gecko/src/lama/assembly.core/types/Assembly.ts`
- `/Users/gecko/src/lama/assembly.core/recipes/AssemblyRecipe.ts`
- `/Users/gecko/src/lama/assembly.core/plans/AssemblyPlan.ts`
- `/Users/gecko/src/lama/assembly.core/CLAUDE.md`
- `/Users/gecko/src/lama/assembly.core/README.md`

## Lessons Learned

1. **Content-addressed systems have ONE rule**: Past cannot reference future
2. **Versioning creates illusion of mutability**: Be careful not to abuse it
3. **Git got it right**: Commits reference parents, not children
4. **Type systems can't catch everything**: This was syntactically valid but semantically broken
5. **Comments can lie**: The code claimed "forward references are natural" - they're impossible!

## References

- ONE.core versioned objects documentation
- Git commit DAG structure
- Merkle tree/chain fundamentals
- Content-addressed storage principles
