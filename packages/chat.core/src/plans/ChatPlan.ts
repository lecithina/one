/**
 * Chat Plan (Pure Business Logic)
 *
 * Transport-agnostic plan for chat operations.
 * Can be used from both Electron IPC and Web Worker contexts.
 * Pattern based on refinio.api architecture.
 *
 * SELF-SUFFICIENT: Creates GroupPlan internally using nodeOneCore.topicModel.
 * Platform code just needs to pass fundamental dependencies.
 */

import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person, Group, HashGroup } from '@refinio/one.core-exp/lib/recipes.js';
import type { SetAccessParam } from '@refinio/one.core-exp/lib/access.js';
import type { Topic } from '@refinio/one.models-exp/lib/recipes/ChatRecipes.js';
import type { ChannelInfo } from '@refinio/one.models-exp/lib/recipes/ChannelRecipes.js';
import { SET_ACCESS_MODE } from '@refinio/one.core-exp/lib/storage-base-common.js';
import { getObjectByIdHash, getIdObject, storeVersionedObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { getObject, storeUnversionedObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { createAccess } from '@refinio/one.core-exp/lib/access.js';
import { GroupPlan as GroupPlanImpl, GroupPlanStorageDeps } from './GroupPlan.js';
import { createP2PTopic } from '../services/P2PTopicService.js';

// StoryFactory interface for optional Story/Assembly tracking
export interface StoryFactory {
  recordExecution(metadata: any, operation: () => Promise<any>): Promise<any>;
}

// Dimension interfaces - lightweight types so chat.core doesn't depend on lama.core
// These mirror the actual dimension classes in lama.core/dimensions/

/** Lightweight contact entry from ContactDimension */
export interface ChatPlanContactEntry {
    personIdHash: string;
    someoneIdHash: string;
    name: string;
}

/** Lightweight topic entry from TopicDimension */
export interface ChatPlanTopicEntry {
    topicIdHash: string;
    channelIdHash: string;
    name: string;              // originalName
    displayName: string;
    participantIds: string[];
    lastActivity: number;
    source?: string;           // conversation source: 'hi' | 'lama' | 'glue' | 'molt' | 'whatsapp'
}

/** Interface for ContactDimension - O(1) contact lookups */
export interface ChatPlanContactDimension {
    getByPersonId(personIdHash: string): ChatPlanContactEntry | undefined;
    getBySomeoneId(someoneIdHash: string): ChatPlanContactEntry | undefined;
    all(): ChatPlanContactEntry[];
}

/** Lightweight message entry from MessageDimension */
export interface ChatPlanMessageEntry {
    entryHash: string;
    dataHash: string;
    timestamp: number;
    authorId: string;
}

/** Interface for MessageDimension - per-topic sorted message index */
export interface ChatPlanMessageDimension {
    getRecent(topicIdHash: string, count: number): ChatPlanMessageEntry[];
    getBefore(topicIdHash: string, before: number, count: number): ChatPlanMessageEntry[];
    getCount(topicIdHash: string): number;
    has(topicIdHash: string): boolean;
}

/** Interface for TopicDimension - O(1) topic lookups */
export interface ChatPlanTopicDimension {
    getByTopicId(topicIdHash: string): ChatPlanTopicEntry | undefined;
    getByChannel(channelIdHash: string): ChatPlanTopicEntry | undefined;
    getByName(name: string): ChatPlanTopicEntry | undefined;
    allByLastActivity(): ChatPlanTopicEntry[];
    all(): ChatPlanTopicEntry[];
    allTopicIds(): string[];
}

// GroupPlan interface for topic operations
export interface GroupPlan {
  createTopic(request: any): Promise<any>;
  getTopic(request: any): Promise<any>;
  getTopicParticipants(request: any): Promise<any>;
  addParticipants(request: any): Promise<any>;
}

// Request/Response types
export interface InitializeDefaultChatsRequest {
  // No parameters
}

export interface InitializeDefaultChatsResponse {
  success: boolean;
  error?: string;
}

export interface UIReadyRequest {
  // No parameters
}

export interface UIReadyResponse {
  success: boolean;
  error?: string;
}

export interface SendMessageRequest {
  topicId: string;
  content: string;  // Changed from 'text' to match response format
  attachments?: any[];
  senderId?: any;  // Optional: Person ID of the sender (defaults to nodeOneCore.ownerId)
  replyTo?: string;  // dataHash of the message being replied to
}

export interface SendMessageResponse {
  success: boolean;
  data?: any;
  error?: string;
}

export interface GetMessagesRequest {
  topicId: string;
  limit?: number;
  offset?: number;
  before?: number;  // Timestamp cursor for scroll-up (load messages before this timestamp)
}

export interface GetMessagesResponse {
  success: boolean;
  messages?: any[];
  total?: number;
  hasMore?: boolean;
  error?: string;
}

export interface CreateConversationRequest {
  type?: string;
  participants?: any[];
  name?: string | null;
}

export interface CreateConversationResponse {
  success: boolean;
  data?: any;
  error?: string;
}

export interface CreateP2PConversationRequest {
  localPersonId: any;
  remotePersonId: any;
}

export interface CreateP2PConversationResponse {
  success: boolean;
  topicId?: string;
  topicRoom?: any;
  error?: string;
}

export interface GetConversationsRequest {
  limit?: number;
  offset?: number;
}

export interface GetConversationsResponse {
  success: boolean;
  data?: any[];
  error?: string;
}

export interface GetConversationRequest {
  topicId: string;
}

export interface GetConversationResponse {
  success: boolean;
  data?: any;
  error?: string;
}

export interface GetCurrentUserRequest {
  // No parameters
}

export interface GetCurrentUserResponse {
  success: boolean;
  user?: {
    id: string;
    name: string;
  };
  error?: string;
}

export interface AddParticipantsRequest {
  topicId: string;
  participantIds: string[];
}

export interface AddParticipantsResponse {
  success: boolean;
  data?: {
    topicId: string;
    addedParticipants: string[];
    newConversationId?: string;  // Present when a new chat is created (different group)
  };
  error?: string;
}

export interface ClearConversationRequest {
  topicId: string;
}

export interface ClearConversationResponse {
  success: boolean;
  error?: string;
}

export interface EditMessageRequest {
  messageId: string;
  topicId: string;
  newText: string;
  editReason?: string;
}

export interface EditMessageResponse {
  success: boolean;
  data?: any;
  error?: string;
}

export interface DeleteMessageRequest {
  messageId: string;
  topicId: string;
  reason?: string;
}

export interface DeleteMessageResponse {
  success: boolean;
  error?: string;
}

export interface GetMessageHistoryRequest {
  messageId: string;
}

export interface GetMessageHistoryResponse {
  success: boolean;
  history?: any[];
  error?: string;
}

export interface ExportMessageCredentialRequest {
  messageId: string;
}

export interface ExportMessageCredentialResponse {
  success: boolean;
  credential?: string;
  error?: string;
}

export interface VerifyMessageAssertionRequest {
  certificateHash: string;
  messageHash: string;
}

export interface VerifyMessageAssertionResponse {
  success: boolean;
  valid?: boolean;
  error?: string;
}

/**
 * ChatPlan - Pure business logic for chat operations
 *
 * SELF-SUFFICIENT: Automatically creates GroupPlan using nodeOneCore.topicModel.
 * For group conversations with proper Group/HashGroup structure, use createGroupConversation().
 *
 * Dependencies injected via constructor:
 * - nodeOneCore: The ONE.core instance with topicModel, leuteModel, storage functions
 * - stateManager: State management service (optional)
 * - messageVersionManager: Message versioning manager (optional)
 * - messageAssertionManager: Message assertion/certificate manager (optional)
 * - groupPlan: Advanced override for custom GroupPlan (optional - for power users)
 * - storyFactory: Story/Assembly automation (optional - for compatibility)
 *
 * Platform code can now simply:
 * ```typescript
 * const chatPlan = new ChatPlan(nodeOneCore);
 * ```
 */
export class ChatPlan {
  static get planId(): string { return 'chat'; }
  static get planName(): string { return 'Chat'; }
  static get description(): string { return 'Manages chat conversations, messages, and participants'; }
  static get version(): string { return '1.0.0'; }

  private nodeOneCore: any;
  private stateManager: any;
  private messageVersionManager: any;
  private messageAssertionManager: any;
  private groupPlan?: GroupPlan;
  private storyFactory?: StoryFactory;
  private contactDimension?: ChatPlanContactDimension;
  private topicDimension?: ChatPlanTopicDimension;
  private messageDimension?: ChatPlanMessageDimension;

  constructor(
    nodeOneCore: any,
    stateManager?: any,
    messageVersionManager?: any,
    messageAssertionManager?: any,
    groupPlan?: GroupPlan,
    storyFactory?: StoryFactory
  ) {
    this.nodeOneCore = nodeOneCore;
    this.stateManager = stateManager;
    this.messageVersionManager = messageVersionManager;
    this.messageAssertionManager = messageAssertionManager;
    this.storyFactory = storyFactory;

    // Create GroupPlan if not provided (using topicModel from nodeOneCore)
    if (groupPlan) {
      // Use provided GroupPlan (backward compatibility or power user override)
      this.groupPlan = groupPlan;
    } else if (nodeOneCore.topicModel && nodeOneCore.ownerId) {
      // Auto-create GroupPlan with TopicModel
      const storageDeps: GroupPlanStorageDeps = {
        getObjectByIdHash: nodeOneCore.getObjectByIdHash || getObjectByIdHash,
        getObject: nodeOneCore.getObject || getObject,
        calculateIdHashOfObj: nodeOneCore.calculateIdHashOfObj || calculateIdHashOfObj,
        storeUnversionedObject: nodeOneCore.storeUnversionedObject || storeUnversionedObject,
        storeVersionedObject: nodeOneCore.storeVersionedObject || storeVersionedObject
      };
      this.groupPlan = new GroupPlanImpl(nodeOneCore.topicModel, storageDeps, nodeOneCore.ownerId);
      console.log('[ChatPlan] Auto-created GroupPlan with TopicModel');
    }
  }

  /**
   * Set message managers after initialization
   */
  setMessageManagers(versionManager: any, assertionManager: any): void {
    this.messageVersionManager = versionManager;
    this.messageAssertionManager = assertionManager;
  }

  /**
   * Set GroupPlan after initialization (for gradual adoption)
   */
  setGroupPlan(plan: GroupPlan): void {
    this.groupPlan = plan;
  }

  /**
   * Set StoryFactory after initialization (for gradual adoption)
   */
  setStoryFactory(factory: StoryFactory): void {
    this.storyFactory = factory;
  }

  /**
   * Set ContactDimension for O(1) contact lookups (replaces leuteModel.others() scans)
   */
  setContactDimension(dimension: ChatPlanContactDimension): void {
    this.contactDimension = dimension;
  }

  /**
   * Set TopicDimension for O(1) topic lookups (replaces topics.all() scans)
   */
  setTopicDimension(dimension: ChatPlanTopicDimension): void {
    this.topicDimension = dimension;
  }

  /**
   * Set MessageDimension for O(log n) message queries (replaces retrieveAllMessages)
   */
  setMessageDimension(dimension: ChatPlanMessageDimension): void {
    this.messageDimension = dimension;
  }

  /**
   * Get current instance version hash for Story/Assembly tracking
   */
  private getCurrentInstanceVersion(): string {
    // Try to get from nodeOneCore, fallback to timestamp if not available
    return this.nodeOneCore.instanceVersion || `instance-${Date.now()}`;
  }

  /**
   * Initialize default chats
   */
  async initializeDefaultChats(_request: InitializeDefaultChatsRequest): Promise<InitializeDefaultChatsResponse> {
    try {
      if (!this.nodeOneCore.initialized || !this.nodeOneCore.topicModel) {
        return { success: false, error: 'Node not ready' };
      }

      // Don't create any chats here - they should only be created when we have an AI model
      return { success: true };
    } catch (error) {
      console.error('[ChatPlan] Error initializing default chats:', error);
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * UI ready signal
   */
  async uiReady(_request: UIReadyRequest): Promise<UIReadyResponse> {
    try {
      // Notify the PeerMessageListener that UI is ready (platform-specific)
      if (this.nodeOneCore.peerMessageListener) {
        // This will be handled by the platform-specific adapter
      }
      return { success: true };
    } catch (error) {
      console.error('[ChatPlan] Error in uiReady:', error);
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Send a message to a conversation
   */
  async sendMessage(request: SendMessageRequest): Promise<SendMessageResponse> {
    // Disabled: Pollutes JSON-RPC stdout in MCP server
    // console.error('[ChatPlan] Send message:', { topicId: request.topicId, content: request.content, senderId: request.senderId });

    // Use provided senderId or default to owner
    const userId = request.senderId || this.nodeOneCore.ownerId || this.stateManager?.getState('user.id');

    // StoryFactory disabled - Story requires product (Assembly) reference which isn't implemented yet
    // TODO: Re-enable when Assembly/Story integration is complete
    return await this.sendMessageInternal(request, userId);
  }

  /**
   * Internal implementation of sendMessage (wrapped by Story recording)
   */
  private async sendMessageInternal(request: SendMessageRequest, userId: string | null): Promise<SendMessageResponse> {
    try {
      if (!this.nodeOneCore.initialized || !this.nodeOneCore.topicModel) {
        throw new Error('TopicModel not initialized');
      }

      if (!userId) {
        throw new Error('User not authenticated');
      }

      // Validate topicId
      if (!request.topicId || typeof request.topicId !== 'string') {
        throw new Error(`Invalid topicId: ${request.topicId}`);
      }

      // Allow empty content if attachments are present
      const hasContent = request.content && request.content.trim().length > 0;
      const hasAttachments = request.attachments && request.attachments.length > 0;

      if (!hasContent && !hasAttachments) {
        throw new Error('Message content cannot be empty');
      }

      console.log('[ChatPlan.sendMessage] 📤 Sending to:', request.topicId?.substring(0, 20) + '...');

      // Get topic room
      let topicRoom: any;
      try {
        topicRoom = await this.nodeOneCore.topicModel.enterTopicRoom(request.topicId);
      } catch (error) {
        console.error('[ChatPlan] Topic does not exist for conversation:', request.topicId);
        throw new Error(`Topic ${request.topicId} not found. Topics should be created before sending messages.`);
      }

      // Debug: log topic and channel info
      const topicChannel = topicRoom.topic?.channel;
      console.log('[ChatPlan.sendMessage] 📋 Topic found:', {
        id: topicRoom.topic?.id?.substring(0, 20),
        channel: topicChannel?.substring(0, 16)
      });

      // Send message with or without attachments
      // Pass author (userId) to properly attribute messages (critical for AI identity)
      const author = userId as SHA256IdHash<Person>;

      if (request.attachments && request.attachments.length > 0) {
        // Transform attachments to the format expected by sendMessageWithAttachmentAsHash
        const attachmentObjects = request.attachments.map(att => {
          // If it's already an object with hash and type, use it
          if (typeof att === 'object' && att.hash && att.type) {
            return {
              hash: att.hash,
              type: att.type,
              metadata: att.mimeType || att.name || att.size ? {
                name: att.name,
                mimeType: att.mimeType,
                size: att.size
              } : undefined
            };
          }
          // Legacy: If it's a string, assume it's a BLOB hash
          if (typeof att === 'string') {
            return { hash: att, type: 'BLOB' };
          }
          // Fallback: Extract hash and assume BLOB
          return { hash: att.hash || att.id, type: 'BLOB' };
        }).filter(att => att.hash); // Filter out any attachments without hashes

        await topicRoom.sendMessageWithAttachmentAsHash(
          request.content || '',
          attachmentObjects,
          author,
          undefined,
          request.replyTo
        );
      } else {
        await topicRoom.sendMessage(request.content, author, undefined, request.replyTo);
      }

      // AI response is handled by AIMessageListener
      // AIMessageListener detects channel updates (local and remote) and triggers processMessage

      return {
        success: true,
        data: {
          id: `msg-${Date.now()}`,
          topicId: request.topicId,
          content: request.content,
          sender: this.nodeOneCore.ownerId,
          senderName: 'You',
          timestamp: Date.now(),
          attachments: request.attachments || []
        }
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get messages for a conversation.
   *
   * Fast path (MessageDimension available): queries dimension for message metadata,
   * then loads only the requested slice of content. O(limit) content loads instead of O(total).
   *
   * Fallback path: loads all messages via topicRoom.retrieveAllMessages() (legacy O(N)).
   */
  async getMessages(request: GetMessagesRequest): Promise<GetMessagesResponse> {
    try{
      if (!this.nodeOneCore.initialized || !this.nodeOneCore.topicModel) {
        throw new Error('TopicModel not initialized');
      }

      const limit = request.limit || 50;
      const startTime = Date.now();
      console.log('[ChatPlan.getMessages] 📥 Request:', request.topicId?.substring(0, 20) + '...');

      if (!this.messageDimension) {
        throw new Error('MessageDimension not initialized');
      }

      const entries = request.before
        ? this.messageDimension.getBefore(request.topicId, request.before, limit)
        : this.messageDimension.getRecent(request.topicId, limit);

      const total = this.messageDimension.getCount(request.topicId);
      console.log(`[ChatPlan.getMessages] ⚡ MessageDimension: ${entries.length}/${total} entries in ${Date.now() - startTime}ms`);

      if (entries.length === 0) {
        return { success: true, messages: [], total, hasMore: false };
      }

      // Build participant name cache
      const participantNameCache = await this.buildParticipantNameCache(request.topicId);

      // Load content for only the requested entries (O(limit), not O(total))
      const ownerId = this.nodeOneCore.ownerId;
      const formattedMessages = await Promise.all(entries.map(async (entry) => {
        return this.formatMessageFromEntry(entry, ownerId, participantNameCache);
      }));

      // Determine hasMore: if we got a full page AND there are more messages before
      const hasMore = request.before
        ? entries.length === limit
        : total > limit;

      console.log(`[ChatPlan.getMessages] ✅ Returning ${formattedMessages.length} messages in ${Date.now() - startTime}ms`);
      return {
        success: true,
        messages: formattedMessages,
        total,
        hasMore
      };
    } catch (error) {
      console.error('[ChatPlan] Error getting messages:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Build participant name cache for a topic.
   * O(P) where P = participants (usually 2-5).
   */
  private async buildParticipantNameCache(topicId: string): Promise<Map<string, string>> {
    const participantNameCache = new Map<string, string>();
    try {
      let topicRoom;
      try {
        topicRoom = await this.nodeOneCore.topicModel.enterTopicRoom(topicId);
      } catch {
        return participantNameCache;
      }
      const channelInfo = await getIdObject(topicRoom.topic.channel);
      const participantsHash = channelInfo?.participants;
      if (participantsHash) {
        const hashGroup = await getObject(participantsHash) as HashGroup<Person>;
        if (hashGroup?.person) {
          const participantIds = Array.from(hashGroup.person) as SHA256IdHash<Person>[];

          await Promise.all(participantIds.map(async (personId) => {
            const personIdStr = personId.toString();

            if (personIdStr === this.nodeOneCore.ownerId?.toString()) {
              participantNameCache.set(personIdStr, 'You');
              return;
            }

            if (this.nodeOneCore.aiAssistantModel) {
              const ai = this.nodeOneCore.aiAssistantModel.getAIByPersonIdHash?.(personId);
              if (ai) {
                participantNameCache.set(personIdStr, ai.displayName || ai.modelId || 'AI');
                return;
              }
            }

            if (this.contactDimension) {
              const entry = this.contactDimension.getByPersonId(personIdStr);
              if (entry?.name) {
                participantNameCache.set(personIdStr, entry.name);
                return;
              }
            }
            if (this.nodeOneCore.leuteModel) {
              try {
                const name = this.nodeOneCore.leuteModel.getPersonName(personId);
                if (name && name !== 'N/A') {
                  participantNameCache.set(personIdStr, name);
                }
              } catch {
                // Ignore lookup errors
              }
            }
          }));
        }
      }
    } catch (e) {
      console.error('[ChatPlan] Failed to build participant cache:', e);
    }
    return participantNameCache;
  }

  /**
   * Format a message from a MessageDimension entry.
   * Loads only the ObjectData content for this specific message.
   */
  private async formatMessageFromEntry(
    entry: ChatPlanMessageEntry,
    ownerId: any,
    participantNameCache: Map<string, string>
  ): Promise<any> {
    // Load the ObjectData content by hash
    let msgData: any = {};
    try {
      msgData = await getObject(entry.dataHash as SHA256Hash);
    } catch (error) {
      console.warn('[ChatPlan] Failed to load message content:', entry.dataHash?.substring(0, 16), error);
    }

    const senderStr = entry.authorId;
    const isOwn = senderStr === ownerId?.toString();

    let senderName = senderStr ? participantNameCache.get(senderStr) : undefined;
    if (!senderName && senderStr && !isOwn) {
      senderName = this.resolveSenderName(senderStr, participantNameCache);
    }
    if (!senderName) senderName = isOwn ? 'You' : 'Unknown';

    let isAI = false;
    if (senderStr && this.nodeOneCore.aiAssistantModel) {
      try {
        isAI = this.nodeOneCore.aiAssistantModel.isAIPerson(senderStr);
      } catch { isAI = false; }
    }

    const thinking = msgData?.thinking;

    // Resolve reply context
    let replyTo: { messageId: string; text: string; senderName: string } | undefined;
    if (msgData?.replyTo) {
      try {
        const replyData = await getObject(msgData.replyTo as SHA256Hash);
        const replySender = (replyData as any)?.sender?.toString();
        const replySenderName = replySender ? (participantNameCache.get(replySender) || 'Unknown') : 'Unknown';
        replyTo = {
          messageId: msgData.replyTo,
          text: ((replyData as any)?.text || '').substring(0, 100),
          senderName: replySenderName
        };
      } catch {
        replyTo = {
          messageId: msgData.replyTo,
          text: '[Message not found]',
          senderName: 'Unknown'
        };
      }
    }

    // Load attachments
    const rawAttachments = msgData?.attachments || [];
    const attachments = await this.loadAttachments(rawAttachments);

    return {
      id: entry.entryHash,
      dataHash: entry.dataHash,
      content: msgData?.text || '',
      sender: senderStr,
      senderName,
      timestamp: entry.timestamp,
      attachments,
      creationTime: entry.timestamp,
      thinking,
      isAI,
      isOwn,
      replyTo,
      format: 'markdown' as const
    };
  }

  /**
   * Format a message from a raw ObjectData (fallback path).
   */
  private async formatMessageFromObjectData(
    msg: any,
    ownerId: any,
    participantNameCache: Map<string, string>
  ): Promise<any> {
    // ChatMessage.sender is authoritative; ObjectData.author is Signature metadata
    // (undefined for bulk imports, channel owner otherwise)
    const sender = msg.data?.sender || msg.author;
    const senderStr = sender?.toString();
    const isOwn = senderStr === ownerId?.toString();

    let senderName = senderStr ? participantNameCache.get(senderStr) : undefined;
    if (!senderName && senderStr && !isOwn) {
      senderName = this.resolveSenderName(senderStr, participantNameCache);
    }
    if (!senderName) senderName = isOwn ? 'You' : 'Unknown';

    let isAI = false;
    if (sender && this.nodeOneCore.aiAssistantModel) {
      try {
        isAI = this.nodeOneCore.aiAssistantModel.isAIPerson(sender);
      } catch { isAI = false; }
    }

    const thinking = msg.data?.thinking || msg.thinking;

    // Resolve reply context
    let replyTo: { messageId: string; text: string; senderName: string } | undefined;
    const replyToHash = msg.data?.replyTo;
    if (replyToHash) {
      try {
        const replyData = await getObject(replyToHash as SHA256Hash);
        const replySender = (replyData as any)?.sender?.toString();
        const replySenderName = replySender ? (participantNameCache.get(replySender) || 'Unknown') : 'Unknown';
        replyTo = {
          messageId: replyToHash,
          text: ((replyData as any)?.text || '').substring(0, 100),
          senderName: replySenderName
        };
      } catch {
        replyTo = {
          messageId: replyToHash,
          text: '[Message not found]',
          senderName: 'Unknown'
        };
      }
    }

    const rawAttachments = msg.data?.attachments || [];
    const attachments = await this.loadAttachments(rawAttachments);

    return {
      id: msg.id,
      dataHash: msg.dataHash,
      content: msg.data?.text || msg.text || '',
      sender,
      senderName,
      timestamp: msg.creationTime ? new Date(msg.creationTime).getTime() : Date.now(),
      attachments,
      creationTime: msg.creationTime,
      thinking,
      isAI,
      isOwn: sender?.toString() === this.nodeOneCore.ownerId?.toString(),
      replyTo,
      format: 'markdown' as const
    };
  }

  /**
   * Resolve sender name from ContactDimension or LeuteModel cache.
   */
  private resolveSenderName(senderStr: string, cache: Map<string, string>): string | undefined {
    if (this.contactDimension) {
      const entry = this.contactDimension.getByPersonId(senderStr);
      if (entry?.name) {
        cache.set(senderStr, entry.name);
        return entry.name;
      }
    }
    if (this.nodeOneCore.leuteModel) {
      try {
        const name = this.nodeOneCore.leuteModel.getPersonName(senderStr);
        if (name && name !== 'N/A') {
          cache.set(senderStr, name);
          return name;
        }
      } catch { /* ignore */ }
    }
    return undefined;
  }

  /**
   * Load ChatAttachment objects by their hashes.
   */
  private async loadAttachments(rawAttachments: SHA256Hash[]): Promise<any[]> {
    return Promise.all(rawAttachments.map(async (attHash: SHA256Hash) => {
      try {
        const chatAttachment = await getObject(attHash) as any;
        return {
          hash: chatAttachment.hash as string,
          type: chatAttachment.type,
          name: chatAttachment.metadata?.name,
          size: chatAttachment.metadata?.size,
          mimeType: chatAttachment.metadata?.mimeType,
          preview: chatAttachment.metadata?.preview,
          thumbnailHash: chatAttachment.metadata?.thumbnailHash
        };
      } catch (error) {
        console.error('[ChatPlan] Failed to fetch ChatAttachment:', attHash, error);
        return { hash: attHash as string };
      }
    }));
  }

  /**
   * Create a new conversation
   */
  async createConversation(request: CreateConversationRequest): Promise<CreateConversationResponse> {
    const userId = this.nodeOneCore.ownerId || this.stateManager?.getState('user.id');

    // StoryFactory disabled - Story requires product (Assembly) reference which isn't implemented yet
    // TODO: Re-enable when Assembly/Story integration is complete
    return await this.createConversationInternal(request, userId);
  }

  /**
   * Internal implementation of createConversation (wrapped by Story+Assembly recording)
   */
  private async createConversationInternal(request: CreateConversationRequest, userId: string | null): Promise<CreateConversationResponse> {
    try {
      if (!this.nodeOneCore.initialized || !this.nodeOneCore.topicModel) {
        throw new Error('Models not initialized');
      }

      if (!this.groupPlan) {
        throw new Error('GroupPlan not initialized');
      }

      if (!userId) {
        throw new Error('User not authenticated');
      }

      const type = request.type || 'direct';
      const participants = request.participants || [];
      const name = request.name || `Conversation ${Date.now()}`;

      console.error(`[ChatPlan] 🔍 BEFORE createGroup - participants.length: ${participants.length}`);
      console.error(`[ChatPlan] 🔍 BEFORE createGroup - participants:`, participants);

      // Topic ID: Unique based on owner + name + timestamp
      // Each conversation gets a unique ID even with the same name
      const timestamp = Date.now();
      const topicIdSource = `${userId}:${name}:${timestamp}`;
      const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(topicIdSource));
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      const topicId = `topic-${hashHex.substring(0, 24)}`;
      console.log(`[ChatPlan] Unique topic ID: ${topicId} (from: ${userId.substring(0, 8)}:${name}:${timestamp})`);

      // Create topic using GroupPlan (uses TopicModel internally)
      const result = await this.groupPlan.createTopic({
        topicId,
        topicName: name,
        participants
      });

      if (!result.success) {
        throw new Error(result.error || 'Topic creation failed');
      }

      console.log(`[ChatPlan] Created topic via GroupPlan - topicIdHash: ${result.topicIdHash?.substring(0, 8)}`)

      console.log(`[ChatPlan] Topic created with ${participants.length} participants`);

      // Configure channel for group conversations (one.leute pattern)
      // This ensures Person/Profile objects arriving via CHUM are automatically registered
      if (this.nodeOneCore.channelManager) {
        this.nodeOneCore.channelManager.setChannelSettingsAppendSenderProfile(topicId, true);
        this.nodeOneCore.channelManager.setChannelSettingsRegisterSenderProfileAtLeute(topicId, true);
      }

      // Enrich participants with names (same format as getConversations)
      const enrichedParticipants = await Promise.all(participants.map(async (participantId) => {
        let name = 'Unknown';
        let isAI = false;
        let modelId: string | undefined;

        if (this.nodeOneCore.leuteModel) {
          try {
            // Check if it's current user
            if (participantId === this.nodeOneCore.ownerId) {
              const me: any = await this.nodeOneCore.leuteModel.me();
              if (me) {
                const profile: any = await me.mainProfile();
                if (profile) {
                  const personName = profile.personDescriptions?.find((d: any) => d.$type$ === 'PersonName');
                  name = personName?.name || profile.name || 'You';
                }
              }
            } else {
              // Check if AI participant
              if (this.nodeOneCore.aiAssistantModel?.isAIPerson(participantId)) {
                isAI = true;
                modelId = this.nodeOneCore.aiAssistantModel.getModelIdForPersonId(participantId);
                if (modelId && this.nodeOneCore.llmManager) {
                  const modelInfo = await this.nodeOneCore.llmManager.getModel(modelId);
                  name = modelInfo?.name || modelId;
                }
              } else {
                // Other contact - use ContactDimension (O(1)) when available,
                // fall back to leuteModel.others() (O(N)) otherwise
                if (this.contactDimension) {
                  const entry = this.contactDimension.getByPersonId(String(participantId));
                  if (entry) {
                    name = entry.name || 'Contact';
                  }
                } else {
                  const others = await this.nodeOneCore.leuteModel.others();
                  for (const someone of others) {
                    const identity = await someone.mainIdentity();
                    if (identity === participantId) {
                      const profile: any = await someone.mainProfile();
                      if (profile) {
                        const personName = profile.personDescriptions?.find((d: any) => d.$type$ === 'PersonName');
                        name = personName?.name || profile.name || 'Contact';
                      }
                      break;
                    }
                  }
                }
              }
            }
          } catch (error) {
            console.warn(`[ChatPlan] Failed to get name for participant ${String(participantId).substring(0, 8)}:`, error);
          }
        }

        return {
          id: String(participantId),
          name,
          isAI,
          modelId
        };
      }));

      // Detect AI participants and register topic automatically
      console.error(`[ChatPlan] createConversation checking ${participants.length} participants for AI:`, participants);
      if (this.nodeOneCore.aiAssistantModel) {
        try {
          for (const participantId of participants) {
            console.error(`[ChatPlan] Checking participant: ${participantId}`);
            if (this.nodeOneCore.aiAssistantModel.isAIPerson(participantId)) {
              const modelId = this.nodeOneCore.aiAssistantModel.getModelIdForPersonId(participantId);
              if (modelId) {
                await this.nodeOneCore.aiAssistantModel.registerAITopic(topicId, participantId);
                console.error(`[ChatPlan] Detected AI participant ${participantId.substring(0, 8)} with model: ${modelId}`);

                // Default chats (hi/lama/glue) are handled by AITopicManager callback
                // User-created chats need welcome message triggered here
                const isDefaultChat = topicId === 'hi' || topicId === 'lama' || topicId === 'glue';
                if (!isDefaultChat) {
                  this.nodeOneCore.aiAssistantModel.handleNewTopic(topicId).catch((error: Error) => {
                    console.error('[ChatPlan] Failed to generate welcome message:', error);
                  });
                }
                break; // Only register first AI participant
              }
            }
          }
        } catch (error) {
          console.error('[ChatPlan] Failed to detect/register AI participants:', error);
          // Non-fatal - conversation creation succeeded
        }
      }

      return {
        success: true,
        data: {
          id: topicId,
          name,
          type,
          participants: enrichedParticipants,  // Enriched with names to match getConversations format
          created: Date.now()
        }
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get all conversations
   */
  async getConversations(request: GetConversationsRequest): Promise<GetConversationsResponse> {
    try {
      if (!this.nodeOneCore.initialized || !this.nodeOneCore.topicModel) {
        throw new Error('TopicModel not initialized');
      }

      const limit = request.limit || 20;
      const offset = request.offset || 0;

      // Use TopicDimension when available (O(1) memory lookups, pre-sorted),
      // fall back to topics.all() (loads every Topic from storage) otherwise
      const useTopicDimension = !!this.topicDimension && this.topicDimension.all().length > 0;
      const topics = useTopicDimension ? null : await this.nodeOneCore.topicModel.topics.all();
      if (useTopicDimension) {
        console.log(`[ChatPlan] Using TopicDimension (${this.topicDimension!.all().length} topics)`);
      }

      // PRE-BUILD CONTACT NAME CACHE - O(C) once instead of O(T*P*C)
      const contactNameCache = new Map<string, { name: string; isAI: boolean; modelId?: string }>();
      const cacheStartTime = Date.now();

      // Add current user
      const ownerId = this.nodeOneCore.ownerId;
      if (ownerId) {
        let myName = 'You';
        try {
          if (this.nodeOneCore.leuteModel) {
            const me = await this.nodeOneCore.leuteModel.me();
            if (me) {
              const profile = await me.mainProfile();
              if (profile) {
                const personName = profile.personDescriptions?.find((d: any) => d.$type$ === 'PersonName');
                myName = personName?.name || profile.name || 'You';
              }
            }
          }
        } catch (e) { /* ignore */ }
        contactNameCache.set(String(ownerId), { name: myName, isAI: false });
      }

      // Add AI contacts
      if (this.nodeOneCore.llmObjectManager) {
        try {
          if (!(this.nodeOneCore.llmObjectManager as any).initialized) {
            await this.nodeOneCore.llmObjectManager.initialize();
          }
          const allLLMs = this.nodeOneCore.llmObjectManager.getAllLLMObjects();
          for (const llm of allLLMs) {
            const llmData = llm as any;
            if (llmData.personId && llmData.modelId) {
              contactNameCache.set(String(llmData.personId), {
                name: llmData.name || llmData.displayName || llmData.modelId,
                isAI: true,
                modelId: llmData.modelId
              });
            }
          }
        } catch (e) { /* ignore */ }
      }

      // Add other contacts - use ContactDimension (O(1) memory) when available,
      // fall back to leuteModel.others() (expensive storage reads) otherwise
      if (this.contactDimension) {
        // O(1) - all contacts are pre-indexed in memory
        const allContacts = this.contactDimension.all();
        for (const entry of allContacts) {
          if (!contactNameCache.has(entry.personIdHash)) {
            contactNameCache.set(entry.personIdHash, { name: entry.name, isAI: false });
          }
        }
        console.log(`[ChatPlan] Contact cache from ContactDimension: ${allContacts.length} contacts`);
      } else if (this.nodeOneCore.leuteModel) {
        // Fallback: load all contacts from storage (expensive)
        try {
          const others = await this.nodeOneCore.leuteModel.others();
          const results = await Promise.all(others.map(async (someone: any) => {
            try {
              const personId = await someone.mainIdentity();
              if (!personId) return null;
              const profile = await someone.mainProfile();
              if (!profile) return null;
              const personName = profile.personDescriptions?.find((d: any) => d.$type$ === 'PersonName');
              const name = personName?.name || profile.name || 'Contact';
              return { personId: String(personId), name };
            } catch { return null; }
          }));
          for (const r of results) {
            if (r && !contactNameCache.has(r.personId)) {
              contactNameCache.set(r.personId, { name: r.name, isAI: false });
            }
          }
        } catch (e) { /* ignore */ }
      }

      console.log(`[ChatPlan] Built contact cache with ${contactNameCache.size} entries in ${Date.now() - cacheStartTime}ms`);

      // Convert to conversation format
      // Two paths: fast (TopicDimension) and fallback (storage reads)
      let conversations: any[];

      if (useTopicDimension) {
        // ===== FAST PATH: TopicDimension (pure memory, zero storage reads) =====
        const topicEntries = this.topicDimension!.allByLastActivity(); // pre-sorted by lastActivity

        conversations = await Promise.all(topicEntries.map(async (entry) => {
          const topicIdHash = entry.topicIdHash;
          const topicName = entry.displayName || entry.name || topicIdHash.substring(0, 16);

          // Enrich participants from pre-indexed data - O(1) per participant
          let participants: any[] = [];
          let aiModelId: string | undefined;
          const participantIds = entry.participantIds.length > 0
            ? entry.participantIds
            : (ownerId ? [String(ownerId)] : []);

          participants = participantIds.map((participantId) => {
            const cached = contactNameCache.get(participantId);
            const name = cached?.name || 'Unknown';
            const isAI = cached?.isAI || false;

            if (isAI && cached?.modelId) {
              aiModelId = cached.modelId;
            }

            return { id: participantId, name, isAI };
          });

          // AI topic detection (in-memory checks only)
          let modelName: string | undefined;
          let isAITopic = false;
          if (this.nodeOneCore.aiAssistantModel?.topicManager?.isAITopic) {
            isAITopic = this.nodeOneCore.aiAssistantModel.topicManager.isAITopic(topicIdHash);
          }
          if (isAITopic) {
            if (!aiModelId && this.nodeOneCore.aiAssistantModel?.topicManager?.getAIPersonForTopic) {
              const aiPersonId = this.nodeOneCore.aiAssistantModel.topicManager.getAIPersonForTopic(topicIdHash);
              if (aiPersonId && this.nodeOneCore.aiAssistantModel?.aiManager?.getLLMId) {
                aiModelId = await this.nodeOneCore.aiAssistantModel.aiManager.getLLMId(aiPersonId);
              }
            }
            if (aiModelId && this.nodeOneCore.llmManager) {
              const modelInfo = await this.nodeOneCore.llmManager.getModel(aiModelId);
              modelName = modelInfo?.name || aiModelId;
            }
          }

          // P2P display name resolution using participant list (no storage reads)
          // AI topics already have meaningful names (Hi, glue.one, moltbook) — don't override
          let displayName = topicName;
          const isP2P = participantIds.length === 2;
          if (isP2P && !isAITopic) {
            const myId = String(this.nodeOneCore.ownerId);
            const otherId = participantIds.find(id => id !== myId);
            if (otherId) {
              const cached = contactNameCache.get(otherId);
              if (cached?.isAI) {
                // Other participant is AI but topicAIMap wasn't populated yet (init race)
                // Keep the topic's original name (Hi, LAMA, glue.one, etc.)
                isAITopic = true;
              } else if (cached?.name) {
                displayName = cached.name;
              } else {
                displayName = `Contact ${otherId.substring(0, 8)}`;
              }
            }
          }

          return {
            id: topicIdHash,
            topicIdHash,
            name: displayName,
            type: 'chat',
            participants,
            lastActivity: entry.lastActivity,
            lastMessage: '',
            unreadCount: 0,
            isAITopic,
            aiModelId,
            modelName,
            source: entry.source
          };
        }));
      } else {
        // ===== FALLBACK PATH: Full storage reads (when dimensions unavailable) =====
        // Each topic is wrapped in try/catch so partially-synced topics (e.g. during
        // CHUM sync when vheads haven't arrived yet) don't kill the entire list.
        const rawConversations = await Promise.all(
          topics!.map(async (topic: any) => {
            try {
            // Calculate topic ID hash from Topic object
            const topicId = await calculateIdHashOfObj(topic as Topic);
            const name = topic.displayName ?? topic.originalName ?? topicId.substring(0, 16);
            const topicIdHash = String(topicId);

            // Get participants from topic's ChannelInfo with enriched data (names)
            // ALSO extract AI model info from participants (if any AI contact is found)
            let participants: any[] = [];
            let aiModelId: string | undefined;
            try {
              // Get participants directly from Topic -> ChannelInfo -> HashGroup
              let participantIds: string[] = [];

              try {
                // Load ChannelInfo from topic.channel
                const channelResult = await getObjectByIdHash<ChannelInfo>(topic.channel);
                const channelInfo = channelResult.obj;

                if (channelInfo.participants) {
                  // Load HashGroup to get actual participant IDs
                  const hashGroup = await getObject(channelInfo.participants) as HashGroup<Person>;
                  if (hashGroup.person) {
                    participantIds = Array.from(hashGroup.person).map((id: any) => String(id));
                  }
                }
                // participants loaded from ChannelInfo -> HashGroup
              } catch (e) {
                console.warn(`[ChatPlan] Topic ${topicId} (${name}) - failed to get participants from ChannelInfo:`, e);
              }

              if (participantIds.length === 0) {
                // Last resort fallback - shouldn't happen if ChannelInfo exists
                console.warn(`[ChatPlan] Topic ${topicId} (${name}) - no participants in ChannelInfo, using owner only`);
                const currentUserId = this.nodeOneCore.ownerId;
                if (currentUserId) {
                  participantIds = [String(currentUserId)];
                }
              }

              // Enrich each participant using pre-built cache - O(1) lookup per participant
              participants = participantIds.map((participantId) => {
                const cached = contactNameCache.get(participantId);
                const name = cached?.name || 'Unknown';
                const isAI = cached?.isAI || false;

                if (isAI && cached?.modelId) {
                  aiModelId = cached.modelId;
                }

                return { id: participantId, name, isAI };
              });
            } catch (error) {
              console.error(`[ChatPlan] Error fetching participants for topic ${topicId}:`, error);

              // Fallback on error: Add current user as participant
              if (participants.length === 0) {
                const currentUserId = this.nodeOneCore.ownerId;
                if (currentUserId) {
                  participants = [{
                    id: String(currentUserId),
                    name: 'You',
                    isAI: false
                  }];
                }
              }
            }

            // Skip message preview for conversation list - load messages only when user opens chat
            // This prevents loading all WhatsApp/group data just to show the list
            const lastMessage = '';
            const lastMessageTime = Date.now();

            // Check if this is an AI topic using AITopicManager (authoritative source)
            let modelName: string | undefined;
            let isAITopic = false;

            // AUTHORITATIVE CHECK: Use topicManager to determine if this is an AI topic
            if (this.nodeOneCore.aiAssistantModel?.topicManager?.isAITopic) {
              isAITopic = this.nodeOneCore.aiAssistantModel.topicManager.isAITopic(topicId);
            }

            // Get AI model ID if it's an AI topic
            if (isAITopic) {
              // Use aiModelId from participants if found, otherwise get from topicManager
              if (!aiModelId && this.nodeOneCore.aiAssistantModel?.topicManager?.getAIPersonForTopic) {
                const aiPersonId = this.nodeOneCore.aiAssistantModel.topicManager.getAIPersonForTopic(topicId);
                if (aiPersonId && this.nodeOneCore.aiAssistantModel?.aiManager?.getLLMId) {
                  aiModelId = await this.nodeOneCore.aiAssistantModel.aiManager.getLLMId(aiPersonId);
                }
              }

              // Get model name from LLM manager
              if (aiModelId && this.nodeOneCore.llmManager) {
                const modelInfo = await this.nodeOneCore.llmManager.getModel(aiModelId);
                modelName = modelInfo?.name || aiModelId;
              }
            }

            // Resolve display name for P2P topics (HashGroup-based ID)
            // AI topics already have meaningful names — don't override
            let displayName = name || topicId;
            const isP2P = await this.nodeOneCore.topicModel?.isOneToOneChatAsync?.(topic) ?? false;
            if (isP2P && !isAITopic && this.nodeOneCore.topicModel) {
              let personA: string, personB: string;
              try {
                [personA, personB] = await this.nodeOneCore.topicModel.getOneToOneChatParticipants(topic);
              } catch {
                personA = '';
                personB = '';
              }
              const myId = String(this.nodeOneCore.ownerId);
              const otherId = (personA === myId) ? personB : personA;

              // Use pre-built cache instead of re-loading all contacts
              const cached = contactNameCache.get(otherId);
              if (cached?.name) {
                displayName = cached.name;
              } else if (otherId) {
                displayName = `Contact ${otherId.substring(0, 8)}`;
              }
            }

            return {
              id: topicId,
              topicIdHash,  // For version history lookup
              name: displayName,
              type: 'chat',
              participants,
              lastActivity: lastMessageTime,
              lastMessage,
              unreadCount: 0,
              isAITopic,
              aiModelId,
              modelName,
              source: topic.source
            };
            } catch (topicError) {
              // Skip topics that fail to load (e.g. during CHUM sync when vheads
              // haven't arrived yet — SB-READ2). Return null and filter below.
              console.warn(`[ChatPlan] Skipping topic during fallback (likely mid-sync):`, topicError);
              return null;
            }
          })
        );
        conversations = rawConversations.filter((c): c is NonNullable<typeof c> => c !== null);
      }

      // Sort by last activity (fast path is already sorted, fallback path needs sort)
      const sortedConversations = useTopicDimension
        ? conversations  // Already sorted by allByLastActivity()
        : conversations.sort((a, b) => b.lastActivity - a.lastActivity);
      console.log(`[ChatPlan] After conversion: ${conversations.length} conversations:`,
        conversations.map(c => ({ id: c.id, name: c.name, participants: c.participants.length, isAITopic: c.isAITopic })));

      // Apply pagination
      const paginatedConversations = sortedConversations.slice(offset, offset + limit);
      console.log(`[ChatPlan] Returning ${paginatedConversations.length} conversations (offset: ${offset}, limit: ${limit})`);

      return {
        success: true,
        data: paginatedConversations
      };
    } catch (error) {
      console.error('[ChatPlan] Error getting conversations:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Get a single conversation
   */
  async getConversation(request: GetConversationRequest): Promise<GetConversationResponse> {
    try {
      if (!this.nodeOneCore.initialized || !this.nodeOneCore.topicModel) {
        throw new Error('Node not initialized');
      }

      // Try to get the topic
      const topic: any = await this.nodeOneCore.topicModel.topics.queryById(request.topicId);

      if (!topic) {
        throw new Error(`Conversation not found: ${request.topicId}`);
      }

      // Calculate topic ID hash from Topic object
      const topicIdHash = await calculateIdHashOfObj(topic as Topic);
      const topicDisplayName = topic.displayName ?? topic.originalName ?? topicIdHash.substring(0, 16);

      // Convert to conversation format
      const conversation: any = {
        id: topicIdHash,
        name: topicDisplayName,
        createdAt: topic.creationTime ? new Date(topic.creationTime).toISOString() : new Date().toISOString(),
        participants: topic.members || []
      };

      return {
        success: true,
        data: conversation
      };
    } catch (error) {
      console.error('[ChatPlan] Error getting conversation:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Create a P2P (one-to-one) conversation
   *
   * Uses P2PTopicService internally to create topic with proper channel setup.
   * All P2P topic creation MUST go through this method - platform code should NOT
   * call P2PTopicService or TopicModel directly.
   */
  async createP2PConversation(request: CreateP2PConversationRequest): Promise<CreateP2PConversationResponse> {
    try {
      if (!this.nodeOneCore.initialized || !this.nodeOneCore.topicModel) {
        throw new Error('Node not initialized');
      }

      const { localPersonId, remotePersonId } = request;

      console.log('[ChatPlan] Creating P2P conversation');
      console.log('[ChatPlan]   Local person:', localPersonId?.substring(0, 8));
      console.log('[ChatPlan]   Remote person:', remotePersonId?.substring(0, 8));

      // Use P2PTopicService to create the topic (returns HashGroup-based topicId)
      const { topicRoom, wasCreated, topicId } = await createP2PTopic(
        this.nodeOneCore.topicModel,
        localPersonId,
        remotePersonId
      );

      if (wasCreated) {
        console.log('[ChatPlan] ✅ Created new P2P conversation:', topicId.substring(0, 16));
      } else {
        console.log('[ChatPlan] ✅ Using existing P2P conversation:', topicId.substring(0, 16));
      }

      return {
        success: true,
        topicId,
        topicRoom
      };
    } catch (error) {
      console.error('[ChatPlan] Error creating P2P conversation:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Create a group conversation with proper Group/HashGroup structure.
   *
   * This method implements the new group chat architecture:
   * 1. Creates HashGroup with participants
   * 2. Uses GroupChatPlan to create Group referencing HashGroup
   * 3. Uses TopicModel to create Topic referencing Group
   * 4. Grants access via HashGroup (CHUM handles automatic distribution)
   *
   * @param name - Name of the group conversation
   * @param participants - Person IDs of all participants (owner is auto-included)
   * @returns The created Topic
   */
  async createGroupConversation(
    name: string,
    participants: SHA256IdHash<Person>[]
  ): Promise<Topic> {
    if (!this.nodeOneCore.initialized || !this.nodeOneCore.topicModel) {
      throw new Error('TopicModel not initialized');
    }

    if (!this.nodeOneCore.ownerId) {
      throw new Error('Owner ID not set');
    }

    console.log(`[ChatPlan] Creating group conversation "${name}" with ${participants.length} participants`);

    // Ensure owner is included in participants
    const allParticipants = [...participants];
    if (!allParticipants.includes(this.nodeOneCore.ownerId)) {
      allParticipants.unshift(this.nodeOneCore.ownerId);
    }

    // Step 1: Create HashGroup with participants
    const hashGroup: HashGroup<Person> = {
      $type$: 'HashGroup',
      person: new Set(allParticipants)
    };
    const hashGroupResult = await storeUnversionedObject(hashGroup);
    const hashGroupHash = hashGroupResult.hash as SHA256Hash<HashGroup<Person>>;

    // Grant access to the HashGroup object itself so it can sync via CHUM
    // CRITICAL: Use person-based access for CHUM sync to work across fresh pairings
    // HashGroup-based access creates a circular dependency (need HashGroup to verify HashGroup access)
    await createAccess([{
      object: hashGroupHash,
      person: allParticipants,
      hashGroup: [],
      mode: SET_ACCESS_MODE.ADD
    }]);

    console.log(`[ChatPlan] Created HashGroup: ${hashGroupHash.substring(0, 8)}`);

    // Step 2: Create Group referencing HashGroup
    const group: Group = {
      $type$: 'Group',
      name,
      hashGroup: hashGroupHash,
      participants: hashGroupHash
    };
    const groupResult = await storeVersionedObject(group);
    const groupIdHash = groupResult.idHash as SHA256IdHash<Group>;
    console.log(`[ChatPlan] Created Group: ${groupIdHash.substring(0, 8)}`);

    // Step 3: Create Topic referencing Group
    // Channel identity is based on participants only (no owner)
    const topic = await this.nodeOneCore.topicModel.createGroupTopic(
      name,
      groupIdHash
      // topicId auto-generated
    );
    const topicIdHash = await calculateIdHashOfObj(topic);

    console.log(`[ChatPlan] Created Topic: ${topicIdHash.substring(0, 8)}`);

    // Step 4: Grant additional HashGroup-based access to Topic
    // Note: TopicModel.createGroupTopic already grants person-based access to both
    // Topic and ChannelInfo via grantPersonAccess. This additional HashGroup-based
    // grant provides redundant access that may help with future group membership changes.
    const accessRequests: SetAccessParam[] = [
      {
        id: topicIdHash,
        person: [],
        hashGroup: [hashGroupHash],
        mode: SET_ACCESS_MODE.ADD
      }
    ];

    await createAccess(accessRequests);
    console.log(`[ChatPlan] Granted access via HashGroup`);

    // Configure channel for group conversations
    // Use topicIdHash which was already computed earlier
    if (this.nodeOneCore.channelManager) {
      this.nodeOneCore.channelManager.setChannelSettingsAppendSenderProfile(topicIdHash, true);
      this.nodeOneCore.channelManager.setChannelSettingsRegisterSenderProfileAtLeute(topicIdHash, true);
    }

    const topicDisplayName = topic.displayName ?? topic.originalName ?? topicIdHash.substring(0, 16);
    console.log(`[ChatPlan] Group conversation created: ${topicDisplayName}`);

    return topic;
  }

  /**
   * Get current user
   */
  async getCurrentUser(_request: GetCurrentUserRequest): Promise<GetCurrentUserResponse> {
    try {
      if (!this.nodeOneCore.initialized || !this.nodeOneCore.ownerId) {
        // Fallback to state manager
        const userId = this.stateManager?.getState('user.id');
        const userName = this.stateManager?.getState('user.name');

        if (userId) {
          return {
            success: true,
            user: {
              id: userId,
              name: userName || 'User'
            }
          };
        }

        return {
          success: false,
          error: 'User not authenticated'
        };
      }

      // Get from ONE.core instance
      const ownerId = this.nodeOneCore.ownerId;
      let userName = 'User';

      // Try to get name from LeuteModel
      if (this.nodeOneCore.leuteModel) {
        try {
          const me: any = await this.nodeOneCore.leuteModel.me();
          if (me) {
            const profile: any = await me.mainProfile();
            if (profile?.personDescriptions?.length > 0) {
              const nameDesc = profile.personDescriptions.find((d: any) =>
                d.$type$ === 'PersonName' && d.name
              );
              if (nameDesc?.name) {
                userName = nameDesc.name;
              }
            }
          }
        } catch (e) {
          console.warn('[ChatPlan] Could not get user profile:', e);
        }
      }

      return {
        success: true,
        user: {
          id: String(ownerId),
          name: userName
        }
      };
    } catch (error) {
      console.error('[ChatPlan] Error getting current user:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Add participants to a conversation
   *
   * Updates access rights for the existing topic - does NOT create a new topic.
   * Topic versions are tracked via ONE.core's versioning system.
   */
  async addParticipants(request: AddParticipantsRequest): Promise<AddParticipantsResponse> {
    try {
      console.log('[ChatPlan] ========== ADD PARTICIPANTS START ==========');
      console.log('[ChatPlan] Conversation:', request.topicId);
      console.log('[ChatPlan] Participant IDs to add:', request.participantIds);

      if (!this.nodeOneCore.initialized || !this.nodeOneCore.topicModel) {
        throw new Error('Models not initialized');
      }

      // Get the existing topic
      const topic = await this.nodeOneCore.topicModel.topics.queryById(request.topicId);
      if (!topic) {
        throw new Error(`Topic not found: ${request.topicId}`);
      }

      // Add participants to the topic (grants access rights via HashGroup)
      // Note: addPersonsToTopic returns void - it modifies access rights in place
      await this.nodeOneCore.topicModel.addPersonsToTopic(
        request.participantIds as any[], // SHA256IdHash<Person>[]
        topic
      );

      console.log('[ChatPlan] ✅ Added participants to topic, channel:', topic.channel?.substring(0, 8));

      // Update GroupPlan to add participants (updates Topic → ChannelInfo → HashGroup)
      if (this.groupPlan) {
        console.log('[ChatPlan] Updating GroupPlan with new participants');
        await this.groupPlan.addParticipants({
          topicId: request.topicId,
          participants: request.participantIds as any[]
        });
        console.log('[ChatPlan] GroupPlan updated');
      }

      // Detect if any new participant is AI and register the topic
      if (this.nodeOneCore.aiAssistantModel) {
        for (const participantId of request.participantIds) {
          const isAI = this.nodeOneCore.aiAssistantModel.isAIPerson(participantId);
          if (isAI) {
            const modelId = this.nodeOneCore.aiAssistantModel.getModelIdForPersonId(participantId);
            console.log('[ChatPlan] Detected new AI participant - PersonId:', participantId.substring(0, 8), 'ModelId:', modelId);

            // Register the topic with the AI Person's ID hash
            await this.nodeOneCore.aiAssistantModel.registerAITopic(request.topicId, participantId as any);

            // Trigger introduction message from AI (fire and forget)
            this.nodeOneCore.aiAssistantModel.handleNewTopic(request.topicId).catch((error: Error) => {
              console.error('[ChatPlan] Failed to generate AI introduction message:', error);
            });

            break; // Only register the first AI participant
          }
        }
      }

      console.log('[ChatPlan] ========== ADD PARTICIPANTS END ==========');

      return {
        success: true,
        data: {
          topicId: request.topicId,
          addedParticipants: request.participantIds
          // No newConversationId - same topic, just updated participants
        }
      };
    } catch (error) {
      console.error('[ChatPlan] Error adding participants:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Clear a conversation
   */
  async clearConversation(request: ClearConversationRequest): Promise<ClearConversationResponse> {
    try {
      if (!this.nodeOneCore.initialized || !this.nodeOneCore.topicModel) {
        throw new Error('Models not initialized');
      }

      // Get topic room
      const topicRoom = await this.nodeOneCore.topicModel.enterTopicRoom(request.topicId);
      if (!topicRoom) {
        throw new Error(`Topic not found: ${request.topicId}`);
      }

      // Clear conversation
      // TODO: Implement actual clear logic

      return { success: true };
    } catch (error) {
      console.error('[ChatPlan] Error clearing conversation:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Edit a message
   */
  async editMessage(request: EditMessageRequest): Promise<EditMessageResponse> {
    try {
      if (!this.messageVersionManager) {
        throw new Error('Message version manager not initialized');
      }

      // Create new version
      const result = await this.messageVersionManager.createNewVersion(
        request.messageId,
        request.newText,
        request.editReason
      );

      return {
        success: true,
        data: {
          messageId: request.messageId,
          newVersion: result.newVersionHash,
          editedAt: Date.now()
        }
      };
    } catch (error) {
      console.error('[ChatPlan] Error editing message:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Delete a message
   */
  async deleteMessage(request: DeleteMessageRequest): Promise<DeleteMessageResponse> {
    try {
      if (!this.messageVersionManager) {
        throw new Error('Message version manager not initialized');
      }

      // Mark as deleted
      await this.messageVersionManager.markAsDeleted(request.messageId, request.reason);

      return { success: true };
    } catch (error) {
      console.error('[ChatPlan] Error deleting message:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Get message history
   */
  async getMessageHistory(request: GetMessageHistoryRequest): Promise<GetMessageHistoryResponse> {
    try {
      if (!this.messageVersionManager) {
        throw new Error('Message version manager not initialized');
      }

      const history = await this.messageVersionManager.getVersionHistory(request.messageId);

      return {
        success: true,
        history
      };
    } catch (error) {
      console.error('[ChatPlan] Error getting message history:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Export message credential
   */
  async exportMessageCredential(request: ExportMessageCredentialRequest): Promise<ExportMessageCredentialResponse> {
    try {
      if (!this.messageAssertionManager) {
        throw new Error('Message assertion manager not initialized');
      }

      const credential = await this.messageAssertionManager.exportCredential(request.messageId);

      return {
        success: true,
        credential
      };
    } catch (error) {
      console.error('[ChatPlan] Error exporting credential:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Verify message assertion
   */
  async verifyMessageAssertion(request: VerifyMessageAssertionRequest): Promise<VerifyMessageAssertionResponse> {
    try {
      if (!this.messageAssertionManager) {
        throw new Error('Message assertion manager not initialized');
      }

      const valid = await this.messageAssertionManager.verifyAssertion(
        request.certificateHash,
        request.messageHash
      );

      return {
        success: true,
        valid
      };
    } catch (error) {
      console.error('[ChatPlan] Error verifying assertion:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }
}
