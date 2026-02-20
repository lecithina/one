# Trust.ABAC - Attribute-Based Access Control

Comprehensive documentation for the ABAC (Attribute-Based Access Control) system in LAMA.

## Overview

The `trust.abac` package implements certificate-based access control for the LAMA sync layer. It controls what data can be synchronized between peers using a **demand/supply model**: objects have a minimum trust level demand, peers have a trust level supply (from certificates), and sync is allowed when supply >= demand.

**Key Principle**: Trust levels come from `@refinio/trust.core` as the single source of truth. This package implements the access control policy layer on top.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    SYNC LAYER (CHUM)                        │
└────────────────┬──────────────────────────┬─────────────────┘
                 │                          │
         ┌───────▼────────┐        ┌────────▼────────┐
         │ChumFilterAdapter│       │  Export/Import  │
         └────────┬───────┘        │    Decisions    │
                  │                └────────┬────────┘
         ┌────────▼──────────────────────────▼────────┐
         │              FilterGate                     │
         │         (Fast-path access checks)           │
         └────────┬───────────────────────────────────┘
                  │
         ┌────────▼───────────────────────────────────┐
         │           PolicyEvaluator                   │
         │        (Default + Custom Rules)             │
         └────────┬───────────────────────────────────┘
                  │
         ┌────────▼────────┐      ┌──────────────────┐
         │ EffectiveAccess │      │  ChainResolver   │
         │  (Materialized  │      │   (Transitive    │
         │     Cache)      │      │     Chains)      │
         └─────────────────┘      └──────────────────┘
                  │
         ┌────────▼───────────────────────────────────┐
         │          AccessCertificate                  │
         │         (Signed trust grants)               │
         └────────┬───────────────────────────────────┘
                  │
         ┌────────▼───────────────────────────────────┐
         │           ONE.core Storage                  │
         │      (Content-addressed, versioned)         │
         └─────────────────────────────────────────────┘
```

## Core Concepts

### Trust Levels

Trust levels define the privilege hierarchy (from `trust.core`):

| Level | Value | Description |
|-------|-------|-------------|
| `me` | 4 | Own devices (IoM/IoP) - full access |
| `trusted` | 3 | Direct contacts from pairing |
| `low` | 2 | Transitive contacts - minimal access |
| `unknown` | 1 | No trust established |
| `ignore` | 0 | Explicitly denied |

**Demand/Supply**: An object's trust requirement is the "demand". A peer's certificate grants a trust level, the "supply". Access is allowed when `supply >= demand`.

### AccessCertificate

A signed, immutable certificate granting access from issuer to subject:

```typescript
interface AccessCertificate {
  $type$: 'AccessCertificate';
  id: CertificateId;              // "{issuer}:{subject}" - stable for versioning
  subject: SHA256IdHash<Person>;  // Who is granted access
  trustLevel: TrustLevel;         // Level granted
  contexts: string;               // JSON-encoded string[] of contexts
  delegationAllowed: boolean;     // Can they extend trust chain?
  issuedAt: number;               // Timestamp (ms since epoch)
  expiresAt?: number;             // For revocation (past date = revoked)
}
```

**Key Properties**:
- **Versioned**: Same ID, multiple versions - latest wins
- **Revocation**: New version with `expiresAt` in past, `trustLevel: 'ignore'`
- **No expiry by default**: Control via revocation, not time-based

### Contexts (Grant Scope)

Contexts limit what a certificate grants access to:

```typescript
// Wildcards (use sparingly)
'*'                    // Full access (own devices only!)
'chat:*'               // All regular chats (AVOID for contacts)
'profile:*'            // All profile data

// Topic-specific (preferred for contacts)
'chat:topicIdHash'     // Single specific topic
'whatsapp:chat:jid'    // Specific WhatsApp chat

// Context prefixes
CONTEXT_PREFIX = {
  CHAT: 'chat',        // Regular chat content
  PROFILE: 'profile',  // Identity/contact info
  WHATSAPP: 'whatsapp',// WhatsApp-sourced content
  HEALTH: 'health',    // Medical data
  FINANCE: 'finance'   // Financial data
}
```

### Default Contexts by Relationship

```typescript
DEFAULT_CONTEXTS = {
  OWN_DEVICE: ['*'],           // Full access including WhatsApp
  TRUSTED_CONTACT: ['profile:*'], // Profile only - chat granted per-topic
  LOW_TRUST_CONTACT: ['profile:*'] // Profile only
}
```

**Critical**: NO `chat:*` wildcard for contacts - it exposes ALL chats. Use topic-specific `chat:topicId` contexts.

### EffectiveAccess (Materialized Cache)

Pre-computed access rights for fast sync filtering:

```typescript
interface EffectiveAccess {
  $type$: 'EffectiveAccess';
  subject: SHA256IdHash<Person>;
  trustLevel: TrustLevel;        // What they can access
  contexts: string;              // JSON-encoded contexts
  delegationAllowed: boolean;
  computedAt: number;
  basedOn: string;               // JSON-encoded cert hashes
  chainDepth: number;            // 0 = direct, >0 = transitive
}
```

**Properties**:
- **Local-only**: Never syncs (`$noSync: true`)
- **Recomputed on changes**: When certificates change
- **Enables O(1) filtering**: Pre-computed for speed

## Attribute Storage

Attributes are stored directly in the `AccessCertificate` recipe as flattened fields.

### Current Model

```typescript
// AccessCertificate stores attributes inline
interface AccessCertificate {
  trustLevel: TrustLevel;        // 'me' | 'trusted' | 'low' | 'ignore'
  contexts: string;              // JSON-encoded string[] (ONE.core limitation)
  delegationAllowed: boolean;
}

// Runtime type for working with attributes
interface AccessAttributes {
  trustLevel: TrustLevel;
  contexts: string[];            // Parsed from JSON
  delegationAllowed: boolean;
}
```

**Why JSON-encoded contexts?** ONE.core recipes don't support nested arrays, so contexts are stored as `JSON.stringify(['chat:*', 'profile:*'])`.

### Extension Options

#### Option 1: Add Fields to AccessCertificate

Add new fields directly to the recipe:

```typescript
interface AccessCertificate {
  // Existing
  trustLevel: TrustLevel;
  contexts: string;
  delegationAllowed: boolean;

  // New attributes
  maxSyncRate?: number;           // Rate limiting
  allowedOperations?: string;     // JSON: ['read', 'write']
  expiresAfterInactivity?: number;
}
```

| Pros | Cons |
|------|------|
| Simple, all in one place | Recipe changes require migration |
| Type-safe | Can become bloated |
| No extra lookups | Limited flexibility |

#### Option 2: Separate AttributeSet Recipe

Reference a separate versioned object:

```typescript
interface AttributeSet {
  $type$: 'AttributeSet';
  id: string;                     // Stable ID
  attributes: string;             // JSON: { key: value, ... }
}

interface AccessCertificate {
  // ... existing fields
  attributeSet?: SHA256IdHash<AttributeSet>;
}
```

| Pros | Cons |
|------|------|
| Extensible without recipe changes | Extra indirection |
| Attributes can evolve independently | More storage lookups |
| Reusable attribute sets | Complexity |

#### Option 3: Typed Extensions Field (Recommended)

Add a single JSON extensions field:

```typescript
interface AccessCertificate {
  // Core attributes (keep stable)
  trustLevel: TrustLevel;
  contexts: string;
  delegationAllowed: boolean;

  // Extensible attributes
  extensions?: string;            // JSON-encoded CertificateExtensions
}

interface CertificateExtensions {
  // Rate limiting
  rateLimit?: {
    maxPerMinute: number;
    maxPerHour?: number;
  };

  // Temporal constraints
  temporal?: {
    validAfter?: number;          // Don't use before this time
    validBefore?: number;         // Don't use after this time
    validDays?: number[];         // 0=Sun, 1=Mon, etc.
    validHours?: [number, number]; // [startHour, endHour]
  };

  // Operation restrictions
  operations?: ('read' | 'write' | 'delete' | 'admin')[];

  // Data type restrictions
  dataTypes?: string[];           // e.g., ['text', 'image'] - no 'video'

  // Custom domain attributes
  custom?: Record<string, unknown>;
}
```

| Pros | Cons |
|------|------|
| Extensible via JSON | Still JSON-encoded |
| Backward compatible | Less type-safe at storage level |
| Single field addition | Requires parsing |
| Typed at runtime | |

### Choosing an Approach

| Use Case | Recommended Approach |
|----------|---------------------|
| Rate limiting | Option 3: `extensions.rateLimit` |
| Time-based access windows | Option 3: `extensions.temporal` |
| Operation restrictions (read/write) | Option 3: `extensions.operations` |
| Data type filtering | Option 3: `extensions.dataTypes` |
| Custom domain attributes | Option 3: `extensions.custom` |
| Completely new trust dimension | Option 1: New recipe field |
| Shared/reusable attribute sets | Option 2: Separate recipe |

### Example: Adding Rate Limiting

```typescript
// Create certificate with rate limit
await createPairingCertificate({
  localPersonId: myId,
  remotePersonId: peerId,
  storeObject: async (cert) => {
    // Add extensions before storing
    const certWithExtensions = {
      ...cert,
      extensions: JSON.stringify({
        rateLimit: { maxPerMinute: 100 }
      })
    };
    return storeVersionedObject(certWithExtensions);
  }
});

// Check rate limit in FilterGate
function getRateLimit(effective: EffectiveAccess): number | undefined {
  if (!effective.extensions) return undefined;
  try {
    const ext = JSON.parse(effective.extensions) as CertificateExtensions;
    return ext.rateLimit?.maxPerMinute;
  } catch {
    return undefined;
  }
}
```

### Example: Time-Based Access

```typescript
// Grant access only during business hours
const extensions: CertificateExtensions = {
  temporal: {
    validDays: [1, 2, 3, 4, 5],      // Mon-Fri
    validHours: [9, 17]              // 9am-5pm
  }
};

// Check in FilterGate
function isWithinTimeWindow(effective: EffectiveAccess): boolean {
  const ext = parseExtensions(effective);
  if (!ext?.temporal) return true;  // No restriction

  const now = new Date();
  const day = now.getDay();
  const hour = now.getHours();

  if (ext.temporal.validDays && !ext.temporal.validDays.includes(day)) {
    return false;
  }
  if (ext.temporal.validHours) {
    const [start, end] = ext.temporal.validHours;
    if (hour < start || hour >= end) return false;
  }
  return true;
}
```

## Services

### FilterGate

Fast-path access checks for CHUM sync:

```typescript
class FilterGate {
  async canExport(object, toPeer)       // Should we send to this peer?
  async canImport(object, fromPeer)     // Should we accept from this peer?
  async getExportTargets(object, peers) // Who should get this object?

  notifyCertificateChanged(cert)        // Trigger recomputation
  setShadowMode(enabled)                // Log without enforcing
}
```

### ChainResolver

Find trust paths through intermediaries (BFS):

```typescript
class ChainResolver {
  async findBestChain(selfId, targetId, getCertificate, getCertsByIssuer)
}

// Chain derivation:
// - Trust level: minimum of all certs in chain
// - Contexts: intersection (only what all certs grant)
// - All must have delegationAllowed: true
```

### PolicyEvaluator

Evaluate access against rules:

```typescript
class PolicyEvaluator {
  evaluate(attributes, resource)    // Check if access allowed
  setCustomRules(rules)             // Override defaults
}

// Default rules:
// - Messages: require trustLevel >= 'trusted'
// - Profile/Person: require trustLevel >= 'low'
// - HealthData: require trustLevel >= 'me' (own devices only)
```

### CertificateIndex

Fast lookups of valid certificates:

```typescript
class CertificateIndex {
  async getCertForSubject(subject)   // Cert I issued to them
  async getCertFromIssuer(issuer)    // Cert someone issued to me
  async hasValidCert(subject)
  onChange(listener)                 // Subscribe to changes
}
```

### RevocationService

Revoke trust with cascade:

```typescript
class RevocationService {
  async revokeUser(subject, reason?)      // Full revocation
  async revokeContext(subject, contexts)  // Partial revocation
  async downgradeTrust(subject, newLevel) // Lower trust level
}
```

## Helpers

### PairingCertificateHelper

Create certificates during pairing:

```typescript
// Standard pairing
await createPairingCertificate({
  localPersonId: myId,
  remotePersonId: peerId,
  storeObject: async (cert) => storeVersionedObject(cert),
  isOwnDevice: false,           // true for IoM/IoP
  includeWhatsApp: false        // Add whatsapp:* context
});

// Low trust (transitive)
await createLowTrustCertificate({...});

// Update WhatsApp access
await updateWhatsAppAccess({
  currentContexts: existingContexts,
  grantWhatsApp: true  // or false to revoke
});
```

### TopicAccessHelper

Grant/revoke per-topic access:

```typescript
// When creating topic or adding participant
await grantTopicAccess({
  localPersonId: myId,
  remotePersonId: participantId,
  topicId: topicIdHash,
  storeObject: async (cert) => storeVersionedObject(cert),
  loadExistingContexts: async () => {
    const cert = await findCert(participantId);
    return cert ? JSON.parse(cert.contexts) : undefined;
  }
});

// When removing participant
await revokeTopicAccess({...});

// Batch grant
await grantMultipleTopicAccess({
  topicIds: ['topic1', 'topic2', 'topic3'],
  ...
});
```

### Context Helpers

```typescript
// Topic-specific
buildChatContext(topicId)           // 'chat:topicId'
hasChatAccess(contexts, topicId)    // Check access
addChatAccess(contexts, topicId)    // Add topic
removeChatAccess(contexts, topicId) // Remove topic
extractTopicIds(contexts)           // Get all topic IDs

// WhatsApp
hasWhatsAppAccess(contexts)
addWhatsAppAccess(contexts)
removeWhatsAppAccess(contexts)
buildWhatsAppContext('chat', 'jid') // 'whatsapp:chat:jid'
```

## Integration Examples

### 1. Pairing Flow

```typescript
import { createPairingCertificate } from '@refinio/trust.abac';

// In pairing success handler:
const isOwnDevice = localPersonId === remotePersonId;

const result = await createPairingCertificate({
  localPersonId,
  remotePersonId,
  storeObject: async (obj) => {
    const result = await storeVersionedObject(obj);
    return { hash: result.hash };
  },
  trustLevel: isOwnDevice ? 'me' : 'trusted',
  isOwnDevice,
  includeWhatsApp: false  // Contacts don't get WhatsApp by default
});

console.log(`Certificate created: ${result.certHash}`);
```

### 2. Topic Creation

```typescript
import { topicAccessManager } from './topic-access-manager.js';

// After creating topic with participants:
await topicAccessManager.grantTopicAccessToParticipants(
  topicIdHash,
  participantIds
);
```

### 3. Sync Layer Integration

```typescript
import { FilterGate, ChumFilterAdapter } from '@refinio/trust.abac';

const filterGate = new FilterGate({
  getEffectiveAccess: async (subject) => {
    // Load from storage
    return await loadEffectiveAccess(subject);
  },
  getObjectContext: (object) => {
    // Extract context from object type
    if (object.$type$ === 'TopicMessage') {
      return `chat:${object.topic}`;
    }
    return undefined;
  }
});

const adapter = new ChumFilterAdapter({
  filterGate,
  loadObject: (hash) => getObject(hash)
});

// In CHUM config:
const chumConfig = {
  objectFilterFactory: (peer) => adapter.createExportFilter(peer),
  importFilterFactory: (peer) => adapter.createImportFilter(peer)
};
```

### 4. Revocation

```typescript
import { revokeUserTrust } from '@refinio/trust.abac';

const result = await revokeUserTrust({
  localPersonId: myId,
  remotePersonId: contactId,
  findCertificate: async (subject) => {
    const cert = await certIndex.getCertForSubject(subject);
    return cert ? { hash: cert.$hash$, cert } : undefined;
  },
  storeCertificate: async (cert) => {
    const result = await storeVersionedObject(cert);
    return { hash: result.hash };
  },
  removeAccess: async (params) => {
    await createAccess([{ ...params, mode: SET_ACCESS_MODE.REMOVE }]);
  },
  reason: 'Contact removed'
});

console.log(`Revoked: ${result.accessRemoved} access objects removed`);
```

## Certificate Lifecycle

```
1. CREATION (Pairing)
   └─ createPairingCertificate() → stores versioned cert

2. MODIFICATION (Topic access)
   └─ grantTopicAccess() → new version with updated contexts

3. REVOCATION
   └─ revokeUserTrust() → new version with expiresAt=now, trustLevel=ignore
   └─ Cascades to remove linked Access objects

4. PROPAGATION (via CHUM)
   └─ Certificates always sync (needed for chain building)
   └─ Recipient recomputes EffectiveAccess
```

## Design Principles

### 1. Trust is Unidirectional
- **A → B**: "A trusts B" (separate from B → A)
- Each direction has its own certificate

### 2. No Wildcard Chat Access for Contacts
- `chat:*` would expose ALL chats
- Use `chat:topicId` for each topic

### 3. Revocation via New Version
- No deletion - new cert with past `expiresAt`
- `trustLevel: 'ignore'` signals revocation
- Cascades to remove Access objects

### 4. Certificates Always Allowed to Sync
- Needed for chain building
- Ensures trust information propagates

### 5. Demand/Supply Model
- Resource demand: "I require trustLevel >= 'trusted'"
- Subject supply: "They have trustLevel = 'trusted'"
- Decision: supply >= demand → allow

## API Reference

### Exports

```typescript
// Recipes
AccessCertificate, AccessPolicy, EffectiveAccess
isCertificateValid(), getCertificateContexts()

// Services
FilterGate, ChainResolver, PolicyEvaluator
CertificateIndex, RevocationService, FilterModel
ChumFilterAdapter

// Helpers
createPairingCertificate(), createLowTrustCertificate()
updateWhatsAppAccess(), hasWhatsAppAccess()
grantTopicAccess(), revokeTopicAccess(), grantMultipleTopicAccess()
revokeUserTrust(), createRevocationHelper()

// Context helpers
buildChatContext(), hasChatAccess(), addChatAccess(), removeChatAccess()
buildWhatsAppContext(), addWhatsAppAccess(), removeWhatsAppAccess()
extractTopicIds(), getTopicContexts()

// Types
TrustLevel, TRUST_LEVEL_ORDER
CONTEXT_PREFIX, CONTEXTS, DEFAULT_CONTEXTS
trustLevelMeetsDemand(), makeCertificateId()
```

### Recipe Registration

```typescript
import { FilterCoreRecipes } from '@refinio/trust.abac';

// Register with ONE.core
await initInstance({
  initialRecipes: [
    ...OtherRecipes,
    ...FilterCoreRecipes  // AccessCertificate, AccessPolicy, EffectiveAccess
  ]
});
```

## Relationship with Other Packages

| Package | Role |
|---------|------|
| `trust.core` | Defines TrustLevel (single source of truth) |
| `trust.abac` | Access control policy using TrustLevel |
| `one.core` | Storage, versioned objects, Access objects |
| `one.models` | LeuteModel, ConnectionsModel (uses certificates) |

## Security Considerations

1. **Never grant `chat:*` to contacts** - exposes all conversations
2. **Own devices get `*`** - full access including WhatsApp
3. **WhatsApp isolated by default** - must explicitly grant
4. **Revocation cascades** - removing cert removes Access objects
5. **Certificates always sync** - ensures trust propagates correctly
