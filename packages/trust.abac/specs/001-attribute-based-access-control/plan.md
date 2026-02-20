# Implementation Plan: Attribute-Based Access Control (ABAC)

**Spec**: `001-attribute-based-access-control/spec.md`
**Created**: 2025-01-22
**Status**: Draft

---

## Overview

Implement ABAC with trust level demand/supply matching. Objects declare `demandsTrustLevel`, and access is granted when reader's trust level with author meets or exceeds the demand.

**First use case**: Glue chat with `demandsTrustLevel: 'none'` (public access)

---

## Architecture

### Current Flow (Identity-Based)
```
Object → Access/IdAccess → [Person A, Person B]
                ↓
    FilterGate.canExport()
                ↓
    EffectiveAccess lookup for peer
                ↓
    PolicyEvaluator.evaluate()
                ↓
    Allow/Deny
```

### New Flow (ABAC)
```
Object.demandsTrustLevel?
        ↓
    YES → Direct comparison: peerTrustLevel >= demandsTrustLevel
        ↓
    NO  → Fall back to existing Access object flow
```

---

## Implementation Phases

### Phase 1: Recipe Extensions

**Files to modify:**

#### 1.1 ChannelInfo Recipe Extension
**File**: `/packages/one.models/src/recipes/ChannelRecipes.ts`

Add `demandsTrustLevel` field:
```typescript
export interface ChannelInfo {
    $type$: 'ChannelInfo';
    participants: SHA256Hash<HashGroup>;
    discriminator?: string;
    owner?: SHA256IdHash<Person>;
    head?: SHA256Hash<LinkedListEntry>;
    demandsTrustLevel?: TrustLevel;  // NEW: ABAC trust demand
}
```

Recipe rule addition:
```typescript
{
    itemprop: 'demandsTrustLevel',
    itemtype: { type: 'string' },  // TrustLevel enum as string
    optional: true
}
```

#### 1.2 Topic Recipe Extension
**File**: `/packages/one.models/src/recipes/ChatRecipes.ts`

Add `demandsTrustLevel` to Topic:
```typescript
export interface Topic {
    $type$: 'Topic';
    participants: SHA256Hash<HashGroup<Person>>;
    originalName?: string;
    channel: SHA256IdHash<ChannelInfo>;
    displayName?: string;
    aiParticipants?: Map<SHA256IdHash<Person>, TopicAISettings>;
    demandsTrustLevel?: TrustLevel;  // NEW: ABAC trust demand
}
```

#### 1.3 LinkedListEntry Extension (for message-level override)
**File**: `/packages/one.models/src/recipes/ChannelRecipes.ts`

Add `demandsTrustLevel` to LinkedListEntry (or message wrapper):
```typescript
// If messages need per-message trust override
demandsTrustLevel?: TrustLevel;
```

---

### Phase 2: FilterGate ABAC Integration

**Files to modify:**

#### 2.1 FilterGate Fast Path
**File**: `/packages/filter.core/src/services/FilterGate.ts`

Add ABAC check before Access object lookup:

```typescript
async canExport(object: OneObject, toPeer: SHA256IdHash<Person>): Promise<FilterDecision> {
    // NEW: ABAC fast path
    const abacResult = await this.checkABAC(object, toPeer);
    if (abacResult !== undefined) {
        return abacResult;
    }

    // Existing flow: Access object lookup
    const effective = await this.config.getEffectiveAccess(toPeer);
    // ... rest of existing logic
}

/**
 * Check ABAC demand/supply matching.
 * Returns decision if ABAC applies, undefined to fall back to Access objects.
 */
private async checkABAC(
    object: OneObject,
    peer: SHA256IdHash<Person>
): Promise<FilterDecision | undefined> {
    // Check if object has demandsTrustLevel
    const demand = (object as any).demandsTrustLevel as TrustLevel | undefined;
    if (demand === undefined) {
        return undefined;  // Fall back to Access objects
    }

    // Trust level 'none' = public, everyone passes
    if (demand === 'none') {
        return this.decide(true, 'ABAC: public (demandsTrustLevel=none)');
    }

    // Get peer's trust level with object author
    const authorId = await this.getObjectAuthor(object);
    if (!authorId) {
        return this.decide(false, 'ABAC: cannot determine object author');
    }

    const peerTrustLevel = await this.getPeerTrustWithAuthor(peer, authorId);
    const demandLevel = TRUST_LEVEL_ORDER[demand];
    const supplyLevel = TRUST_LEVEL_ORDER[peerTrustLevel];

    if (supplyLevel >= demandLevel) {
        return this.decide(true, `ABAC: supply ${peerTrustLevel} >= demand ${demand}`);
    }

    return this.decide(false, `ABAC: supply ${peerTrustLevel} < demand ${demand}`);
}
```

#### 2.2 Helper Methods
**File**: `/packages/filter.core/src/services/FilterGate.ts`

```typescript
/**
 * Get the author/owner of an object for ABAC trust comparison.
 */
private async getObjectAuthor(object: OneObject): Promise<SHA256IdHash<Person> | undefined> {
    // ChannelInfo has owner field
    if (object.$type$ === 'ChannelInfo' && (object as any).owner) {
        return (object as any).owner;
    }
    // Topic can derive from channel
    if (object.$type$ === 'Topic') {
        // Get channel owner
        const channelId = (object as any).channel;
        if (channelId) {
            const channel = await this.config.loadObject(channelId);
            return channel?.owner;
        }
    }
    // LinkedListEntry: author is in metadata
    if (object.$type$ === 'LinkedListEntry') {
        // Message author from entry metadata
        return (object as any).author;
    }
    return undefined;
}

/**
 * Get peer's trust level with a specific author.
 * Returns 'none' if no trust relationship exists.
 */
private async getPeerTrustWithAuthor(
    peer: SHA256IdHash<Person>,
    author: SHA256IdHash<Person>
): Promise<TrustLevel> {
    // If peer is the author, they have self trust
    if (peer === author) {
        return 'self';
    }

    // Check EffectiveAccess between peer and author
    // This may need a new method in config
    const effective = await this.config.getEffectiveAccessBetween?.(peer, author);
    if (effective) {
        return effective.trustLevel;
    }

    return 'none';
}
```

---

### Phase 3: Glue Channel Configuration

**Files to modify:**

#### 3.1 AITopicManager: Set Glue Trust Level
**File**: `/packages/lama.core/models/ai/AITopicManager.ts`

Modify `ensureGlueChat()` to set `demandsTrustLevel: 'none'`:

```typescript
private async ensureGlueChat(
    modelId: string,
    aiPersonId: SHA256IdHash<Person>
): Promise<void> {
    // ... existing topic creation ...

    if (!topic) {
        // Create topic with ABAC attribute
        topic = await this.topicModel.createTopic(
            'Glue',
            [userPersonId, aiPersonId],
            'glue.one',
            { demandsTrustLevel: 'none' }  // NEW: Public access
        );
        // ... rest of creation
    }
}
```

#### 3.2 TopicModel: Support ABAC in createTopic
**File**: `/packages/one.models/src/models/Chat/TopicModel.ts`

Extend `createTopic()` to accept ABAC options:

```typescript
async createTopic(
    originalName: string,
    participants: SHA256IdHash<Person>[],
    displayName?: string,
    options?: { demandsTrustLevel?: TrustLevel }  // NEW
): Promise<Topic> {
    // Create ChannelInfo with demandsTrustLevel
    const channelInfo: ChannelInfo = {
        $type$: 'ChannelInfo',
        participants: hashGroupHash,
        owner: ownerPersonId,
        demandsTrustLevel: options?.demandsTrustLevel  // NEW
    };
    // ... rest of creation
}
```

---

### Phase 4: CHUM Integration

**Files to modify:**

#### 4.1 ChumFilterAdapter: ABAC Awareness
**File**: `/packages/filter.core/src/adapters/ChumFilterAdapter.ts`

The adapter already delegates to FilterGate, which will handle ABAC. Ensure metadata types include ABAC-enabled types:

```typescript
private isMetadataType(type: string): boolean {
    const metadataTypes = [
        'Keys',
        'Person',
        'Instance',
        // ... existing types
        'AccessCertificate'
    ];
    return metadataTypes.includes(type);
}

// ABAC objects don't need special handling here -
// FilterGate.canExport() handles the ABAC fast path
```

#### 4.2 Skip Access Object Creation for ABAC Objects
**File**: `/packages/chat.core/services/ChannelAccessService.ts` (or similar)

When creating channels with `demandsTrustLevel`, skip IdAccess creation:

```typescript
async grantChannelAccess(channelInfo: ChannelInfo, participants: SHA256IdHash<Person>[]): Promise<void> {
    // NEW: Skip Access objects for ABAC channels
    if (channelInfo.demandsTrustLevel !== undefined) {
        // ABAC handles access - no IdAccess needed
        return;
    }

    // Existing: Create IdAccess objects
    await createAccess([{
        id: channelInfoIdHash,
        person: participants,
        mode: SET_ACCESS_MODE.ADD
    }]);
}
```

---

### Phase 5: UI Integration

**Files to modify:**

#### 5.1 Visual Indicator for Public Channels
**File**: `/packages/lama.ui/src/components/ChatView.tsx` (or similar)

Show public/trust level indicator:

```typescript
// In chat header or conversation list
{topic.demandsTrustLevel === 'none' && (
    <Badge variant="outline" className="text-xs">
        <Globe className="w-3 h-3 mr-1" />
        Public
    </Badge>
)}
```

#### 5.2 Warning When Posting to Public
**File**: `/packages/lama.ui/src/components/MessageInput.tsx` (or similar)

Warn before first message to public channel:

```typescript
// Show warning banner or confirmation
{isPublicChannel && !hasAcknowledgedPublic && (
    <Alert variant="warning">
        Messages in this channel are public and visible to anyone.
    </Alert>
)}
```

---

### Phase 6: ABAC via cube.core Dimensions

**Key insight**: `demandsTrustLevel` is just the first ABAC attribute. Future attributes include location, time, context, etc. Use cube.core's dimensional model from the start.

```
ABAC Attributes = cube.core Dimensions
┌─────────────────────┬────────────────────────┬─────────────────────┐
│  ABAC Attribute     │  cube.core Dimension   │  Demand/Supply      │
├─────────────────────┼────────────────────────┼─────────────────────┤
│  trustLevel         │  who (someone.core)    │  demand on object,  │
│                     │                        │  supply from contact│
├─────────────────────┼────────────────────────┼─────────────────────┤
│  location (future)  │  where (cube.space)    │  demand: geofence   │
│                     │                        │  supply: peer loc   │
├─────────────────────┼────────────────────────┼─────────────────────┤
│  time (future)      │  when (cube.time)      │  demand: time range │
│                     │                        │  supply: current    │
├─────────────────────┼────────────────────────┼─────────────────────┤
│  context (future)   │  custom dimension      │  demand: context    │
│                     │                        │  supply: peer ctx   │
└─────────────────────┴────────────────────────┴─────────────────────┘
```

**Files to modify:**

#### 6.1 CubeObject as Provenance Record
**Existing**: `/packages/cube.core/src/recipes/CubeObjectRecipe.ts`

Every object already gets a CubeObject with dimensions:
```typescript
// On ingestion (direct or CHUM), CubeStorage.store() creates:
CubeObject {
    oneObjectHash: SHA256Hash,      // The data object
    dimensionValues: [              // Feed-forward indexed at write
        whoValue,                   // Source person (self or contact)
        whenValue,                  // Ingestion timestamp
        whereValue,                 // Optional: location at ingestion
    ],
    created: timestamp,
    creator: myPersonId             // Who created this cube entry
}
```

#### 6.2 Source as "who" Dimension
**File**: `/packages/someone.core/src/PersonDimension.ts`

The "who" dimension already tracks person → object associations:
```typescript
// On CHUM receive:
await cube.store(objectHash, {
    who: fromPeer,        // Source contact
    when: Date.now(),     // Ingestion time
    // where: optional
});

// Query: "all objects from contact X"
const results = await cube.query({
    who: { operator: 'equals', value: contactId }
});
```

#### 6.3 ABAC Demand/Supply via Dimensions
**File**: `/packages/filter.core/src/services/FilterGate.ts`

ABAC check uses cube dimensions for both demand and supply:
```typescript
private async checkABAC(
    object: OneObject,
    peer: SHA256IdHash<Person>
): Promise<FilterDecision | undefined> {
    // Get demands from object (or inherited from channel)
    const demands = this.getABACDemands(object);
    if (!demands) return undefined;  // Fall back to Access objects

    // Check each dimension
    for (const [dimension, demandValue] of Object.entries(demands)) {
        const supplyValue = await this.getSupply(dimension, peer);

        if (!this.meetsRequirement(dimension, demandValue, supplyValue)) {
            return this.decide(false, `ABAC: ${dimension} supply < demand`);
        }
    }

    return this.decide(true, 'ABAC: all demands met');
}

private async getSupply(dimension: string, peer: SHA256IdHash<Person>): Promise<any> {
    switch (dimension) {
        case 'trustLevel':
            // From EffectiveAccess (already materialized from certificates)
            return (await this.effectiveAccess.get(peer))?.trustLevel ?? 'none';
        case 'location':
            // Future: peer's current location
            return this.cube.queryByDimension('where', { who: peer });
        case 'time':
            // Always current time
            return Date.now();
        default:
            // Custom dimension
            return this.cube.queryByDimension(dimension, { who: peer });
    }
}
```

#### 6.4 Provenance Query via cube.core
**File**: Already exists in cube.core

```typescript
// "What trust enabled this object?"
const cubeObj = await cube.getByObjectHash(objectHash);
const source = cubeObj.dimensionValues.find(d => d.dimension === 'who');
const trust = await effectiveAccess.get(source.value);

// "All objects from contact X"
await cube.query({ who: { operator: 'equals', value: contactId } });

// "All objects at trust level Y"
// Query contacts at level Y, then query objects from those contacts
const contacts = await effectiveAccess.getByTrustLevel('medium');
await cube.query({ who: { operator: 'in', values: contacts } });
```

**No separate source index needed** - cube.core's "who" dimension IS the source index.

---

## Implementation Order

1. **Phase 1.1**: Add `demandsTrustLevel` to ChannelInfo recipe
2. **Phase 1.2**: Add `demandsTrustLevel` to Topic recipe
3. **Phase 2.1-2.2**: Implement FilterGate ABAC fast path (uses EffectiveAccess for trust supply)
4. **Phase 3.1**: Update `ensureGlueChat()` to set trust level 'none'
5. **Phase 3.2**: Update `createTopic()` to accept ABAC options
6. **Phase 4.2**: Skip Access objects for ABAC channels
7. **Phase 6.1-6.4**: Ensure cube.core indexes source (who dimension) on CHUM receive
8. **Phase 5**: UI indicators (can be done in parallel)

**Note**: Provenance uses cube.core's "who" dimension as source index. Audit trail = `CubeObject.who → EffectiveAccess.trustLevel → certificate`. Future attributes (location, time) use same dimensional pattern.

---

## Testing Strategy

### Unit Tests

1. **FilterGate ABAC**:
   - Object with `demandsTrustLevel: 'none'` → always allow
   - Object with `demandsTrustLevel: 'medium'` + peer with 'high' trust → allow
   - Object with `demandsTrustLevel: 'medium'` + peer with 'low' trust → deny
   - Object without `demandsTrustLevel` → fall back to Access objects

2. **Recipe Validation**:
   - ChannelInfo with valid `demandsTrustLevel` stores correctly
   - ChannelInfo with invalid value fails validation

### Integration Tests

1. **Glue Channel Creation**:
   - Glue channel created with `demandsTrustLevel: 'none'`
   - No IdAccess objects created for Glue channel

2. **CHUM Sync**:
   - Public content syncs to unpaired peers
   - Private content does not sync to unpaired peers

---

## Migration

No migration needed - existing channels without `demandsTrustLevel` continue using Access objects (backwards compatible).

---

## Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Performance: ABAC check on every object | ABAC is a simple attribute check - faster than Access lookup |
| Security: Accidentally making content public | UI warnings, confirmation for first public post |
| Complexity: Two access systems | Clear precedence: ABAC first, then Access objects |

---

## Success Criteria

1. Glue chat messages sync to any peer without pairing
2. LAMA/Hi chat messages still require pairing (existing behavior)
3. No Access objects created for Glue channel
4. UI shows "Public" indicator for Glue chat
5. Backwards compatible - existing chats unchanged

---
