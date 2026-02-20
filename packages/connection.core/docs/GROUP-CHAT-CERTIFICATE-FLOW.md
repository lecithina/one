# Group Chat Certificate Sharing Flow

This document explains the protocol for establishing secure group chats with certificate-based access control, based on the integration test in `test/integration/003-group-chat-attestation-test/`.

## Overview

Group chats in LAMA use a **certificate-based object filter** system where:
1. Group objects must be attested by a trusted person's certificate
2. Certificates are distributed via P2P channels before the group object is shared
3. Each peer validates certificates before accepting group objects

## Architecture: P2P Foundation for Group Chats

**Critical Principle**: P2P connections MUST be established BEFORE group chats can work.

```
Step 1: P2P Connections (Person-to-Person)
   Alice ←→ Bob
   Alice ←→ Charlie
   Bob ←→ Charlie  (optional but recommended)

Step 2: Certificate Distribution (via P2P channels)
   Alice shares certificate → Bob's P2P channel
   Alice shares certificate → Charlie's P2P channel

Step 3: Group Object Distribution (via CHUM with object filter)
   Alice shares Group object → validated by Bob's filter (has certificate ✓)
   Alice shares Group object → validated by Charlie's filter (has certificate ✓)

Step 4: Group Chat Messages (via own channels)
   Alice writes to Alice's channel
   Bob writes to Bob's channel
   Charlie writes to Charlie's channel
   All read from all channels
```

## Phase 1: P2P Connection Establishment

### 1.1 Establish Pairwise Connections

Before creating a group chat, establish P2P connections between participants:

```typescript
// Alice creates invitation
const invitation = await connectionsModel.pairing.createInvitation();

// Bob accepts invitation
await connectionsModel.pairing.connectUsingInvitation(invitation);

// This triggers:
// - Trust establishment (TrustPlan.trustPairingKeys)
// - P2P topic creation (autoCreateP2PTopicAfterPairing)
// - Person/Profile sync
```

**Result**: Alice and Bob now have:
- Trust relationship (TrustKeysCertificate)
- Shared P2P channel for direct communication
- Each other in their contact list

### 1.2 Object Filter Setup

Each peer must have an object filter that validates Group certificates:

```javascript
const objectFilter = async (hash, type) => {
  if (type === 'Group') {
    // Get trusted people (me + all contacts)
    const knownPeople = await leuteModel.others();
    const myId = await leuteModel.myMainIdentity();
    const trustedPeople = [myId, ...knownPeople];

    // Check if Group is affirmed by any trusted person
    const affirmedBy = await trust.affirmedBy(hash);
    for (const affirmerId of affirmedBy) {
      if (trustedPeople.includes(affirmerId)) {
        const isAffirmed = await trust.isAffirmedBy(hash, affirmerId);
        if (isAffirmed) {
          return true; // Accept Group object
        }
      }
    }
    return false; // Reject Group object
  }
  return true; // Accept all other object types
};
```

**Key Points**:
- Filter runs when CHUM receives a Group object
- Only accepts Groups affirmed by trusted contacts
- Prevents unauthorized group injection attacks

## Phase 2: Group Creation & Certificate Generation

### 2.1 Create Group Object

The group creator (e.g., Alice) creates the Group:

```typescript
// Step 1: Create HashGroup (unversioned, contains members)
const hashGroup = {
  $type$: 'HashGroup',
  person: [alicePersonId, bobPersonId, charliePersonId]
};
const hashGroupResult = await storeUnversionedObject(hashGroup);

// Step 2: Create Group (versioned, references HashGroup)
const group = {
  $type$: 'Group',
  name: 'Team Chat',
  hashGroup: hashGroupResult.hash
};
const groupResult = await storeVersionedObject(group);
const groupIdHash = await calculateIdHashOfObj(group);
```

**Important**:
- HashGroup contains the member list
- Group contains only name + hashGroup reference
- Group is versioned (has ID hash) for updates

### 2.2 Create Attestation Certificate

Creator attests to the Group using AffirmationCertificate:

```typescript
// Create certificate that attests to the Group
const certResult = await trust.certify('AffirmationCertificate', {
  data: groupIdHash
});

// Returns:
// - certificate.hash: AffirmationCertificate hash
// - signature.hash: Signature hash
// - license.hash: License hash
```

**Certificate Chain**:
```
AffirmationCertificate (certifies Group)
  → Signature (signs certificate)
    → License (authorizes signature key)
```

## Phase 3: Certificate Distribution via P2P Channels

### 3.1 Grant Access to Certificate

Before sharing the Group, grant access to the certificate and its dependencies:

```typescript
// Grant access to all members for:
// 1. HashGroup (contains member list)
for (const personId of memberPersonIds) {
  await grantReadAccess(hashGroupHash, personId);
}

// 2. Group (the group object itself)
for (const personId of memberPersonIds) {
  await grantReadAccess(groupIdHash, personId);
}

// 3. Certificate (attestation certificate)
for (const personId of memberPersonIds) {
  await grantReadAccess(certificateHash, personId);
}
```

### 3.2 Certificate Sync via P2P CHUM

Once access is granted:
1. Certificate objects automatically sync via existing P2P CHUM connections
2. Bob receives certificate via Alice↔Bob P2P channel
3. Charlie receives certificate via Alice↔Charlie P2P channel
4. Certificate is stored locally before Group object arrives

**Why P2P First?**
- P2P channels have no object filter (all objects accepted)
- Certificates sync freely between trusted contacts
- When Group object arrives later, certificate is already available for validation

## Phase 4: Group Object Distribution

### 4.1 Group Sync via CHUM

After certificates are distributed:

```typescript
// Group automatically syncs via CHUM
// No explicit send needed - CHUM handles distribution

// Wait for sync on each peer
await waitForCondition(async () => {
  try {
    const group = await getObjectByIdHash(groupIdHash);
    return !!group;
  } catch {
    return false;
  }
}, 15000);
```

### 4.2 Object Filter Validation

When Bob receives the Group object:

```
1. CHUM receives Group object
2. Object filter checks: Is Group affirmed by trusted person?
   - Check affirmedBy(groupIdHash)
   - Find Alice in affirmedBy list
   - Verify certificate: isAffirmedBy(groupIdHash, alicePersonId)
3. Certificate found ✓
4. Alice is trusted contact ✓
5. Accept Group object
```

**Validation Flow**:
```typescript
const affirmedBy = await trust.affirmedBy(groupIdHash);
// Returns: [alicePersonId]

const isAffirmed = await trust.isAffirmedBy(groupIdHash, alicePersonId);
// Returns: true (AffirmationCertificate exists)
```

## Phase 5: Group Chat Communication

### 5.1 Channel Architecture

Each participant has their own channel for the group topic:

```typescript
// Topic ID (same for all participants)
const topicId = 'team-chat-2025';

// Channels (one per participant)
// Alice's channel: { id: 'team-chat-2025', owner: alicePersonId }
// Bob's channel:   { id: 'team-chat-2025', owner: bobPersonId }
// Charlie's channel: { id: 'team-chat-2025', owner: charliePersonId }
```

### 5.2 Sending Messages

Each participant writes ONLY to their own channel:

```typescript
// Bob sends a message
await topicRoom.sendMessage(
  'Hello everyone!',
  undefined,              // attachments
  bobPersonId             // channelOwner = Bob's person ID
);
```

### 5.3 Reading Messages

Read aggregates messages from ALL channels with matching topic ID:

```typescript
// Retrieve all messages from all participants
const messages = await topicRoom.retrieveAllMessages();

// ChannelManager finds all channels where id = topicId:
// - Alice's channel (owner: alicePersonId)
// - Bob's channel (owner: bobPersonId)
// - Charlie's channel (owner: charliePersonId)

// multiChannelObjectIterator merges messages by timestamp
```

## Implementation in connection.core

This pattern should be implemented as a `GroupChatPlan` in connection.core with the following API:

```typescript
// 1. Initialize group chat
const result = await groupChatPlan.initializeGroupChat({
  groupName: 'Team Chat',
  memberPersonIds: [aliceId, bobId, charlieId],
  creatorPersonId: aliceId
});

// GroupChatPlan handles:
// - Creates Group + HashGroup objects
// - Generates AffirmationCertificate
// - Grants access to all members
// - Waits for certificate distribution via P2P CHUM
// - Creates group topic and channels
// - Returns topic room ready for messages

// 2. Join existing group (for members who receive invitation)
const topicRoom = await groupChatPlan.joinGroupChat({
  groupIdHash: '...',
  localPersonId: bobId
});
```

## Security Properties

1. **Trust-Based Admission**: Only Groups attested by trusted contacts are accepted
2. **Certificate Distribution**: Certificates sync via existing P2P trust relationships
3. **Object Filter Protection**: Prevents unauthorized group injection
4. **Attestation Validation**: Each peer independently validates certificates
5. **No Central Authority**: Group creator has no special ongoing privileges

## Prerequisites

- ✅ P2P connections must be established FIRST
- ✅ Trust relationships must be in place (TrustKeysCertificate)
- ✅ Object filter must be configured in ConnectionsModel
- ✅ Recipients must have P2P channels for certificate sync

## Error Scenarios

### Certificate Not Found
```
Symptom: Group object rejected by object filter
Cause: Certificate not yet synced via P2P channel
Solution: Wait for certificate sync, retry
```

### Untrusted Affirmer
```
Symptom: Group object rejected even with certificate
Cause: Affirmer (creator) not in trusted contacts
Solution: Establish P2P connection first
```

### Missing P2P Channel
```
Symptom: Certificate never arrives
Cause: No P2P connection between creator and recipient
Solution: Establish P2P connection via pairing
```

## Key Differences from P2P Chat

| Aspect | P2P Chat (2 people) | Group Chat (3+ people) |
|--------|---------------------|------------------------|
| Channels | 1 shared channel | 1 channel per participant |
| Channel Owner | `null` | Each person owns their channel |
| Access Control | Person-based | Group-based |
| Object Filter | None needed | Required for Group validation |
| Prerequisites | Direct pairing | P2P connections + certificates |
| Certificate | Trust only | Trust + Group attestation |

## Testing

The integration test `003-group-chat-attestation-test` validates:
- ✅ P2P connection establishment
- ✅ Trust establishment between peers
- ✅ Group object creation with attestation
- ✅ Certificate distribution via P2P CHUM
- ✅ Object filter validation
- ✅ Group chat message delivery

Run with: `node test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js`
