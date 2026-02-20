/**
 * GroupChatPlan - Platform-agnostic group chat initialization with certificate-based access
 *
 * Implements the 5-phase group chat establishment protocol:
 * 1. P2P connections must exist FIRST (prerequisite)
 * 2. Group creation with attestation certificate
 * 3. Certificate distribution via P2P CHUM
 * 4. Group object distribution via CHUM with object filter validation
 * 5. Group chat communication via per-participant channels
 *
 * CRITICAL: P2P connections are the foundation for group chats.
 * - P2P channels = certificate distribution network
 * - No P2P connection = no certificate delivery = group object rejected
 * - MUST establish P2P connections BEFORE creating group
 *
 * See: connection.core/docs/GROUP-CHAT-CERTIFICATE-FLOW.md
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person, Group, HashGroup } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * Dependencies injected from platform for group chat operations
 */
export interface GroupChatPlanDependencies {
  // ONE.core storage functions
  storeVersionedObject: (obj: any) => Promise<{ hash: SHA256Hash<any> }>;
  storeUnversionedObject: (obj: any) => Promise<{ hash: SHA256Hash<any> }>;
  getObjectByIdHash: (idHash: SHA256IdHash<any>) => Promise<any>;
  getObjectByHash: (hash: SHA256Hash<any>) => Promise<any>;
  calculateIdHashOfObj: (obj: any) => Promise<SHA256IdHash<any>>;

  // Access control
  grantReadAccess: (hash: SHA256Hash<any> | SHA256IdHash<any>, personId: SHA256IdHash<Person>) => Promise<void>;

  // Trust/certificate management
  leuteModel: {
    myMainIdentity: () => Promise<SHA256IdHash<Person>>;
    others: () => Promise<SHA256IdHash<Person>[]>;
    trust: {
      certify: (certType: string, params: any) => Promise<{
        certificate: { hash: SHA256Hash<any> };
        signature: { hash: SHA256Hash<any> };
        license: { hash: SHA256Hash<any> };
      }>;
      isAffirmedBy: (hash: SHA256IdHash<any>, affirmerId: SHA256IdHash<Person>) => Promise<boolean>;
      affirmedBy: (hash: SHA256IdHash<any>) => Promise<SHA256IdHash<Person>[]>;
      refreshCaches: () => Promise<void>;
    };
  };

  // Channel management for group chat
  channelManager: {
    getOrCreateChannel: (channelId: string, owner: SHA256IdHash<Person> | null) => Promise<any>;
    postToChannel: (topicId: string, message: any, owner?: SHA256IdHash<Person>) => Promise<void>;
  };
}

/**
 * Result from group creation
 */
export interface CreateGroupResult {
  /** Hash of the HashGroup object (unversioned, contains member list) */
  hashGroupHash: SHA256Hash<any>;

  /** Hash of the Group object (versioned) */
  groupHash: SHA256Hash<any>;

  /** ID hash of the Group object (for updates) */
  groupIdHash: SHA256IdHash<any>;

  /** Hash of the AffirmationCertificate */
  certificateHash: SHA256Hash<any>;

  /** Hash of the Signature */
  signatureHash: SHA256Hash<any>;

  /** Hash of the License */
  licenseHash: SHA256Hash<any>;
}

/**
 * Options for initializing group chat
 */
export interface InitializeGroupChatOptions {
  /** Name of the group */
  groupName: string;

  /** Person IDs of all members (including creator) */
  memberPersonIds: SHA256IdHash<Person>[];

  /** Topic ID for the group chat (generated if not provided) */
  topicId?: string;

  /** Send welcome message after creation (default: true) */
  sendWelcomeMessage?: boolean;
}

/**
 * Result from group chat initialization
 */
export interface InitializeGroupChatResult {
  /** Group metadata */
  group: CreateGroupResult;

  /** Topic ID for the chat */
  topicId: string;

  /** Whether certificate distribution is complete */
  certificateDistributed: boolean;
}

/**
 * Options for joining an existing group chat
 */
export interface JoinGroupChatOptions {
  /** Group ID hash to join */
  groupIdHash: SHA256IdHash<any>;

  /** Topic ID for the group chat */
  topicId: string;

  /** Wait for group to sync before returning (default: true) */
  waitForSync?: boolean;

  /** Timeout for sync in milliseconds (default: 15000) */
  syncTimeout?: number;
}

/**
 * Result from joining group chat
 */
export interface JoinGroupChatResult {
  /** Whether group object is present */
  hasGroup: boolean;

  /** Group object (if synced) */
  group?: any;

  /** Topic ID */
  topicId: string;
}

/**
 * GroupChatPlan - Manages group chat lifecycle with certificate-based security
 */
export class GroupChatPlan {
  private deps: GroupChatPlanDependencies;

  constructor(deps: GroupChatPlanDependencies) {
    this.deps = deps;
  }

  /**
   * Create group with attestation certificate
   *
   * Phase 2 of group chat establishment:
   * - Creates Group referencing provided HashGroup
   * - Generates AffirmationCertificate
   * - Does NOT distribute yet (CHUM handles distribution via access grants)
   *
   * @param groupName - Name of the group
   * @param hashGroupHash - Hash of the HashGroup containing member list
   * @returns Group metadata and certificate hashes
   */
  async createGroup(
    groupName: string,
    hashGroupHash: SHA256Hash<HashGroup<Person>>
  ): Promise<CreateGroupResult> {
    console.log(`[GroupChatPlan] Creating group "${groupName}" with HashGroup ${hashGroupHash.substring(0, 8)}...`);

    // Step 1: Create Group (versioned, references HashGroup via participants field)
    // Note: hashGroup field is required for backward compatibility
    const group: Omit<Group, '$versionHash$'> = {
      $type$: 'Group',
      name: groupName,
      hashGroup: hashGroupHash,
      participants: hashGroupHash
    };

    const groupResult = await this.deps.storeVersionedObject(group);
    const groupHash = groupResult.hash;
    const groupIdHash = await this.deps.calculateIdHashOfObj(group);

    console.log(`[GroupChatPlan] Created Group: ${groupIdHash.substring(0, 8)}...`);

    // Step 2: Create AffirmationCertificate
    const certResult = await this.deps.leuteModel.trust.certify('AffirmationCertificate', {
      data: groupIdHash
    });

    console.log(
      `[GroupChatPlan] Created AffirmationCertificate: cert=${certResult.certificate.hash.substring(0, 8)}, ` +
      `sig=${certResult.signature.hash.substring(0, 8)}, ` +
      `lic=${certResult.license.hash.substring(0, 8)}`
    );

    return {
      hashGroupHash,
      groupHash,
      groupIdHash,
      certificateHash: certResult.certificate.hash,
      signatureHash: certResult.signature.hash,
      licenseHash: certResult.license.hash
    };
  }

  /**
   * Get participants of a group
   *
   * Reads from the new `participants` field if present, falls back to old `person` field
   * for backward compatibility with existing groups.
   *
   * @param groupIdHash - ID hash of the Group
   * @returns Array of Person ID hashes for all group participants
   */
  async getGroupParticipants(groupIdHash: SHA256IdHash<Group>): Promise<SHA256IdHash<Person>[]> {
    const group = await this.deps.getObjectByIdHash(groupIdHash) as Group;

    // New-style groups: read from participants HashGroup reference
    if (group.participants) {
      const hashGroup = await this.deps.getObjectByHash(group.participants) as HashGroup<Person>;
      return Array.from(hashGroup.person || new Set());
    }

    // Fallback: try old hashGroup field
    if (group.hashGroup) {
      const hashGroup = await this.deps.getObjectByHash(group.hashGroup) as HashGroup<Person>;
      return Array.from(hashGroup.person || new Set());
    }

    // No participants found
    return [];
  }

  /**
   * Distribute group and certificate to all members
   *
   * @deprecated CHUM handles distribution automatically via access grants.
   * Use access grants on HashGroup instead of calling this method directly.
   *
   * Phase 3 of group chat establishment:
   * - Grants access to HashGroup, Group, and Certificate
   * - Certificate syncs via P2P CHUM channels
   * - Group syncs after certificates arrive
   *
   * @param result - Result from createGroup()
   * @param memberPersonIds - All members to grant access
   */
  async distributeGroup(
    result: CreateGroupResult,
    memberPersonIds: SHA256IdHash<Person>[]
  ): Promise<void> {
    console.warn('[GroupChatPlan] distributeGroup is deprecated - CHUM handles distribution via access grants');
    console.log(`[GroupChatPlan] Granting access to ${memberPersonIds.length} members...`);

    // Grant access to all three objects for each member
    for (const personId of memberPersonIds) {
      // HashGroup (unversioned)
      await this.deps.grantReadAccess(result.hashGroupHash, personId);

      // Group (versioned)
      await this.deps.grantReadAccess(result.groupIdHash, personId);

      // Certificate (enables object filter validation)
      await this.deps.grantReadAccess(result.certificateHash, personId);

      console.log(`[GroupChatPlan] Granted access to ${personId.substring(0, 8)}...`);
    }

    console.log('[GroupChatPlan] Access granted - certificate distribution via P2P CHUM will begin automatically');
  }

  /**
   * Wait for group to sync to local storage
   *
   * Polls for group object with timeout. Used by non-creators after certificate arrives.
   *
   * @param groupIdHash - Group ID hash to wait for
   * @param timeoutMs - Maximum wait time (default: 15000ms)
   * @returns Whether group is present
   */
  async waitForGroupSync(
    groupIdHash: SHA256IdHash<any>,
    timeoutMs: number = 15000
  ): Promise<boolean> {
    console.log(`[GroupChatPlan] Waiting for group ${groupIdHash.substring(0, 8)}... to sync (timeout: ${timeoutMs}ms)...`);

    const startTime = Date.now();
    const pollInterval = 500;

    while (Date.now() - startTime < timeoutMs) {
      try {
        const group = await this.deps.getObjectByIdHash(groupIdHash);
        if (group) {
          console.log(`[GroupChatPlan] Group synced successfully`);
          return true;
        }
      } catch (error) {
        // Group not found yet, continue polling
      }

      await new Promise(resolve => setTimeout(resolve, pollInterval));
    }

    console.log(`[GroupChatPlan] Timeout waiting for group sync after ${timeoutMs}ms`);
    return false;
  }

  /**
   * Initialize complete group chat
   *
   * High-level method that orchestrates the full group chat setup:
   * - Creates HashGroup with member list
   * - Creates group with attestation
   * - Grants access via HashGroup (CHUM handles distribution)
   * - Sets up topic and channels
   * - Optionally sends welcome message
   *
   * Prerequisites: P2P connections must already exist between all members
   *
   * @param options - Group chat initialization options
   * @returns Group metadata and topic info
   */
  async initializeGroupChat(options: InitializeGroupChatOptions): Promise<InitializeGroupChatResult> {
    const { groupName, memberPersonIds, topicId, sendWelcomeMessage = true } = options;

    console.log(`[GroupChatPlan] Initializing group chat "${groupName}"...`);

    // Validate prerequisites
    const myId = await this.deps.leuteModel.myMainIdentity();
    if (!memberPersonIds.includes(myId)) {
      throw new Error('Creator must be included in member list');
    }

    // Step 1: Create HashGroup (unversioned, contains member list)
    const hashGroup: HashGroup<Person> = {
      $type$: 'HashGroup',
      person: new Set(memberPersonIds)
    };
    const hashGroupResult = await this.deps.storeUnversionedObject(hashGroup);
    const hashGroupHash = hashGroupResult.hash as SHA256Hash<HashGroup<Person>>;

    // Grant access to the HashGroup object itself so it can sync via CHUM
    const {createAccess} = await import('@refinio/one.core-exp/lib/access.js');
    const {SET_ACCESS_MODE} = await import('@refinio/one.core-exp/lib/storage-base-common.js');
    await createAccess([{
      object: hashGroupHash,
      person: [],
      hashGroup: [hashGroupHash],
      mode: SET_ACCESS_MODE.ADD
    }]);

    console.log(`[GroupChatPlan] Created HashGroup: ${hashGroupHash.substring(0, 8)}...`);

    // Phase 2: Create group with attestation
    const groupResult = await this.createGroup(groupName, hashGroupHash);

    // Phase 3: Grant access via HashGroup - CHUM handles distribution automatically
    // Note: distributeGroup is deprecated, using direct access grants instead
    await this.distributeGroup(groupResult, memberPersonIds);

    // Phase 5: Create topic and channels
    const finalTopicId = topicId || `group-chat-${groupResult.groupIdHash.substring(0, 16)}`;

    // Create channel for the creator (owner = myId)
    await this.deps.channelManager.getOrCreateChannel(finalTopicId, myId);

    console.log(`[GroupChatPlan] Created group chat channel (topic: ${finalTopicId}, owner: ${myId.substring(0, 8)}...)`);

    // Send welcome message if requested
    if (sendWelcomeMessage) {
      const welcomeMessage = {
        $type$: 'TopicMessage',
        content: `Group chat "${groupName}" created with ${memberPersonIds.length} members`,
        timestamp: Date.now()
      };

      await this.deps.channelManager.postToChannel(finalTopicId, welcomeMessage, myId);
      console.log(`[GroupChatPlan] Sent welcome message to group`);
    }

    console.log(`[GroupChatPlan] Group chat initialized successfully`);

    return {
      group: groupResult,
      topicId: finalTopicId,
      certificateDistributed: true
    };
  }

  /**
   * Join an existing group chat
   *
   * Called by non-creator members after receiving group invitation.
   * Prerequisites:
   * - P2P connection with creator exists
   * - Certificate has synced via P2P CHUM
   * - Group object has synced and passed object filter validation
   *
   * @param options - Join options
   * @returns Join result with group info
   */
  async joinGroupChat(options: JoinGroupChatOptions): Promise<JoinGroupChatResult> {
    const {
      groupIdHash,
      topicId,
      waitForSync = true,
      syncTimeout = 15000
    } = options;

    console.log(`[GroupChatPlan] Joining group chat (group: ${groupIdHash.substring(0, 8)}...)...`);

    // Wait for group to sync if requested
    if (waitForSync) {
      const synced = await this.waitForGroupSync(groupIdHash, syncTimeout);
      if (!synced) {
        throw new Error(`Group did not sync within ${syncTimeout}ms - check P2P connections and certificates`);
      }
    }

    // Get group object
    let group;
    try {
      group = await this.deps.getObjectByIdHash(groupIdHash);
    } catch (error) {
      throw new Error('Group object not found - ensure P2P connection and certificate are present');
    }

    // Get my identity
    const myId = await this.deps.leuteModel.myMainIdentity();

    // Create channel for this member (owner = myId)
    await this.deps.channelManager.getOrCreateChannel(topicId, myId);

    console.log(`[GroupChatPlan] Joined group chat (topic: ${topicId}, owner: ${myId.substring(0, 8)}...)`);

    return {
      hasGroup: true,
      group,
      topicId
    };
  }

  /**
   * Validate group certificate
   *
   * Checks if a group is affirmed by a trusted person. This is the same logic
   * used by the object filter during CHUM sync.
   *
   * @param groupIdHash - Group ID hash to validate
   * @returns Whether group has valid certificate from trusted contact
   */
  async validateGroupCertificate(groupIdHash: SHA256IdHash<any>): Promise<boolean> {
    try {
      // Get trusted people (me + all contacts)
      const knownPeople = await this.deps.leuteModel.others();
      const myId = await this.deps.leuteModel.myMainIdentity();
      const trustedPeople = [myId, ...knownPeople];

      // Check if Group is affirmed by any trusted person
      const affirmedBy = await this.deps.leuteModel.trust.affirmedBy(groupIdHash);

      if (affirmedBy.length === 0) {
        return false;
      }

      for (const affirmerId of affirmedBy) {
        if (trustedPeople.includes(affirmerId)) {
          const isAffirmed = await this.deps.leuteModel.trust.isAffirmedBy(groupIdHash, affirmerId);
          if (isAffirmed) {
            return true;
          }
        }
      }

      return false;
    } catch (error) {
      console.error('[GroupChatPlan] Error validating certificate:', error);
      return false;
    }
  }

  /**
   * Check if group has synced to local storage
   *
   * @param groupIdHash - Group ID hash to check
   * @returns Whether group is present
   */
  async hasGroup(groupIdHash: SHA256IdHash<any>): Promise<boolean> {
    try {
      const group = await this.deps.getObjectByIdHash(groupIdHash);
      return !!group;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get group object
   *
   * @param groupIdHash - Group ID hash
   * @returns Group object or null if not found
   */
  async getGroup(groupIdHash: SHA256IdHash<any>): Promise<any | null> {
    try {
      return await this.deps.getObjectByIdHash(groupIdHash);
    } catch (error) {
      return null;
    }
  }
}
