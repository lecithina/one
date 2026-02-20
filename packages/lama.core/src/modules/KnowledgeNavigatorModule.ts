/**
 * KnowledgeNavigatorModule
 * DI module for Knowledge Navigator — demands/supplies pattern
 *
 * Also hosts SubjectMemoryPlan (moved from MCPManager) — this module
 * naturally owns the knowledge dependencies SubjectMemoryPlan needs.
 */

import type { Module } from '@refinio/api';
import { planRegistry } from '@refinio/api/registry';
import type TopicAnalysisModel from '@refinio/lama.core/one-ai/models/TopicAnalysisModel.js';
import { SubjectMemoryPlan } from '@refinio/one.knowledge';

import { KnowledgeNavigatorService } from '../services/knowledge-navigator.js';
import { KnowledgeNavigatorPlan } from '../plans/KnowledgeNavigatorPlan.js';

export class KnowledgeNavigatorModule implements Module {
  readonly name = 'KnowledgeNavigatorModule';

  static demands = [
    { targetType: 'TopicAnalysisModel', required: true },
    { targetType: 'MeaningPlan', required: true },
    { targetType: 'LLMManager', required: true },
    { targetType: 'LeuteModel', required: true },
    { targetType: 'KnowledgeAssembly', required: false },
    // SubjectMemoryPlan dependencies
    { targetType: 'ChannelManager', required: false },
    { targetType: 'TopicModel', required: false },
    { targetType: 'SubjectsPlan', required: false },
    { targetType: 'EmbeddingPipeline', required: false },
    { targetType: 'CoreMemoryPlan', required: false },
    { targetType: 'AIAssistantPlan', required: false },
  ];

  static supplies = [
    { targetType: 'KnowledgeNavigatorPlan' },
    { targetType: 'SubjectMemoryPlan' },
  ];

  private deps: {
    topicAnalysisModel?: TopicAnalysisModel;
    meaningPlan?: any;
    lLMManager?: any;
    leuteModel?: any;
    knowledgeAssembly?: any;
    channelManager?: any;
    topicModel?: any;
    subjectsPlan?: any;
    embeddingPipeline?: any;
    coreMemoryPlan?: any;
    aIAssistantPlan?: any;
  } = {};

  private service!: KnowledgeNavigatorService;
  public knowledgeNavigatorPlan!: KnowledgeNavigatorPlan;
  public subjectMemoryPlan!: SubjectMemoryPlan;

  async init(): Promise<void> {
    if (!this.hasRequiredDeps()) {
      throw new Error('KnowledgeNavigatorModule missing required dependencies');
    }

    console.log('[KnowledgeNavigatorModule] Initializing...');

    this.service = new KnowledgeNavigatorService({
      topicAnalysisModel: this.deps.topicAnalysisModel!,
      meaningPlan: this.deps.meaningPlan!,
      llmManager: this.deps.lLMManager!,
      leuteModel: this.deps.leuteModel!,
      knowledgeAssembly: this.deps.knowledgeAssembly,
    });

    this.knowledgeNavigatorPlan = new KnowledgeNavigatorPlan(this.service);

    // Create SubjectMemoryPlan with constructor deps
    this.subjectMemoryPlan = new SubjectMemoryPlan(
      this.deps.subjectsPlan || null,
      this.deps.topicAnalysisModel!,
      this.deps.channelManager
    );

    // Wire extended dependencies that are already available
    const extDeps: any = {};
    if (this.deps.topicModel) extDeps.topicModel = this.deps.topicModel;
    if (this.deps.coreMemoryPlan) extDeps.memoryStorageHandler = this.deps.coreMemoryPlan;
    if (this.deps.aIAssistantPlan) extDeps.aiAssistantModel = this.deps.aIAssistantPlan;
    if (this.deps.meaningPlan?.dimension) extDeps.meaningDimension = this.deps.meaningPlan.dimension;
    if (this.deps.embeddingPipeline) extDeps.embeddingPipeline = this.deps.embeddingPipeline;
    if (Object.keys(extDeps).length > 0) {
      this.subjectMemoryPlan.setExtendedDependencies(extDeps);
    }

    // Subscribe to subject creation events for auto-placement (T017)
    this.service.subscribeToSubjectCreation();

    console.log('[KnowledgeNavigatorModule] Initialized');
  }

  async shutdown(): Promise<void> {
    console.log('[KnowledgeNavigatorModule] Shutting down...');
    this.service?.shutdown();
    console.log('[KnowledgeNavigatorModule] Shutdown complete');
  }

  setDependency(targetType: string, instance: any): void {
    const key = targetType.charAt(0).toLowerCase() + targetType.slice(1);
    this.deps[key as keyof typeof this.deps] = instance;

    // Wire late-arriving optional deps to SubjectMemoryPlan
    if (this.subjectMemoryPlan) {
      switch (targetType) {
        case 'EmbeddingPipeline':
          this.subjectMemoryPlan.setExtendedDependencies({ embeddingPipeline: instance });
          break;
        case 'AIAssistantPlan':
          this.subjectMemoryPlan.setExtendedDependencies({ aiAssistantModel: instance });
          break;
        case 'CoreMemoryPlan':
          this.subjectMemoryPlan.setExtendedDependencies({ memoryStorageHandler: instance });
          break;
        case 'TopicModel':
          this.subjectMemoryPlan.setExtendedDependencies({ topicModel: instance });
          break;
      }
    }
  }

  emitSupplies(registry: any): void {
    registry.supply('KnowledgeNavigatorPlan', this.knowledgeNavigatorPlan);
    registry.supply('SubjectMemoryPlan', this.subjectMemoryPlan);

    // Self-register plans with PlanRegistry
    planRegistry.register('knowledgeNavigator', this.knowledgeNavigatorPlan, { description: 'Knowledge graph navigation', version: '1.0.0' });
    planRegistry.register('subjectMemory', this.subjectMemoryPlan, {
      description: 'Subject memory tools (memory_context, memory_search, etc.)',
      version: '1.0.0'
    });
  }

  private hasRequiredDeps(): boolean {
    return !!(
      this.deps.topicAnalysisModel &&
      this.deps.meaningPlan &&
      this.deps.lLMManager &&
      this.deps.leuteModel
    );
  }
}
