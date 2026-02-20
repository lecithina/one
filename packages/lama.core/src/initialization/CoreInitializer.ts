/**
 * CoreInitializer - Centralized initialization orchestration
 *
 * Provides initializeCoreModels and shutdownCoreModels functions for backward
 * compatibility with consuming code. Internally enforces correct initialization order.
 *
 * CRITICAL ORDER: LeuteModel → LLM infrastructure → ChannelManager → TopicModel
 * Reason: ChannelManager processes existing messages on init, needs LLM cache populated.
 */

import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type ConnectionsModel from '@refinio/one.models-exp/lib/models/ConnectionsModel.js';

export interface InitializationProgress {
  stage: string;
  percent: number;
  message: string;
}

export interface CoreModelsConfig {
  oneCore: any;
  leuteModel: LeuteModel;
  channelManager: ChannelManager;
  topicModel: TopicModel;
  connections?: ConnectionsModel;
  llmManager?: any;
  llmObjectManager?: any;
  aiAssistantModel?: any;
  chatPlan?: any;
  topicAnalysisModel?: any;
  topicGroupManager?: any;
}

/**
 * Initialize core models in correct order.
 * Order is critical: LeuteModel → LLM → ChannelManager → TopicModel → Connections → Plans
 */
export async function initializeCoreModels(
  config: CoreModelsConfig,
  onProgress?: (progress: InitializationProgress) => void
): Promise<void> {
  const report = (stage: string, percent: number, message: string) => {
    onProgress?.({ stage, percent, message });
  };

  // Stage 1: LeuteModel (identity foundation)
  report('LeuteModel', 10, 'Initializing identity model...');
  if (config.leuteModel) {
    await config.leuteModel.init();
  }
  report('LeuteModel', 20, 'Identity model ready');

  // Stage 2: LLM infrastructure (before ChannelManager!)
  report('LLM', 30, 'Initializing LLM infrastructure...');
  if (config.llmObjectManager) {
    await config.llmObjectManager.initialize?.();
  }
  if (config.llmManager) {
    await config.llmManager.init?.();
  }
  report('LLM', 40, 'LLM infrastructure ready');

  // Stage 3: ChannelManager (needs LLM cache for message processing)
  report('ChannelManager', 50, 'Initializing channel manager...');
  if (config.channelManager) {
    await config.channelManager.init();
  }
  report('ChannelManager', 60, 'Channel manager ready');

  // Stage 4: TopicModel
  report('TopicModel', 70, 'Initializing topic model...');
  if (config.topicModel) {
    await config.topicModel.init();
  }
  report('TopicModel', 75, 'Topic model ready');

  // Stage 5: Connections (P2P/CHUM)
  report('Connections', 80, 'Initializing connections...');
  if (config.connections) {
    await config.connections.init();
  }
  report('Connections', 85, 'Connections ready');

  // Stage 6: AI and Chat plans
  report('Plans', 90, 'Initializing plans...');
  if (config.aiAssistantModel) {
    await config.aiAssistantModel.init?.();
  }
  if (config.chatPlan) {
    await config.chatPlan.init?.();
  }
  if (config.topicAnalysisModel) {
    await config.topicAnalysisModel.init?.();
  }
  if (config.topicGroupManager) {
    await config.topicGroupManager.init?.();
  }
  report('Plans', 100, 'All plans ready');
}

/**
 * Shutdown core models in reverse order.
 */
export async function shutdownCoreModels(
  config: Partial<CoreModelsConfig>
): Promise<void> {
  // Shutdown in reverse order of initialization
  if (config.topicGroupManager?.shutdown) {
    await config.topicGroupManager.shutdown();
  }
  if (config.topicAnalysisModel?.shutdown) {
    await config.topicAnalysisModel.shutdown();
  }
  if (config.chatPlan?.shutdown) {
    await config.chatPlan.shutdown();
  }
  if (config.aiAssistantModel?.shutdown) {
    await config.aiAssistantModel.shutdown();
  }
  if (config.connections?.shutdown) {
    await config.connections.shutdown();
  }
  if (config.topicModel?.shutdown) {
    await config.topicModel.shutdown();
  }
  if (config.channelManager?.shutdown) {
    await config.channelManager.shutdown();
  }
  if (config.llmManager?.shutdown) {
    await config.llmManager.shutdown();
  }
  if (config.llmObjectManager?.shutdown) {
    await config.llmObjectManager.shutdown();
  }
  if (config.leuteModel?.shutdown) {
    await config.leuteModel.shutdown();
  }
}
