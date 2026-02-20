/**
 * GluePlan - Share Messages to glue.one
 *
 * Platform-agnostic plan for sharing messages to the public glue.one topic.
 * The glue.one topic has demandsTrustLevel: 'none' which makes it publicly
 * accessible (no trust certificate required for reading).
 *
 * When a message is shared to glue.one:
 * 1. The message content is posted to the glue topic
 * 2. The topic's ABAC settings (demandsTrustLevel: 'none') serve as the
 *    "no trust demand certificate" - anyone can read without trust verification
 *
 * Dependencies (injected):
 * - aiTopicManager: For getting/ensuring glue topic exists
 * - chatPlan: For posting messages to the topic
 * - ownerId: The current user's Person ID (message author)
 */

import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

// ============================================================================
// Types
// ============================================================================

/**
 * Message data structure (matches MessageData from lama.ui)
 */
export interface GlueMessageData {
  id: string;
  text: string;
  senderId: string;
  senderName: string;
  timestamp: Date;
  isOwn: boolean;
  topicName?: string;
  // Optional metadata
  subjects?: string[];
  language?: string;
  format?: 'plain' | 'markdown' | 'html' | 'onecore';
  metadata?: any;
}

export interface ShareToGlueRequest {
  /** The message to share */
  message: GlueMessageData;
  /** Optional: Custom attribution text */
  attribution?: string;
  /** Optional: Include original topic name in shared message */
  includeSourceTopic?: boolean;
}

export interface ShareToGlueResponse {
  success: boolean;
  /** The glue topic ID where the message was shared */
  glueTopicId?: string;
  /** Hash of the shared message */
  messageHash?: string;
  error?: string;
}

export interface GetGlueTopicResponse {
  success: boolean;
  topicId?: string;
  exists: boolean;
  error?: string;
}

// ============================================================================
// Dependencies Interface
// ============================================================================

export interface GluePlanDeps {
  /** AITopicManager for glue topic operations */
  aiTopicManager: {
    getGlueTopicId(): string | null;
    ensureDefaultChats(): Promise<void>;
  };
  /** ChatPlan for sending messages */
  chatPlan: {
    sendMessage(request: { topicId: string; content: string; senderId?: any }): Promise<{ success: boolean; error?: string }>;
  };
  /** Current user's Person ID */
  ownerId: SHA256IdHash<Person>;
}

// ============================================================================
// GluePlan Implementation
// ============================================================================

export class GluePlan {
  static get planId(): string { return 'glue'; }
  static get planName(): string { return 'Glue'; }
  static get description(): string { return 'Share messages to the public glue.one topic'; }
  static get version(): string { return '1.0.0'; }

  private deps: GluePlanDeps;

  constructor(deps: GluePlanDeps) {
    this.deps = deps;
  }

  /**
   * Get the glue topic ID, creating it if necessary
   */
  async getGlueTopic(): Promise<GetGlueTopicResponse> {
    try {
      // First check if glue topic already exists
      let glueTopicId = this.deps.aiTopicManager.getGlueTopicId();

      if (!glueTopicId) {
        // Ensure default chats are created (includes glue topic)
        await this.deps.aiTopicManager.ensureDefaultChats();
        glueTopicId = this.deps.aiTopicManager.getGlueTopicId();
      }

      if (!glueTopicId) {
        return {
          success: false,
          exists: false,
          error: 'Failed to create or find glue.one topic'
        };
      }

      return {
        success: true,
        topicId: glueTopicId,
        exists: true
      };
    } catch (error) {
      return {
        success: false,
        exists: false,
        error: error instanceof Error ? error.message : 'Unknown error getting glue topic'
      };
    }
  }

  /**
   * Share a message to the glue.one topic
   *
   * The message is posted to the public glue topic which has
   * demandsTrustLevel: 'none' - this serves as the "no trust demand certificate"
   * allowing anyone to read without trust verification.
   */
  async shareToGlue(request: ShareToGlueRequest): Promise<ShareToGlueResponse> {
    try {
      // Get or create glue topic
      const topicResult = await this.getGlueTopic();
      if (!topicResult.success || !topicResult.topicId) {
        return {
          success: false,
          error: topicResult.error || 'Glue topic not available'
        };
      }

      const glueTopicId = topicResult.topicId;

      // Format the message for sharing
      const sharedContent = this.formatSharedMessage(request);

      // Post to glue topic
      const sendResult = await this.deps.chatPlan.sendMessage({
        topicId: glueTopicId,
        content: sharedContent,
        senderId: this.deps.ownerId
      });

      if (!sendResult.success) {
        return {
          success: false,
          glueTopicId,
          error: sendResult.error || 'Failed to post message to glue.one'
        };
      }

      return {
        success: true,
        glueTopicId
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error sharing to glue'
      };
    }
  }

  /**
   * Format a message for sharing to glue.one
   * Includes attribution and optional source topic
   */
  private formatSharedMessage(request: ShareToGlueRequest): string {
    const { message, attribution, includeSourceTopic = false } = request;

    let content = message.text;

    // Add source topic if requested
    if (includeSourceTopic && message.topicName) {
      content = `*Shared from "${message.topicName}"*\n\n${content}`;
    }

    // Add custom attribution if provided
    if (attribution) {
      content = `${content}\n\n— ${attribution}`;
    }

    return content;
  }
}

// ============================================================================
// Factory function for easy instantiation
// ============================================================================

/**
 * Create a GluePlan instance with the required dependencies
 */
export function createGluePlan(deps: GluePlanDeps): GluePlan {
  return new GluePlan(deps);
}
