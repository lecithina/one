/**
 * Pairing Plan
 *
 * Platform-agnostic business logic for handling pairing completion.
 * Differentiates between P2P and group chat invitations based on received objects.
 */
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';

export interface PairingContext {
  leuteModel: any;
  topicModel: any;
  channelManager: any;
  localPersonId: string;
  remotePersonId: string;
  initiatedLocally: boolean;
}

export interface PairingResult {
  type: 'p2p' | 'group';
  topicRoom: any;
  channelId: string;
}

/**
 * Detect invitation type by checking for Group/GroupMember objects
 *
 * Group chat indicators:
 * - Group object exists for this connection
 * - GroupMember certificates received
 * - Multiple participants expected
 *
 * P2P indicators:
 * - No Group object
 * - Only 2 participants
 */
export async function detectInvitationType(
  context: PairingContext
): Promise<'p2p' | 'group'> {
  const { leuteModel, remotePersonId, localPersonId } = context;

  console.log('[PairingPlan] 🔍 Detecting invitation type...');

  // Check if we have any Group objects that include the remote person
  try {
    // Query for Group objects that might have been received via CHUM
    const groups = await leuteModel.getGroups?.();

    if (groups && groups.length > 0) {
      // Check if any group contains both local and remote person
      for (const group of groups) {
        const members = group.members || [];
        const hasLocal = members.some((m: string) => m === localPersonId);
        const hasRemote = members.some((m: string) => m === remotePersonId);

        if (hasLocal && hasRemote && members.length > 2) {
          console.log('[PairingPlan] ✅ Group invitation detected:',{
            groupId: group.id?.substring(0, 8),
            memberCount: members.length
          });
          return 'group';
        }
      }
    }
  } catch (error) {
    console.log('[PairingPlan] Could not query groups:', error);
  }

  // Default to P2P if no group indicators found
  console.log('[PairingPlan] ✅ P2P invitation detected (2 participants)');
  return 'p2p';
}

/**
 * Handle pairing completion - route to P2P or group topic creation
 */
export async function handlePairingCompletion(
  context: PairingContext
): Promise<PairingResult> {
  console.log('[PairingPlan] 🤝 Handling pairing completion...');
  console.log('[PairingPlan]   Local:', context.localPersonId?.substring(0, 8));
  console.log('[PairingPlan]   Remote:', context.remotePersonId?.substring(0, 8));
  console.log('[PairingPlan]   Initiated locally:', context.initiatedLocally);

  // Detect invitation type
  const invitationType = await detectInvitationType(context);

  if (invitationType === 'group') {
    return await handleGroupInvitation(context);
  } else {
    return await handleP2PInvitation(context);
  }
}

/**
 * Wait for a channel to have a head pointer (indicating creator has posted init).
 *
 * This prevents the race condition where both sides post init concurrently,
 * creating independent version branches that don't merge correctly.
 *
 * @param channelManager - The ChannelManager instance
 * @param channelInfoIdHash - The channel ID hash to wait for
 * @param timeoutMs - Maximum time to wait (default 30s)
 */
async function waitForChannelHead(
  channelManager: any,
  channelInfoIdHash: string,
  timeoutMs: number = 30000
): Promise<void> {
  // Check if already exists with head
  const cached = channelManager.channelInfoCache?.get(channelInfoIdHash);
  if (cached?.head) {
    console.log('[PairingPlan] ✅ Channel already has head, no wait needed');
    return;
  }

  console.log('[PairingPlan] ⏳ Waiting for creator channel to sync...');

  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      unsubscribe();
      reject(new Error(`Timeout waiting for channel ${channelInfoIdHash.substring(0, 8)} to sync`));
    }, timeoutMs);

    const unsubscribe = channelManager.onUpdated.listen((idHash: string) => {
      if (idHash === channelInfoIdHash) {
        const info = channelManager.channelInfoCache?.get(idHash);
        if (info?.head) {
          clearTimeout(timeout);
          unsubscribe();
          console.log('[PairingPlan] ✅ Creator channel synced with head:', info.head.substring(0, 8));
          resolve();
        }
      }
    });

    // Also check immediately after subscribing (in case it arrived between checks)
    const nowCached = channelManager.channelInfoCache?.get(channelInfoIdHash);
    if (nowCached?.head) {
      clearTimeout(timeout);
      unsubscribe();
      console.log('[PairingPlan] ✅ Channel head found after subscribe');
      resolve();
    }
  });
}

/**
 * Handle P2P invitation - create P2P topic with owner-specific channels
 *
 * P2P topics use HashGroup-based IDs (content-addressed participant hash):
 * - topicId = participantsHash (HashGroup of sorted participant IDs)
 * - Each participant has their OWN channel (owner is part of channel identity)
 *
 * With owner as part of ChannelInfo identity:
 * - Creator's channelIdHash = hash(participants + discriminator + creatorId)
 * - Acceptor's channelIdHash = hash(participants + discriminator + acceptorId)
 * - These are DIFFERENT channels that get merged during read
 *
 * BOTH sides create the topic independently. This is safe because:
 * - Topic IDs are deterministic (HashGroup is content-addressed)
 * - Same participants always produce the same participantsHash
 * - createP2PTopic is idempotent (returns existing if found)
 *
 * FLOW:
 * - Creator (initiatedLocally=false): Posts init to their owner channel immediately
 * - Acceptor (initiatedLocally=true): Waits for creator's channel to sync, then posts to their own
 */
async function handleP2PInvitation(
  context: PairingContext
): Promise<PairingResult> {
  const { topicModel, channelManager, localPersonId, remotePersonId, initiatedLocally } = context;

  console.log('[PairingPlan]   Local:', localPersonId?.substring?.(0, 8));
  console.log('[PairingPlan]   Remote:', remotePersonId?.substring?.(0, 8));
  console.log('[PairingPlan]   Role:', initiatedLocally ? 'ACCEPTOR' : 'CREATOR');

  // Both sides create the topic - it's idempotent
  // This avoids timing issues since onPairingSuccess fires before CHUM starts
  console.log('[PairingPlan] 💬 Creating P2P topic...');

  // TopicModel.createP2PTopic returns Topic with HashGroup-based ID
  const topic = await topicModel.createP2PTopic(
    [localPersonId, remotePersonId]
  );

  // Calculate topic ID hash from Topic object
  const topicId = await calculateIdHashOfObj(topic);
  const topicDisplayName = topic.displayName ?? topic.originalName ?? topicId.substring(0, 16);

  console.log('[PairingPlan] ✅ P2P topic created:', topicId.substring(0, 16) + '...');
  console.log('[PairingPlan]   Topic channel:', topic.channel?.substring?.(0, 16) || 'N/A');
  console.log('[PairingPlan]   Topic name:', topicDisplayName);

  // Grant access to both participants for CHUM sync
  // Both sides create their own IdAccess - CHUM syncs these bidirectionally
  console.log('[PairingPlan] 🔓 Granting P2P channel access...');
  await topicModel.addPersonsToTopic([localPersonId, remotePersonId], topic);
  console.log('[PairingPlan] ✅ Access granted to both participants');

  // Enter the topic room using the topic's HashGroup-based ID
  const topicRoom = await topicModel.enterTopicRoom(topicId);

  // With owner as part of ChannelInfo identity, each participant has their own channel.
  // Calculate the creator's channel ID hash (creator = the one who made the invitation)
  // - For CREATOR (initiatedLocally=false): creator is self (localPersonId)
  // - For ACCEPTOR (initiatedLocally=true): creator is remote (remotePersonId)
  const creatorPersonId = initiatedLocally ? remotePersonId : localPersonId;

  console.log('[PairingPlan] 🔑 Channel identity calculation:');
  console.log('[PairingPlan]   participants:', topic.participants?.substring?.(0, 16));
  console.log('[PairingPlan]   creatorPersonId:', creatorPersonId?.substring?.(0, 16));
  console.log('[PairingPlan]   localPersonId:', localPersonId?.substring?.(0, 16));

  // Calculate creator's channelIdHash to wait for
  // Use ChannelManager helper to ensure consistent hash calculation (includes owner)
  const creatorChannelIdHash = await ChannelManager.calculateChannelInfoIdHash(
    topic.participants,
    creatorPersonId as SHA256IdHash<Person>,
    topic.originalName  // discriminator for P2P is undefined
  );
  console.log('[PairingPlan] Creator channel idHash:', creatorChannelIdHash.substring(0, 16));

  // Calculate own channel idHash for debugging
  const ownChannelIdHash = await ChannelManager.calculateChannelInfoIdHash(
    topic.participants,
    localPersonId as SHA256IdHash<Person>,
    topic.originalName
  );
  console.log('[PairingPlan] Own channel idHash:', ownChannelIdHash.substring(0, 16));

  if (initiatedLocally) {
    // ACCEPTOR: Wait for creator's channel to sync before posting own
    console.log('[PairingPlan] 📥 Acceptor waiting for creator channel...');
    try {
      await waitForChannelHead(channelManager, creatorChannelIdHash, 30000);
      console.log('[PairingPlan] ✅ Creator channel synced, acceptor can proceed');
    } catch (error) {
      // If timeout, log but continue - creator might not have posted yet
      console.warn('[PairingPlan] ⚠️ Timeout waiting for creator channel:', error);
    }
  }

  // Post init message to OWN channel (owner = localPersonId)
  console.log('[PairingPlan] 📨 Posting init message to own channel...');
  try {
    await channelManager.postToChannel(
      topic.participants,  // participantsHash
      {
        $type$: 'ChannelInit',
        sender: localPersonId
      },
      localPersonId,  // channelOwner: each participant posts to their OWN channel
      undefined,      // timestamp (use default)
      localPersonId   // author: who is posting this message
    );
    console.log('[PairingPlan] ✅ Own channel activated with init message');
  } catch (error) {
    // Log but don't fail - channel might already have messages
    console.log('[PairingPlan] ⚠️ Could not post init message (may already exist):', error);
  }

  console.log('[PairingPlan] ✅ P2P topic ready');

  return {
    type: 'p2p',
    topicRoom,
    channelId: topicId  // For P2P topics, channelId = participantsHash
  };
}

/**
 * Handle group invitation - create owned channel with group access
 */
async function handleGroupInvitation(
  context: PairingContext
): Promise<PairingResult> {
  const { topicModel, channelManager, localPersonId, remotePersonId } = context;

  console.log('[PairingPlan] 👥 Creating group topic...');

  // For group chats, we need to:
  // 1. Get the group that was received via CHUM
  // 2. Create our owned channel with group access
  // 3. Create topic with group participants

  // This will be implemented when we have the group chat creation flow
  throw new Error('Group chat invitations not yet implemented');
}
