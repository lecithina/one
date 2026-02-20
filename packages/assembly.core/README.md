# assembly.core

Generic Demand/Supply/Assembly system for ONE.core with LLM memory model.

## Overview

`assembly.core` provides a platform-agnostic foundation for matching systems where **Assemblies** are created by satisfying **Demands** with **Supplies**. This creates a Plan/Product/Story architecture with complete traceability and Merkle tree verification.

**CRITICAL**: The Assembly version hash IS the complete memory for an LLM.

## Core Concepts

### The Five Types

1. **Supply** - What is offered/available
   - Has keywords, trust score, context level
   - Versioned object (can be updated)

2. **Demand** - What is needed/requested
   - **Each new prompt from the user is a Demand**
   - Has keywords, urgency, criteria
   - Versioned object (can be updated)

3. **Assembly (Product)** - The outcome of matching Demand + Supply
   - Identified by Supply (supply is the ID property)
   - Uses Instance VERSION HASH for context
   - Can have child Assemblies (Merkle root pattern)
   - **Assembly version hash IS the LLM's complete memory**
   - Product is an alias for Assembly

4. **Plan** - LEARNED patterns from executed Assemblies
   - **NOT a template** - Plans are GENERATED from Assemblies
   - Created AFTER Assemblies are evaluated
   - Contains demand patterns and supply patterns extracted from successful matches
   - Captures learned knowledge for future use

5. **Story** - Audit trail and documentation
   - Records what happened when Plan was executed
   - Links to Plan and Product (Assembly)
   - Provides traceability and compliance

### Architecture: Demand → Assembly → Plan (Learning Cycle)

```
User Prompt (Demand)
  ↓
Product/Assembly (outcome)
  ├─> Assembly version hash = LLM Memory
  ↓ evaluated
Plan (learned patterns)
  ↓ documents
Story (audit trail)
```

### Instance Version Lifecycle

```
Instance v1
  ├─> Demand: Pending steps
  ├─> Supply: Instance v0 (previous version)
  └─> Executes
        ↓
      Assemblies created (satisfying Demand)
        ↓
      Assemblies evaluated/analyzed
        ↓
      Plans generated (learned from Assemblies)
        ↓
      Cube updated (with Assemblies + Plans)
        ↓
      Instance v2 created BY Instance v1
        ├─> Supply: Instance v1 (what was available)
        ├─> Demand: New pending steps
        └─> Children: All Assemblies + Plans from v1
```

## Complete Learning Cycle

### The Feedback Loop

```
1. Instance v1 exists with Demand (what needs to be done)
   ↓
2. User prompt → New Demand object
   ↓
3. Match Demand + Supply → Assembly created
   ↓
4. Assembly version hash → LLM (complete memory)
   ↓
5. LLM executes → Creates child Assemblies
   ↓
6. All Instance Demands satisfied → Evaluate all Assemblies
   ↓
7. Generate Plans (learned patterns from successful Assemblies)
   ↓
8. Update Cube (with new Assemblies + Plans)
   ↓
9. Instance v1 creates Instance v2
   - Supply: Instance v1 (what was available)
   - Demand: New pending steps
   - Children: All Assemblies + Plans from v1
   ↓
10. Cycle repeats with Instance v2
```

### Key Insight: Bottom-Up Control

**Instance v1 DRIVES the creation of Instance v2.**

This is not top-down planning. This is **bottom-up, emergent control**:

- ❌ **Top-Down**: Central planner decides what happens next
- ✅ **Bottom-Up**: Current Instance determines next Instance based on what actually happened

System behavior emerges from execution results:
1. **Assemblies**: What actually happened (execution results)
2. **Plans**: Patterns learned from what happened (knowledge extraction)
3. **New Instance**: Next state determined by current Instance (self-organization)

This creates a **self-organizing, emergent system** where:
- Behavior evolves from results, not prescriptions
- Each Instance adapts based on execution outcomes
- Learning happens through the Instance progression itself
- Feed-forward learning across Instance versions

## LLM Memory Model: Assembly Hash

**The Assembly version hash IS the complete memory state for an LLM.**

A single Assembly hash contains:
- ✅ Complete history (via parent chain to previous Assemblies)
- ✅ Current prompt (via Demand)
- ✅ Instance context (via instanceVersion)
- ✅ Cryptographic proof of entire state (hash chain)

### User Interaction Flow

```
1. User enters prompt
   → Creates Demand object

2. System matches Demand with Supply
   → Creates Assembly (Product)

3. Assembly version hash passed to LLM
   → LLM has complete memory context

4. LLM generates response
   → Creates child Assemblies if needed

5. All Demands satisfied
   → Assemblies evaluated
   → Plans generated (learned patterns)

6. New Instance version created
   → References previous Instance as parent
```

### Why Assembly (not Instance)?

- **Instance** tracks application-level state
- **Assembly** tracks conversation/interaction state
- **Assembly version hash** = Snapshot of LLM memory at specific point
- Each Assembly references its parent, forming a temporal chain

## Critical Insight: Hierarchical Memory

Assemblies form a tree where each node is a transaction log:

```
Assembly (memory snapshot)
  ├─> Child Assembly 1 (sub-conversation)
  │     └─> Grandchild Assembly (nested context)
  └─> Child Assembly 2 (parallel task)
```

**Forward references only**: Parent → Children (immutable objects can only reference what already exists)

## API Example

```typescript
import { AssemblyHandler } from '@assembly/core';

const plan = new AssemblyHandler({
  oneCore,
  storeVersionedObject,
  getObjectByIdHash,
  getObject
});

// User enters prompt → Create Demand
const { demand, idHash: demandId } = await plan.createDemand({
  id: `demand-${Date.now()}`,
  keywords: ['explain', 'merkle', 'tree'],
  urgency: 5,
  context: 'User asks: How does a Merkle tree work?',
  requesterId: userId
});

// System has available capabilities → Create Supply
const { supply, idHash: supplyId } = await plan.createSupply({
  id: 'llm-assistant',
  keywords: ['explain', 'technical', 'concepts'],
  contextLevel: 1,
  conversationId: conversationId,
  creatorId: assistantId,
  trustScore: 0.95,
  isRecursive: false
});

// Match Demand + Supply → Create Assembly (Product)
const { assembly, versionHash } = await plan.createAssembly({
  supply: supplyId,
  demand: demandId,
  instanceVersion: currentInstanceVersionHash,
  matchScore: 0.92,
  status: 'active'
});

// Pass Assembly version hash to LLM
// → LLM now has complete memory context
await llm.generateResponse({
  memoryHash: versionHash,  // Complete memory in single hash
  prompt: userPrompt
});

// LLM generates new Assembly that references parent
const nextAssembly = await plan.createDirectAssembly({
  // ... assembly params
  parent: versionHash  // References previous Assembly
});

// Get new memory hash (pointing to parent)
const newMemoryHash = nextAssembly.assemblyHash;
```

## Plan/Product/Story Workflow

```typescript
// 1. Create a Plan (matching template)
const { plan: generatedPlan } = await plan.createPlan({
  id: 'user-query-plan',
  name: 'User Query Response',
  demandPatterns: [{
    keywords: ['question', 'help', 'explain'],
    urgency: 3
  }],
  supplyPatterns: [{
    keywords: ['llm', 'assistant', 'ai'],
    minTrustScore: 0.8
  }],
  minMatchScore: 0.7
});

// 2. Execute Plan → Creates Product (Assembly)
// User prompt creates Demand, matched with LLM Supply
const { assembly: product, versionHash: memoryHash } =
  await plan.createAssembly({
    supply: llmSupplyId,
    demand: userPromptDemandId,
    instanceVersion: currentInstanceVersionHash,
    plan: planId,
    matchScore: 0.92
  });

// 3. Pass memoryHash to LLM
const response = await llm.chat({ memoryHash });

// 4. Document with Story (audit trail)
const { story } = await plan.createStory({
  id: `story-${Date.now()}`,
  title: 'User Query Handled',
  description: 'LLM successfully answered user question',
  plan: planId,
  product: productId,
  instanceVersion: currentInstanceVersionHash,
  success: true,
  matchScore: 0.92,
  outcome: response.text
});
```

## Key Principles

1. **Each Prompt = Demand** - User input creates a Demand object
2. **Assembly Hash = Memory** - Single hash contains complete LLM context
3. **Plans = Learning** - Plans are GENERATED from Assemblies (not templates)
4. **Bottom-Up Control** - Instance drives progression to next Instance (emergent behavior)
5. **Backward References** - Child → Parent (immutable content-addressed objects can only reference the past)
6. **Temporal Chain Pattern** - Each Assembly references its parent, forming a Git-like commit chain
7. **Cryptographic Verification** - Version hash proves state integrity
8. **Self-Organization** - System behavior emerges from execution results
9. **Platform-Agnostic** - No Node.js or browser dependencies

## Use Cases

- ✅ LLM memory and context management
- ✅ Conversational AI systems
- ✅ Feed-forward training (AI learning from interactions)
- ✅ Capability matching (finding resources)
- ✅ Task allocation and execution
- ✅ Audit trails and compliance
- ✅ Distributed state synchronization
- ✅ Any system matching requirements with offerings

## Memory Traversal Example

```typescript
// Given an Assembly version hash, LLM can:

// 1. Load current Assembly
const assembly = await getObject(memoryHash);

// 2. Get the Demand (current prompt/task)
const demand = await getObjectByIdHash(assembly.demand);
const currentPrompt = demand.context;

// 3. Get the Supply (what capabilities are available)
const supply = await getObjectByIdHash(assembly.supply);
const availableCapabilities = supply.keywords;

// 4. Traverse to previous context (via parent chain)
const parentAssembly = assembly.parent
  ? await getObject(assembly.parent)
  : null;
// ... recursive traversal for full history

// 5. Get complete history using helper
const history = await plan.getAssemblyHistory(assemblyHash);
// Returns [current, parent, grandparent, ...] newest to oldest

// 6. Verify integrity
const computedHash = calculateHash(assembly);
assert(computedHash === memoryHash);  // Cryptographic proof
```

## Files

```
assembly.core/
├── types/
│   └── Assembly.ts          # TypeScript interfaces + LLM memory docs
├── recipes/
│   ├── SupplyRecipe.ts      # ONE.core recipe for Supply
│   ├── DemandRecipe.ts      # ONE.core recipe for Demand
│   ├── AssemblyRecipe.ts    # ONE.core recipe for Assembly
│   ├── PlanRecipe.ts        # ONE.core recipe for Plan
│   ├── StoryRecipe.ts       # ONE.core recipe for Story
│   └── index.ts             # All recipes export
├── handlers/
│   └── AssemblyHandler.ts   # Platform-agnostic business logic
├── index.ts                 # Main package exports
├── package.json             # Package definition
└── README.md                # This file
```

## Dependencies

- `@refinio/one.core` - Content-addressed storage and versioning
- Platform-agnostic - No Node.js or browser dependencies

## License

MIT
