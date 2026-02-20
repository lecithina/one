// packages/lama.core/modules/ChatModule.ts
import type { Module } from '@refinio/api';
import { planRegistry } from '@refinio/api/registry';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type { ContactDimension } from '../dimensions/ContactDimension.js';
import type { TopicDimension } from '../dimensions/TopicDimension.js';
import type { MessageDimension } from '../dimensions/MessageDimension.js';

// ONE.core storage imports
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { getObject, storeUnversionedObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { getInstanceOwnerIdHash } from '@refinio/one.core-exp/lib/instance.js';

// Chat core plans (platform-agnostic business logic - chat-related)
import { ChatPlan } from '@refinio/chat.core/plans/ChatPlan.js';
import { GroupPlan, GroupPlanStorageDeps } from '@refinio/chat.core/plans/GroupPlan.js';
import { ContactsPlan } from '@refinio/chat.core/plans/ContactsPlan.js';
import { FeedForwardPlan } from '@refinio/chat.core/plans/FeedForwardPlan.js';
import { registerBuiltinCommands } from '@refinio/chat.core/services/commands/index.js';
// ExportPlan is in lama.core, not chat.core
import { ExportPlan } from '../plans/ExportPlan.js';

/**
 * ChatModule - Chat functionality
 *
 * Provides:
 * - Chat Plans (ChatPlan, GroupPlan, ContactsPlan, ExportPlan, FeedForwardPlan)
 * - Group conversations via ChatPlan.createGroupConversation()
 *
 * Note: TopicGroupManager was removed. Use ChatPlan.createGroupConversation() and GroupPlan instead.
 */
export class ChatModule implements Module {
  readonly name = 'ChatModule';

  static demands = [
    { targetType: 'LeuteModel', required: true },
    { targetType: 'ChannelManager', required: true },
    { targetType: 'TopicModel', required: true },
    { targetType: 'OneCore', required: true },
    { targetType: 'ExportPlan', required: true },
    // TrustPlan is needed for implied trust assignment when receiving Groups
    { targetType: 'TrustPlan', required: false },
    // AIAssistantPlan is needed for AI contact detection in ContactsPlan
    // It sets oneCore.aiAssistantModel which ContactsPlan uses
    { targetType: 'AIAssistantPlan', required: false },
    // Dimensions for O(1) lookups (supplied by IndexModule)
    { targetType: 'ContactDimension', required: false },
    { targetType: 'TopicDimension', required: false },
    { targetType: 'MessageDimension', required: false }
  ];

  static supplies = [
    { targetType: 'ChatPlan' },
    { targetType: 'GroupPlan' },
    { targetType: 'ContactsPlan' },
    { targetType: 'FeedForwardPlan' }
  ];

  private deps: {
    leuteModel?: LeuteModel;
    channelManager?: ChannelManager;
    topicModel?: TopicModel;
    oneCore?: any;
    exportPlan?: ExportPlan;  // Required - injected via setDependency
    trustPlan?: any;  // TrustPlan for implied trust on group receive
    contactDimension?: ContactDimension;  // Optional: O(1) contact lookups (from IndexModule)
    topicDimension?: TopicDimension;  // Optional: O(1) topic lookups (from IndexModule)
    messageDimension?: MessageDimension;  // Optional: O(log n) message lookups (from IndexModule)
  } = {};

  // Chat Plans
  public chatPlan!: ChatPlan;
  public groupPlan!: GroupPlan;
  public contactsPlan!: ContactsPlan;
  public exportPlan!: ExportPlan;
  public feedForwardPlan!: FeedForwardPlan;

  async init(): Promise<void> {
    if (!this.hasRequiredDeps()) {
      throw new Error('ChatModule missing required dependencies');
    }

    // Register built-in slash commands (/me, /shrug, /help, /clear, etc.)
    registerBuiltinCommands();

    const { oneCore } = this.deps;

    // Chat plans (platform-agnostic from chat.core)
    // Check if AIModule has set aiAssistantModel on oneCore
    console.log('[ChatModule] oneCore.aiAssistantModel available:', !!(oneCore as any)?.aiAssistantModel);
    this.chatPlan = new ChatPlan(oneCore);
    this.contactsPlan = new ContactsPlan(oneCore);
    this.feedForwardPlan = new FeedForwardPlan(oneCore);

    // ExportPlan is required - injected by platform via setDependency
    this.exportPlan = this.deps.exportPlan!;

    // Initialize GroupPlan with TopicModel and storage deps
    // GroupPlan creates HashGroup -> Group -> Topic for conversations
    // Use getInstanceOwnerIdHash() to avoid loading Person from storage on fresh installs
    const ownerId = getInstanceOwnerIdHash() ?? await this.deps.leuteModel!.myMainIdentity();
    const storageDeps: GroupPlanStorageDeps = {
      getObjectByIdHash: getObjectByIdHash as any,
      getObject: getObject as any,
      calculateIdHashOfObj: calculateIdHashOfObj as any,
      storeUnversionedObject: storeUnversionedObject as any,
      storeVersionedObject: storeVersionedObject as any
    };
    this.groupPlan = new GroupPlan(this.deps.topicModel!, storageDeps, ownerId);

    // Inject GroupPlan into ChatPlan
    this.chatPlan.setGroupPlan(this.groupPlan);
    console.log('[ChatModule] GroupPlan initialized');

    // Inject dimensions for O(1) lookups (when available from IndexModule)
    if (this.deps.contactDimension) {
      this.chatPlan.setContactDimension(this.deps.contactDimension);
      console.log('[ChatModule] ContactDimension wired to ChatPlan');
    }
    if (this.deps.topicDimension) {
      this.chatPlan.setTopicDimension(this.deps.topicDimension);
      console.log('[ChatModule] TopicDimension wired to ChatPlan');
    }
    if (this.deps.messageDimension) {
      this.chatPlan.setMessageDimension(this.deps.messageDimension);
      console.log('[ChatModule] MessageDimension wired to ChatPlan');
    }

    // Note: TopicGroupManager was removed. Group conversations are now created via:
    // - ChatPlan.createGroupConversation() for creating new group chats
    // - GroupPlan for topic management operations

    console.log('[ChatModule] Initialized');
  }

  async shutdown(): Promise<void> {
    // Plans don't have shutdown methods in current chat.core
    // Use optional chaining with type assertion for future compatibility
    await (this.feedForwardPlan as any)?.shutdown?.();
    if (this.exportPlan) {
      await (this.exportPlan as any)?.shutdown?.();
    }
    await (this.contactsPlan as any)?.shutdown?.();
    await (this.groupPlan as any)?.shutdown?.();
    await (this.chatPlan as any)?.shutdown?.();

    console.log('[ChatModule] Shutdown complete');
  }

  setDependency(targetType: string, instance: any): void {
    const key = targetType.charAt(0).toLowerCase() + targetType.slice(1);
    this.deps[key as keyof typeof this.deps] = instance;
  }

  emitSupplies(registry: any): void {
    registry.supply('ChatPlan', this.chatPlan);
    registry.supply('GroupPlan', this.groupPlan);
    registry.supply('ContactsPlan', this.contactsPlan);
    // Note: ExportPlan is NOT supplied - ChatModule consumes it, platform supplies it directly
    registry.supply('FeedForwardPlan', this.feedForwardPlan);

    // Self-register plans with PlanRegistry
    planRegistry.register('chat', this.chatPlan, { description: 'Chat operations', version: '1.0.0' });
    planRegistry.register('groupChat', this.groupPlan, { description: 'Group chat operations', version: '1.0.0' });
    planRegistry.register('chatContacts', this.contactsPlan, { description: 'Chat contact operations', version: '1.0.0' });
    planRegistry.register('feedForward', this.feedForwardPlan, { description: 'Feed-forward supply/demand matching', version: '1.0.0' });
  }

  private hasRequiredDeps(): boolean {
    return !!(
      this.deps.leuteModel &&
      this.deps.channelManager &&
      this.deps.topicModel &&
      this.deps.oneCore &&
      this.deps.exportPlan
    );
  }
}
