/**
 * AIPromptBuilder
 *
 * Constructs prompts with conversation context for LLM generation.
 * Handles context window management, conversation summarization, and
 * context enrichment from past conversations.
 *
 * Responsibilities:
 * - Build message history with proper role detection (user/assistant)
 * - Check context window limits and trigger restarts
 * - Generate conversation summaries for context continuity
 * - Enrich context with hints from past conversations
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { getObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type { IAIPromptBuilder, IAIMessageProcessor } from './interfaces.js';
import type { PromptResult, RestartContext } from './types.js';
import {
  buildContextWithinBudget,
  formatForAnthropicWithCaching,
  formatForStandardAPI,
  validatePromptParts,
  type PromptParts
} from '../../services/context-budget-manager.js';
import { calculateAbstractionLevel } from '../../services/abstraction-level-calculator.js';
import type { SubjectForSummary } from '../../services/subject-summarizer.js';
import { getSubjectMetadataService, type SubjectMetadata } from '../../one-ai/services/SubjectMetadataService.js';
import type { SkillLoaderDeps } from '../../services/skill-loader.js';

export class AIPromptBuilder implements IAIPromptBuilder {
  // Circular dependency - injected via setter
  private messageProcessor?: IAIMessageProcessor;

  // Last restart points (topicId → message count)
  private lastRestartPoint: Map<string, number>;

  // Topic restart summaries
  private topicRestartSummaries: Map<string, any>;

  // Optional skill loader for knowledge-work-plugins
  private skillLoaderDeps?: SkillLoaderDeps;

  constructor(
    _leuteModel: LeuteModel,
    _channelManager: ChannelManager,
    private topicModel: any, // Shared TopicModel instance
    private llmManager: any, // LLMManager interface
    private topicManager: any, // AITopicManager
    private aiManager: any, // AIManager for Person → LLM resolution
    private contextEnrichmentService?: any, // Optional - for past conversation hints
    private characterPlan?: any // Optional - for fetching character traits from profile
  ) {
    this.lastRestartPoint = new Map();
    this.topicRestartSummaries = new Map();
  }

  /**
   * Set skill loader dependencies (platform-specific file system access)
   */
  setSkillLoaderDeps(deps: SkillLoaderDeps): void {
    this.skillLoaderDeps = deps;
  }

  /**
   * Set message processor (circular dependency resolution)
   */
  setMessageProcessor(processor: IAIMessageProcessor): void {
    this.messageProcessor = processor;
  }

  /**
   * Get participants for a topic with name and AI status enrichment
   */
  private async getParticipants(topicId: string): Promise<Array<{ id: string; name: string; isAI: boolean; modelId?: string }>> {
    try {
      // Get topic by ID
      const topic = await this.topicModel.findTopic(topicId);
      if (!topic) return [];

      // Get group members - need topicGroupManager
      if (!this.topicModel.topicGroupManager) return [];

      const groupIdHash = await this.topicModel.topicGroupManager.getGroupForTopic(topicId);
      if (!groupIdHash) return [];

      const groupResult = await getObjectByIdHash(groupIdHash);
      const group = groupResult.obj as any;

      if (!group.hashGroup) return [];

      const hashGroup = await getObject(group.hashGroup) as any;
      if (!hashGroup.person) return [];

      const participants: Array<{ id: string; name: string; isAI: boolean; modelId?: string }> = [];

      for (const personId of hashGroup.person) {
        const id = personId.toString();
        let name = 'Unknown';
        let isAI = false;
        let modelId: string | undefined;

        // Check if AI
        if (this.aiManager) {
          const ai = await this.aiManager.getAI(personId);
          if (ai) {
            isAI = true;
            name = ai.displayName || ai.modelId || 'AI';
            modelId = ai.modelId;
          }
        }

        // Get name from topic model's leute if not AI
        if (!isAI && this.topicModel.leuteModel) {
          try {
            const someone = await this.topicModel.leuteModel.getSomeone(personId);
            if (someone) {
              const profile = await someone.mainProfile?.();
              if (profile) {
                const personName = profile.personDescriptions?.find((d: any) => d.$type$ === 'PersonName');
                name = personName?.name || 'User';
              }
            }
          } catch {
            // Keep default name
          }
        }

        participants.push({ id, name, isAI, modelId });
      }

      return participants;
    } catch (error) {
      console.warn('[AIPromptBuilder] Failed to get participants:', error);
      return [];
    }
  }

  /**
   * Build a prompt for a message with conversation history
   * Now uses abstraction-based context management with prompt caching
   */
  async buildPrompt(
    topicId: string,
    newMessage: string,
    _senderId: SHA256IdHash<Person>
  ): Promise<PromptResult> {
    console.log(`[AIPromptBuilder] Building prompt for topic: ${topicId} (abstraction-based)`);

    try {
      // Get model context window by resolving AI Person → Model ID
      const aiPersonId = this.topicManager.getAIPersonForTopic(topicId);
      let modelId: string | null = null;
      if (aiPersonId) {
        try {
          modelId = await this.aiManager.getLLMId(aiPersonId);
        } catch (error) {
          console.warn(`[AIPromptBuilder] Could not resolve model ID for topic ${topicId}, using defaults:`, error);
        }
      }

      const model = await this.getModelById(modelId);
      const contextWindow = model?.contextLength || 8192; // Default to Ollama-scale (most local models)

      // Get system prompt (will be Part 1)
      // Pass modelId so SystemPromptBuilder can check capabilities (e.g., skip tools for non-tool-capable models)
      const systemPrompt = await this.buildSystemPrompt(topicId, modelId, newMessage);

      // Get past subjects from other topics (will be Part 2)
      const pastSubjects = await this.getPastSubjectsWithAbstraction(topicId);
      console.log(`[AIPromptBuilder] Retrieved ${pastSubjects.length} past subjects`);

      // Get messages from current topic's subjects (Part 3)
      const { messages: currentSubjectMessages, subjects: currentSubjects } = await this.buildMessagesFromSubjects(topicId);
      console.log(`[AIPromptBuilder] Subject-based messages: ${currentSubjectMessages.length} from ${currentSubjects.length} subjects`);

      // Get semantically relevant memories for Part 2b
      const pastSubjectIds = new Set(pastSubjects.map(s => s.id).filter(Boolean));
      const semanticMemories = await this.getSemanticMemories(
        topicId,
        currentSubjects,
        pastSubjectIds
      );
      if (semanticMemories) {
        console.log(`[AIPromptBuilder] Retrieved semantic memories for Part 2b (${semanticMemories.length} chars)`);
      }

      // Build context using budget manager with abstraction-based compression
      const promptParts = buildContextWithinBudget({
        modelId: modelId || 'unknown',
        modelContextWindow: contextWindow,
        systemPrompt,
        pastSubjects,
        currentSubjectMessages,
        currentMessage: newMessage,
        targetPastSubjectCount: 20,
        targetMessageLimit: 30,
        semanticMemories
      });

      // Validate prompt parts — throws if required components are missing
      validatePromptParts(promptParts);

      // Log budget info
      console.log(`[AIPromptBuilder] Context budget:`, {
        total: promptParts.totalTokens,
        part1: promptParts.part1.tokens,
        part2: promptParts.part2.tokens,
        part2b: promptParts.part2b.tokens,
        part3: promptParts.part3.tokens,
        part4: promptParts.part4.tokens,
        compression: promptParts.budget.compressionMode,
        pastSubjects: promptParts.budget.pastSubjectCount,
        messages: promptParts.budget.currentMessageLimit
      });

      // Return prompt parts directly
      // llm-manager will handle provider-specific formatting
      return {
        messages: [], // Deprecated - use promptParts instead
        needsRestart: false,
        restartContext: undefined,
        promptParts, // LLM manager uses this for provider-specific formatting
        // Context metadata for tracing - exactly what was used in the prompt
        contextMetadata: {
          injectedSubjects: [
            ...currentSubjects,
            ...pastSubjects.map(s => ({
              id: s.id,
              keywords: Array.isArray(s.keywords)
                ? s.keywords.map(k => typeof k === 'string' ? k : String(k))
                : [],
              description: s.description
            }))
          ]
        }
      };
    } catch (error) {
      console.error('[AIPromptBuilder] Failed to build prompt:', error);
      throw error;
    }
  }

  /**
   * Build system prompt (Part 1)
   * Uses SystemPromptBuilder for composable, personalized system prompts
   */
  private async buildSystemPrompt(topicId: string, modelId?: string | null, currentMessage?: string): Promise<string> {
    // Get AI Person ID for this topic to enable personalized prompts
    const aiPersonId = this.topicManager.getAIPersonForTopic(topicId);

    // Current subjects from topic analysis (if available)
    let currentSubjects: string[] | undefined;

    // Get participants for this topic
    const participants = await this.getParticipants(topicId);

    // Load skill content if AI has skills configured
    let skillContent: string | undefined;
    if (this.skillLoaderDeps && aiPersonId && this.aiManager) {
      try {
        const ai = this.aiManager.getAI(aiPersonId);
        if (ai?.personality?.skills?.length) {
          const { loadSkillsForPrompt } = await import('../../services/skill-loader.js');
          skillContent = await loadSkillsForPrompt(this.skillLoaderDeps, ai.personality.skills);
          if (skillContent) {
            console.log(`[AIPromptBuilder] Loaded skills for ${ai.displayName}: ${ai.personality.skills.join(', ')}`);
          }
        }
      } catch (error) {
        console.warn('[AIPromptBuilder] Failed to load skills:', error);
      }
    }

    // Build context for SystemPromptBuilder with aiManager, llmManager, and characterPlan
    // Include capabilityService for consistent capability resolution (Phase 2)
    const capabilityService = this.llmManager?.getCapabilityService?.();
    const context = {
      topicId,
      personId: aiPersonId,
      currentSubjects,
      participants,
      selfPersonId: aiPersonId,  // So the AI knows which participant is itself
      aiManager: this.aiManager,
      llmManager: this.llmManager,
      capabilityService,  // Single source of truth for model capabilities
      characterPlan: this.characterPlan,
      modelId: modelId || undefined,  // Pass modelId so SystemPromptBuilder can check capabilities
      skillContent  // Pre-loaded skill content from knowledge-work-plugins
    };

    // Use llmManager's SystemPromptBuilder if available, otherwise fall back to Phase 1 prompt
    if (this.llmManager?.systemPromptBuilder) {
      try {
        const systemPrompt = await this.llmManager.systemPromptBuilder.build(context);

        // Add context enrichment if available
        if (this.contextEnrichmentService && currentMessage) {
          try {
            const contextHints = await this.contextEnrichmentService.buildEnhancedContext(topicId, [{content: currentMessage}]);
            if (contextHints) {
              return systemPrompt + `\n\n${contextHints}`;
            }
          } catch (error) {
            console.warn('[AIPromptBuilder] Context enrichment failed:', error);
          }
        }

        return systemPrompt;
      } catch (error) {
        console.warn('[AIPromptBuilder] SystemPromptBuilder failed, falling back to Phase 1 prompt:', error);
      }
    }

    // Fallback: Import Phase 1 system prompt (natural language, no JSON structure)
    const { PHASE1_SYSTEM_PROMPT } = await import('../../constants/system-prompts.js');
    let systemPrompt = PHASE1_SYSTEM_PROMPT;

    // Add context enrichment if available
    if (this.contextEnrichmentService && currentMessage) {
      try {
        const contextHints = await this.contextEnrichmentService.buildEnhancedContext(topicId, [{content: currentMessage}]);
        if (contextHints) {
          systemPrompt += `\n\n${contextHints}`;
        }
      } catch (error) {
        console.warn('[AIPromptBuilder] Context enrichment failed:', error);
      }
    }

    return systemPrompt;
  }


  /**
   * Build conversation history from SubjectDescription → Story → ChatMessage.
   * For the latest subject in this topic, loads the SubjectDescription,
   * reads Story objects from its stories array, then loads ChatMessage
   * via each Story's product hash.
   */
  private async buildMessagesFromSubjects(topicId: string): Promise<{
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    subjects: Array<{ id: string; keywords: string[]; description?: string }>;
  }> {
    if (!this.topicAnalysisModel) {
      console.log('[buildMessagesFromSubjects] No topicAnalysisModel - returning empty');
      return { messages: [], subjects: [] };
    }

    let subjects: Array<{ id: string; keywords: string[]; description?: string }> = [];

    try {
      console.log('[buildMessagesFromSubjects] Querying subjects for topic:', topicId.substring(0, 16));
      const subjectObjs = await this.topicAnalysisModel.getSubjects(topicId);
      console.log('[buildMessagesFromSubjects] Found', subjectObjs?.length || 0, 'subjects');
      subjects = (subjectObjs || []).map((s: any) => ({
        id: s.idHash || '',
        keywords: (s.keywords || []).map((k: any) => String(k)),
        description: s.description
      }));

      if (!subjectObjs || subjectObjs.length === 0) {
        console.log('[buildMessagesFromSubjects] No subjects found - falling back to raw messages');
        const fallback = await this.loadRawTopicMessages(topicId);
        return { messages: fallback, subjects };
      }

      // Get SubjectDescription for latest subject + topic
      const currentSubject = subjectObjs[subjectObjs.length - 1];
      console.log('[buildMessagesFromSubjects] Latest subject:', currentSubject.idHash?.substring(0, 16), 'description:', currentSubject.description);
      const subjectDescription = await this.topicAnalysisModel.getSubjectDescription(topicId, currentSubject.idHash);
      console.log('[buildMessagesFromSubjects] SubjectDescription stories:', subjectDescription?.stories?.length || 0);

      if (!subjectDescription || !subjectDescription.stories || subjectDescription.stories.length === 0) {
        console.log('[buildMessagesFromSubjects] No stories in subjects - falling back to raw messages');
        const fallback = await this.loadRawTopicMessages(topicId);
        return { messages: fallback, subjects };
      }

      // Load all Story → ChatMessage pairs in parallel
      const storyEntries = await Promise.all(
        subjectDescription.stories.map(async (storyIdHash: any) => {
          try {
            const storyResult = await getObjectByIdHash(storyIdHash as any);
            const story = storyResult?.obj as any;
            if (!story || !story.product) return null;

            const chatMessage = await getObject(story.product as any);
            if (!chatMessage || (chatMessage as any).$type$ !== 'ChatMessage') return null;

            const text = (chatMessage as any).text;
            const sender = (chatMessage as any).sender;
            if (!text || !text.trim()) return null;

            return { text, sender };
          } catch {
            return null;
          }
        })
      );

      const validEntries = storyEntries.filter(
        (e): e is { text: string; sender: any } => e !== null
      );

      if (validEntries.length === 0) {
        console.log('[buildMessagesFromSubjects] Stories resolved to 0 messages - falling back to raw messages');
        const fallback = await this.loadRawTopicMessages(topicId);
        return { messages: fallback, subjects };
      }

      // Batch-resolve AI status for unique senders
      const uniqueSenders = [...new Set(validEntries.map(e => e.sender).filter(Boolean))];
      const aiStatusMap = new Map<any, boolean>();
      await Promise.all(
        uniqueSenders.map(async (sender) => {
          aiStatusMap.set(sender, await this.isAIMessage(sender));
        })
      );

      const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = validEntries.map(e => ({
        role: aiStatusMap.get(e.sender) ? 'assistant' as const : 'user' as const,
        content: e.text
      }));

      return { messages, subjects };
    } catch {
      return { messages: [], subjects: [] };
    }
  }


  /**
   * Load raw messages from TopicRoom when subject analysis hasn't run yet.
   * Keeps recent messages (last 30) so new conversations have context immediately.
   */
  private async loadRawTopicMessages(topicId: string): Promise<Array<{ role: 'user' | 'assistant'; content: string }>> {
    try {
      const topicRoom = await this.topicModel.enterTopicRoom(topicId);
      const allMessages = await topicRoom.retrieveAllMessages();
      if (!allMessages || allMessages.length === 0) return [];

      // Take last 30 messages
      const recent = allMessages.slice(-30);

      // Batch-resolve AI status
      const uniqueSenders = [...new Set(recent.map((m: any) => m.data?.sender || m.author).filter(Boolean))];
      const aiStatusMap = new Map<any, boolean>();
      await Promise.all(uniqueSenders.map(async (sender: any) => {
        aiStatusMap.set(sender, await this.isAIMessage(sender));
      }));

      return recent
        .map((m: any) => {
          const text = m.data?.text || m.text;
          const sender = m.data?.sender || m.author;
          if (!text?.trim()) return null;
          return {
            role: aiStatusMap.get(sender) ? 'assistant' as const : 'user' as const,
            content: text
          };
        })
        .filter((m): m is { role: 'user' | 'assistant'; content: string } => m !== null);
    } catch (error) {
      console.error('[AIPromptBuilder] loadRawTopicMessages failed:', error);
      return [];
    }
  }

  /**
   * Check if context window restart is needed
   */
  async checkContextWindowAndPrepareRestart(
    topicId: string,
    messages: any[]
  ): Promise<RestartContext> {
    // Get the model's context window size by resolving AI Person → LLM Person → Model ID
    const aiPersonId = this.topicManager.getAIPersonForTopic(topicId);
    let modelId: string | null = null;
    if (aiPersonId && this.aiManager.isAI(aiPersonId)) {
      try {
        const llmPersonId = await this.aiManager.resolveLLMPerson(aiPersonId);
        const llmId = this.aiManager.getEntityId(llmPersonId);
        if (llmId && llmId.startsWith('llm:')) {
          modelId = llmId.replace(/^llm:/, '');
        }
      } catch (error) {
        console.error(`[AIPromptBuilder] Failed to resolve model ID for topic ${topicId}:`, error);
      }
    }

    const model = await this.getModelById(modelId);

    // Get context window from model definition, default to conservative 4k
    const contextWindow = model?.contextLength || 4096;

    // Reserve 25% for response and system prompts
    const usableContext = Math.floor(contextWindow * 0.75);

    // Estimate token count (rough: 1 token ≈ 4 chars for English)
    const estimatedTokens = messages.reduce((total, msg) => {
      const text = (msg as any).data?.text || (msg as any).text || '';
      return total + Math.ceil(text.length / 4);
    }, 0);

    // Add estimated system prompt tokens
    const systemPromptTokens = 200; // Typical system prompt overhead
    const totalTokens = estimatedTokens + systemPromptTokens;

    if (totalTokens < usableContext) {
      return { needsRestart: false, restartContext: null };
    }

    console.log(
      `[AIPromptBuilder] Context window filling (${totalTokens}/${contextWindow} tokens for ${model?.name || modelId}), preparing restart`
    );

    // Generate or retrieve summary for restart
    const restartContext = await this.generateConversationSummaryForRestart(topicId, messages);

    if (restartContext) {
      // Store restart point for potential recovery
      this.lastRestartPoint.set(topicId, messages.length);
    }

    return { needsRestart: true, restartContext };
  }

  /**
   * Generate conversation summary for restart
   */
  async generateConversationSummaryForRestart(topicId: string, messages: any[]): Promise<string> {
    try {
      // Try to use existing Summary objects from TopicAnalysisModel
      if (this.topicAnalysisModel) {
        const currentSummary = await this.topicAnalysisModel.getCurrentSummary(topicId);

        if (currentSummary && currentSummary.content) {
          // Get subjects and keywords for additional context
          const subjects = await this.topicAnalysisModel.getSubjects(topicId);
          const keywords = await this.topicAnalysisModel.getKeywords(topicId);

          // Build comprehensive restart context
          let restartContext = `[Conversation Continuation]\n\n`;
          restartContext += `Previous Summary:\n${currentSummary.content}\n\n`;

          if (subjects && subjects.length > 0) {
            const activeSubjects = subjects.filter((s: any) => !s.archived).slice(0, 5);
            if (activeSubjects.length > 0) {
              restartContext += `Active Themes:\n`;
              activeSubjects.forEach((s: any) => {
                restartContext += `• ${s.keywordCombination}: ${s.description || 'Ongoing discussion'}\n`;
              });
              restartContext += '\n';
            }
          }

          if (keywords && keywords.length > 0) {
            const topKeywords = keywords
              .sort((a: any, b: any) => (b?.frequency || 0) - (a?.frequency || 0))
              .slice(0, 12)
              .map((k: any) => k.term);
            restartContext += `Key Concepts: ${topKeywords.join(', ')}\n\n`;
          }

          restartContext += `Maintain continuity with the established context. The conversation has ${messages.length} prior messages.`;

          console.log(`[AIPromptBuilder] Using existing Summary object (v${currentSummary.version}) for restart`);
          return restartContext;
        }

        // If no summary exists yet, trigger analysis to create one
        console.log('[AIPromptBuilder] No summary found, triggering topic analysis...');
        const analysis = await this.topicAnalysisModel.analyzeMessages(topicId, messages.slice(-50));

        if (analysis && analysis.summary) {
          // Recursive call with new summary
          return this.generateConversationSummaryForRestart(topicId, messages);
        }
      }

      // Fallback: Create basic summary from messages
      const messageSample = messages.slice(-20); // Last 20 messages
      const topics = new Set<string>();
      const participants = new Set<string>();

      for (const msg of messageSample) {
        const text = (msg as any).data?.text || (msg as any).text || '';
        const sender = (msg as any).data?.sender || (msg as any).author;

        // Extract potential topics (simple keyword extraction)
        const words = text.toLowerCase().split(/\s+/);
        words.filter((w: string) => w.length > 5).forEach((w: string) => topics.add(w));

        if (sender && !this.isAIMessage(sender)) {
          participants.add('User');
        }
      }

      const topicList = Array.from(topics).slice(0, 8).join(', ');
      const messageCount = messages.length;

      return `Continuing conversation #${String(topicId).substring(0, 8)}. Previous ${messageCount} messages discussed: ${topicList}. Maintain context and continuity.`;
    } catch (error) {
      console.error('[AIPromptBuilder] Failed to generate restart summary:', error);
      return `Continuing previous conversation. Maintain context and natural flow.`;
    }
  }

  /**
   * Manually trigger conversation restart with summary
   */
  async restartConversationWithSummary(topicId: string): Promise<string | null> {
    const topicRoom = await this.topicModel.enterTopicRoom(topicId);
    const messages = await topicRoom.retrieveAllMessages();

    const summary = await this.generateConversationSummaryForRestart(topicId, messages);

    if (summary) {
      console.log(`[AIPromptBuilder] Conversation restarted with summary for topic ${topicId}`);

      // Store the summary as metadata for the topic
      this.topicRestartSummaries.set(topicId, {
        summary,
        timestamp: Date.now(),
        messageCountAtRestart: messages.length,
      });

      return summary;
    }

    return null;
  }

  /**
   * Get model by ID (helper method)
   */
  private async getModelById(modelId: string | null): Promise<any> {
    if (!modelId) {
      return null;
    }

    const models = await this.llmManager?.getAvailableModels();
    return models?.find((m: any) => m.id === modelId);
  }

  /**
   * Check if a message is from an AI (requires messageProcessor)
   */
  private async isAIMessage(personId: SHA256IdHash<Person> | string): Promise<boolean> {
    if (!this.messageProcessor) {
      console.warn('[AIPromptBuilder] MessageProcessor not set, cannot check if AI message');
      return false;
    }

    return await this.messageProcessor.isAIContact(personId);
  }

  // Topic analysis model - injected via setter
  private _topicAnalysisModel?: any;

  // Semantic dimension for embedding-based memory retrieval (Part 2b)
  private _semanticDimension?: {
    queryByText(text: string, k: number, threshold?: number): Promise<Array<{ objectHash: string; similarity: number }>>;
    hasEmbeddingProvider(): boolean;
  };

  /**
   * Set topic analysis model (for subject-based message retrieval)
   */
  setTopicAnalysisModel(model: any): void {
    this._topicAnalysisModel = model;
  }

  /**
   * Set semantic dimension for embedding-based memory retrieval (Part 2b)
   */
  setSemanticDimension(dimension: {
    queryByText(text: string, k: number, threshold?: number): Promise<Array<{ objectHash: string; similarity: number }>>;
    hasEmbeddingProvider(): boolean;
  }): void {
    this._semanticDimension = dimension;
  }

  /**
   * Get topic analysis model (if available)
   */
  private get topicAnalysisModel(): any {
    return this._topicAnalysisModel;
  }

  /**
   * Retrieve past subjects from all topics with abstraction levels
   * Uses SubjectMetadataService for metadata (not deprecated embedded fields)
   */
  private async getPastSubjectsWithAbstraction(currentTopicId: string): Promise<SubjectForSummary[]> {
    if (!this.topicAnalysisModel) {
      return [];
    }

    const metadataService = getSubjectMetadataService();

    try {
      // Get all topics
      const allTopics = await this.topicAnalysisModel.getAllTopics?.();
      if (!allTopics || allTopics.length === 0) {
        return [];
      }

      const otherTopics = allTopics.filter((t: string) => t !== currentTopicId);

      // Load subjects for all other topics in parallel
      const topicSubjectPairs = await Promise.all(
        otherTopics.map(async (topicIdHash: string) => {
          try {
            const subjects = await this.topicAnalysisModel.getSubjects(topicIdHash);
            return { topicIdHash, subjects: subjects || [] };
          } catch {
            return { topicIdHash, subjects: [] };
          }
        })
      );

      // Flatten all non-archived subjects with their topic context
      const subjectEntries: Array<{ subject: any; topicIdHash: string }> = [];
      for (const { topicIdHash, subjects } of topicSubjectPairs) {
        for (const subject of subjects) {
          if (!subject.archived) {
            subjectEntries.push({ subject, topicIdHash });
          }
        }
      }

      // Process all subjects in parallel: metadata + keywords
      const pastSubjects = (await Promise.all(
        subjectEntries.map(async ({ subject, topicIdHash }) => {
          try {
            // Get metadata from Stories
            let metadata: SubjectMetadata;
            try {
              metadata = await metadataService.getMetadata(subject.idHash, topicIdHash);
            } catch {
              metadata = {
                messageCount: subject.messageCount || 0,
                createdAt: subject.createdAt || Date.now(),
                lastSeenAt: subject.lastSeenAt || Date.now(),
                timeRanges: subject.timeRanges || []
              };
            }

            // Resolve keywords once (used for both abstraction level and output)
            const keywordTerms = await this.resolveKeywordTerms(subject.keywords || []);

            // Calculate abstraction level if not set
            let abstractionLevel = subject.abstractionLevel;
            if (!abstractionLevel) {
              const analysis = calculateAbstractionLevel({
                keywords: keywordTerms,
                description: subject.description,
                messageCount: metadata.messageCount
              });
              abstractionLevel = analysis.level;
            }

            return {
              id: subject.id || subject.idHash,
              description: subject.description || subject.keywordCombination || subject.id,
              keywords: keywordTerms,
              messageCount: metadata.messageCount,
              abstractionLevel,
              created: metadata.createdAt,
              lastSeenAt: metadata.lastSeenAt
            };
          } catch {
            return null;
          }
        })
      )).filter((s): s is NonNullable<typeof s> => s !== null) as SubjectForSummary[];

      // Sort by recency (last seen)
      pastSubjects.sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));

      return pastSubjects;
    } catch (error) {
      console.error('[AIPromptBuilder] Failed to retrieve past subjects:', error);
      return [];
    }
  }

  /**
   * Get message texts for a subject (for prompt context enrichment)
   * Uses SubjectMetadataService for consistent retrieval
   */
  async getSubjectMessageContext(
    subjectIdHash: string,
    options?: { maxMessages?: number; format?: 'plain' | 'markdown' | 'chat' }
  ): Promise<string> {
    const metadataService = getSubjectMetadataService();
    return metadataService.getPromptContext(subjectIdHash as any, {
      format: options?.format || 'plain',
      maxMessages: options?.maxMessages,
      includeSender: true
    });
  }

  /**
   * Get message texts for multiple subjects (for comprehensive context)
   */
  async getMultiSubjectContext(
    subjectIdHashes: string[],
    options?: { maxMessagesPerSubject?: number }
  ): Promise<Map<string, string>> {
    const metadataService = getSubjectMetadataService();

    const entries = await Promise.all(
      subjectIdHashes.map(async (idHash) => {
        try {
          const context = await metadataService.getPromptContext(idHash as any, {
            format: 'plain',
            maxMessages: options?.maxMessagesPerSubject || 5,
            includeSender: true
          });
          return context ? { idHash, context } : null;
        } catch {
          return null;
        }
      })
    );

    const results = new Map<string, string>();
    for (const entry of entries) {
      if (entry) results.set(entry.idHash, entry.context);
    }
    return results;
  }

  /**
   * Retrieve semantically relevant memories for Part 2b.
   * Uses current subject's description+keywords as query against HNSW index.
   * Returns formatted text for prompt injection, or empty string if unavailable.
   */
  private async getSemanticMemories(
    _currentTopicId: string,
    currentSubjects: Array<{ id: string; keywords: string[]; description?: string }>,
    pastSubjectIds: Set<string>
  ): Promise<string> {
    if (!this._semanticDimension || !this._semanticDimension.hasEmbeddingProvider()) {
      return '';
    }

    // Build query from latest subject's description + keywords
    const latestSubject = currentSubjects[currentSubjects.length - 1];
    if (!latestSubject) {
      return '';
    }

    const queryText = [
      latestSubject.description || '',
      ...(latestSubject.keywords || [])
    ].filter(Boolean).join(' ');

    if (!queryText.trim()) {
      return '';
    }

    try {
      // Search for similar subjects (request more than needed to allow filtering)
      const results = await this._semanticDimension.queryByText(queryText, 10, 0.65);

      if (!results || results.length === 0) {
        return '';
      }

      // Filter: exclude subjects already in Part 2, from current topic, or current subject itself
      const currentSubjectIds = new Set(currentSubjects.map(s => s.id));
      const filtered = results.filter(r =>
        !pastSubjectIds.has(r.objectHash) &&
        !currentSubjectIds.has(r.objectHash)
      );

      // Take top 5
      const topResults = filtered.slice(0, 5);
      if (topResults.length === 0) {
        return '';
      }

      // Resolve subject objects for display
      const memories = await Promise.all(
        topResults.map(async (result) => {
          try {
            const subjectResult = await getObjectByIdHash(result.objectHash as any);
            const subject = subjectResult?.obj as any;
            if (!subject) return null;

            const keywords = await this.resolveKeywordTerms(subject.keywords || []);
            const description = subject.description || subject.summary || '';

            return {
              keywords,
              description,
              similarity: result.similarity
            };
          } catch {
            return null;
          }
        })
      );

      const validMemories = memories.filter((m): m is NonNullable<typeof m> => m !== null);
      if (validMemories.length === 0) {
        return '';
      }

      // Format for prompt
      const lines = ['## Relevant memories', ''];
      for (const mem of validMemories) {
        const keywordStr = mem.keywords.join(', ');
        lines.push(`**${keywordStr}** (similarity: ${mem.similarity.toFixed(2)})`);
        if (mem.description) {
          // Truncate long descriptions
          const desc = mem.description.length > 200
            ? mem.description.substring(0, 197) + '...'
            : mem.description;
          lines.push(desc);
        }
        lines.push('');
      }

      return lines.join('\n');
    } catch (error) {
      console.warn('[AIPromptBuilder] Semantic memory retrieval failed:', error);
      return '';
    }
  }

  /**
   * Resolve keyword ID hashes to terms by loading Keyword objects in parallel
   */
  private async resolveKeywordTerms(keywordIds: any[]): Promise<string[]> {
    if (!keywordIds || keywordIds.length === 0) {
      return [];
    }

    try {
      const results = await Promise.all(
        keywordIds.map(async (keywordId) => {
          try {
            const result = await getObjectByIdHash(keywordId as any);
            const keyword = result?.obj as any;
            return keyword?.term || null;
          } catch {
            return null;
          }
        })
      );
      return results.filter((t): t is string => t !== null);
    } catch {
      return [];
    }
  }

}
