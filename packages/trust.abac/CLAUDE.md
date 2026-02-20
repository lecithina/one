# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

**trust.abac** provides certificate-based trust for LAMA's access control system.

## The Access Model

### Access Objects (ONE.core foundation)

**Access** is metadata granting **read** access to a specific object:
- Grants read to the object itself
- Optionally includes children (objects referencing it)
- Optionally includes past versions

This is what the ONE.core system has always been built with.

### Certificates (trust.abac layer)

**Certificates** express trust in people:
- I trust Alice at level 'trusted'
- Alice trusts Bob at level 'trusted'
- Through delegation, I may trust Bob (chain of trust)

**Delegation** = certificates on certificates. When I trust someone with `delegationAllowed: true`, I also trust their certificates (within the chain constraints).

### How They Work Together

1. **Certificates establish trust** - who I trust, at what level
2. **Trust enables access grants** - a data owner can grant read access to trusted peers
3. **Access objects** are the actual grants - pointing to specific objects

Certificates describe the **source of trust** (why we trust someone).
Access objects are the **grants** (what can be read).

## TrustLevel (from trust.core)

```typescript
type TrustLevel = 'me' | 'trusted' | 'low' | 'unknown' | 'ignore';

// Ordered: ignore < unknown < low < trusted < me
```

- `me` - Own identity/devices
- `trusted` - Verified person
- `low` - Limited trust
- `unknown` - No trust established
- `ignore` - Explicitly ignored

## Demand/Supply Model

Access is determined by trust level comparison:

```typescript
trustLevelMeetsDemand(supply: TrustLevel, demand: TrustLevel): boolean
```

- **Resource demands** a minimum trust level
- **Peer supplies** a trust level via certificate chain
- If supply >= demand → access allowed

## AccessCertificate

```typescript
interface AccessCertificate {
  subject: SHA256IdHash<Person>;  // Who is granted trust
  trustLevel: TrustLevel;          // What level of trust
  contexts: string;                // JSON array of contexts
  delegationAllowed: boolean;      // Can chain extend through this
  issuedAt: number;
  expiresAt?: number;              // Revocation = past date
}
```

## Chain Resolution

When certificates chain (Alice → Bob → Carol):
- **Trust level**: minimum of chain
- **Contexts**: intersection
- **Delegation**: all must allow

Direct certificates always override transitive derivations.

## Directory Structure

```
trust.abac/
├── recipes/                 # ONE.core recipe definitions
│   ├── AccessCertificate.ts     # Trust certificates
│   ├── AccessPolicy.ts          # Resource → required trust mapping
│   └── EffectiveAccess.ts       # Computed cache
├── services/
│   ├── FilterGate.ts        # Sync layer integration
│   ├── ChainResolver.ts     # Transitive chain resolution
│   └── PolicyEvaluator.ts   # Demand/supply matching
├── types/
│   └── filter-types.ts      # Types (imports TrustLevel from trust.core)
└── index.ts
```

## Build Commands

```bash
pnpm build   # Compile TypeScript (output to lib/)
pnpm watch   # Watch mode
pnpm clean   # Remove lib/
```

## Default Policies

| Resource Type | Required Trust Level |
|---------------|---------------------|
| Message | trusted |
| Profile | low |
| HealthData | me |
| AccessCertificate | low |

## Integration

### FilterGate (sync layer)

```typescript
const gate = new FilterGate({
  getEffectiveAccess: (peer) => lookupAccess(peer)
});

if (await gate.canExport(object, peer)) {
  // Peer's trust level meets object's demand
}
```

### Relationship to Other Modules

- **trust.core** - Defines TrustLevel (single source of truth)
- **one.core** - Access objects, object storage
- **connection.core** - Pairing events trigger certificate creation

## Related Documentation

- `trust.core/CLAUDE.md` - TrustLevel definition
- `one.core/FILTER.md` - CHUM filtering
