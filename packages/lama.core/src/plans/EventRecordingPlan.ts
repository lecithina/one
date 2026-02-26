/**
 * EventRecordingPlan - Platform-agnostic event recording for journal
 *
 * Creates Assemblies (Plan → Story → Assembly) for various events:
 * - Chat topic creation
 * - AI contact creation
 * - System events (API key config, Molt activation, sharing, etc.)
 *
 * Previously split between lama.cube's AssemblyManagerSingleton and getJournalPlan().
 * Now lives in lama.core so all platforms (cube, browser, headless) get recording.
 *
 * Receives all dependencies via constructor (dependency injection).
 */

import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { AssemblyPlan, AssemblyDimension } from '@refinio/assembly.core';

/**
 * LLM call metadata for journal recording
 */
export interface LLMCallMetadata {
  topicId?: string;
  modelId: string;
  provider: string;
  inputTokens?: number;
  outputTokens?: number;
  durationMs?: number;
  success: boolean;
  error?: string;
}

/**
 * Journal entry for contact creation
 */
export interface ContactCreationEntry {
  contactType: string;
  personId: string;
  displayName: string;
  createdBy: string;
  source: string;
  [key: string]: unknown;
}

/**
 * Journal entry for trust certificate
 */
export interface TrustCertificateEntry {
  action: string;
  certificateType: string;
  subject: string;
  issuer: string;
  certificateHash: string;
  [key: string]: unknown;
}

/**
 * Dependencies injected into EventRecordingPlan
 */
export interface EventRecordingPlanDeps {
  assemblyPlan: AssemblyPlan;
  assemblyDimension: AssemblyDimension;
  ownerId: SHA256IdHash<Person>;
  /** Instance idHash — used as default entity for system events (instead of ownerId). */
  instanceIdHash?: SHA256IdHash<any>;
  getInstanceVersionHash: () => Promise<string>;
  onIndexed?: () => Promise<void>;
}

export class EventRecordingPlan {
  private assemblyPlan: AssemblyPlan;
  private assemblyDimension: AssemblyDimension;
  private ownerId: SHA256IdHash<Person>;
  private instanceIdHash?: SHA256IdHash<any>;
  private getInstanceVersionHash: () => Promise<string>;
  private onIndexed?: () => Promise<void>;

  constructor(deps: EventRecordingPlanDeps) {
    this.assemblyPlan = deps.assemblyPlan;
    this.assemblyDimension = deps.assemblyDimension;
    this.ownerId = deps.ownerId;
    this.instanceIdHash = deps.instanceIdHash;
    this.getInstanceVersionHash = deps.getInstanceVersionHash;
    this.onIndexed = deps.onIndexed;
  }

  /**
   * Create Assembly for a chat topic
   */
  async createChatAssembly(
    topicId: SHA256IdHash<any>,
    topicName: string
  ): Promise<SHA256IdHash<any> | null> {
    try {
      console.log(`[EventRecordingPlan] Creating Assembly for topic: ${topicName} (${topicId})`);

      const planResult = await this.assemblyPlan.createPlan({
        id: 'ChatPlan',
        name: 'ChatPlan',
        demandPatterns: [],
        supplyPatterns: [],
        domain: 'chat'
      });

      const instanceVersionHash = await this.getInstanceVersionHash();

      const storyResult = await this.assemblyPlan.createStory({
        id: `ChatPlan.createChat(topicId:${topicId})`,
        title: `Create Chat: ${topicName}`,
        plan: planResult.idHash,
        product: topicId as unknown as SHA256Hash<any>,
        instanceVersion: instanceVersionHash,
        owner: this.ownerId
      });

      const assemblyResult = await this.assemblyPlan.createAssembly({
        entity: topicId,
        storyRef: storyResult.idHash,
        title: `Create Chat: ${topicName}`
      });

      console.log(`[EventRecordingPlan] Assembly created:`, {
        assemblyId: assemblyResult.idHash,
        storyId: storyResult.idHash
      });

      await this.indexAssembly(assemblyResult, storyResult, planResult);

      return assemblyResult.idHash;
    } catch (error) {
      console.error('[EventRecordingPlan] Failed to create chat Assembly:', error);
      throw error;
    }
  }

  /**
   * Create Assembly for AI contact creation
   */
  async createAIContactAssembly(
    aiPersonId: SHA256IdHash<any>,
    displayName: string,
    modelId: string
  ): Promise<SHA256IdHash<any> | null> {
    try {
      console.log(`[EventRecordingPlan] Creating Assembly for AI creation: ${displayName} (${modelId})`);

      const planResult = await this.assemblyPlan.createPlan({
        id: 'AIPlan',
        name: 'AI Assistant',
        description: `AI assistant operations`,
        demandPatterns: [],
        supplyPatterns: [],
        domain: 'ai'
      });

      const instanceVersionHash = await this.getInstanceVersionHash();

      const storyResult = await this.assemblyPlan.createStory({
        id: `AIPlan.createAI(${aiPersonId})`,
        title: `AI Created: ${displayName} (model: ${modelId})`,
        plan: planResult.idHash,
        product: aiPersonId as unknown as SHA256Hash<any>,
        instanceVersion: instanceVersionHash,
        owner: this.ownerId
      });

      const assemblyResult = await this.assemblyPlan.createAssembly({
        entity: aiPersonId,
        storyRef: storyResult.idHash,
        title: `AI Created: ${displayName}`
      });

      console.log(`[EventRecordingPlan] AI Assembly created:`, {
        assemblyId: assemblyResult.idHash,
        storyId: storyResult.idHash,
        displayName,
        modelId
      });

      await this.indexAssembly(assemblyResult, storyResult, planResult);

      return assemblyResult.idHash;
    } catch (error) {
      console.error('[EventRecordingPlan] Failed to create AI Assembly:', error);
      throw error;
    }
  }

  /**
   * Create Assembly for a system event (generic)
   *
   * @param entity - Optional entity idHash. When provided, the assembly is keyed
   *   to this entity (e.g. a Patient person or an Import object). When omitted,
   *   falls back to instanceIdHash (the Instance, not the owner Person) so that
   *   genuine system events don't collide with each other via the owner dimension.
   */
  async createSystemEventAssembly(
    domain: string,
    eventType: string,
    title: string,
    details?: Record<string, unknown>,
    entity?: string,
    product?: string
  ): Promise<SHA256IdHash<any> | null> {
    try {
      // Determine the entity for this assembly:
      // 1. Explicit entity from caller (patient id, import id, etc.)
      // 2. Instance idHash (for genuine system events)
      // 3. ownerId as last resort (backward compat)
      const assemblyEntity = (entity ?? this.instanceIdHash ?? this.ownerId) as SHA256IdHash<any>;

      console.log(`[EventRecordingPlan] Creating Assembly for system event: ${eventType} (entity: ${String(assemblyEntity).substring(0, 8)}...)`);

      const planResult = await this.assemblyPlan.createPlan({
        id: `SystemEvent.${domain}`,
        name: title,
        description: details ? JSON.stringify(details) : undefined,
        demandPatterns: [],
        supplyPatterns: [],
        domain
      });

      const instanceVersionHash = await this.getInstanceVersionHash();

      const storyResult = await this.assemblyPlan.createStory({
        id: `SystemEvent.${eventType}(${Date.now()})`,
        title,
        plan: planResult.idHash,
        product: (product ?? this.ownerId) as unknown as SHA256Hash<any>,
        instanceVersion: instanceVersionHash,
        owner: this.ownerId
      });

      const assemblyResult = await this.assemblyPlan.createAssembly({
        entity: assemblyEntity,
        storyRef: storyResult.idHash,
        title
      });

      console.log(`[EventRecordingPlan] System event Assembly created:`, {
        assemblyId: assemblyResult.idHash,
        eventType,
        domain
      });

      await this.indexAssembly(assemblyResult, storyResult, planResult);

      return assemblyResult.idHash;
    } catch (error) {
      console.error('[EventRecordingPlan] Failed to create system event Assembly:', error);
      throw error;
    }
  }

  // --- Thin wrappers for specific event types (previously in getJournalPlan()) ---

  /**
   * Record contact creation in journal
   */
  async recordContactCreation(entry: ContactCreationEntry): Promise<void> {
    console.log('[EventRecordingPlan] Recording contact creation:', {
      contactType: entry.contactType,
      personId: entry.personId,
      displayName: entry.displayName
    });

    if (entry.contactType === 'ai') {
      try {
        await this.createAIContactAssembly(
          entry.personId as SHA256IdHash<Person>,
          entry.displayName,
          'unknown'
        );
      } catch (err) {
        console.error('[EventRecordingPlan] Failed to create AI contact assembly:', err);
      }
    }
  }

  /**
   * Record trust certificate in journal
   */
  async recordTrustCertificate(entry: TrustCertificateEntry): Promise<void> {
    console.log('[EventRecordingPlan] Recording trust certificate:', {
      action: entry.action,
      certificateType: entry.certificateType,
      subject: entry.subject
    });
    // TODO: Create assembly for trust certificate events
  }

  /**
   * Record API key configuration event
   */
  async recordApiKeyConfigured(provider: string, masked: string): Promise<void> {
    console.log('[EventRecordingPlan] Recording API key configuration:', { provider });
    try {
      await this.createSystemEventAssembly(
        'config',
        'api-key-configured',
        `API Key Configured: ${provider}`,
        { provider, keyMasked: masked }
      );
    } catch (err) {
      console.error('[EventRecordingPlan] Failed to create API key config assembly:', err);
    }
  }

  /**
   * Record moltbook activation event
   */
  async recordMoltActivated(agentName: string, profileUrl: string): Promise<void> {
    console.log('[EventRecordingPlan] Recording moltbook activation:', { agentName });
    try {
      await this.createSystemEventAssembly(
        'integration',
        'molt-activated',
        `Moltbook Activated: ${agentName}`,
        { agentName, profileUrl }
      );
    } catch (err) {
      console.error('[EventRecordingPlan] Failed to create molt activation assembly:', err);
    }
  }

  /**
   * Record moltbook sync event
   */
  async recordMoltSync(postsCount: number): Promise<void> {
    console.log('[EventRecordingPlan] Recording moltbook sync:', { postsCount });
    try {
      await this.createSystemEventAssembly(
        'integration',
        'molt-sync',
        `Moltbook Synced: ${postsCount} posts`,
        { postsCount, timestamp: new Date().toISOString() }
      );
    } catch (err) {
      console.error('[EventRecordingPlan] Failed to create molt sync assembly:', err);
    }
  }

  /**
   * Record share to glue.one event
   */
  async recordShareToGlue(messageId: string, topicName?: string): Promise<void> {
    console.log('[EventRecordingPlan] Recording share to glue.one:', { messageId });
    try {
      await this.createSystemEventAssembly(
        'sharing',
        'shared-to-glue',
        `Shared to glue.one${topicName ? ` from "${topicName}"` : ''}`,
        { messageId, topicName, timestamp: new Date().toISOString() }
      );
    } catch (err) {
      console.error('[EventRecordingPlan] Failed to create glue share assembly:', err);
    }
  }

  /**
   * Record share to moltbook event
   */
  async recordShareToMolt(messageId: string, postId?: string, topicName?: string): Promise<void> {
    console.log('[EventRecordingPlan] Recording share to moltbook:', { messageId, postId });
    try {
      await this.createSystemEventAssembly(
        'sharing',
        'shared-to-molt',
        `Shared to moltbook${topicName ? ` from "${topicName}"` : ''}`,
        { messageId, postId, topicName, timestamp: new Date().toISOString() }
      );
    } catch (err) {
      console.error('[EventRecordingPlan] Failed to create molt share assembly:', err);
    }
  }

  // --- Private helpers ---

  private async indexAssembly(
    assemblyResult: any,
    storyResult: any,
    planResult: any
  ): Promise<void> {
    try {
      this.assemblyDimension.indexAssembly(
        assemblyResult.idHash,
        assemblyResult.hash,
        assemblyResult.assembly,
        storyResult.story,
        planResult.plan
      );

      if (this.onIndexed) {
        await this.onIndexed();
      }
    } catch (indexErr) {
      console.error('[EventRecordingPlan] Failed to index assembly:', indexErr);
    }
  }
}
