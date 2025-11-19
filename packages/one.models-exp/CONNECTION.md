# Connection and Pairing Guide

## Overview

This document explains how connections and pairing work in ONE.models, with a focus on the critical steps required for successful contact synchronization.

## Critical Concept

**Pairing alone is NOT sufficient for contact sync.** After successful pairing, you MUST grant access rights to Person/Profile/Keys objects for CHUM to sync them.

## The Complete Pairing Flow

### 1. Initiate Pairing

**Creating an invitation:**
```typescript
const connectionsModel = models.getConnectionsModel();
const invitation = await connectionsModel.pairing.createInvitation();
```

**Accepting an invitation:**
```typescript
await connectionsModel.pairing.connectUsingInvitation(invitation);
```

At this point:
- ✓ Pairing protocol completes
- ✓ `onPairingSuccess` event fires
- ✓ Connection automatically transitions to CHUM protocol
- ✗ **Contacts do NOT sync yet** (no access rights)

### 2. Grant Access Rights (REQUIRED)

Listen to `onPairingSuccess` and grant access:

```typescript
connectionsModel.pairing.onPairingSuccess(
    async (
        initiatedLocally: boolean,
        localPersonId: SHA256IdHash<Person>,
        localInstanceId: SHA256IdHash<Instance>,
        remotePersonId: SHA256IdHash<Person>,
        remoteInstanceId: SHA256IdHash<Instance>,
        token: string
    ) => {
        // Retrieve remote person's keys
        const keys = await getAllEntries(remotePersonId, 'Keys');
        if (keys.length === 0) {
            console.error('No keys found for remote person');
            return;
        }

        const keyObj = await getObject(keys[0]);

        // Create sign key object
        const signKey: SignKey = {
            $type$: 'SignKey',
            key: keyObj.publicSignKey
        };

        // Create profile for remote person
        const profile = await ProfileModel.constructWithNewProfile(
            remotePersonId,
            localPersonId,
            'default',
            [],
            [signKey]
        );

        if (profile.loadedVersion === undefined) {
            throw new Error('Profile has no hash');
        }

        // Create trust certificate - THIS GRANTS ACCESS
        await trust.certify('TrustKeysCertificate', {
            profile: profile.loadedVersion
        });

        await trust.refreshCaches();
    }
);
```

### 3. Verify Contact Sync

Now contacts will appear:

```typescript
const contacts = await leuteModel.others();
console.log(`Found ${contacts.length} contacts`);
```

## Why Access Rights Matter

### Without Access Rights
```
Alice                        Bob
  |                           |
  |-- Pairing Protocol ------>|  ✓ Completes
  |<----- CHUM Start ---------|  ✓ Starts
  |                           |
  |-- Person object? -------->|  ✗ BLOCKED (no access)
  |<--- Person object? -------|  ✗ BLOCKED (no access)
  |                           |
leuteModel.others() = []      leuteModel.others() = []
```

### With Access Rights
```
Alice                        Bob
  |                           |
  |-- Pairing Protocol ------>|  ✓ Completes
  |<- onPairingSuccess -------|  ✓ Fires
  |                           |
  |-- TrustKeysCert created --|  ✓ Access granted
  |-- TrustKeysCert created --|  ✓ Access granted
  |                           |
  |<----- CHUM Start ---------|  ✓ Starts
  |                           |
  |-- Person object --------->|  ✓ Allowed
  |<--- Person object ---------|  ✓ Allowed
  |                           |
leuteModel.others() = [Bob]   leuteModel.others() = [Alice]
```

## Reference Implementation

See `lama.electron/reference/one.leute/src/model/LeuteAccessRightsManager.ts`:
- Lines 72-74: Registers `onPairingSuccess` handler
- Lines 199-238: `trustPairingKeys()` implementation

## Configuration

### acceptUnknownPersons: false (Recommended)

This is the recommended production setting and does NOT prevent pairing:

```typescript
new ConnectionsModel(leuteModel, {
    commServerUrl: 'ws://localhost:8000',
    acceptIncomingConnections: true,
    acceptUnknownInstances: true,
    acceptUnknownPersons: false,  // ✓ Recommended
    allowPairing: true
});
```

Why this works:
- Pairing connections use `connectionRoutesGroupName === 'pairing'`
- This bypasses the `acceptUnknownPersons` check (see ConnectionsModel.ts:557-582)
- After pairing completes, CHUM treats them as "unknown" until access rights are granted
- Once TrustKeysCertificate is created, they become "known" and sync proceeds

## Common Mistakes

### Mistake 1: Not Listening to onPairingSuccess
```typescript
// ✗ WRONG - contacts will never sync
await connectionsModel.pairing.connectUsingInvitation(invitation);
const contacts = await leuteModel.others(); // Always empty!
```

### Mistake 2: Checking Too Soon
```typescript
// ✗ WRONG - CHUM needs time to sync after access is granted
connectionsModel.pairing.onPairingSuccess(async (...) => {
    await trustPairingKeys(...);
});

await connectionsModel.pairing.connectUsingInvitation(invitation);
await wait(1000); // Not enough time!
const contacts = await leuteModel.others(); // Might be empty
```

### Mistake 3: Setting acceptUnknownPersons: true
```typescript
// ⚠ WORKS but not recommended for production
new ConnectionsModel(leuteModel, {
    acceptUnknownPersons: true  // Accepts anyone without verification
});
```

## Correct Pattern

```typescript
// 1. Set up access rights handler FIRST
connectionsModel.pairing.onPairingSuccess(trustPairingKeys);

// 2. Perform pairing
await connectionsModel.pairing.connectUsingInvitation(invitation);

// 3. Wait for CHUM sync (typically 2-5 seconds)
await new Promise(resolve => setTimeout(resolve, 5000));

// 4. Verify contacts synced
const contacts = await leuteModel.others();
if (contacts.length === 0) {
    throw new Error('Contact sync failed');
}
```

## Debugging

Enable connection logging to see what's happening:

```typescript
import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';
const MessageBus = createMessageBus('debug');

MessageBus.onLog((message) => {
    console.log('[ONE]', message);
});
```

Look for:
- `onPairingSuccess` firing
- `CHUM` protocol starting
- Person objects being requested/received
- Access denied errors
