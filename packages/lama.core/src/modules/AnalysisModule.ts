// packages/lama.core/modules/AnalysisModule.ts
/**
 * AnalysisModule - Analysis infrastructure for memories, topics, documents
 *
 * Provides:
 * - TopicAnalysisModel for conversation analysis
 * - TopicKeywordDimension for O(1) keyword lookups
 * - Persisted dimension state via DimensionStateManager
 */
import type { Module } from '@refinio/api';
import { planRegistry } from '@refinio/api/registry';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type { StoryFactory } from '@refinio/api/plan-system';
import type { MemoryPlan as CoreMemoryPlan } from '@refinio/memory.core';

// LAMA core models
import TopicAnalysisModel from '../one-ai/models/TopicAnalysisModel.js';

// Dimension and persistence
import { TopicKeywordDimension } from '../dimensions/TopicKeywordDimension.js';
import { DimensionStateManager } from '@refinio/cube.core';
import { createOneCoreStorageAdapter } from '../utils/dimensionStorage.js';

/**
 * AnalysisModule - Analysis infrastructure for memories, topics, documents
 *
 * Supplies: TopicAnalysisModel, TopicKeywordDimension
 * Demands: ChannelManager, TopicModel
 */
export class AnalysisModule implements Module {
  readonly name = 'AnalysisModule';

  static demands = [
    { targetType: 'ChannelManager', required: true },
    { targetType: 'TopicModel', required: true },
    { targetType: 'StoryFactory', required: false },      // For Journal visibility
    { targetType: 'CoreMemoryPlan', required: false }     // For Memory visibility
  ];

  static supplies = [
    { targetType: 'TopicAnalysisModel' },
    { targetType: 'TopicKeywordDimension' }
  ];

  private deps: {
    channelManager?: ChannelManager;
    topicModel?: TopicModel;
    storyFactory?: StoryFactory;
    coreMemoryPlan?: CoreMemoryPlan;
  } = {};

  public topicAnalysisModel!: TopicAnalysisModel;
  public topicKeywordDimension!: TopicKeywordDimension;

  // Dimension persistence
  private dimensionStateManager!: DimensionStateManager;
  private persistenceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly PERSISTENCE_THROTTLE_MS = 5000; // 5 seconds

  async init(): Promise<void> {
    if (!this.hasRequiredDeps()) {
      throw new Error('AnalysisModule missing required dependencies');
    }

    console.log('[AnalysisModule] Initializing analysis module...');

    const { channelManager, topicModel } = this.deps;

    // Create TopicKeywordDimension for O(1) keyword lookups
    console.log('[AnalysisModule] Creating TopicKeywordDimension...');
    this.topicKeywordDimension = new TopicKeywordDimension();

    // Initialize DimensionStateManager for persistence
    this.dimensionStateManager = new DimensionStateManager();
    await this.dimensionStateManager.init(createOneCoreStorageAdapter());
    this.dimensionStateManager.registerDimension(this.topicKeywordDimension);

    // Load saved state from previous session (if any)
    const loaded = await this.dimensionStateManager.loadLatest('topicKeyword');
    if (loaded) {
      const stats = this.topicKeywordDimension.getStats();
      console.log(`[AnalysisModule] Restored TopicKeywordDimension: ${stats.totalTopics} topics, ${stats.uniqueKeywords} unique keywords`);
    } else {
      console.log('[AnalysisModule] No previous TopicKeywordDimension state found (first run or no data)');
    }

    // Set up throttled persistence callback
    this.topicKeywordDimension.setOnIndexedCallback(() => {
      this.schedulePersistence();
    });

    console.log('[AnalysisModule] TopicKeywordDimension and DimensionStateManager initialized');

    // Create and initialize TopicAnalysisModel
    console.log('[AnalysisModule] Creating TopicAnalysisModel...');
    this.topicAnalysisModel = new TopicAnalysisModel(channelManager!, topicModel!);

    // Wire dimension into model for indexing
    this.topicAnalysisModel.setTopicKeywordDimension(this.topicKeywordDimension);

    await this.topicAnalysisModel.init();
    console.log('[AnalysisModule] TopicAnalysisModel initialized');

    // Wire StoryFactory for Journal visibility (optional)
    if (this.deps.storyFactory) {
      await this.topicAnalysisModel.setStoryFactory(this.deps.storyFactory);
      console.log('[AnalysisModule] StoryFactory wired for Journal visibility');
    }

    // Wire CoreMemoryPlan for Memory visibility (optional)
    if (this.deps.coreMemoryPlan) {
      this.topicAnalysisModel.setMemoryPlan(this.deps.coreMemoryPlan);
      console.log('[AnalysisModule] CoreMemoryPlan wired for Memory visibility');
    }

    console.log('[AnalysisModule] Initialized');
  }

  /**
   * Schedule throttled persistence
   * Coalesces multiple indexing events into a single save
   */
  private schedulePersistence(): void {
    if (this.persistenceTimer) {
      // Already scheduled, skip
      return;
    }

    this.persistenceTimer = setTimeout(async () => {
      this.persistenceTimer = null;
      try {
        await this.dimensionStateManager.saveAndPersistRef('topicKeyword');
        const stats = this.topicKeywordDimension.getStats();
        console.log(`[AnalysisModule] Persisted TopicKeywordDimension: ${stats.totalTopics} topics, ${stats.uniqueKeywords} keywords`);
      } catch (error) {
        console.error('[AnalysisModule] Failed to persist TopicKeywordDimension:', error);
      }
    }, this.PERSISTENCE_THROTTLE_MS);
  }

  async shutdown(): Promise<void> {
    console.log('[AnalysisModule] Shutting down...');

    // Cancel pending persistence timer
    if (this.persistenceTimer) {
      clearTimeout(this.persistenceTimer);
      this.persistenceTimer = null;
    }

    // Save state and persist reference before shutdown
    if (this.topicKeywordDimension && this.dimensionStateManager) {
      const stats = this.topicKeywordDimension.getStats();
      console.log(`[AnalysisModule] Saving state with ${stats.totalTopics} topics, ${stats.uniqueKeywords} keywords...`);
      await this.dimensionStateManager.saveAndPersistRef('topicKeyword');
    }

    // Shutdown TopicAnalysisModel only if initialized
    if (this.topicAnalysisModel?.state?.currentState === 'Initialised') {
      await this.topicAnalysisModel.shutdown();
    }

    console.log('[AnalysisModule] Shutdown complete');
  }

  setDependency(targetType: string, instance: any): void {
    const key = targetType.charAt(0).toLowerCase() + targetType.slice(1);
    this.deps[key as keyof typeof this.deps] = instance;
  }

  emitSupplies(registry: any): void {
    registry.supply('TopicAnalysisModel', this.topicAnalysisModel);
    registry.supply('TopicKeywordDimension', this.topicKeywordDimension);

    // Self-register plans with PlanRegistry
    planRegistry.register('topicAnalysisModel', this.topicAnalysisModel, { description: 'Topic analysis model (subjects, keywords, summaries)', version: '1.0.0' });
  }

  private hasRequiredDeps(): boolean {
    return !!(
      this.deps.channelManager &&
      this.deps.topicModel
    );
  }
}
