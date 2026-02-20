/**
 * Chat Memory Plan
 * Platform-agnostic plan for chat-memory integration
 *
 * All methods accept a single params object to work with MCP/REST transports.
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { ChatMemoryService } from '../services/ChatMemoryService.js';
import type {
  ChatMemoryConfig,
  ChatMemoryAssociation,
  ExtractSubjectsRequest,
  ExtractSubjectsResponse,
  FindRelatedMemoriesResponse
} from '../types/chat-memory-types.js';

export interface ChatMemoryPlanDependencies {
  chatMemoryService: ChatMemoryService;
}

// Params interfaces for MCP/REST compatibility
export interface EnableMemoriesParams {
  topicId: SHA256IdHash<any>;
  autoExtract?: boolean;
  keywords?: string[];
}

export interface DisableMemoriesParams {
  topicId: SHA256IdHash<any>;
}

export interface ToggleMemoriesParams {
  topicId: SHA256IdHash<any>;
}

export interface GetMemoryStatusParams {
  topicId?: SHA256IdHash<any>;
}

export interface FindRelatedMemoriesParams {
  topicId: SHA256IdHash<any>;
  keywords: string[];
  limit?: number;
}

export interface GetAssociationsParams {
  topicId: SHA256IdHash<any>;
}

export interface UpdateMemoryFromChatParams {
  subjectIdHash: SHA256IdHash<any>;
  topicId: SHA256IdHash<any>;
  newKeywords: string[];
  additionalDescription?: string;
}

export interface AutoExtractFromTopicParams {
  topicId: SHA256IdHash<any>;
  messageLimit?: number;
}

export interface GetMemorySuggestionsParams {
  topicId: SHA256IdHash<any>;
  recentKeywords: string[];
  limit?: number;
}

/**
 * ChatMemoryPlan
 *
 * Provides plan methods for chat-memory operations:
 * - Enable/disable memories per topic
 * - Extract subjects from chat messages
 * - Find related memories by keywords
 * - Manage memory updates
 */
export class ChatMemoryPlan {
  constructor(private deps: ChatMemoryPlanDependencies) {}

  /**
   * Enable memory extraction for a chat topic
   */
  async enableMemories(params: EnableMemoriesParams): Promise<ChatMemoryConfig> {
    const { topicId, autoExtract = true, keywords = [] } = params;
    return await this.deps.chatMemoryService.enableMemories(topicId, {
      autoExtract,
      keywords
    });
  }

  /**
   * Disable memory extraction for a chat topic
   */
  async disableMemories(params: DisableMemoriesParams): Promise<void> {
    await this.deps.chatMemoryService.disableMemories(params.topicId);
  }

  /**
   * Toggle memory extraction for a chat topic
   */
  async toggleMemories(params: ToggleMemoriesParams): Promise<boolean> {
    const { topicId } = params;
    const isEnabled = this.deps.chatMemoryService.isEnabled(topicId);

    if (isEnabled) {
      await this.disableMemories({ topicId });
      return false;
    } else {
      await this.enableMemories({ topicId });
      return true;
    }
  }

  /**
   * Get memory status for a chat topic (or global status if no topicId)
   */
  getMemoryStatus(params?: GetMemoryStatusParams): {
    enabled: boolean;
    config?: ChatMemoryConfig;
  } {
    // If no topicId provided, return global memory enabled status
    if (!params?.topicId) {
      return { enabled: false };
    }

    const enabled = this.deps.chatMemoryService.isEnabled(params.topicId);
    const config = this.deps.chatMemoryService.getConfig(params.topicId);

    return { enabled, config };
  }

  /**
   * Extract subjects from chat messages and store as memories
   */
  async extractSubjects(
    request: ExtractSubjectsRequest
  ): Promise<ExtractSubjectsResponse> {
    return await this.deps.chatMemoryService.extractAndStoreSubjects(request);
  }

  /**
   * Find related memories for a chat topic
   */
  async findRelatedMemories(
    params: FindRelatedMemoriesParams
  ): Promise<FindRelatedMemoriesResponse> {
    const { topicId, keywords, limit = 10 } = params;
    return await this.deps.chatMemoryService.findRelatedMemories({
      topicId,
      keywords,
      limit,
      minRelevance: 0.3
    });
  }

  /**
   * Get all memory associations for a chat topic
   */
  async getAssociations(params: GetAssociationsParams): Promise<ChatMemoryAssociation[]> {
    return await this.deps.chatMemoryService.getAssociations(params.topicId);
  }

  /**
   * Update a memory with new information from chat
   */
  async updateMemoryFromChat(params: UpdateMemoryFromChatParams): Promise<void> {
    const { subjectIdHash, topicId, newKeywords, additionalDescription } = params;
    await this.deps.chatMemoryService.updateMemory(
      subjectIdHash,
      topicId,
      newKeywords,
      additionalDescription
    );
  }

  /**
   * Auto-extract subjects from recent messages in a topic
   *
   * This is typically called:
   * - When memories are first enabled
   * - Periodically for active chats
   * - On demand from UI
   */
  async autoExtractFromTopic(
    params: AutoExtractFromTopicParams
  ): Promise<ExtractSubjectsResponse> {
    const { topicId, messageLimit = 50 } = params;

    if (!this.deps.chatMemoryService.isEnabled(topicId)) {
      throw new Error(`Memories not enabled for topic: ${topicId}`);
    }

    return await this.extractSubjects({
      topicId,
      limit: messageLimit,
      includeContext: true
    });
  }

  /**
   * Get memory suggestions for current chat context
   *
   * Returns relevant memories based on recent message keywords
   */
  async getMemorySuggestions(
    params: GetMemorySuggestionsParams
  ): Promise<FindRelatedMemoriesResponse> {
    const { topicId, recentKeywords, limit = 5 } = params;
    return await this.findRelatedMemories({ topicId, keywords: recentKeywords, limit });
  }
}
