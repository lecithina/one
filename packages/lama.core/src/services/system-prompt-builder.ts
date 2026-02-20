/**
 * System Prompt Builder
 * Composable system prompt injection following MCP tool pattern
 *
 * This service builds system prompts by combining multiple sections:
 * - Base identity
 * - User preferences
 * - Available context (subjects with message counts)
 * - Current conversation context
 * - Tools (PlanRegistry + external MCP servers)
 *
 * Each section is independently configurable and generates content on-demand.
 */

import { buildIdentityPrompt, buildFallbackIdentity } from './identity-prompt-builder.js';
import { resolveCapabilities } from './capability-resolver.js';
import { getSubjectMetadataService } from '../one-ai/services/SubjectMetadataService.js';
import { planRegistry } from '@refinio/mcp.core/tools/PlanRegistry.js';
import type { LLMCapabilityService } from './llm-capability-service.js';

export interface SystemPromptSection {
  name: string;
  priority: number; // Lower = earlier in prompt
  enabled: boolean;
  generate: (context?: SystemPromptContext) => Promise<string> | string;
}

export interface Participant {
  id: string;
  name: string;
  isAI?: boolean;
  modelId?: string;  // For AI participants
}

export interface SystemPromptContext {
  topicId?: string;
  personId?: string;
  currentSubjects?: string[];
  /** Model ID for capability checking */
  modelId?: string;
  /** Participants in the current conversation */
  participants?: Participant[];
  /** The AI's own personId (to identify self in participant list) */
  selfPersonId?: string;
  /** AI Manager for looking up AI identity */
  aiManager?: any;
  /** LLM Manager for capability resolution (legacy - prefer capabilityService) */
  llmManager?: any;
  /** LLM Capability Service for consistent capability checks */
  capabilityService?: LLMCapabilityService;
  /** Character Plan for fetching traits from profile */
  characterPlan?: any;
  /** Pre-loaded skill content from knowledge-work-plugins */
  skillContent?: string;
  [key: string]: any;
}

export class SystemPromptBuilder {
  private sections: Map<string, SystemPromptSection> = new Map();

  constructor(
    private mcpManager?: any,
    private userSettingsManager?: any,
    private topicAnalysisModel?: any,
    private channelManager?: any
  ) {
    this.registerDefaultSections();
  }

  /**
   * Register all default prompt sections
   */
  private registerDefaultSections() {
    // Section 1: Base Identity (Priority 0) - fallback only
    this.register({
      name: 'base-identity',
      priority: 0,
      enabled: true,
      generate: () => buildFallbackIdentity()
    });

    // Section 1b: AI Identity (Priority 5 - personalized identity)
    this.register({
      name: 'ai-identity',
      priority: 5,
      enabled: true,
      generate: async (context?: SystemPromptContext) => {
        // Require both personId and aiManager
        if (!context?.personId || !context?.aiManager) {
          return '';
        }

        try {
          const ai = context.aiManager.getAI(context.personId);
          if (!ai) {
            return '';
          }

          // Fetch traits from profile via characterPlan if available
          let traits: string[] | undefined;
          if (context.characterPlan) {
            try {
              const charResult = await context.characterPlan.getCharacter({ personId: context.personId });
              if (charResult.success && charResult.character?.traits) {
                traits = charResult.character.traits;
              }
            } catch (charError) {
              console.warn('[SystemPromptBuilder] Failed to get character traits:', charError);
            }
          }

          // Resolve capabilities
          let capabilities = undefined;
          if (context.llmManager && ai.modelId) {
            const llm = await context.llmManager.getModel(ai.modelId);
            if (llm) {
              capabilities = resolveCapabilities(
                ai.modelId,
                llm.capabilities,
                llm.provider,
                llm.contextLength
              );
            }
          }

          return buildIdentityPrompt(ai, traits, capabilities);
        } catch (error) {
          console.warn('[SystemPromptBuilder] Failed to build AI identity:', error);
          return '';
        }
      }
    });

    // Section 2: User Preferences (Priority 10)
    this.register({
      name: 'user-preferences',
      priority: 10,
      enabled: true,
      generate: async () => {
        if (!this.userSettingsManager) return '';

        try {
          const settings = await this.userSettingsManager.getSettings();
          if (!settings?.ai?.systemPrompt) return '';

          return `\n\n# User Instructions\n\n${settings.ai.systemPrompt}`;
        } catch (e) {
          return '';
        }
      }
    });

    // Section 2b: Domain Skills (Priority 15)
    // Pre-loaded skill content from knowledge-work-plugins
    this.register({
      name: 'domain-skills',
      priority: 15,
      enabled: true,
      generate: async (context?: SystemPromptContext) => {
        if (!context?.skillContent) return '';
        return `\n\n${context.skillContent}`;
      }
    });

    // Section 3: Current Subject Context (Priority 25)
    this.register({
      name: 'current-subject',
      priority: 25,
      enabled: true,
      generate: async (context?: SystemPromptContext) => {
        if (!context?.currentSubjects?.length) return '';

        return `\n\n# Current Conversation\nThis conversation is about: ${context.currentSubjects.join(', ')}`;
      }
    });

    // Section 4: Conversation Participants (Priority 30)
    this.register({
      name: 'participants',
      priority: 30,
      enabled: true,
      generate: async (context?: SystemPromptContext) => {
        if (!context?.participants?.length) return '';

        const lines: string[] = ['\n\n# Conversation Participants'];
        lines.push('You are participating in a conversation with:');

        for (const p of context.participants) {
          const isSelf = context.selfPersonId && p.id === context.selfPersonId;
          if (isSelf) {
            lines.push(`- ${p.name} (you)`);
          } else if (p.isAI) {
            lines.push(`- ${p.name} (AI assistant${p.modelId ? `, model: ${p.modelId}` : ''})`);
          } else {
            lines.push(`- ${p.name}`);
          }
        }

        // Add guidance for multi-AI conversations
        const otherAIs = context.participants.filter(p =>
          p.isAI && (!context.selfPersonId || p.id !== context.selfPersonId)
        );
        if (otherAIs.length > 0) {
          lines.push('');
          lines.push('Note: There are other AI assistants in this conversation. Avoid redundant responses and coordinate naturally.');
        }

        return lines.join('\n');
      }
    });

    // Section 4b: Message Entry Features (Priority 35)
    this.register({
      name: 'message-entry-hints',
      priority: 35,
      enabled: true,
      generate: () => getMessageEntryHints()
    });

    // Section 5: Available Context - REMOVED
    // Subjects accessed via plan tools on-demand (memory_context, memory_subjects, subject_messages, subject_search)
    // This reduces system prompt size from ~15KB to ~10KB

    // Section 6: Image Generation Capability - DISABLED
    // Image generation is now handled via proper tool calls (plan:inference:generateImage)
    // through AIToolExecutor, not via markdown syntax hacks.
    // The LLM should use the inference:generateImage tool when the user asks for images.

    // Section 7: Tools (Priority 100)
    // Combines PlanRegistry tools (YouTube, inference, memory, etc.)
    // with external MCP server tools (filesystem, etc.)
    this.register({
      name: 'tools',
      priority: 100,
      enabled: true,
      generate: async (context?: SystemPromptContext) => {
        // Check if model supports tools before injecting descriptions
        // This prevents non-tool-capable models from receiving tool prompts
        // which would cause them to generate malformed JSON tool calls
        if (context?.modelId) {
          try {
            let supportsTools = false;

            // Prefer capability service (single source of truth)
            if (context.capabilityService) {
              supportsTools = await context.capabilityService.supportsTools(context.modelId);
            }
            // Fallback to llmManager for backwards compatibility
            else if (context.llmManager) {
              const llm = await context.llmManager.getModel(context.modelId);
              const capabilities = llm?.capabilities;

              // Handle both formats:
              // - string[]: ['completion', 'tools', 'vision'] (legacy Ollama format)
              // - LLMCapabilities: { supportsTools: true, ... } (new format)
              if (Array.isArray(capabilities)) {
                supportsTools = capabilities.includes('tools');
              } else if (capabilities && typeof capabilities === 'object') {
                supportsTools = (capabilities as any).supportsTools === true;
              }
            }

            if (!supportsTools) {
              console.log(`[SystemPromptBuilder] Skipping tools - model ${context.modelId} does not support tools`);
              return '';
            }
          } catch (error) {
            console.warn('[SystemPromptBuilder] Failed to check model capabilities:', error);
            // Continue with tools on error (fail-open for backwards compatibility)
          }
        }

        const parts: string[] = [];

        // PlanRegistry tools (YouTube, inference, memory, meaning, etc.)
        const planTools = planRegistry.getToolDescriptionsForLLM();
        if (planTools) {
          parts.push(planTools);
        }

        // External MCP server tools (filesystem, etc.)
        if (this.mcpManager) {
          const mcpTools = this.mcpManager.getCompactToolDescriptions?.()
            || this.mcpManager.getToolDescriptions?.()
            || '';
          if (mcpTools) {
            parts.push(mcpTools);
          }
        }

        return parts.join('\n');
      }
    });
  }

  /**
   * Get all subjects with message counts across all topics
   * Uses SubjectMetadataService for metadata (not deprecated embedded fields)
   */
  private async getAllSubjectsWithCounts(): Promise<Array<{ name: string; messageCount: number; idHash?: string }>> {
    if (!this.topicAnalysisModel || !this.channelManager) {
      return [];
    }

    const metadataService = getSubjectMetadataService();

    try {
      const allChannels = await this.channelManager.getMatchingChannelInfos();
      const subjectMap = new Map<string, { count: number; idHash?: string }>();

      for (const channel of allChannels) {
        try {
          const subjects = await this.topicAnalysisModel.getSubjects(channel.id);

          for (const subject of subjects) {
            if (subject.archived) continue;

            const name = subject.name || subject.keywordCombination || subject.description;
            if (!name) continue;

            // Get metadata from Stories (not deprecated embedded fields)
            let messageCount: number;
            try {
              const metadata = await metadataService.getMetadata(subject.idHash, channel.id);
              messageCount = metadata.messageCount;
            } catch {
              // Fallback to deprecated field for legacy subjects
              messageCount = subject.messageCount || subject.keywords?.length || 0;
            }

            const existing = subjectMap.get(name);
            subjectMap.set(name, {
              count: (existing?.count || 0) + messageCount,
              idHash: subject.idHash
            });
          }
        } catch (e) {
          // Skip topics without subjects
        }
      }

      return Array.from(subjectMap.entries())
        .map(([name, { count, idHash }]) => ({ name, messageCount: count, idHash }))
        .sort((a, b) => b.messageCount - a.messageCount);
    } catch (error) {
      console.error('[SystemPromptBuilder] Failed to get subjects with counts:', error);
      return [];
    }
  }

  /**
   * Register a custom section
   */
  register(section: SystemPromptSection) {
    this.sections.set(section.name, section);
  }

  /**
   * Enable/disable a section
   */
  setEnabled(name: string, enabled: boolean) {
    const section = this.sections.get(name);
    if (section) {
      section.enabled = enabled;
    }
  }

  /**
   * Build the complete system prompt
   */
  async build(context?: SystemPromptContext, overrides?: Partial<Record<string, string>>): Promise<string> {
    const enabledSections = Array.from(this.sections.values())
      .filter(s => s.enabled)
      .sort((a, b) => a.priority - b.priority);

    const parts: string[] = [];

    for (const section of enabledSections) {
      try {
        // Use override if provided, otherwise generate
        const content = overrides?.[section.name] ?? await section.generate(context);
        if (content && content.trim()) {
          parts.push(content);
        }
      } catch (error) {
        console.warn(`[SystemPromptBuilder] Failed to generate section ${section.name}:`, error);
      }
    }

    return parts.join('\n');
  }

  /**
   * Enhance messages with system prompt (same pattern as MCP enhanceMessagesWithTools)
   */
  async enhanceMessages(
    messages: any[],
    context?: SystemPromptContext,
    overrides?: Partial<Record<string, string>>
  ): Promise<any[]> {
    const systemPrompt = await this.build(context, overrides);

    if (!systemPrompt) {
      return messages;
    }

    const enhanced = [...messages];
    const systemIndex = enhanced.findIndex(m => m.role === 'system');

    if (systemIndex >= 0) {
      // Append to existing system message
      enhanced[systemIndex] = {
        ...enhanced[systemIndex],
        content: enhanced[systemIndex].content + '\n\n' + systemPrompt
      };
    } else {
      // Create new system message
      enhanced.unshift({
        role: 'system',
        content: systemPrompt
      });
    }

    return enhanced;
  }

  /**
   * Debug: Get all section names and their enabled status
   */
  getSections(): Array<{ name: string; priority: number; enabled: boolean }> {
    return Array.from(this.sections.values())
      .map(s => ({ name: s.name, priority: s.priority, enabled: s.enabled }))
      .sort((a, b) => a.priority - b.priority);
  }

  /**
   * Get message context for a subject (for prompt enrichment)
   * Consolidates all message text retrieval through SubjectMetadataService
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
   * Get message context for the top subjects by count
   * Useful for including relevant context in system prompts
   */
  async getTopSubjectsContext(
    maxSubjects: number = 3,
    maxMessagesPerSubject: number = 5
  ): Promise<string> {
    const subjects = await this.getAllSubjectsWithCounts();
    const topSubjects = subjects.slice(0, maxSubjects);

    if (topSubjects.length === 0) {
      return '';
    }

    const contextParts: string[] = [];
    const metadataService = getSubjectMetadataService();

    for (const subject of topSubjects) {
      if (!subject.idHash) continue;

      try {
        const messages = await metadataService.getPromptContext(subject.idHash as any, {
          format: 'plain',
          maxMessages: maxMessagesPerSubject,
          includeSender: true
        });
        if (messages) {
          contextParts.push(`## ${subject.name}\n${messages}`);
        }
      } catch {
        // Skip subjects without message context
      }
    }

    return contextParts.join('\n\n');
  }
}

/**
 * Generate prompt hints about message entry features.
 */
function getMessageEntryHints(): string {
  return `
## Message Entry Features
The user can use these features in the chat input:
- Slash commands: /me, /shrug, /tableflip, /help, /clear (type /help for full list)
- Emoji shortcodes: type :name: (e.g., :smile:, :rocket:, :thumbsup:)
- Icon shortcodes: type :icon-name: (e.g., :icon-home:, :icon-check:)
- Input history: Arrow Up/Down to recall previous messages
You can suggest these features when relevant to help the user communicate more expressively.
`;
}
