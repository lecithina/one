/**
 * AIMessageListener
 *
 * Triggers AI responses when users send messages in AI topics.
 *
 * Supports two input modes:
 * - SyncEventBus: typed domain events (preferred — one event per action)
 * - channelManager.onUpdated(): raw storage events (legacy fallback)
 *
 * When using SyncEventBus, no deduplication is needed — the bus guarantees
 * one event per action. The legacy path retains minimal guards.
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type { Topic } from '@refinio/one.models-exp/lib/recipes/ChatRecipes.js';
import type { AIAssistantPlan } from '../../plans/AIAssistantPlan.js';
import { traceAISync } from '../../services/trace-service.js';
import type { SyncEventBus, MessageEvent, Unsubscribe } from '@refinio/sync.core';

export interface AIMessageListenerDeps {
    aiPlan: AIAssistantPlan;
    /** Preferred: typed domain events from sync.core */
    eventBus?: SyncEventBus;
    /** Legacy fallback: raw channel events */
    channelManager?: ChannelManager;
    topicModel?: TopicModel;
    ownerId?: SHA256IdHash<Person>;
}

export class AIMessageListener {
    private deps: AIMessageListenerDeps;
    private unsubscribes: Unsubscribe[] = [];

    constructor(deps: AIMessageListenerDeps) {
        this.deps = deps;
    }

    async start(): Promise<void> {
        if (this.unsubscribes.length > 0) {
            console.log('[AIMessageListener] Already started — skipping');
            return;
        }

        if (this.deps.eventBus) {
            this.startFromBus(this.deps.eventBus);
        } else if (this.deps.channelManager) {
            this.startFromChannelManager();
        } else {
            throw new Error('[AIMessageListener] Requires either eventBus or channelManager');
        }

        console.log('[AIMessageListener] Started');
    }

    stop(): void {
        for (const unsub of this.unsubscribes) unsub();
        this.unsubscribes = [];
        console.log('[AIMessageListener] Stopped');
    }

    /**
     * Preferred path: SyncEventBus provides typed, deduplicated domain events.
     * One message event = one AI trigger. No guards needed.
     */
    private startFromBus(bus: SyncEventBus): void {
        const unsub = bus.on('message', (event) => {
            const msg = event as MessageEvent;
            const sender = msg.sender as SHA256IdHash<Person>;

            if (this.deps.aiPlan.isAIPerson(sender)) return;
            if (!msg.text?.trim()) return;

            this.triggerAIResponse(msg.topicId, msg.text, sender);
        });
        this.unsubscribes.push(unsub);
        console.log('[AIMessageListener] Listening via SyncEventBus');
    }

    /**
     * Legacy path: channelManager.onUpdated() fires for every storage mutation.
     * Minimal guards to prevent obvious duplicates. Will be removed once
     * all message producers emit via SyncEventBus.
     */
    private startFromChannelManager(): void {
        const { channelManager, aiPlan } = this.deps;
        if (!channelManager) return;

        const unsub = channelManager.onUpdated(async (
            channelInfoIdHash,
            _channelParticipants,
            channelOwner
        ) => {
            // Skip AI's own channels — the only legitimate filter
            if (channelOwner && aiPlan.isAIPerson(channelOwner)) return;

            // Find topic for this channel
            const topicId = await this.resolveTopicId(channelInfoIdHash);
            if (!topicId) return;

            // Get latest user message
            const message = await this.getLatestUserMessage(topicId);
            if (!message) return;

            this.triggerAIResponse(topicId, message.text, message.sender);
        });
        this.unsubscribes.push(unsub);
        console.log('[AIMessageListener] Listening via channelManager.onUpdated (legacy)');
    }

    /**
     * Core logic: find which AIs should respond and trigger them.
     */
    private triggerAIResponse(topicId: string, text: string, sender: SHA256IdHash<Person>): void {
        const { aiPlan } = this.deps;

        const aiPersonId = aiPlan.getAIPersonForTopic?.(topicId);
        if (!aiPersonId) return;

        const aiPerson = aiPersonId as SHA256IdHash<Person>;

        traceAISync('triggering_ai_response', {
            topicId,
            aiPerson: aiPerson,
            messageSender: sender,
            messagePreview: text.substring(0, 50)
        });

        aiPlan.registerAITopic(topicId, aiPerson, sender)
            .then(() => aiPlan.processMessage(topicId, text, sender, aiPerson))
            .catch(err => {
                traceAISync('ai_response_error', {
                    aiPerson: aiPerson,
                    error: (err as Error).message
                });
            });
    }

    /**
     * Legacy helper: resolve channel hash to topic ID.
     * Only used by channelManager path.
     */
    private async resolveTopicId(channelInfoIdHash: string): Promise<string | null> {
        const { topicModel } = this.deps;
        if (!topicModel) return null;

        try {
            const allTopics = await topicModel.topics.all();
            const topic = allTopics.find((t: Topic) => t.channel === channelInfoIdHash);
            if (topic) {
                return await calculateIdHashOfObj(topic);
            }
        } catch (err) {
            console.error('[AIMessageListener] Topic resolution failed:', err);
        }
        return null;
    }

    /**
     * Legacy helper: get the latest user (non-AI) message from a topic.
     * Only used by channelManager path.
     */
    private async getLatestUserMessage(topicId: string): Promise<{ text: string; sender: SHA256IdHash<Person> } | null> {
        const { topicModel, aiPlan } = this.deps;
        if (!topicModel) return null;

        try {
            const topicRoom = await topicModel.enterTopicRoom(topicId as SHA256IdHash<Topic>);
            if (!topicRoom) return null;

            const messages = await topicRoom.retrieveAllMessages();
            if (messages.length === 0) return null;

            for (let i = messages.length - 1; i >= 0; i--) {
                const msg = messages[i];
                const sender = (msg.data?.sender || msg.author) as SHA256IdHash<Person>;
                if (!aiPlan.isAIPerson(sender)) {
                    const text = msg.data?.text;
                    if (text?.trim()) {
                        return { text, sender };
                    }
                }
            }
        } catch (err) {
            console.error('[AIMessageListener] Message retrieval failed:', err);
        }
        return null;
    }
}
