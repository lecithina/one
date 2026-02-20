// packages/lama.core/modules/IndexModule.ts
/**
 * IndexModule - Dimensional indexing for core data types
 *
 * Provides O(1) lookups for contacts and topics, replacing the
 * O(N) load-all-then-filter patterns across the codebase.
 *
 * Supplies: ContactDimension, TopicDimension
 * Demands: LeuteModel, TopicModel, ChannelManager
 */
import type { Module } from '@refinio/api';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type { Topic } from '@refinio/one.models-exp/lib/recipes/ChatRecipes.js';
import type { HashGroup, Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { Someone } from '@refinio/one.models-exp/lib/recipes/Leute/Someone.js';
import { objectEvents } from '@refinio/one.models-exp/lib/misc/ObjectEventDispatcher.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { getObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import { getIdObject, getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { ChannelInfo } from '@refinio/one.models-exp/lib/recipes/ChannelRecipes.js';
import SomeoneModel from '@refinio/one.models-exp/lib/models/Leute/SomeoneModel.js';

import { ContactDimension } from '../dimensions/ContactDimension.js';
import { TopicDimension } from '../dimensions/TopicDimension.js';
import { MessageDimension } from '../dimensions/MessageDimension.js';
import { DimensionStateManager } from '@refinio/cube.core';
import { createOneCoreStorageAdapter } from '../utils/dimensionStorage.js';

/**
 * IndexModule - Dimensional indexing for core data types
 *
 * Supplies: ContactDimension, TopicDimension
 * Demands: LeuteModel, TopicModel, ChannelManager
 */
export class IndexModule implements Module {
  readonly name = 'IndexModule';

  static demands = [
    { targetType: 'LeuteModel', required: true },
    { targetType: 'TopicModel', required: true },
    { targetType: 'ChannelManager', required: true }
  ];

  static supplies = [
    { targetType: 'ContactDimension' },
    { targetType: 'TopicDimension' },
    { targetType: 'MessageDimension' }
  ];

  private deps: {
    leuteModel?: LeuteModel;
    topicModel?: TopicModel;
    channelManager?: ChannelManager;
  } = {};

  public contactDimension!: ContactDimension;
  public topicDimension!: TopicDimension;
  public messageDimension!: MessageDimension;

  // Own identity (to exclude from ContactDimension)
  private myPersonIdHash: string | undefined;

  // Dimension persistence
  private dimensionStateManager!: DimensionStateManager;
  private persistenceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly PERSISTENCE_THROTTLE_MS = 5000; // 5 seconds
  private eventUnsubscribers: Array<() => void> = [];

  async init(): Promise<void> {
    if (!this.hasRequiredDeps()) {
      throw new Error('IndexModule missing required dependencies');
    }

    console.log('[IndexModule] Initializing...');

    // Create dimensions
    this.contactDimension = new ContactDimension();
    this.topicDimension = new TopicDimension();
    this.messageDimension = new MessageDimension();

    // Initialize DimensionStateManager for persistence
    this.dimensionStateManager = new DimensionStateManager();
    await this.dimensionStateManager.init(createOneCoreStorageAdapter());
    this.dimensionStateManager.registerDimension(this.contactDimension);
    this.dimensionStateManager.registerDimension(this.topicDimension);
    this.dimensionStateManager.registerDimension(this.messageDimension);

    // Load persisted state
    const contactLoaded = await this.dimensionStateManager.loadLatest('contact');
    const topicLoaded = await this.dimensionStateManager.loadLatest('topic');
    const messageLoaded = await this.dimensionStateManager.loadLatest('message');

    if (contactLoaded) {
      console.log(`[IndexModule] Restored ContactDimension: ${this.contactDimension.getEntryCount()} contacts`);
    }
    if (topicLoaded) {
      console.log(`[IndexModule] Restored TopicDimension: ${this.topicDimension.getEntryCount()} topics`);
    }
    if (messageLoaded) {
      console.log(`[IndexModule] Restored MessageDimension: ${this.messageDimension.getEntryCount()} messages`);
    }

    // Cache own identity to exclude from ContactDimension
    try {
      const myIdentity = await this.deps.leuteModel!.myMainIdentity();
      this.myPersonIdHash = String(myIdentity);
    } catch {
      // May not be available yet on fresh instances
    }

    // Bootstrap if no persisted state (first run or state lost)
    if (!contactLoaded) {
      await this.bootstrapContacts();
    }
    if (!topicLoaded) {
      await this.bootstrapTopics();
    }
    if (!messageLoaded) {
      await this.bootstrapMessages();
    }

    // Set up throttled persistence callbacks
    this.contactDimension.setOnIndexedCallback(() => this.schedulePersistence());
    this.topicDimension.setOnIndexedCallback(() => this.schedulePersistence());
    this.messageDimension.setOnIndexedCallback(() => this.schedulePersistence());

    // Subscribe to object events for incremental updates
    this.subscribeToEvents();

    console.log(`[IndexModule] Initialized (${this.contactDimension.getEntryCount()} contacts, ${this.topicDimension.getEntryCount()} topics, ${this.messageDimension.getEntryCount()} messages)`);
  }

  /**
   * Bootstrap ContactDimension from LeuteModel (first run only)
   */
  private async bootstrapContacts(): Promise<void> {
    console.log('[IndexModule] Bootstrapping ContactDimension...');
    const leuteModel = this.deps.leuteModel!;

    try {
      const others = await leuteModel.others();
      for (const someone of others) {
        try {
          const personId = await someone.mainIdentity();
          const profile = await someone.mainProfile();
          const name = this.extractPersonName(profile) || 'Unknown';
          this.contactDimension.index(
            String(personId),
            String(someone.idHash),
            name
          );
        } catch (error) {
          console.warn('[IndexModule] Failed to index contact:', error);
        }
      }
      console.log(`[IndexModule] Bootstrapped ${this.contactDimension.getEntryCount()} contacts`);
    } catch (error) {
      console.error('[IndexModule] Contact bootstrap failed:', error);
    }
  }

  /**
   * Bootstrap TopicDimension from TopicModel (first run only)
   */
  private async bootstrapTopics(): Promise<void> {
    console.log('[IndexModule] Bootstrapping TopicDimension...');
    const topicModel = this.deps.topicModel!;
    const channelManager = this.deps.channelManager!;

    try {
      const allTopics = await topicModel.topics.all();
      for (const topic of allTopics) {
        try {
          const topicIdHash = String(await calculateIdHashOfObj(topic));
          const participantIds = await this.getParticipantIds(topic.participants);

          // topic.channel is SHA256IdHash<ChannelInfo> — the stable identity hash.
          // getObjectByIdHash loads the latest version and returns its content hash.
          const channelVersion = await getObjectByIdHash(topic.channel);

          this.topicDimension.index(
            topicIdHash,
            String(topic.channel),
            String(channelVersion.hash),
            topic.originalName || '',
            topic.displayName || topic.originalName || '',
            participantIds,
            (topic as any).source,
            String(topic.participants)
          );

          // Register all sibling channels (same participants+discriminator, different owner).
          // onUpdated fires with any sibling's IdHash — all must be in byChannelId.
          await this.registerSiblingChannels(topic.channel, topicIdHash, channelManager);
        } catch (error) {
          console.warn('[IndexModule] Failed to index topic:', error);
        }
      }
      console.log(`[IndexModule] Bootstrapped ${this.topicDimension.getEntryCount()} topics`);
    } catch (error) {
      console.error('[IndexModule] Topic bootstrap failed:', error);
    }
  }

  /**
   * Register all sibling channel ID hashes for a topic.
   *
   * A topic's channels share the same participants+discriminator but have
   * different owners. ChannelManager.onUpdated fires with the updated
   * channel's SHA256IdHash — we must have ALL of them in TopicDimension
   * so getByChannel() succeeds regardless of which participant posted.
   */
  private async registerSiblingChannels(
    channelIdHash: SHA256IdHash<ChannelInfo>,
    topicIdHash: string,
    channelManager: ChannelManager
  ): Promise<void> {
    // getIdObject returns only ID properties (participants, discriminator, owner)
    const channelId = await getIdObject(channelIdHash);
    const siblings = await channelManager.getMatchingChannelInfos({
      participants: channelId.participants,
      discriminator: channelId.discriminator
    });
    for (const sibling of siblings) {
      const siblingIdHash = String(await calculateIdHashOfObj(sibling));
      this.topicDimension.registerChannel(siblingIdHash, topicIdHash);
    }
  }

  /**
   * Bootstrap MessageDimension from channel entries (first run only).
   * Iterates all topics and indexes their channel entries (metadata only, no content loading).
   */
  private async bootstrapMessages(): Promise<void> {
    console.log('[IndexModule] Bootstrapping MessageDimension...');
    const topicModel = this.deps.topicModel!;

    try {
      const allTopics = await topicModel.topics.all();
      let totalIndexed = 0;

      for (const topic of allTopics) {
        try {
          const topicIdHashObj = await calculateIdHashOfObj(topic);
          const topicIdHash = String(topicIdHashObj);
          const topicRoom = await topicModel.enterTopicRoom(topicIdHashObj as any);
          // retrieveAllMessages returns ObjectData entries with metadata
          const allMessages = await topicRoom.retrieveAllMessages();

          for (const msg of allMessages) {
            const timestamp = msg.creationTime ? new Date(msg.creationTime).getTime() : 0;
            // msg.data.sender = ChatMessage sender (authoritative, always present)
            // msg.author = Signature issuer (optional metadata, often undefined)
            const authorId = String(msg.data?.sender || msg.author || '');
            const entryHash = String(msg.channelEntryHash || '');
            const dataHash = String(msg.dataHash || '');
            if (entryHash && dataHash) {
              this.messageDimension.index(topicIdHash, entryHash, dataHash, timestamp, authorId);
              totalIndexed++;
            }
          }
        } catch (error) {
          // Skip topics that can't be entered
          console.warn('[IndexModule] Failed to bootstrap messages for topic:', error);
        }
      }

      console.log(`[IndexModule] Bootstrapped ${totalIndexed} messages across ${allTopics.length} topics`);
    } catch (error) {
      console.error('[IndexModule] Message bootstrap failed:', error);
    }
  }

  /**
   * Subscribe to ONE.core object events for incremental updates
   */
  private subscribeToEvents(): void {
    const channelManager = this.deps.channelManager!;

    // Topic updates — index topic and register all sibling channels.
    // Register channel→topic mapping SYNCHRONOUSLY so channelManager.onUpdated
    // knows this is a topic channel and can waitForChannel() until index() completes.
    const topicUnsub = objectEvents.onNewVersion(
      async (result) => {
        try {
          const topic = result.obj as unknown as Topic;
          const topicIdHash = String(result.idHash);

          // Synchronous: mark this channel as belonging to a topic.
          // onUpdated checks byChannelId to decide wait vs skip.
          this.topicDimension.registerChannel(String(topic.channel), topicIdHash);

          const channelVersion = await getObjectByIdHash(topic.channel);
          const participantIds = await this.getParticipantIds(topic.participants);
          this.topicDimension.index(
            topicIdHash,
            String(topic.channel),
            String(channelVersion.hash),
            topic.originalName || '',
            topic.displayName || topic.originalName || '',
            participantIds,
            (topic as any).source,
            String(topic.participants)
          );

          await this.registerSiblingChannels(topic.channel, topicIdHash, channelManager);
        } catch (error) {
          console.warn('[IndexModule] Failed to update topic index:', error);
        }
      },
      'IndexModule: Topic index update',
      'Topic'
    );
    this.eventUnsubscribers.push(topicUnsub);

    // Someone updates (new contacts or identity changes)
    const someoneUnsub = objectEvents.onNewVersion(
      async (result) => {
        try {
          await this.indexSomeone(String(result.idHash));
        } catch (error) {
          console.warn('[IndexModule] Failed to update contact index from Someone:', error);
        }
      },
      'IndexModule: Contact index update (Someone)',
      'Someone'
    );
    this.eventUnsubscribers.push(someoneUnsub);

    // Profile updates (name changes) — re-index the owning contact
    // Raw Profile objects from objectEvents have unresolved SHA256Hash references
    // (personDescription: SHA256Hash[]), NOT resolved ProfileModel data (personDescriptions: PersonName[]).
    // So we re-index via indexSomeone() which loads the full SomeoneModel → ProfileModel chain.
    const profileUnsub = objectEvents.onNewVersion(
      async (result) => {
        try {
          const profile = result.obj as any;
          const personId = String(profile.personId);
          if (!personId) return;

          // Look up the Someone that owns this profile
          const entry = this.contactDimension.getByPersonId(personId);
          if (entry) {
            await this.indexSomeone(entry.someoneIdHash);
          }
        } catch (error) {
          console.warn('[IndexModule] Failed to update contact name from Profile:', error);
        }
      },
      'IndexModule: Contact name update (Profile)',
      'Profile'
    );
    this.eventUnsubscribers.push(profileUnsub);

    // Channel updates (new messages) - update topic lastActivity + index messages.
    // If the channel is registered (belongs to a topic) but the full TopicEntry
    // isn't ready yet, waitForChannel() waits for index() to complete.
    // Unknown channels are resolved via sibling lookup (e.g. AI's channel created
    // after topic creation). Non-topic channels are skipped.
    const channelUnsub = channelManager.onUpdated(
      async (channelInfoIdHash, _participants, _owner, timeOfEarliestChange, data) => {
        const newEntries = data.filter(entry => entry.isNew);
        if (newEntries.length === 0) {
          return;
        }

        const channelId = String(channelInfoIdHash);

        // If channel unknown, try to find its topic via sibling lookup
        if (!this.topicDimension.hasChannel(channelId)) {
          try {
            const channelIdObj = await getIdObject(channelInfoIdHash);
            const siblings = await channelManager.getMatchingChannelInfos({
              participants: channelIdObj.participants,
              discriminator: channelIdObj.discriminator
            });
            for (const sibling of siblings) {
              const sibIdHash = String(await calculateIdHashOfObj(sibling));
              const entry = this.topicDimension.getByChannel(sibIdHash);
              if (entry) {
                this.topicDimension.registerChannel(channelId, entry.topicIdHash);
                break;
              }
            }
          } catch {
            // Can't resolve — not a topic channel
          }
          if (!this.topicDimension.hasChannel(channelId)) return;
        }

        const topicEntry = await this.topicDimension.waitForChannel(channelId);
        this.topicDimension.touchActivity(
          topicEntry.topicIdHash,
          timeOfEarliestChange.getTime()
        );

        for (const entry of newEntries) {
          this.messageDimension.index(
            topicEntry.topicIdHash,
            String(entry.channelEntryHash),
            String(entry.dataHash),
            entry.creationTime,
            String(entry.author || '')
          );
        }
      }
    );
    this.eventUnsubscribers.push(channelUnsub);
  }

  /**
   * Index a Someone by its idHash - O(1) direct load instead of scanning all contacts
   */
  private async indexSomeone(someoneIdHash: string): Promise<void> {
    const someone = await SomeoneModel.constructFromLatestVersion(
      someoneIdHash as SHA256IdHash<Someone>
    );
    const personId = await someone.mainIdentity();

    // Skip own identity — ContactDimension is for others only
    if (String(personId) === this.myPersonIdHash) return;

    const profile = await someone.mainProfile();
    const name = this.extractPersonName(profile) || 'Unknown';
    this.contactDimension.index(
      String(personId),
      someoneIdHash,
      name
    );
  }

  /**
   * Extract display name from a profile object
   */
  private extractPersonName(profile: any): string | undefined {
    if (!profile?.personDescriptions) return undefined;
    const nameDesc = profile.personDescriptions.find(
      (d: any) => d.$type$ === 'PersonName'
    );
    return nameDesc?.name;
  }

  /**
   * Get participant person IDs from a HashGroup hash.
   * HashGroup has a `person` field which is a Set<SHA256IdHash<Person>>.
   */
  private async getParticipantIds(participantsHash: SHA256Hash): Promise<string[]> {
    try {
      const hashGroup = await getObject(participantsHash) as unknown as HashGroup<Person>;
      if (hashGroup?.person) {
        return Array.from(hashGroup.person).map(String);
      }
    } catch {
      // HashGroup might not be available yet
    }
    return [];
  }

  /**
   * Schedule throttled persistence (coalesces rapid updates)
   */
  private schedulePersistence(): void {
    if (this.persistenceTimer) {
      // Already scheduled, skip
      return;
    }

    this.persistenceTimer = setTimeout(async () => {
      this.persistenceTimer = null;
      try {
        await this.dimensionStateManager.saveAllAndPersistRefs();
        console.log(`[IndexModule] Persisted dimensions (${this.contactDimension.getEntryCount()} contacts, ${this.topicDimension.getEntryCount()} topics, ${this.messageDimension.getEntryCount()} messages)`);
      } catch (error) {
        console.error('[IndexModule] Failed to persist dimensions:', error);
      }
    }, this.PERSISTENCE_THROTTLE_MS);
  }

  async shutdown(): Promise<void> {
    console.log('[IndexModule] Shutting down...');

    // Cancel pending persistence
    if (this.persistenceTimer) {
      clearTimeout(this.persistenceTimer);
      this.persistenceTimer = null;
    }

    // Unsubscribe from object events
    for (const unsub of this.eventUnsubscribers) {
      unsub();
    }
    this.eventUnsubscribers = [];

    // Final save
    if (this.dimensionStateManager) {
      await this.dimensionStateManager.saveAllAndPersistRefs();
    }

    console.log('[IndexModule] Shutdown complete');
  }

  setDependency(targetType: string, instance: any): void {
    const key = targetType.charAt(0).toLowerCase() + targetType.slice(1);
    this.deps[key as keyof typeof this.deps] = instance;
  }

  emitSupplies(registry: any): void {
    registry.supply('ContactDimension', this.contactDimension);
    registry.supply('TopicDimension', this.topicDimension);
    registry.supply('MessageDimension', this.messageDimension);
  }

  private hasRequiredDeps(): boolean {
    return !!(
      this.deps.leuteModel &&
      this.deps.topicModel &&
      this.deps.channelManager
    );
  }
}
