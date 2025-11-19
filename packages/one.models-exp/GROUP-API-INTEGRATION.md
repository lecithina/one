# GroupApi Integration - Summary

## What Was Done

### 1. Created GroupApi Sub-API

**File**: `/Users/gecko/src/lama/packages/models-exp/src/api/subApis/GroupApi.ts`

A new sub-API has been created that provides reusable high-level operations for group management and attestation:

**Key Methods:**
- `createGroup(groupName, members, attestGroup)` - Create a group with optional attestation certificate
- `getGroupByName(groupName)` - Retrieve a group by its internal name
- `getGroupById(groupIdHash)` - Retrieve a group by ID hash
- `addMembersToGroup(groupModel, newMembers)` - Add members to an existing group
- `removeMembersFromGroup(groupModel, membersToRemove)` - Remove members from a group
- `attestGroup(groupIdHash, issuer)` - Create an AffirmationCertificate for a group
- `isGroupAttested(groupIdHash)` - Check if a group has an attestation certificate
- `getGroupMembers(groupModel)` - Get all members of a group
- `updateGroupProfile(groupModel, name, picture)` - Update group name and/or picture

### 2. Integrated with ONE API

**File**: `/Users/gecko/src/lama/packages/models-exp/src/api/One.ts`

The GroupApi has been integrated into the main ONE API class following the established lazy-loading pattern:

```typescript
import GroupApi from './subApis/GroupApi.js';

export default class One implements OneApi {
    private api: {
        // ... other APIs
        groupApi?: GroupApi;
    } = {};

    public group(): GroupApi {
        this.models.state.assertCurrentState('Initialised');
        if (this.api.groupApi === undefined) {
            this.api.groupApi = new GroupApi(this, this.models);
        }
        return this.api.groupApi;
    }
}
```

### 3. Built and Compiled

The TypeScript code has been successfully compiled to JavaScript in `/Users/gecko/src/lama/packages/models-exp/lib/`

## Usage Examples

### Basic Usage with ONE API

```javascript
import One from '@refinio/models-exp';

// Initialize ONE API
const oneApi = new One({
    commServerUrl: 'ws://localhost:8100',
    connectionsModelConfig: {
        acceptIncomingConnections: true,
        acceptUnknownInstances: true,
        acceptUnknownPersons: false,
        allowPairing: true
    }
});

await oneApi.init();

// Get person IDs
const myId = await oneApi.leute().getMyMainIdentity();
const others = await oneApi.leute().getOthers();

// Create a group with attestation
const { groupModel, groupIdHash, certificateHash, signatureHash, licenseHash } =
    await oneApi.group().createGroup(
        'My Test Group',
        [myId, ...others.map(p => p.mainIdentity())],
        true  // Create attestation certificate
    );

console.log('Group created:', groupIdHash);
console.log('Certificate:', certificateHash);
console.log('Signature:', signatureHash);
console.log('License:', licenseHash);

// Check if group is attested
const isAttested = await oneApi.group().isGroupAttested(groupIdHash);
console.log('Group attested:', isAttested);

// Get group members
const members = oneApi.group().getGroupMembers(groupModel);
console.log('Members:', members);
```

### Creating an Attestation for an Existing Group

```javascript
// Attest an existing group
const { certificateHash, signatureHash, licenseHash } =
    await oneApi.group().attestGroup(existingGroupIdHash);

console.log('Group attested with:');
console.log('  Certificate:', certificateHash);
console.log('  Signature:', signatureHash);
console.log('  License:', licenseHash);
```

### Managing Group Membership

```javascript
// Get group by name
const groupModel = await oneApi.group().getGroupByName('My Test Group');

// Add new members
await oneApi.group().addMembersToGroup(groupModel, [newPersonId1, newPersonId2]);

// Remove members
await oneApi.group().removeMembersFromGroup(groupModel, [oldPersonId]);

// Update group profile
await oneApi.group().updateGroupProfile(groupModel, 'Updated Group Name', pictureBuffer);
```

## Architecture Pattern

The GroupApi follows the established ONE API architecture pattern:

1. **Lazy Loading**: Sub-APIs are only instantiated when first accessed
2. **Delegation**: API methods delegate to underlying models (GroupModel, TrustedKeysManager)
3. **High-Level Abstractions**: Complex operations are wrapped in simple, reusable methods
4. **Type Safety**: Full TypeScript typing with branded types (SHA256Hash, SHA256IdHash)

## Integration with Existing Code

### TrustedKeysManager

The GroupApi leverages the existing `TrustedKeysManager` for certificate operations:

```javascript
// Under the hood, this uses:
await this.models.getLeuteModel().trust.certify(
    'AffirmationCertificate',
    {data: groupIdHash},
    issuer
);
```

### GroupModel

The GroupApi wraps the existing `GroupModel` for group operations:

```javascript
// Uses GroupModel.constructWithNewGroup()
// Uses groupModel.saveAndLoad()
// Provides convenient member management
```

### ChatApi

Group chat functionality can be combined with GroupApi:

```javascript
// Create group
const { groupModel } = await oneApi.group().createGroup('Chat Group', members, true);

// Create topic for group chat
const topicId = groupModel.name;  // Use group name as topic ID
await oneApi.chat().sendMessage(topicId, 'Hello group!');
```

## Benefits of This Integration

1. **Reusability**: GroupApi methods can be used across different parts of the application
2. **Consistency**: Follows the same pattern as ChatApi, TrustApi, LeuteApi, etc.
3. **Maintainability**: Centralized group logic in one place
4. **Type Safety**: Full TypeScript support with proper branded types
5. **Testability**: Easy to mock and test in isolation
6. **Documentation**: Clear API surface with TSDoc comments

## What's Not Included (Pairing/Connections)

The current worker still uses direct model access for pairing operations because:
1. Pairing operations are specific to ConnectionsModel
2. These operations are not yet abstracted in a high-level API
3. Connection management is lower-level infrastructure

If needed, a ConnectionsApi could be created following the same pattern to provide:
- `createInvitation()`
- `acceptInvitation(invitation)`
- `getPairedDevices()`
- etc.

## Next Steps for Full Integration

To fully integrate the worker with ONE API:

1. **Create ConnectionsApi** (if needed):
   - Wrap pairing operations
   - Provide high-level connection management

2. **Refactor Worker**: Replace direct model calls with ONE API calls

3. **Extend ChatApi** (if needed):
   - Add group-specific chat methods
   - Integrate with GroupApi for group chat topics

4. **Add Channel Operations to GroupApi** (if needed):
   - `shareGroupWithMembers()` - Post group to CHUM channels
   - `shareCertificatesWithMembers()` - Post certificates via CHUM

## Summary

The GroupApi provides a clean, reusable interface for group management and attestation that:
- ✅ Is integrated into the ONE API architecture
- ✅ Follows established patterns (ChatApi, TrustApi, etc.)
- ✅ Wraps GroupModel and TrustedKeysManager
- ✅ Provides high-level abstractions for common operations
- ✅ Is fully compiled and ready to use

The worker can now be gradually refactored to use these API methods instead of directly calling one.core storage functions.
