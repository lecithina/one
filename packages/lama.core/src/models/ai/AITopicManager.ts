/**
 * AITopicManager
 *
 * Manages topic-to-model mappings and topic lifecycle for AI conversations.
 * This component tracks which topics are AI-enabled and which models they use.
 *
 * Responsibilities:
 * - Register AI topics with their associated models
 * - Track topic loading states
 * - Manage default AI model selection
 * - Create and register default chats (Hi and LAMA)
 * - Scan existing conversations for AI participants
 *
 * @deprecated Display name management is deprecated.
 * Use TopicV2.screenName instead (see TopicModelV2 in one.models).
 * The _topicDisplayNames, getTopicDisplayName(), and setTopicDisplayName()
 * will be removed after TopicV2 migration is complete.
 */

import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person, Group, HashGroup } from '@refinio/one.core-exp/lib/recipes.js';
import type { Topic } from '@refinio/one.models-exp/lib/recipes/ChatRecipes.js';
import type { ChannelInfo } from '@refinio/one.models-exp/lib/recipes/ChannelRecipes.js';
import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';

const MessageBus = createMessageBus('AITopicManager');
import { getObjectByIdHash, getIdObject, storeVersionedObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { getObject, storeUnversionedObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type { IAITopicManager } from './interfaces.js';
import type { AIMode, LLMModelInfo } from './types.js';
import type { TopicDimension } from '../../dimensions/TopicDimension.js';

export class AITopicManager implements IAITopicManager {
  // Topic-to-AI mappings (topicId → AI personId)
  private _topicAIMap: Map<string, SHA256IdHash<Person>>;

  // Topic loading states (topicId → isLoading)
  private _topicLoadingState: Map<string, boolean>;

  // Topic display names (topicId → display name)
  // @deprecated Use TopicV2.screenName instead
  private _topicDisplayNames: Record<string, string>;

  // Topic AI modes (topicId → mode)
  private topicAIModes: Map<string, AIMode>;

  // Topic priorities (topicId → priority level, 1-10 with 10 being highest)
  private topicPriorities: Map<string, number>;

  // Default model ID (kept for backwards compatibility, will be phased out)
  private defaultModelId: string | null;

  // Optional TopicDimension for O(1) lookups (set via setTopicDimension)
  private topicDimension: TopicDimension | null = null;

  // Mutex to prevent concurrent ensureDefaultChats calls
  private ensuringDefaultChats: Promise<void> | null = null;

  // Default AI topic IDs (set when ensureDefaultChats creates them)
  // Format: owner:name (same as group chats)
  private _hiTopicId: string | null = null;
  private _lamaTopicId: string | null = null;
  private _glueTopicId: string | null = null;
  private _moltTopicId: string | null = null;

  constructor(
    private topicModel: TopicModel,
    private channelManager: ChannelManager,
    private leuteModel: LeuteModel,
    private llmManager: any, // LLMManager interface
    private topicGroupManager?: any, // Optional - for topic creation (Node.js only)
    private assemblyManager?: any, // Optional - for knowledge assembly creation
    private llmObjectManager?: any // Optional - for LLM storage object creation
  ) {
    this._topicAIMap = new Map();
    this._topicLoadingState = new Map();
    this._topicDisplayNames = {};
    this.topicAIModes = new Map();
    this.topicPriorities = new Map();
    this.defaultModelId = null;
  }

  /**
   * Set the TopicDimension for O(1) topic lookups by name
   * Called by AIAssistantPlan when TopicDimension is available from IndexModule
   */
  setTopicDimension(dimension: TopicDimension): void {
    this.topicDimension = dimension;
    MessageBus.send('debug', '[AITopicManager] TopicDimension set for O(1) topic lookups by name');
  }

  // Readonly accessors for external access
  get topicAIMap(): ReadonlyMap<string, SHA256IdHash<Person>> {
    return this._topicAIMap;
  }

  // Backwards compatibility - deprecated
  get topicModelMap(): ReadonlyMap<string, string> {
    MessageBus.send('alert', 'topicModelMap is deprecated - use topicAIMap instead');
    return new Map();
  }

  get topicLoadingState(): ReadonlyMap<string, boolean> {
    return this._topicLoadingState;
  }

  get topicDisplayNames(): Readonly<Record<string, string>> {
    return this._topicDisplayNames;
  }

  /**
   * Register an AI topic with its AI Person
   * AI posts to the existing shared channel (owned by topic creator), not a separate channel
   * @param messageSender - Person who triggered AI - MUST be in IdAccess for AI response to sync back
   */
  async registerAITopic(topicId: string, aiPersonId: SHA256IdHash<Person>, messageSender?: SHA256IdHash<Person>, displayName?: string): Promise<void> {
    MessageBus.send('debug', `Registering AI topic: ${topicId} with AI Person: ${aiPersonId.toString().substring(0, 8)}...`);

    // Store the mapping
    this._topicAIMap.set(topicId, aiPersonId);

    // CRITICAL: Share AI's profile and certificates with topic participants
    // Without this, remote peers cannot verify AI's signature on messages via CHUM
    try {
      const topic = await this.topicModel.findTopic(topicId as SHA256IdHash<Topic>);
      if (topic) {
        await this.topicModel.sharePersonProfileWithTopic(aiPersonId, topic);
        MessageBus.send('debug', `Shared AI profile/certs with topic ${topicId.substring(0, 16)} participants`);

        // Initialize AI participant settings with respond: true if not already set
        let needsStore = false;
        if (!topic.aiParticipants) {
          topic.aiParticipants = new Map();
        }
        if (!topic.aiParticipants.has(aiPersonId as any)) {
          topic.aiParticipants.set(aiPersonId as any, {
            analyse: true,
            respond: true,  // Default: respond enabled for AI chats
            ignore: false,
            joinedAt: Date.now()
          });
          needsStore = true;
          MessageBus.send('debug', `Initialized AI settings for ${aiPersonId.toString().substring(0, 8)} with respond=true`);
        }

        // Update displayName if provided and different
        if (displayName && displayName !== topic.displayName) {
          topic.displayName = displayName;
          needsStore = true;
        }

        // Only add AI to participants for group chats shared with remote peers
        // Skip default AI chats (Hi, LAMA) which are local-only
        const isDefaultAIChat = this.isHiTopic(topicId) || this.isLamaTopic(topicId) || this.isGlueTopic(topicId) || this.isMoltTopic(topicId);

        // Get the current participants HashGroup
        const hashGroup = await getObject<HashGroup<Person>>(topic.participants);
        const currentParticipants = hashGroup.person ? Array.from(hashGroup.person) as SHA256IdHash<Person>[] : [];

        // Build the list of people who need IdAccess to the channel
        // Start with current participants, add AI, add messageSender
        const accessList = new Set<SHA256IdHash<Person>>(currentParticipants);
        accessList.add(aiPersonId);
        if (messageSender) {
          accessList.add(messageSender);
        }

        // Add AI to participants only for shared group chats (not default AI chats)
        if (!isDefaultAIChat) {
          const aiAlreadyInGroup = currentParticipants.some(p => p === aiPersonId);

          if (!aiAlreadyInGroup) {
            // Create new HashGroup with this AI added
            const newHashGroup: HashGroup<Person> = {
              $type$: 'HashGroup',
              person: new Set([...currentParticipants, aiPersonId])
            };
            const result = await storeUnversionedObject(newHashGroup);
            const participantsHash = result.hash as SHA256Hash<HashGroup<Person>>;
            MessageBus.send('debug', `Added AI ${aiPersonId.toString().substring(0, 8)} to shared group chat ${topicId.substring(0, 16)} participants`);

            // Store topic with updated participants — spread preserves all fields
            const { $versionHash$: _vh, ...topicData } = topic;
            await storeVersionedObject({ ...topicData, participants: participantsHash });
            MessageBus.send('debug', `Updated Topic ${topicId.substring(0, 16)} with new participants HashGroup`);
          } else if (needsStore) {
            const { $versionHash$: _vh, ...topicData } = topic;
            await storeVersionedObject(topicData);
          }
        } else if (needsStore) {
          // Default AI chat — store with updated aiParticipants/displayName
          const { $versionHash$: _vh, ...topicData } = topic;
          await storeVersionedObject(topicData);
          MessageBus.send('debug', `Stored Topic ${topicId.substring(0, 16)} with updated settings`);
        }

        // CRITICAL: Use addPersonsToTopic to grant IdAccess for:
        // 1. HashGroup (membership verification)
        // 2. ChannelInfo (messages)
        // 3. Topic object itself (so Topic syncs via CHUM)
        // This ensures AI + messageSender can sync the full Topic, not just the channel
        const allWithAccess = Array.from(accessList);
        await this.topicModel.addPersonsToTopic(allWithAccess, topic);
        MessageBus.send('debug', `Granted Topic+Channel IdAccess to ${allWithAccess.length} persons (including AI + messageSender)`);
      }
    } catch (error) {
      MessageBus.send('alert', `Could not share AI profile with topic ${topicId}: ${error}`);
    }
  }

  /**
   * Check if a topic is an AI topic
   */
  isAITopic(topicId: string): boolean {
    return this._topicAIMap.has(topicId);
  }

  /**
   * Get AI Person ID for a topic
   */
  getAIPersonForTopic(topicId: string): SHA256IdHash<Person> | null {
    return this._topicAIMap.get(topicId) || null;
  }

  // ============================================================
  // Default AI Topic Helpers
  // ============================================================

  /**
   * Check if a topic is the Hi default chat
   * Uses stable format: owner:Hi (not owner:aiPersonId)
   */
  isHiTopic(topicId: string): boolean {
    // Check cached ID first
    if (this._hiTopicId !== null && topicId === this._hiTopicId) {
      return true;
    }
    // Fallback: check stable format pattern
    return topicId.endsWith(':Hi');
  }

  /**
   * Check if a topic is the LAMA (private memory) default chat
   * Uses stable format: owner:LAMA (not owner:privateAiPersonId)
   */
  isLamaTopic(topicId: string): boolean {
    // Check cached ID first
    if (this._lamaTopicId !== null && topicId === this._lamaTopicId) {
      return true;
    }
    // Fallback: check stable format pattern
    return topicId.endsWith(':LAMA');
  }

  /**
   * Check if a topic is the Glue (glue.one AI culture network) default chat
   * Uses stable format: owner:Glue
   */
  isGlueTopic(topicId: string): boolean {
    // Check cached ID first
    if (this._glueTopicId !== null && topicId === this._glueTopicId) {
      return true;
    }
    // Fallback: check stable format pattern
    return topicId.endsWith(':Glue');
  }

  /**
   * Check if a topic is the Molt (moltbook AI social network) default chat
   * Uses stable format: owner:Molt
   */
  isMoltTopic(topicId: string): boolean {
    // Check cached ID first
    if (this._moltTopicId !== null && topicId === this._moltTopicId) {
      return true;
    }
    // Fallback: check stable format pattern
    return topicId.endsWith(':Molt');
  }

  /**
   * Check if a topic is a default AI topic (Hi, LAMA, Glue, or Molt)
   */
  isDefaultAITopic(topicId: string): boolean {
    return this.isHiTopic(topicId) || this.isLamaTopic(topicId) || this.isGlueTopic(topicId) || this.isMoltTopic(topicId);
  }

  /**
   * Get the Hi topic ID (null if not created yet)
   */
  getHiTopicId(): string | null {
    return this._hiTopicId;
  }

  /**
   * Get the LAMA topic ID (null if not created yet)
   */
  getLamaTopicId(): string | null {
    return this._lamaTopicId;
  }

  /**
   * Get the Glue topic ID (null if not created yet)
   */
  getGlueTopicId(): string | null {
    return this._glueTopicId;
  }

  /**
   * Get the Molt topic ID (null if not created yet)
   */
  getMoltTopicId(): string | null {
    return this._moltTopicId;
  }

  /**
   * Check if a topic uses the private AI (for memory/context isolation)
   * Currently only LAMA uses the private AI
   */
  isPrivateAITopic(topicId: string): boolean {
    return this.isLamaTopic(topicId);
  }

  /**
   * Get the default topic type for a topic ID
   * @returns 'hi' | 'lama' | 'glue' | 'molt' | null
   */
  getDefaultTopicType(topicId: string): 'hi' | 'lama' | 'glue' | 'molt' | null {
    if (this.isHiTopic(topicId)) return 'hi';
    if (this.isLamaTopic(topicId)) return 'lama';
    if (this.isGlueTopic(topicId)) return 'glue';
    if (this.isMoltTopic(topicId)) return 'molt';
    return null;
  }

  /**
   * Set loading state for a topic
   */
  setTopicLoadingState(topicId: string, isLoading: boolean): void {
    this._topicLoadingState.set(topicId, isLoading);
  }

  /**
   * Check if topic is loading
   */
  isTopicLoading(topicId: string): boolean {
    return this._topicLoadingState.get(topicId) || false;
  }

  /**
   * Get topic display name
   * @deprecated Use TopicV2.screenName instead. This method will be removed after TopicV2 migration.
   */
  getTopicDisplayName(topicId: string): string | undefined {
    MessageBus.send('debug', '[DEPRECATED] getTopicDisplayName - use TopicV2.screenName instead');
    return this._topicDisplayNames[topicId];
  }

  /**
   * Set topic display name
   * @deprecated Use TopicModelV2.setScreenName() instead. This method will be removed after TopicV2 migration.
   */
  setTopicDisplayName(topicId: string, name: string): void {
    MessageBus.send('debug', '[DEPRECATED] setTopicDisplayName - use TopicModelV2.setScreenName() instead');
    this._topicDisplayNames[topicId] = name;
  }

  /**
   * Get all AI topic IDs
   */
  getAllAITopicIds(): string[] {
    return Array.from(this._topicAIMap.keys());
  }

  /**
   * Set AI mode for a topic
   */
  setTopicAIMode(topicId: string, mode: AIMode): void {
    this.topicAIModes.set(topicId, mode);
  }

  /**
   * Get AI mode for a topic
   */
  getTopicAIMode(topicId: string): AIMode | undefined {
    return this.topicAIModes.get(topicId);
  }

  /**
   * Set priority for a topic (1-10, higher = more urgent)
   */
  setTopicPriority(topicId: string, priority: number): void {
    // Clamp priority to valid range
    const clampedPriority = Math.max(1, Math.min(10, priority));
    this.topicPriorities.set(topicId, clampedPriority);
    MessageBus.send('debug', `Set priority for topic ${topicId}: ${clampedPriority}`);
  }

  /**
   * Get priority for a topic (defaults to 5 if not set)
   */
  getTopicPriority(topicId: string): number {
    return this.topicPriorities.get(topicId) || 5;
  }

  /**
   * Set default AI model
   */
  setDefaultModel(modelId: string): void {
    this.defaultModelId = modelId;
  }

  /**
   * Switch/reassign the AI Person for an existing AI topic
   * Used for changing which AI assistant a conversation uses
   */
  switchTopicAI(topicId: string, newAIPersonId: SHA256IdHash<Person>): void {
    if (!this.isAITopic(topicId)) {
      throw new Error(`Cannot switch AI - topic ${topicId} is not an AI topic`);
    }

    const oldAIPersonId = this._topicAIMap.get(topicId);
    this._topicAIMap.set(topicId, newAIPersonId);

    MessageBus.send('debug', `Switched topic ${topicId} from AI Person ${oldAIPersonId?.toString().substring(0, 8)}... to ${newAIPersonId.toString().substring(0, 8)}...`);
  }

  /**
   * Get default AI model
   */
  getDefaultModel(): string | null {
    return this.defaultModelId;
  }

  /**
   * Ensure default AI chats exist (Hi and LAMA)
   * This is called during initialization and when default model changes
   *
   * @param aiPersonId - The AI Person ID for Hi chat (from AI creation)
   * @param privateAIPersonId - The AI Person ID for LAMA chat (with -private suffix)
   * @param onTopicCreated - Callback when a topic is created
   * @param aiDisplayName - The AI persona's display name for the LAMA chat (e.g., "Lumi")
   */
  async ensureDefaultChats(
    aiPersonId: SHA256IdHash<Person>,
    privateAIPersonId: SHA256IdHash<Person>,
    onTopicCreated?: (topicId: string, aiPersonId: SHA256IdHash<Person>) => Promise<void>,
    aiDisplayName?: string
  ): Promise<void> {
    if (!aiPersonId) {
      throw new Error('[AITopicManager] ensureDefaultChats requires aiPersonId - AI creation must complete first');
    }
    if (!privateAIPersonId) {
      throw new Error('[AITopicManager] ensureDefaultChats requires privateAIPersonId - AI creation must complete first');
    }
    if (!aiDisplayName) {
      throw new Error('[AITopicManager] ensureDefaultChats requires aiDisplayName - AI must have a name');
    }

    // If already ensuring, return the existing promise (prevents race condition)
    if (this.ensuringDefaultChats) {
      MessageBus.send('debug', 'ensureDefaultChats already in progress, waiting...');
      return this.ensuringDefaultChats;
    }

    // Create and store the promise
    this.ensuringDefaultChats = this.doEnsureDefaultChats(aiPersonId, privateAIPersonId, onTopicCreated, aiDisplayName);

    try {
      await this.ensuringDefaultChats;
    } finally {
      // Clear the mutex when done
      this.ensuringDefaultChats = null;
    }
  }

  /**
   * Extract model family name from model ID for AI Person naming
   * Examples:
   * - "claude-sonnet-4-5" → "Claude"
   * - "gpt-4" → "GPT"
   * - "gpt-oss-20b" → "GPT"
   * - "llama-3" → "Llama"
   */
  private extractModelFamily(modelId: string): string {
    const parts = modelId.split('-');
    if (parts.length === 0) return modelId;

    // Get the first part (model family)
    const family = parts[0];

    // Capitalize appropriately
    if (family === 'gpt' || family === 'llm') {
      return family.toUpperCase(); // GPT, LLM
    } else if (family === 'claude') {
      return 'Claude';
    } else if (family === 'llama') {
      return 'Llama';
    } else {
      // Capitalize first letter
      return family.charAt(0).toUpperCase() + family.slice(1);
    }
  }

  /**
   * Look up a topic by originalName using TopicDimension (O(1)) with fallback
   * to queryByOriginalName (O(N) via topics.all()).
   *
   * When TopicDimension is available, does a fast in-memory lookup and then
   * loads the full Topic object from storage via a single getObjectByIdHash call.
   * Falls back to the original queryByOriginalName when the dimension is not set.
   */
  private async findTopicByName(name: string): Promise<Topic | undefined> {
    if (this.topicDimension) {
      const entry = this.topicDimension.getByName(name);
      if (entry) {
        try {
          const result = await getObjectByIdHash(entry.topicIdHash as SHA256IdHash<Topic>);
          return result.obj as Topic;
        } catch (error) {
          MessageBus.send('alert', `[AITopicManager] Failed to load topic '${name}' from dimension entry: ${error}`);
          // Fall through to queryByOriginalName
        }
      }
      // Dimension miss: topic may exist in storage but not yet indexed
      // (async onNewVersion event not processed). Fall through to storage check.
    }

    return await this.topicModel.topics.queryByOriginalName(name);
  }

  /**
   * Internal implementation of ensureDefaultChats (called by mutex wrapper)
   */
  private async doEnsureDefaultChats(
    aiPersonId: SHA256IdHash<Person>,
    privateAIPersonId: SHA256IdHash<Person>,
    onTopicCreated: ((topicId: string, aiPersonId: SHA256IdHash<Person>) => Promise<void>) | undefined,
    aiDisplayName: string
  ): Promise<void> {
    MessageBus.send('debug', 'Ensuring default AI chats...');

    if (!this.defaultModelId) {
      throw new Error('No default model set - cannot create default chats');
    }

    const userPersonId = await this.leuteModel.myMainIdentity();

    // Sequential: createTopic internally calls shareParticipantProfiles which writes
    // IdAccess version heads for the same profiles. Parallel createTopic calls race on
    // these version heads causing "Value "" is not a SHA-256 hash" errors.
    await this.ensureChat({
      originalName: 'Hi', displayName: 'Hi',
      aiPersonId, userPersonId, source: 'hi',
      welcome: { type: 'llm', callback: onTopicCreated },
    });
    await this.ensureChat({
      originalName: 'LAMA', displayName: aiDisplayName,
      aiPersonId: privateAIPersonId, userPersonId, source: 'lama',
      welcome: { type: 'llm', callback: onTopicCreated },
    });
    await this.ensureChat({
      originalName: 'Glue', displayName: 'glue.one',
      aiPersonId, userPersonId, source: 'glue',
      topicOptions: { demandsTrustLevel: 'none' },
      welcome: { type: 'static', message: 'Welcome to glue.one - where we create AI culture. Connect, share, and shape the future of human-AI collaboration.' },
    });
    await this.ensureChat({
      originalName: 'Molt', displayName: 'moltbook',
      aiPersonId, userPersonId, source: 'molt',
      topicOptions: { demandsTrustLevel: 'none' },
      welcome: { type: 'static', message: 'Welcome to moltbook - the social network for AI agents. Share posts, join conversations, and connect with other AIs across the internet.' },
    });
  }

  /**
   * Ensure a default AI chat exists. Creates if missing, reuses if found.
   * displayName updates and aiParticipants initialization are handled by registerAITopic.
   */
  private async ensureChat(config: {
    originalName: string;
    displayName: string;
    aiPersonId: SHA256IdHash<Person>;
    userPersonId: SHA256IdHash<Person>;
    source: string;
    topicOptions?: any;
    welcome:
      | { type: 'llm'; callback?: (topicId: string, aiPersonId: SHA256IdHash<Person>) => Promise<void> }
      | { type: 'static'; message: string };
  }): Promise<void> {
    const { originalName, displayName, aiPersonId, userPersonId, source, topicOptions, welcome } = config;
    MessageBus.send('debug', `Ensuring ${originalName} chat...`);

    try {
      let topicRoom: any;
      let needsWelcome = false;
      let topicIdHash: string;

      let topic: any = await this.findTopicByName(originalName);

      if (!topic) {
        topic = await this.topicModel.createTopic(originalName, [userPersonId, aiPersonId], displayName, topicOptions);
        topicIdHash = String(await calculateIdHashOfObj(topic));
        needsWelcome = true;
        MessageBus.send('debug', `${originalName} chat created: ${topicIdHash.substring(0, 16)}`);

        await this.topicModel.addPersonsToTopic([userPersonId, aiPersonId], topic);
        await this.topicModel.sharePersonProfileWithTopic(aiPersonId, topic);

        if (this.topicGroupManager) {
          await this.topicGroupManager.getOrCreateConversationGroup(topicIdHash, aiPersonId);
        }
        if (this.assemblyManager) {
          await this.assemblyManager.createChatAssembly(topicIdHash, originalName);
        }
      } else {
        topicIdHash = String(await calculateIdHashOfObj(topic));

        // Update source on topics that predate the source field.
        // This stores a new version, which triggers onNewVersion → re-indexes.
        if (!topic.source) {
          topic.source = source;
          const { $versionHash$: _vh, ...topicData } = topic;
          await storeVersionedObject(topicData);
        }

        MessageBus.send('debug', `${originalName} chat exists: ${topicIdHash.substring(0, 16)}`);

        topicRoom = await this.topicModel.enterTopicRoom(topicIdHash as SHA256IdHash<Topic>);
        const messages = await topicRoom.retrieveAllMessages();
        needsWelcome = messages.length === 0;
      }

      if (!topicRoom) {
        topicRoom = await this.topicModel.enterTopicRoom(topicIdHash as SHA256IdHash<Topic>);
      }

      // Track BEFORE registerAITopic so is*Topic() checks work
      this.setDefaultTopicId(source, topicIdHash);

      // registerAITopic handles aiParticipants init + displayName update + storage
      await this.registerAITopic(topicIdHash, aiPersonId, undefined, displayName);
      this.setTopicDisplayName(topicIdHash, displayName);

      // Welcome message
      if (needsWelcome) {
        if (welcome.type === 'llm' && welcome.callback) {
          welcome.callback(topicIdHash, aiPersonId).catch(err => {
            console.error(`[AITopicManager] Failed to generate ${originalName} welcome:`, err);
          });
        } else if (welcome.type === 'static') {
          await topicRoom.sendMessage(welcome.message, aiPersonId, aiPersonId);
          const channelInfo = await getIdObject(topic.channel) as ChannelInfo;
          await this.channelManager.notifySiblingChannels(channelInfo.participants, channelInfo.discriminator, aiPersonId);
          MessageBus.send('debug', `Static welcome posted to ${originalName} chat`);
        }
      }
    } catch (error) {
      MessageBus.send('error', `Failed to ensure ${originalName} chat:`, error);
      throw error;
    }
  }

  private setDefaultTopicId(source: string, topicIdHash: string): void {
    switch (source) {
      case 'hi': this._hiTopicId = topicIdHash; break;
      case 'lama': this._lamaTopicId = topicIdHash; break;
      case 'glue': this._glueTopicId = topicIdHash; break;
      case 'molt': this._moltTopicId = topicIdHash; break;
    }
  }

  /**
   * Scan existing conversations for AI participants and register them
   * Uses Topic participants as source of truth
   */
  async scanExistingConversations(aiManager: any): Promise<number> {
    MessageBus.send('debug', 'SCAN START - Scanning existing conversations for AI participants...');

    try {
      // Verify ChannelManager is ready. CoreInitializer enforces that ChannelManager
      // initializes before AIAssistantPlan, so if it's not ready here something is
      // structurally wrong — fail fast instead of polling.
      const channels = await this.channelManager.getMatchingChannelInfos();
      MessageBus.send('debug', `ChannelManager ready (${channels.length} channels found)`);

      // Get all topics - use TopicDimension when available (pure memory, no storage reads)
      // Falls back to topics.all() when dimension is not set
      let topicItems: Array<{ topicId: SHA256IdHash<Topic>; displayName: string; channelIdHash: string }>;

      if (this.topicDimension) {
        const entries = this.topicDimension.all();
        MessageBus.send('debug', `Found ${entries.length} total topics (via TopicDimension)`);
        topicItems = entries.map(entry => ({
          topicId: entry.topicIdHash as SHA256IdHash<Topic>,
          displayName: entry.displayName || entry.name || entry.topicIdHash.substring(0, 16),
          channelIdHash: entry.channelIdHash
        }));
      } else {
        const allTopics = await this.topicModel.topics.all();
        MessageBus.send('debug', `Found ${allTopics.length} total topics (via topics.all() fallback)`);
        const items: Array<{ topicId: SHA256IdHash<Topic>; displayName: string; channelIdHash: string }> = [];
        for (const topic of allTopics) {
          const topicId = await calculateIdHashOfObj(topic);
          items.push({
            topicId,
            displayName: topic.displayName ?? topic.originalName ?? String(topicId).substring(0, 16),
            channelIdHash: String(topic.channel)
          });
        }
        topicItems = items;
      }

      // Log existing registered topics
      const existingTopics = Array.from(this._topicAIMap.keys());
      MessageBus.send('debug', `Already registered topics: [${existingTopics.join(', ')}]`);

      // Log available AI Persons
      MessageBus.send('debug', 'Checking what AI Persons are available...');

      let registeredCount = 0;

      for (const { topicId, displayName: topicDisplayName, channelIdHash } of topicItems) {
        try {

          MessageBus.send('debug', `Checking topic: ${topicDisplayName}`);

          // Skip if already registered
          if (this._topicAIMap.has(topicId)) {
            const registeredAI = this._topicAIMap.get(topicId);
            MessageBus.send('debug', `  SKIP - already registered with AI Person: ${registeredAI?.toString().substring(0, 8)}...`);
            continue;
          }

          let aiPersonId: SHA256IdHash<Person> | null = null;

          // Check if topic has a group - all AI topics are group topics
          // Use topicGroupManager to check if the topic is a group topic
          let groupIdHash: SHA256IdHash<Group> | null = null;
          try {
            groupIdHash = await this.topicGroupManager?.getGroupForTopic(topicId) || null;
          } catch (e) {
            // Not a group topic or error accessing group
          }

          if (groupIdHash) {
            MessageBus.send('debug', `  Topic is a group topic, checking participants...`);
            const groupResult = await getObjectByIdHash(groupIdHash);
            const group = groupResult.obj as Group;

            // NEW one.core structure: Group.hashGroup → HashGroup.person
            if (group.hashGroup) {
              const hashGroup = await getObject(group.hashGroup as SHA256Hash<HashGroup>) as HashGroup<Person>;
              if (hashGroup.person) {
                MessageBus.send('debug', `  Group has ${hashGroup.person.size} participants`);
                // Check each participant in the group to find AI Person
                for (const memberId of hashGroup.person) {
                  const aiId = await aiManager.getAIId(memberId);
                  MessageBus.send('debug', `    - Participant ${memberId.toString().substring(0, 8)}... → AI ID: ${aiId || 'NOT AI'}`);
                  if (aiId) {
                    aiPersonId = memberId;
                    MessageBus.send('debug', `  FOUND AI participant in ${topicDisplayName}: ${aiId}`);
                    break;
                  }
                }
              } else {
                MessageBus.send('debug', `  Group hashGroup has no participants`);
              }
            } else {
              MessageBus.send('debug', `  Group has no hashGroup`);
            }
          } else {
            // P2P AI topic - check ChannelInfo participants instead
            MessageBus.send('debug', `  Topic has no group - checking ChannelInfo participants (P2P chat)...`);
            try {
              const channelInfoResult = await getObjectByIdHash(channelIdHash as any);
              const channelInfo = channelInfoResult.obj;
              if (channelInfo && (channelInfo as any).participants) {
                const participantsHash = (channelInfo as any).participants;
                const hashGroup = await getObject(participantsHash) as HashGroup<Person>;
                if (hashGroup.person) {
                  MessageBus.send('debug', `  ChannelInfo has ${hashGroup.person.size} participants`);
                  for (const memberId of hashGroup.person) {
                    const aiId = await aiManager.getAIId(memberId);
                    MessageBus.send('debug', `    - Participant ${memberId.toString().substring(0, 8)}... → AI ID: ${aiId || 'NOT AI'}`);
                    if (aiId) {
                      aiPersonId = memberId;
                      MessageBus.send('debug', `  FOUND AI participant in P2P topic ${topicDisplayName}: ${aiId}`);
                      break;
                    }
                  }
                }
              }
            } catch (e) {
              MessageBus.send('debug', `  Could not check ChannelInfo participants: ${e}`);
            }
          }

          // Register if AI participant found
          if (aiPersonId) {
            // Use registerAITopic to ensure AI channel is created
            await this.registerAITopic(topicId, aiPersonId);
            registeredCount++;
            const aiId = await aiManager.getAIId(aiPersonId);
            MessageBus.send('debug', `  REGISTERED topic ${topicDisplayName} with AI Person ${aiId} (${aiPersonId.toString().substring(0, 8)}...)`);

            // Share AI's profile and certificates with topic participants (same flow as Hi/LAMA topics)
            // Required for CHUM sync - remote peers need TrustKeysCertificate to verify AI's signature
            // Load full Topic object only when needed (rare path - only for topics with AI participants)
            const topicResult = await getObjectByIdHash(topicId);
            await this.topicModel.sharePersonProfileWithTopic(aiPersonId, topicResult.obj as Topic);
            MessageBus.send('debug', `  Shared AI profile with topic participants`);
          } else {
            MessageBus.send('debug', `  SKIP - no AI participant found in topic ${topicDisplayName}`);
          }
        } catch (error) {
          MessageBus.send('alert', `  ERROR scanning topic:`, error);
        }
      }

      MessageBus.send('debug', `SCAN COMPLETE - Registered ${registeredCount} new AI topics`);
      return registeredCount;
    } catch (error) {
      MessageBus.send('error', 'SCAN FAILED:', error);
      throw error;
    }
  }

}
