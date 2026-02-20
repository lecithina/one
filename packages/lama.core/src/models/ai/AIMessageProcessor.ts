/**
 * AIMessageProcessor
 *
 * Handles message queuing and processing for AI conversations.
 * Orchestrates LLM invocation, streaming responses, and analysis.
 *
 * Responsibilities:
 * - Queue messages when topics are initializing
 * - Process messages and generate AI responses
 * - Invoke LLM with streaming support
 * - Handle analysis results (subjects/keywords via AITaskManager)
 * - Emit platform-agnostic events for UI updates
 */

import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person, Instance } from '@refinio/one.core-exp/lib/recipes.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { getCurrentVersionHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { getInstanceIdHash } from '@refinio/one.core-exp/lib/instance.js';
import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';

const MessageBus = createMessageBus('AIMessageProcessor');
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type { Topic, ChatMessage } from '@refinio/one.models-exp/lib/recipes/ChatRecipes.js';
import type { IAIMessageProcessor, IAIPromptBuilder, IAITaskManager } from './interfaces.js';
import type { LLMModelInfo, MessageQueueEntry } from './types.js';
import type { LLMPlatform } from '../../services/llm-platform.js';
import OneObjectCache from '@refinio/one.models-exp/lib/api/utils/caches/OneObjectCache.js';
import { formatForStandardAPI } from '../../services/context-budget-manager.js';
import { storeUTF8Clob } from '@refinio/one.core-exp/lib/storage-blob.js';
import { traceAISync } from '../../services/trace-service.js';
import { TraceCollector } from '../../services/TraceCollector.js';

export class AIMessageProcessor implements IAIMessageProcessor {
  // Circular dependencies - injected via setters
  private promptBuilder?: IAIPromptBuilder;
  private taskManager?: IAITaskManager;
  private aiAssistant?: any; // AIAssistantHandler (circular dependency)

  // Message queues (topicId → queued messages)
  private pendingMessageQueues: Map<string, MessageQueueEntry[]>;

  // Welcome generation tracking (topicId → promise)
  private welcomeGenerationInProgress: Map<string, Promise<any>>;

  // Message processing tracking (topicId:aiPersonId → promise) - prevents duplicate processing per AI
  private processingInProgress: Map<string, Promise<any>>;

  // Active streaming state (topicId → current accumulated content + metadata)
  // Used to restore UI state when user navigates away and back during streaming
  private activeStreams: Map<string, { content: string; modelId: string; modelName?: string }>;

  // Available LLM models
  private availableModels: LLMModelInfo[];

  // Plan idHash for Story creation (set by AIAssistantPlan during init)
  private planIdHash?: string;

  // Person object cache for performance
  private personCache: OneObjectCache<Person>;

  constructor(
    private channelManager: ChannelManager,
    private llmManager: any, // LLMManager interface
    private leuteModel: LeuteModel, // For getting instance owner
    private topicManager: any, // AITopicManager
    private aiManager: any, // AIManager (replaces AIContactManager)
    private topicModel: TopicModel, // For storing messages in ONE.core
    _stateManager?: any, // Optional state manager for tracking
    private platform?: LLMPlatform, // Optional platform for UI events
    private topicAnalysisModel?: any // Optional topic analysis model for subject/keyword creation
  ) {
    this.pendingMessageQueues = new Map();
    this.welcomeGenerationInProgress = new Map();
    this.processingInProgress = new Map();
    this.activeStreams = new Map();
    this.availableModels = [];
    this.personCache = new OneObjectCache<Person>(['Person']);

    // Handle cache errors
    this.personCache.onError((error) => {
      MessageBus.send('error', 'Person cache error:', error);
    });
  }

  /**
   * Set AI assistant handler (circular dependency resolution)
   * CRITICAL: MessageProcessor should call through AIAssistantHandler, not llmManager directly
   */
  setAIAssistant(assistant: any): void {
    this.aiAssistant = assistant;
  }

  /**
   * Set AI as responding on a Topic (syncs via CHUM for real-time typing indicator)
   */
  private async setAiResponding(topicId: string, aiPersonId: SHA256IdHash<Person>): Promise<void> {
    try {
      const topic = await this.topicModel.findTopic(topicId as SHA256IdHash<Topic>);
      if (!topic) return;

      const { storeVersionedObject } = await import('@refinio/one.core-exp/lib/storage-versioned-objects.js');

      // Add AI to aiResponding set
      const aiResponding = new Set(topic.aiResponding || []);
      aiResponding.add(aiPersonId);

      const updatedTopic: Topic = {
        ...topic,
        aiResponding
      };

      await storeVersionedObject(updatedTopic);
      MessageBus.send('debug', `Set aiResponding for ${aiPersonId.substring(0, 8)} in topic ${topicId.substring(0, 16)}`);
    } catch (error) {
      // Non-fatal - typing indicator is enhancement, not critical
      MessageBus.send('debug', `Failed to set aiResponding: ${(error as Error).message}`);
    }
  }

  /**
   * Clear AI from responding on a Topic (syncs via CHUM)
   */
  private async clearAiResponding(topicId: string, aiPersonId: SHA256IdHash<Person>): Promise<void> {
    try {
      const topic = await this.topicModel.findTopic(topicId as SHA256IdHash<Topic>);
      if (!topic) return;

      const { storeVersionedObject } = await import('@refinio/one.core-exp/lib/storage-versioned-objects.js');

      // Remove AI from aiResponding set
      const aiResponding = new Set(topic.aiResponding || []);
      aiResponding.delete(aiPersonId);

      const updatedTopic: Topic = {
        ...topic,
        aiResponding
      };

      await storeVersionedObject(updatedTopic);
      MessageBus.send('debug', `Cleared aiResponding for ${aiPersonId.substring(0, 8)} in topic ${topicId.substring(0, 16)}`);
    } catch (error) {
      // Non-fatal - typing indicator is enhancement, not critical
      MessageBus.send('debug', `Failed to clear aiResponding: ${(error as Error).message}`);
    }
  }

  /**
   * Set prompt builder (circular dependency resolution)
   */
  setPromptBuilder(builder: IAIPromptBuilder): void {
    this.promptBuilder = builder;
  }

  /**
   * Set task manager (for IoM analysis)
   */
  setTaskManager(manager: IAITaskManager): void {
    this.taskManager = manager;
  }

  /**
   * Set Plan idHash for Story creation
   * Stories reference this Plan to document what created them.
   */
  setPlanIdHash(planIdHash: string): void {
    this.planIdHash = planIdHash;
  }

  /**
   * Set available LLM models
   */
  setAvailableLLMModels(models: LLMModelInfo[]): void {
    this.availableModels = models;
  }

  /**
   * Set topic analysis model (for re-login scenarios where model is recreated)
   */
  setTopicAnalysisModel(model: any): void {
    this.topicAnalysisModel = model;
  }

  /**
   * Handle a new topic message
   * Called when a message is posted to a topic channel
   */
  async handleTopicMessage(topicId: string, message: any): Promise<void> {
    // Extract message details
    const text = (message as any).data?.text || (message as any).text;
    const senderId = (message as any).data?.sender || (message as any).author;

    if (!text || !senderId) {
      return;
    }

    // Check if this is an AI topic
    if (!this.topicManager.isAITopic(topicId)) {
      return;
    }

    // Process the message
    await this.processMessage(topicId, text, senderId);
  }

  /**
   * Process a message and generate AI response
   * @param topicId - The topic ID
   * @param message - The message text
   * @param senderId - The sender's Person ID
   * @param aiPersonIdOverride - Optional: specific AI to respond (from settings-based routing)
   */
  async processMessage(
    topicId: string,
    message: string,
    senderId: SHA256IdHash<Person>,
    aiPersonIdOverride?: SHA256IdHash<Person>
  ): Promise<string | null> {
    const t0 = Date.now()
    traceAISync('message_received', {
      topicId,
      sender: senderId,
      messagePreview: message.substring(0, 50)
    });
    MessageBus.send('debug', `Processing message for topic ${topicId}`);

    // Check if welcome generation is in progress for this topic
    const welcomeInProgress = this.welcomeGenerationInProgress.get(topicId);
    console.log(`[AIMessageProcessor] TRACE welcomeInProgress=${!!welcomeInProgress} for topic ${topicId.substring(0, 12)}`);
    if (welcomeInProgress) {
      MessageBus.send('debug', `Welcome generation in progress for ${topicId}, queuing message`);
      // Queue this message to be processed after welcome is complete
      if (!this.pendingMessageQueues.has(topicId)) {
        this.pendingMessageQueues.set(topicId, []);
      }
      // Get topic priority from AITopicManager
      const priority = this.topicManager.getTopicPriority(topicId);
      this.pendingMessageQueues.get(topicId)!.push({
        topicId,
        text: message,
        senderId,
        queuedAt: Date.now(),
        priority,
      });
      return null; // Don't process now, will be processed after welcome
    }

    try {
      // Get the AI Person ID for this topic
      // Use override (from settings-based routing) or fall back to topicManager (legacy)
      const aiPersonId = aiPersonIdOverride ?? this.topicManager.getAIPersonForTopic(topicId);
      console.log(`[AIMessageProcessor] TRACE aiPersonId=${aiPersonId?.toString().substring(0, 12) ?? 'null'} override=${aiPersonIdOverride?.toString().substring(0, 12) ?? 'null'}`);
      if (!aiPersonId) {
        MessageBus.send('debug', 'No AI Person registered for this topic');
        return null;
      }

      // Check if message processing is already in progress for THIS AI in THIS topic
      // This prevents duplicate processing when AI's own stored message triggers channel update
      // Key is topicId:aiPersonId to allow multiple AIs to process the same topic simultaneously
      const processingKey = `${topicId}:${aiPersonId}`;
      console.log(`[AIMessageProcessor] TRACE processingInProgress=${this.processingInProgress.has(processingKey)} key=${processingKey.substring(0, 30)}`);
      if (this.processingInProgress.has(processingKey)) {
        MessageBus.send('debug', `Message processing already in progress for AI ${aiPersonId.toString().substring(0, 8)} in ${topicId}, skipping duplicate`);
        return null;
      }

      // CRITICAL: Set flag IMMEDIATELY after check, before any awaits.
      // The legacy channelManager.onUpdated path fires again when registerAITopic
      // stores to ONE.core, causing a race where both calls see the flag as unset.
      this.processingInProgress.set(processingKey, Promise.resolve());

      // Resolve AI Person → Model ID
      const modelId = this.aiManager.getModelIdForAI(aiPersonId);
      console.log(`[AIMessageProcessor] TRACE modelId=${modelId ?? 'null'} for aiPerson=${aiPersonId.toString().substring(0, 12)}`);
      if (!modelId) {
        this.processingInProgress.delete(processingKey);
        traceAISync('processing_skipped', { reason: 'No model ID for AI', aiPerson: aiPersonId });
        return null;
      }
      traceAISync('processing_started', { topicId, aiPerson: aiPersonId, modelId });

      // Check if the message is from the AI itself
      if (senderId === aiPersonId) {
        this.processingInProgress.delete(processingKey);
        return null;
      }

      // Compute user message hash (idempotent - ONE.core content-addressed)
      const { storeUnversionedObject: storeUnversioned } = await import('@refinio/one.core-exp/lib/storage-unversioned-objects.js');
      const userChatMessage: ChatMessage = { $type$: 'ChatMessage', text: message, sender: senderId };
      const userMsgResult = await storeUnversioned(userChatMessage);
      const userMessageHash = userMsgResult.hash;

      // Build prompt using AIPromptBuilder
      if (!this.promptBuilder) {
        throw new Error('[AIMessageProcessor] PromptBuilder not set - cannot build prompt');
      }

      const { promptParts, contextMetadata } = await this.promptBuilder.buildPrompt(topicId, message, senderId);

      // CRITICAL: Use promptParts instead of deprecated messages field
      // promptParts contains: {part1: systemPrompt, part2: pastSubjects, part3: messages, part4: newMessage}
      if (!promptParts) {
        throw new Error('PromptBuilder returned no promptParts');
      }

      MessageBus.send('debug', `T+${Date.now() - t0}ms: Prompt built - ${promptParts.totalTokens} tokens`);

      // Convert promptParts to messages array for chatWithAnalysis
      const { messages: history } = formatForStandardAPI(promptParts);

      let fullResponse = '';
      let fullThinking = '';

      // Create trace collector - messageId will be set to actual message hash after posting
      const trace = new TraceCollector('');

      // Capture context injection from prompt building
      trace.setContextInjection({
        subjects: contextMetadata?.injectedSubjects || [],
        tokenCount: promptParts.totalTokens,
        selectionReason: `Budget: part1=${promptParts.part1.tokens}, part2=${promptParts.part2.tokens}, part3=${promptParts.part3.tokens}, part4=${promptParts.part4.tokens}`
      });

      // Capture prompt data for trace
      trace.setPrompt({
        systemPrompt: promptParts.part1.content,
        pastSubjectsSummary: promptParts.part2.content,
        conversationHistory: promptParts.part3.messages,
        currentMessage: promptParts.part4.message,
        tokenCounts: {
          part1: promptParts.part1.tokens,
          part2: promptParts.part2.tokens,
          part3: promptParts.part3.tokens,
          part4: promptParts.part4.tokens,
          total: promptParts.totalTokens
        }
      });

      // Track LLM call start time
      const llmStartTime = Date.now();

      // Get model info for event emission
      const model = this.llmManager?.getModel(modelId);
      const modelName = model?.name || model?.displayName;

      // Note: setAiResponding disabled - storing Topic with referenceToId to AI Person
      // hangs when the AI Person isn't registered as a proper ID object yet.
      // The typing indicator is non-essential; the LLM call must not be blocked.
      // await this.setAiResponding(topicId, aiPersonId);

      // Emit thinking indicator via platform
      if (this.platform) {
        this.platform.emitProgress(topicId, 0);
      }

      // Get topic priority for LLM concurrency management
      const topicPriority = this.topicManager.getTopicPriority(topicId);

      // Get AI response with analysis in a single call
      // CRITICAL: Call through aiAssistant handler (if set) instead of llmManager directly
      // This allows handler to add middleware, logging, etc.
      MessageBus.send('debug', `T+${Date.now() - t0}ms: Calling chatWithAnalysis() (priority: ${topicPriority})`)

      // ✅ IMMEDIATE FEEDBACK: Inform user that AI is responding (before LLM processing starts)
      if (this.platform) {
        this.platform.emitMessageUpdate(topicId, topicId, '', 'responding', modelId, modelName);
      }

      const chatInterface = this.aiAssistant || this.llmManager;
      const result: any = await chatInterface?.chatWithAnalysis(
        history,
        modelId,
        {
          topicId,  // Pass topicId for analysis
          personId: senderId,  // Required for AIToolExecutor (image generation)
          priority: topicPriority,  // Pass priority for concurrency management
          onProgress: (status: string) => {
            // Send Phase 0 progress updates to UI
            if (this.platform) {
              this.platform.emitThinkingUpdate(topicId, topicId, status);
            }
          },
          onStream: (chunk: string) => {
            fullResponse += chunk;

            // Track active stream state for UI recovery on navigation
            this.activeStreams.set(topicId, { content: fullResponse, modelId, modelName });

            // Send streaming updates via platform
            if (this.platform) {
              this.platform.emitMessageUpdate(topicId, topicId, fullResponse, 'streaming', modelId, modelName);
            } else {
              MessageBus.send('alert', 'No platform available for streaming');
            }
          },
          onThinkingStream: (chunk: string) => {
            // Reduced logging - only log significant events
            // console.log('[AIMessageProcessor] 🧠 THINKING CHUNK RECEIVED, length:', chunk.length, 'total:', fullThinking.length);
            fullThinking += chunk;

            // Send thinking stream updates via platform
            if (this.platform) {
              this.platform.emitThinkingUpdate(topicId, topicId, fullThinking);
            } else {
              MessageBus.send('error', 'NO PLATFORM - cannot emit thinking stream');
            }
          },
          onAnalysis: (analysis: { keywords: string[]; description?: string; language?: string; summaryUpdate?: string }) => {
            // Phase 2 analytics callback - receives keywords, description, and summaryUpdate
            MessageBus.send('debug', `Phase 2 analytics received: ${analysis.keywords.length} keywords`);

            // Capture subject extraction in trace
            if (analysis.keywords.length > 0) {
              trace.setSubjectExtraction({
                keywords: analysis.keywords,
                description: analysis.description,
                storedToMemory: true // Will be stored in processAnalysisResults
              });
            }

            // Capture analytics in trace
            trace.setAnalytics({
              keywords: analysis.keywords,
              language: analysis.language,
              subjectDescription: analysis.description,
              summaryUpdate: analysis.summaryUpdate
            });
            // Analysis will be included in onComplete callback
          },
          onComplete: async (completionResult: { response: string; thinking?: string; analysis?: any; usage?: { prompt_tokens?: number; completion_tokens?: number }; extractionInfo?: { rawResponseType: string; extractionPath: string; contentLength: number; thinkingLength: number; rawResponsePreview?: string } }) => {
            // ✅ CONSOLIDATED PERSISTENCE: Store message with analytics after Phase 2 completes
            traceAISync('llm_response_received', {
              topicId,
              responseLength: completionResult?.response?.length || 0,
              hasThinking: !!completionResult?.thinking,
              hasAnalysis: !!completionResult?.analysis,
              extractionPath: completionResult?.extractionInfo?.extractionPath
            });
            MessageBus.send('debug', `onComplete - response: ${completionResult.response?.length || 0} chars, analysis: ${completionResult.analysis ? 'yes' : 'no'}, extraction: ${completionResult.extractionInfo?.extractionPath}`);

            // Capture LLM call details in trace
            trace.setLLMCall({
              model: modelId,
              provider: model?.provider || 'unknown',
              promptTokens: completionResult.usage?.prompt_tokens || 0,
              completionTokens: completionResult.usage?.completion_tokens || 0,
              streamed: true,
              generationTimeMs: Date.now() - llmStartTime
            });

            // Capture response extraction details in trace
            if (completionResult.extractionInfo) {
              trace.setResponseExtraction(completionResult.extractionInfo);
            }

            const response = completionResult.response;
            const thinking = completionResult.thinking;
            const analysis = completionResult.analysis;

            // NOTE: emitMessageUpdate('complete') is called AFTER message is stored (see below)
            // This ensures the UI can fetch the persisted message when it receives the event

            // Process analysis in background (non-blocking) - prepares subjects for next prompt
            // analysisComplete resolves after subjects are created, so Stories can be added after
            let resolveAnalysis: () => void;
            const analysisComplete = new Promise<void>(r => { resolveAnalysis = r; });

            if (analysis && this.topicAnalysisModel) {
              setTimeout(async () => {
                try {
                  await this.processAnalysisResults(topicId, analysis);
                } catch (error) {
                  MessageBus.send('error', 'Analysis processing failed:', error);
                }
                resolveAnalysis!();
              }, 0);
            } else {
              resolveAnalysis!();
            }

            // CRITICAL: Store the AI's response to the channel with analytics
            // This persists the message in ONE.core so it doesn't vanish after streaming
            try {
              const topic = await this.topicModel.findTopic(topicId as SHA256IdHash<Topic>);
              const topicIdHashForRoom = topic ? await calculateIdHashOfObj(topic) : null;
              const topicRoom = topicIdHashForRoom ? await this.topicModel.enterTopicRoom(topicIdHashForRoom as unknown as SHA256IdHash<Topic>) : null;

              traceAISync('posting_to_channel', {
                topicId,
                channel: topic?.channel,
                aiPerson: aiPersonId,
                responseLength: response.length,
                hasThinking: !!thinking,
                hasTopicRoom: !!topicRoom
              });

              if (topicRoom) {
                const { storeUnversionedObject } = await import('@refinio/one.core-exp/lib/storage-unversioned-objects.js');
                let messageHash: string;

                // Post the AI's response
                if (thinking) {
                  const thinkingClob = await storeUTF8Clob(thinking);
                  const thinkingAttachmentHash = thinkingClob.hash as unknown as SHA256Hash;

                  // Create ChatAttachment exactly like sendMessageWithAttachmentAsHash does
                  const chatAttachment = {
                    $type$: 'ChatAttachment' as const,
                    hash: thinkingAttachmentHash,
                    type: 'CLOB',
                    metadata: {
                      name: 'thinking.txt',
                      mimeType: 'text/plain',
                      size: new TextEncoder().encode(thinking).length
                    }
                  };
                  const chatAttachmentResult = await storeUnversionedObject(chatAttachment);
                  const chatAttachmentHashes = [chatAttachmentResult.hash];

                  // Store ChatMessage first to get actual hash (ONE.core deduplicates)
                  // Note: sendMessageWithAttachmentAsHash creates its own ChatAttachments internally,
                  // but since they're identical objects, ONE.core returns the same hashes
                  const chatMessageObj: ChatMessage = {
                    $type$: 'ChatMessage',
                    text: response,
                    sender: aiPersonId,
                    attachments: chatAttachmentHashes as any
                  };
                  const storeResult = await storeUnversionedObject(chatMessageObj);
                  messageHash = storeResult.hash;
                  await topicRoom.sendMessageWithAttachmentAsHash(response, [{
                    hash: thinkingAttachmentHash,
                    type: 'CLOB',
                    metadata: {
                      name: 'thinking.txt',
                      mimeType: 'text/plain',
                      size: new TextEncoder().encode(thinking).length
                    }
                  }], aiPersonId);
                  traceAISync('post_success', { topicId, aiPerson: aiPersonId, withThinking: true });
                } else {
                  // Store message first to get actual hash (ONE.core deduplicates)
                  const chatMessageObj: ChatMessage = {
                    $type$: 'ChatMessage',
                    text: response,
                    sender: aiPersonId
                  };
                  const storeResult = await storeUnversionedObject(chatMessageObj);
                  messageHash = storeResult.hash;

                  await topicRoom.sendMessage(response, aiPersonId, aiPersonId);
                  traceAISync('post_success', { topicId, aiPerson: aiPersonId, withThinking: false });
                }

                // Notify sibling channels for local AI post
                const { getIdObject } = await import('@refinio/one.core-exp/lib/storage-versioned-objects.js');
                const channelInfo = await getIdObject(topic.channel);
                await this.channelManager.notifySiblingChannels(channelInfo.participants, channelInfo.discriminator, aiPersonId);

                trace.setMessageId(messageHash);

                // Store trace with actual message hash
                const traceData = trace.finalize();
                console.log(`[AIMessageProcessor] 📊 Trace finalized: ${traceData.processingTimeMs}ms, messageId: ${messageHash.substring(0, 16)}, hasLLMCall: ${!!traceData.llmCall}`);

                setTimeout(async () => {
                  try {
                    const { storeVersionedObject } = await import('@refinio/one.core-exp/lib/storage-versioned-objects.js');
                    const result = await storeVersionedObject(traceData);
                    console.log(`[AIMessageProcessor] ✅ Trace stored: idHash=${result.idHash.substring(0, 16)}, hash=${result.hash.substring(0, 16)}`);
                  } catch (error) {
                    console.error('[AIMessageProcessor] ❌ Failed to store trace:', error);
                  }
                }, 0);

                // Create Stories and update SubjectDescription (after analysis creates subjects)
                if (this.topicAnalysisModel) {
                  setTimeout(async () => {
                    try {
                      console.log(`[Stories] Waiting for analysisComplete...`);
                      await analysisComplete; // Wait for subjects to be created first
                      console.log(`[Stories] Analysis done, calling addStoriesToSubjectDescription`);
                      await this.addStoriesToSubjectDescription(topicId, [userMessageHash, messageHash], aiPersonId);
                    } catch (error) {
                      console.error('[Stories] Failed to create stories:', error);
                    }
                  }, 0);
                }

                // Emit completion with actual message hash
                if (this.platform) {
                  const content = analysis?.language ? { response, language: analysis.language } : response;
                  this.platform.emitMessageUpdate(topicId, messageHash, content, 'complete', modelId, modelName);
                }
                // Clear aiResponding, processing flag, and active stream
                // await this.clearAiResponding(topicId, aiPersonId);
                this.processingInProgress.delete(processingKey);
                this.activeStreams.delete(topicId);
              } else {
                traceAISync('post_failed', { topicId, reason: 'Could not enter topic room' });
                // Still emit completion so UI clears processing state
                if (this.platform) {
                  const content = analysis?.language ? { response, language: analysis.language } : response;
                  this.platform.emitMessageUpdate(topicId, topicId, content, 'complete', modelId, modelName);
                }
                // Clear aiResponding, processing flag, and active stream even on error
                // await this.clearAiResponding(topicId, aiPersonId);
                this.processingInProgress.delete(processingKey);
                this.activeStreams.delete(topicId);
              }
            } catch (error) {
              traceAISync('post_failed', { topicId, error: (error as Error).message });
              // Still emit completion so UI clears processing state
              if (this.platform) {
                const content = analysis?.language ? { response, language: analysis.language } : response;
                this.platform.emitMessageUpdate(topicId, topicId, content, 'complete', modelId, modelName);
              }
              // Clear aiResponding, processing flag, and active stream even on error
              // await this.clearAiResponding(topicId, aiPersonId);
              this.processingInProgress.delete(processingKey);
              this.activeStreams.delete(topicId);
              // Don't throw - the response was already streamed to UI
            }
          }
        },
        topicId // NOTE: Moved to options object above
      );

      MessageBus.send('debug', `T+${Date.now() - t0}ms: chatWithAnalysis() returned`)

      // Return fullResponse for backwards compatibility
      // Actual persistence happens in onComplete callback after Phase 2
      return fullResponse;
    } catch (error) {
      MessageBus.send('error', 'Failed to process message:', error);

      // Note: clearAiResponding disabled (same issue as setAiResponding)
      // const aiPersonIdForCleanup = aiPersonIdOverride ?? this.topicManager.getAIPersonForTopic(topicId);
      // if (aiPersonIdForCleanup) {
      //   await this.clearAiResponding(topicId, aiPersonIdForCleanup);
      // }

      // Clear processing flag and active stream on error
      // Resolve the same key as the try block to ensure cleanup matches
      const errorAiPersonId = aiPersonIdOverride ?? this.topicManager.getAIPersonForTopic(topicId);
      if (errorAiPersonId) {
        this.processingInProgress.delete(`${topicId}:${errorAiPersonId}`);
      }
      this.activeStreams.delete(topicId);

      // Emit error via platform
      if (this.platform) {
        this.platform.emitError(topicId, error instanceof Error ? error : new Error(String(error)));
      }

      throw error;
    }
  }

  /**
   * Check if a message is from an AI
   */
  async isAIMessage(message: any): Promise<boolean> {
    const senderId = (message as any).data?.sender || (message as any).author;
    if (!senderId) {
      return false;
    }
    return await this.isAIContact(senderId);
  }

  /**
   * Check if a person/profile ID is an AI contact
   */
  async isAIContact(personId: SHA256IdHash<Person> | string): Promise<boolean> {
    // Check if personId is an AI Person using AIManager
    return this.aiManager.isAI(personId as SHA256IdHash<Person>);
  }

  /**
   * Get active stream state for a topic (used to restore UI state on navigation)
   * Returns null if no active stream, otherwise returns current accumulated content
   */
  getActiveStream(topicId: string): { content: string; modelId: string; modelName?: string } | null {
    return this.activeStreams.get(topicId) || null;
  }

  /**
   * Handle new topic creation by generating welcome message
   */
  async handleNewTopic(topicId: string, aiPersonId: SHA256IdHash<Person>): Promise<void> {
    console.log(`[AIMessageProcessor] handleNewTopic called: topic=${topicId.substring(0, 16)}, ai=${aiPersonId.substring(0, 16)}`);
    MessageBus.send('debug', `Handling new topic: ${topicId}`);

    // Create initial "welcome" subject for this topic
    // All messages will be linked to this subject until Phase 2 detects a subject change
    console.log(`[AIMessageProcessor] Checking topicAnalysisModel: ${!!this.topicAnalysisModel}`);
    if (this.topicAnalysisModel) {
      try {
        console.log(`[AIMessageProcessor] Getting subjects for topic...`);
        const existingSubjects = await this.topicAnalysisModel.getSubjects(topicId);
        console.log(`[AIMessageProcessor] Got ${existingSubjects.length} subjects`);
        if (existingSubjects.length === 0) {
          console.log(`[AIMessageProcessor] Creating welcome subject...`);
          const welcomeKeywords = ['welcome', 'introduction'];
          const keywordCombination = welcomeKeywords.sort().join('+');
          try {
            await this.topicAnalysisModel.createSubject(
              topicId,
              welcomeKeywords,
              keywordCombination,
              'Welcome & Introduction',
              1.0
            );
            console.log(`[AIMessageProcessor] Created welcome subject`);
          } catch (createErr) {
            console.error(`[AIMessageProcessor] createSubject threw:`, createErr);
            throw createErr;
          }
          MessageBus.send('debug', `Created welcome subject for topic: ${topicId}`);
        }
      } catch (error) {
        console.error(`[AIMessageProcessor] Failed to create welcome subject:`, error);
        MessageBus.send('alert', 'Failed to create welcome subject:', error);
        // Continue - welcome message can still be generated
      }
    }

    // Mark this topic as having welcome generation in progress
    console.log(`[AIMessageProcessor] Calling generateWelcomeMessage...`);
    const welcomePromise = this.generateWelcomeMessage(topicId, aiPersonId);
    this.welcomeGenerationInProgress.set(topicId, welcomePromise);

    try {
      await welcomePromise;
      console.log(`[AIMessageProcessor] generateWelcomeMessage completed successfully`);
    } catch (err) {
      console.error(`[AIMessageProcessor] generateWelcomeMessage FAILED:`, err);
      throw err;
    } finally {
      // Clean up
      this.welcomeGenerationInProgress.delete(topicId);

      // Process any queued messages
      await this.processPendingMessages(topicId);
    }
  }

  /**
   * Generate welcome message for a new topic
   * @param topicId - The topic ID
   * @param aiPersonId - The AI Person ID for this topic
   */
  private async generateWelcomeMessage(topicId: string, aiPersonId: SHA256IdHash<Person>): Promise<void> {
    const t0 = Date.now();
    console.log(`[AIMessageProcessor] generateWelcomeMessage START for topic: ${topicId.substring(0, 16)}`);
    MessageBus.send('debug', `Starting welcome message generation for topic: ${topicId}`);

    // Resolve AI Person → Model ID
    const modelId = this.aiManager.getModelIdForAI(aiPersonId);
    console.log(`[AIMessageProcessor] Resolved modelId: ${modelId} for AI: ${aiPersonId.substring(0, 16)}`);
    if (!modelId) {
      console.error(`[AIMessageProcessor] ERROR: No model ID for AI Person ${aiPersonId}`);
      throw new Error('Could not get model ID for AI Person');
    }

    try {
      // Emit thinking indicator
      if (this.platform) {
        this.platform.emitProgress(topicId, 0);
      }

      // Check if this topic uses a hardcoded welcome message
      const hardcodedWelcome = this.getHardcodedWelcome(topicId);
      if (hardcodedWelcome) {
        MessageBus.send('debug', `Using hardcoded welcome for topic: ${topicId}`);

        // Store the hardcoded message in ONE.core
        try {
          const topic = await this.topicModel.findTopic(topicId as SHA256IdHash<Topic>);
          const topicIdHashForRoom = topic ? await calculateIdHashOfObj(topic) : null;
          const topicRoom = topicIdHashForRoom ? await this.topicModel.enterTopicRoom(topicIdHashForRoom as unknown as SHA256IdHash<Topic>) : null;
          if (aiPersonId && topicRoom) {
            // Store message and get hash
            const { storeUnversionedObject } = await import('@refinio/one.core-exp/lib/storage-unversioned-objects.js');
            const chatMessage: ChatMessage = {
              $type$: 'ChatMessage',
              text: hardcodedWelcome,
              sender: aiPersonId
            };
            const result = await storeUnversionedObject(chatMessage);
            const messageHash = result.hash;

            // Post to channel
            await topicRoom.sendMessage(hardcodedWelcome, aiPersonId, aiPersonId);
            MessageBus.send('debug', `Hardcoded welcome message stored for ${topicId}`);

            // Link hardcoded welcome message to welcome subject via Story
            if (this.topicAnalysisModel) {
              try {
                await this.addStoriesToSubjectDescription(topicId, [messageHash], aiPersonId);
                MessageBus.send('debug', `Linked hardcoded welcome message to subject for ${topicId}`);
              } catch (storyError) {
                MessageBus.send('alert', 'Failed to link hardcoded welcome message to subject:', storyError);
              }
            }

            // CRITICAL: Notify sibling channels so UI listeners watching the owner's channel
            // know there's new data in the AI's channel. Without this, the owner's channel
            // version stays stale and the merge doesn't include the AI's message.
            // This replicates what happens during CHUM sync when receiving channel updates.
            try {
              const { getIdObject } = await import('@refinio/one.core-exp/lib/storage-versioned-objects.js');
              const channelInfo = await getIdObject(topic.channel);
              await this.channelManager.notifySiblingChannels(
                channelInfo.participants,
                channelInfo.discriminator,
                aiPersonId
              );
              MessageBus.send('debug', `Notified sibling channels for topic ${topicId}`);
            } catch (notifyError) {
              MessageBus.send('debug', 'Failed to notify sibling channels (non-fatal):', notifyError);
            }

            // Emit with actual hash
            if (this.platform) {
              this.platform.emitMessageUpdate(topicId, messageHash, hardcodedWelcome, 'complete');
            }

          }
        } catch (storeError) {
          MessageBus.send('error', 'Failed to store hardcoded welcome:', storeError);
          throw storeError;
        }

        return;
      }

      // Get full AI identity for personalized welcome
      const ai = this.aiManager.getAI(aiPersonId);
      if (!ai) {
        throw new Error(`AI not found for personId: ${aiPersonId}`);
      }

      // Build full identity prompt (includes personality traits, creation context, etc.)
      // Import dynamically to avoid circular dependency
      const { buildIdentityPrompt } = await import('../../services/identity-prompt-builder.js');
      const identityPrompt = buildIdentityPrompt(ai);

      // Build welcome instructions for this specific topic type
      const welcomeInstructions = this.buildWelcomeInstructions(topicId);

      // Combine full identity with welcome instructions
      const combinedSystemPrompt = `${identityPrompt}\n\n${welcomeInstructions}`;

      const history = [
        {
          role: 'system' as const,
          content: combinedSystemPrompt,
        },
        {
          role: 'user' as const,
          content: 'Please introduce yourself and welcome me to this conversation.',
        },
      ];

      // Generate welcome message
      let fullResponse = '';

      // Get topic priority for LLM concurrency management
      const topicPriority = this.topicManager.getTopicPriority(topicId);

      // Use regular chat - stream with topicId, emit hash on completion
      const chatOptions = {
        topicId,
        priority: topicPriority,
        onStream: (chunk: string) => {
          fullResponse += chunk;
          if (this.platform) {
            this.platform.emitMessageUpdate(topicId, topicId, fullResponse, 'streaming');
          }
        },
        disableTools: true,
      };

      MessageBus.send('debug', `Calling llmManager.chat for welcome, modelId: ${modelId}`);
      const response = await this.llmManager?.chat(history, modelId, chatOptions);

      const finalResponse = typeof response === 'object' && response.content
        ? response.content
        : response;

      // Store the welcome message in ONE.core
      try {
        const topic = await this.topicModel.findTopic(topicId as SHA256IdHash<Topic>);
        const topicIdHashForRoom = topic ? await calculateIdHashOfObj(topic) : null;
        const topicRoom = topicIdHashForRoom ? await this.topicModel.enterTopicRoom(topicIdHashForRoom as unknown as SHA256IdHash<Topic>) : null;

        if (topicRoom) {
          // Store and get hash
          const { storeUnversionedObject } = await import('@refinio/one.core-exp/lib/storage-unversioned-objects.js');
          const chatMessage: ChatMessage = {
            $type$: 'ChatMessage',
            text: finalResponse,
            sender: aiPersonId
          };
          const result = await storeUnversionedObject(chatMessage);
          const messageHash = result.hash;

          // Post to channel
          await topicRoom.sendMessage(finalResponse, aiPersonId, aiPersonId);
          MessageBus.send('debug', `Welcome message stored for ${topicId}`);

          // Link welcome message to welcome subject via Story
          if (this.topicAnalysisModel) {
            try {
              await this.addStoriesToSubjectDescription(topicId, [messageHash], aiPersonId);
              MessageBus.send('debug', `Linked welcome message to subject for ${topicId}`);
            } catch (storyError) {
              MessageBus.send('alert', 'Failed to link welcome message to subject:', storyError);
            }
          }

          // Notify sibling channels for local AI post
          const { getIdObject } = await import('@refinio/one.core-exp/lib/storage-versioned-objects.js');
          const channelInfo = await getIdObject(topic.channel);
          await this.channelManager.notifySiblingChannels(channelInfo.participants, channelInfo.discriminator, aiPersonId);

          // Emit completion with actual hash
          if (this.platform) {
            this.platform.emitMessageUpdate(topicId, messageHash, finalResponse, 'complete');
          }

        } else {
          MessageBus.send('alert', 'Could not store welcome message - no topic room');
          // Still emit completion with topicId since we couldn't store
          if (this.platform) {
            this.platform.emitMessageUpdate(topicId, topicId, finalResponse, 'complete');
          }
        }
      } catch (storeError) {
        const errorMessage = storeError instanceof Error ? storeError.message : String(storeError);
        if (!errorMessage.includes('channel does not exist')) {
          MessageBus.send('error', 'Failed to store welcome message:', storeError);
        }
        // Emit completion with topicId since storage failed
        if (this.platform) {
          this.platform.emitMessageUpdate(topicId, topicId, finalResponse, 'complete');
        }
      }

      MessageBus.send('log', `Welcome message generated for topic: ${topicId}`);
    } catch (error) {
      MessageBus.send('error', 'Failed to generate welcome message:', error);

      // Emit error
      if (this.platform) {
        this.platform.emitError(topicId, error instanceof Error ? error : new Error(String(error)));
      }
    }
  }

  /**
   * Build welcome prompt based on topic ID
   */
  /**
   * Get hardcoded welcome message for topics that don't need AI generation
   * NOTE: "hi" topic welcome is handled by the app layer (lama.cube)
   */
  private getHardcodedWelcome(_topicId: string): string | null {
    // No hardcoded welcomes in infrastructure layer
    // App-specific welcome messages belong in lama.cube
    return null;
  }

  private buildWelcomeInstructions(topicId: string): string {
    // Use topicManager helpers instead of hardcoded topic IDs
    if (this.topicManager?.isHiTopic?.(topicId)) {
      return 'Introduce yourself briefly and warmly. Be yourself.';
    } else if (this.topicManager?.isLamaTopic?.(topicId)) {
      return `Welcome the user to your private memory space. Explain that:
- This is your personal memory where you store context from all conversations
- Everything you learn gets stored here for transparency
- Nobody else can see this content - it's completely private
- The user can configure visibility in Settings
Ask what you can help them with today.`;
    } else {
      // Custom chat - let the AI's personality shine through
      return 'Introduce yourself naturally. Be yourself and offer to help.';
    }
  }

  /**
   * Process pending messages after welcome generation
   * Messages are processed in priority order (highest priority first)
   */
  private async processPendingMessages(topicId: string): Promise<void> {
    const pendingMessages = this.pendingMessageQueues.get(topicId);
    if (!pendingMessages || pendingMessages.length === 0) {
      return;
    }

    MessageBus.send('debug', `Processing ${pendingMessages.length} pending messages for topic: ${topicId}`);

    // Sort messages by priority (highest first), then by queuedAt (oldest first) for same priority
    const sortedMessages = [...pendingMessages].sort((a, b) => {
      const priorityA = a.priority || 5;
      const priorityB = b.priority || 5;

      // Higher priority comes first
      if (priorityA !== priorityB) {
        return priorityB - priorityA;
      }

      // Same priority: older message comes first
      return a.queuedAt - b.queuedAt;
    });

    // Clear the queue
    this.pendingMessageQueues.delete(topicId);

    // Process each message in priority order
    for (const entry of sortedMessages) {
      try {
        await this.processMessage(entry.topicId, entry.text, entry.senderId);
      } catch (error) {
        MessageBus.send('error', 'Failed to process pending message:', error);
      }
    }
  }

  /**
   * Process analysis results from LLM
   * New format: {keywords, description?}
   */
  /**
   * Process analysis results from LLM response.
   * Creates/updates subjects and links keywords.
   */
  private async processAnalysisResults(topicId: string, analysis: any): Promise<void> {
    if (!this.topicAnalysisModel) {
      throw new Error('TopicAnalysisModel not available');
    }

    const keywords: string[] = analysis.keywords || [];
    const description: string | undefined = analysis.description;
    const summaryUpdate: string | undefined = analysis.summaryUpdate;

    if (keywords.length === 0) {
      return;
    }

    // Single fetch of existing subjects
    const existingSubjects = await this.topicAnalysisModel.getSubjects(topicId);
    const previousSubject = existingSubjects.length > 0 ? existingSubjects[existingSubjects.length - 1] : null;

    // If subject changed and we have a previous subject, create summary for it
    if (description && previousSubject && summaryUpdate) {
      await this.createSummaryAndMemory(previousSubject, topicId, summaryUpdate);
    }

    // Get or create subject
    let subject: any;
    let subjectCreated = false;

    if (description || !previousSubject) {
      // Create new subject (either subject changed, or first subject)
      const keywordCombination = keywords.sort().join('+');
      subject = await this.topicAnalysisModel.createSubject(
        topicId,
        keywords,
        keywordCombination,
        description || 'Initial conversation topic',
        1.0
      );
      this.topicAnalysisModel.setCachedSubjects(topicId, [...existingSubjects, subject]);
      subjectCreated = true;
      MessageBus.send('debug', `Created subject: ${keywordCombination}`);
    } else {
      subject = previousSubject;
    }

    // Link keywords to subject
    for (const keyword of keywords) {
      await this.topicAnalysisModel.addKeywordToSubject(topicId, keyword, subject.idHash);
    }

    // Update summary for current subject (if no subject change but summary provided)
    if (summaryUpdate && !description) {
      await this.createSummaryAndMemory(subject, topicId, summaryUpdate);
    }

    // Emit analysis update event
    if (this.platform?.emitAnalysisUpdate) {
      this.platform.emitAnalysisUpdate(topicId, subjectCreated ? 'both' : 'keywords');
    }
  }

  /**
   * Create Summary and Memory objects for a subject.
   */
  private async createSummaryAndMemory(subject: any, topicId: string, prose: string): Promise<void> {
    const { storeVersionedObject, getObjectByIdHash } = await import('@refinio/one.core-exp/lib/storage-versioned-objects.js');
    const { getInstanceOwnerIdHash } = await import('@refinio/one.core-exp/lib/instance.js');

    // Create Summary
    await storeVersionedObject({
      $type$: 'Summary' as const,
      subject: subject.idHash,
      topic: topicId,
      prose
    });

    // Create Memory
    const authorIdHash = getInstanceOwnerIdHash();
    if (!authorIdHash) {
      throw new Error('Could not get instance owner for Memory creation');
    }

    const memoryResult = await storeVersionedObject({
      $type$: 'Memory' as const,
      title: subject.keywordCombination || subject.description || 'Untitled',
      author: authorIdHash,
      facts: [],
      entities: [],
      relationships: [],
      prose,
      sourceSubjects: [subject.idHash]
    });

    // Update Subject with Memory reference
    const subjectResult = await getObjectByIdHash(subject.idHash);
    if (!subjectResult?.obj) {
      throw new Error(`Subject ${subject.idHash} not found`);
    }

    const subjectObj = subjectResult.obj as any;
    await storeVersionedObject({
      ...subjectObj,
      memories: [...(subjectObj.memories || []), memoryResult.idHash],
      summary: prose
    });

    MessageBus.send('debug', `Created Summary/Memory for subject ${subject.keywordCombination}`);
  }

  /**
   * Create Story objects for messages and append to SubjectDescription.
   * Each Story wraps a ChatMessage hash as its product.
   *
   * @param topicId - Topic ID
   * @param messageHashes - Array of ChatMessage SHA256Hash strings
   * @param owner - Person idHash who created the messages (AI person)
   */
  private async addStoriesToSubjectDescription(
    topicId: string,
    messageHashes: string[],
    owner: SHA256IdHash<Person>
  ): Promise<void> {
    console.log(`[Stories] addStoriesToSubjectDescription called: topicId=${topicId.substring(0, 16)}, hashes=${messageHashes.length}, planIdHash=${this.planIdHash ? 'set' : 'NOT SET'}`);
    if (!messageHashes.length) return;

    const subjects = await this.topicAnalysisModel.getSubjects(topicId);
    const currentSubject = subjects.length > 0 ? subjects[subjects.length - 1] : null;
    console.log(`[Stories] Found ${subjects.length} subjects, currentSubject=${currentSubject?.idHash?.substring(0, 16) || 'null'}`);
    if (!currentSubject) return;

    if (!this.planIdHash) {
      console.log('[Stories] No planIdHash set - skipping Story creation');
      return;
    }

    const { storeVersionedObject } = await import('@refinio/one.core-exp/lib/storage-versioned-objects.js');

    // Get instance version hash for temporal context
    const instanceIdHash = getInstanceIdHash();
    const instanceVersionHash = instanceIdHash
      ? await getCurrentVersionHash(instanceIdHash as SHA256IdHash<Instance>)
      : null;

    // Create a Story for each message hash
    const storyIdHashes: string[] = [];
    for (const messageHash of messageHashes) {
      const storyObj: any = {
        $type$: 'Story',
        id: messageHash, // Content-addressed: same message = same Story identity
        title: `Message in ${topicId.substring(0, 8)}`,
        plan: this.planIdHash,
        product: messageHash,
        instanceVersion: instanceVersionHash || 'unknown',
        created: Date.now(),
        owner
      };

      const result = await storeVersionedObject(storyObj);
      storyIdHashes.push(result.idHash);
    }

    // Append Story idHashes to SubjectDescription
    await this.topicAnalysisModel.updateSubjectDescription(topicId, currentSubject.idHash, storyIdHashes);
    MessageBus.send('debug', `Created ${storyIdHashes.length} Stories for subject ${currentSubject.idHash.substring(0, 16)}`);
  }

  /**
   * Optional callback for generation progress
   */
  onGenerationProgress?: (topicId: string, progress: number) => void;
}
