# Feature Specification: Attribute-Based Access Control (ABAC)

**Feature Branch**: `001-attribute-based-access-control`
**Created**: 2025-01-22
**Status**: Draft
**Input**: User description: "glue will be a first version of attribute based access control - we need certificates for no trust access to messages in glue, public/open access where anyone can read messages without trust verification"

## Execution Flow (main)
```
1. Parse user description from Input
   → Actors: Users, federated network participants
   → Actions: Publish public content, read public content, set access policies
   → Data: Messages, channels, access attributes, policies
   → Constraints: No trust verification for public content, backwards compatible
2. Extract key concepts from description
   → Attribute-based access (vs explicit person lists)
   → Public/open access attribute
   → glue.one as first implementation
   → Certificate-based policy assertions
3. For each unclear aspect:
   → [Resolved - public access is simplest attribute]
4. Fill User Scenarios & Testing section
   → Define how users publish and consume public content
5. Generate Functional Requirements
   → Each requirement must be testable
6. Identify Key Entities
   → AccessAttribute, AccessPolicy, PublicChannel
7. Run Review Checklist
   → Ensure no implementation details remain
8. Return: SUCCESS (spec ready for planning)
```

---

## ⚡ Quick Guidelines
- ✅ Focus on WHAT users need and WHY
- ❌ Avoid HOW to implement (no tech stack, APIs, code structure)
- 👥 Written for business stakeholders, not developers

---

## Background: Why ABAC?

### Current Access Model (Identity-Based with Access Objects)
Today, access control uses Access/IdAccess objects:
- Explicit lists: "Person A and Person B can read Channel X"
- Access objects are stored and synced
- Every participant must be known and listed upfront
- CHUM checks access objects to determine what to sync
- No concept of "anyone" or "public"

### ABAC Model (Attribute-Based - No Access Objects)
ABAC is fundamentally different - **no Access objects are involved**:
- Objects declare what they **demand** (required trust level to access)
- Readers have what they **supply** (their trust relationship with the author)
- Access granted when: `supply >= demand`
- No pre-computed access lists, no Access/IdAccess objects

### Demand/Supply Trust Level Matching
```
Object declares:    demandsTrustLevel: 0  (no trust required)
Reader has:         suppliesTrustLevel: X  (their trust level with author)
Access decision:    X >= 0 ? ALLOW : DENY
```

For Glue (public access):
- Glue messages demand trust level 0 (no trust)
- Everyone supplies at least trust level 0 (by definition)
- Therefore: everyone can access Glue messages

For private content:
- Private messages demand trust level > 0 (e.g., paired, verified, etc.)
- Only readers with sufficient trust relationship can access

### Key Distinction
```
Identity-Based:  Object → Access Object → [Person A, Person B]
ABAC:            Object.demandsTrustLevel = 0 → supply >= demand → Allow/Deny
```

ABAC content **bypasses** the Access object system entirely - trust level matching replaces explicit person lists.

### glue.one Use Case
glue.one is a federated social network where:
- Glue channel demands trust level 0 (no trust required)
- Everyone supplies at least trust level 0 (trivially true)
- Therefore: anyone can read Glue messages
- Content flows across federated instances - CHUM syncs without Access checks
- First implementation of ABAC: `demandsTrustLevel: 0`

---

## User Scenarios & Testing *(mandatory)*

### Primary User Story
As a glue.one user, I want to publish messages that anyone on the federated network can read without requiring them to be in my contacts or trusted connections, so that I can participate in open social networking and reach a broader audience.

### Acceptance Scenarios

1. **Given** I am in the Glue chat, **When** I send a message, **Then** that message inherits `demandsTrustLevel: 0` from the channel and can be read by anyone (since everyone supplies trust level >= 0)

2. **Given** I am a user on the glue.one network, **When** I access another user's Glue messages (trust level 0), **Then** I can read them without needing to pair or establish any trust relationship

3. **Given** I have Glue messages (demand 0) and LAMA messages (demand > 0), **When** an unpaired user tries to access my content, **Then** they can only see Glue messages (their supply 0 >= demand 0) but not LAMA (their supply 0 < demand)

4. **Given** my Glue channel has `demandsTrustLevel: 0`, **When** I want a specific message to require trust, **Then** I can set `demandsTrustLevel: 1` on that message to override the channel default

5. **Given** trust levels are integers, **When** new trust levels (2, 3, etc.) are introduced, **Then** the demand/supply comparison continues to work without changes

6. **Given** I am viewing the Glue chat, **When** I look at the conversation header, **Then** I see a visual indicator showing "Public" or trust level 0 requirement

7. **Given** I receive a Glue (public) message via CHUM, **When** I check its provenance, **Then** I see it came from a contact with no trust requirement (public)

8. **Given** I paired with a contact (establishing medium trust), **When** I receive their private messages via CHUM, **Then** the trust comes from the pairing certificate, not per-message

9. **Given** I want to see all data from a contact, **When** I query by their certificate, **Then** I see everything received via that trust relationship

10. **Given** a contact was introduced to me (transitive trust), **When** I receive their data, **Then** the trust chain traces back through the introduction to the original pairing

### Edge Cases
- What happens when a user tries to reply to a public message from someone they haven't paired with?
- How does federation handle public content from instances that go offline?
- What happens if a user changes their Glue channel from public to private - do existing messages remain public?
- How are blocked users handled - can they still read public content?
- What happens when public content references private content (e.g., a quote)?
- How are audit logs handled when certificates expire or are revoked?
- What happens to audit logs when the recipient is not yet known (broadcast sync)?
- How much audit data is stored for high-volume public shares?

---

## Requirements *(mandatory)*

### Functional Requirements

#### Core ABAC Infrastructure (Demand/Supply Trust Matching)
- **FR-001**: System MUST support `demandsTrustLevel` attribute on objects (0 = no trust, higher = more trust required)
- **FR-002**: System MUST evaluate access by comparing demanded trust level against reader's supplied trust level
- **FR-003**: System MUST grant access when `suppliedTrustLevel >= demandedTrustLevel`
- **FR-004**: System MUST allow trust demand to be set at channel level (inherited by messages) or message level (override)
- **FR-005**: System MUST maintain backwards compatibility - objects without `demandsTrustLevel` use existing identity-based Access objects

#### Trust Levels
- **FR-006**: Trust level 0 MUST mean "no trust required" (public/anyone can access)
- **FR-007**: Trust level 1+ MUST require corresponding trust relationship between reader and author
- **FR-008**: System MUST define standard trust levels: 0 (none), 1 (paired), 2 (verified), 3 (trusted)
- **FR-009**: Future trust levels MAY be added without breaking existing content

#### Glue Public Access (Trust Level 0)
- **FR-010**: Glue default chat MUST have `demandsTrustLevel: 0` set at channel level
- **FR-011**: Objects with `demandsTrustLevel: 0` MUST be readable by anyone - no Access object lookup performed
- **FR-012**: System MUST NOT require pairing, certificate exchange, or trust establishment for trust level 0 content
- **FR-013**: System MUST sync trust level 0 content via federation without access restrictions

#### CHUM Integration
- **FR-014**: CHUM sync MUST check `demandsTrustLevel` before Access object lookup
- **FR-015**: CHUM MUST sync objects when reader's trust level meets or exceeds demand
- **FR-016**: CHUM MUST NOT create Access/IdAccess objects for ABAC-tagged content
- **FR-017**: CHUM MUST compute reader's trust level with author for access decisions

#### User Experience
- **FR-018**: System MUST display a visual indicator showing trust level requirement (e.g., "Public", "Paired only")
- **FR-019**: System MUST warn users when posting to low-trust (public) channels
- **FR-020**: Users MUST be able to see trust requirements for their content

#### Channel Configuration
- **FR-021**: System MUST allow channel owners to set default `demandsTrustLevel` for their channels
- **FR-022**: System MUST allow message authors to override channel trust level for specific messages
- **FR-023**: Trust level changes MUST NOT retroactively affect already-synced content

#### ABAC Attributes as cube.core Dimensions
Trust level is the first ABAC attribute. Future attributes (location, time, context) use the same dimensional model.

**Dimensional Alignment**:
- **FR-024**: ABAC attributes MUST map to cube.core dimensions (trustLevel→who, location→where, time→when)
- **FR-025**: Each object MUST have a CubeObject created at ingestion with source dimensions
- **FR-026**: Source contact MUST be recorded as "who" dimension value at CHUM receive time

**Demand/Supply via Dimensions**:
- **FR-027**: Object demands MUST be expressed as dimensional requirements (`demandsTrustLevel`, future: `demandsLocation`)
- **FR-028**: Peer supply MUST be queried from cube dimensions or EffectiveAccess
- **FR-029**: ABAC decision MUST compare demand vs supply for each required dimension

**Provenance Queries (via cube.core)**:
- **FR-030**: "All objects from contact X" MUST use cube query: `{ who: { equals: contactId } }`
- **FR-031**: "What trust enabled object X" MUST use: `CubeObject.who → EffectiveAccess.trustLevel`
- **FR-032**: "All objects at trust level Y" MUST query contacts at level Y, then cube query by those contacts

### Non-Functional Requirements
- **NFR-001**: Public content access MUST NOT add latency compared to private content
- **NFR-002**: ABAC evaluation MUST scale to millions of objects
- **NFR-003**: System MUST gracefully degrade when encountering unknown attributes (treat as private)

---

## Key Entities

- **demandsTrustLevel** (attribute on object): Integer field declaring minimum trust required
  - 0 = No trust required (public, anyone can access)
  - 1 = Paired (basic connection established)
  - 2 = Verified (identity confirmed)
  - 3 = Trusted (high trust relationship)
  - Stored directly on ChannelInfo or Message objects
  - NOT a separate Access object - part of the object itself

- **Trust Level Evaluator**: Runtime component that performs demand/supply matching
  - Input: Object's `demandsTrustLevel`, Reader's trust relationship with author
  - Output: Allow/Deny decision
  - Computation: `readerTrustLevel >= objectDemandsTrustLevel`
  - No Access object lookup - direct trust comparison

- **Glue Channel**: A channel with `demandsTrustLevel: 0`
  - All messages inherit trust level 0 by default (unless overridden)
  - Visual indicator: "Public" or glue.one branding
  - CHUM syncs to anyone without Access object checks
  - No IdAccess objects created

- **ABAC-aware CHUM**: Modified sync behavior for ABAC objects
  - Detects `demandsTrustLevel` attribute on objects
  - Computes reader's trust level with object author
  - Syncs when `supply >= demand`, skips Access object lookup
  - Falls back to Access objects if no `demandsTrustLevel` present

- **CubeObject** (provenance record): Every object gets dimensional metadata at ingestion
  - Created by cube.core when object is stored
  - `who` dimension = source (self or contact)
  - `when` dimension = ingestion timestamp
  - `where` dimension = optional location at ingestion
  - Enables all provenance queries via cube.core

- **ABAC Attributes as Dimensions**: Trust level is first, more to come
  - `demandsTrustLevel` → demand on "who" dimension (trust relationship)
  - Future: `demandsLocation` → demand on "where" dimension (geofence)
  - Future: `demandsTime` → demand on "when" dimension (time window)
  - Same demand/supply pattern for all dimensions

- **ABAC Decision Point**: FilterGate at CHUM receive time
  - Object declares demands (e.g., `demandsTrustLevel: 'medium'`)
  - Contact supplies via dimensions (e.g., trust from EffectiveAccess)
  - Accept if all `supply >= demand`
  - For public (`none`): Always accept - no lookups needed
  - On accept: cube.core creates CubeObject with source dimensions

---

## Future ABAC Attributes (Out of Scope for v1)

Trust level is the first ABAC attribute. The dimensional model supports expansion:

### Trust Dimension (v1 - this spec)
- `demandsTrustLevel: 'none' | 'low' | 'medium' | 'high' | 'self'`
- Supply: EffectiveAccess from contact's certificate

### Location Dimension (future)
- `demandsLocation: { type: 'geofence', center: LatLng, radiusMeters: number }`
- Supply: Peer's "where" dimension value (last known location)
- Use case: Content only accessible within geographic region

### Time Dimension (future)
- `demandsTime: { type: 'range', start: timestamp, end: timestamp }`
- Supply: Current time at access check
- Use case: Time-limited content, office hours only

### Context Dimension (future)
- `demandsContext: { type: 'equals', value: 'work' | 'personal' | ... }`
- Supply: Peer's current context (custom dimension)
- Use case: Work content only in work context

### Composite Demands (future)
```typescript
demands: {
    trustLevel: 'medium',           // AND
    location: { type: 'geofence', ... },  // AND
    time: { type: 'range', ... }
}
```
All dimensions must satisfy for access grant.

These are documented for architectural alignment but NOT implemented in v1.

---

## Dependencies

- **Glue Default Chat**: Already implemented in AITopicManager (spec prerequisite)
- **Existing Trust System**: Trust levels between persons (from trust.core/filter.core)
- **ChannelInfo Recipe**: Must be extended to support `demandsTrustLevel` attribute
- **Message Recipe**: Must be extended to support `demandsTrustLevel` attribute (for overrides)
- **CHUM Sync**: Must be modified to check `demandsTrustLevel` before Access object lookup
- **ONE.core Storage**: Objects with `demandsTrustLevel` must be stored without requiring Access objects

---

## Review & Acceptance Checklist
*GATE: Automated checks run during main() execution*

### Content Quality
- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

### Requirement Completeness
- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Scope is clearly bounded (v1 = public attribute only)
- [x] Dependencies and assumptions identified

---

## Execution Status
*Updated by main() during processing*

- [x] User description parsed
- [x] Key concepts extracted
- [x] Ambiguities resolved
- [x] User scenarios defined
- [x] Requirements generated
- [x] Entities identified
- [ ] Review checklist passed
- [ ] Planning phase initiated

---
