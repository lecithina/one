/**
 * Ollama LLM Adapter
 *
 * Handles communication with Ollama server (local or remote).
 * Supports context caching for conversation continuation.
 */

import type { LLM } from '@OneObjectInterfaces';
import type { LLMAdapter, AdapterCapabilities, ChatMessage, ChatOptions, ChatResult } from './types.js';
import { chatWithOllama } from '../ollama.js';
import { formatForStandardAPI } from '../context-budget-manager.js';
import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';

const MessageBus = createMessageBus('OllamaAdapter');

export class OllamaAdapter implements LLMAdapter {
  readonly id = 'ollama';
  readonly name = 'Ollama';

  readonly capabilities: AdapterCapabilities = {
    chat: true,
    streaming: true,
    structuredOutput: true, // Via JSON mode
    thinking: true, // Supported by reasoning models (gpt-oss, deepseek-r1)
    toolCalls: true, // Supported by models with OpenAI-compatible function calling (gpt-oss, etc.)
    embeddings: true
  };

  /**
   * Check if this adapter can handle the given LLM
   */
  canHandle(llm: LLM): boolean {
    return llm.provider === 'ollama' ||
           (llm.inferenceType === 'server' && !llm.provider); // Default for server-based
  }

  /**
   * Execute chat with Ollama
   */
  async chat(llm: LLM, messages: ChatMessage[], options?: ChatOptions): Promise<ChatResult> {
    // Use llm.name for the model name (clean, without server suffix)
    // llm.modelId is the registry key (includes @host for uniqueness)
    const modelName = llm.name;
    const baseUrl = llm.server || 'http://localhost:11434';

    MessageBus.send('debug', `Ollama chat: ${modelName}, ${messages.length} msgs, ${baseUrl}`);

    // Get temperature and maxTokens from LLM object or options
    const temperature = options?.temperature ?? llm.temperature ?? 0.7;
    const maxTokens = options?.maxTokens ?? llm.maxTokens ?? 4096;

    // Check if we have PromptParts for optimized context
    let ollamaMessages: any[];
    const promptParts = (options as any)?.promptParts;

    if (promptParts) {
      const formatted = formatForStandardAPI(promptParts);
      ollamaMessages = formatted.messages;
    } else {
      // Standard message array
      ollamaMessages = messages;
    }

    // Get context cache from options (passed by LLMManager)
    const contextCache = (options as any)?.ollamaContextCache as Map<string, number[]> | undefined;
    const cachedContext = options?.topicId && contextCache ? contextCache.get(options.topicId) : undefined;

    // Get tools from options (passed by LLMManager)
    // Ollama uses OpenAI-compatible tool format
    // Skip native tools for reasoning/thinking models — they output text alongside
    // tool calls which Ollama's parser can't handle, causing silent failures.
    // These models fall back to text-based tool calling via system prompt instructions.
    const isThinkingModel = modelName.includes('gpt-oss') || modelName.includes('deepseek-r1');
    const tools = isThinkingModel ? undefined : (options as any)?.tools;

    if (isThinkingModel && (options as any)?.tools?.length) {
      MessageBus.send('debug', `Skipping native tools for thinking model ${modelName} — using text-based tool calling`);
    } else if (tools?.length) {
      MessageBus.send('debug', `Passing ${tools.length} tools to Ollama`);
    }

    try {
      const response = await chatWithOllama(
        modelName,
        ollamaMessages,
        {
          temperature,
          max_tokens: maxTokens,
          stream: options?.stream, // Explicit streaming control
          onStream: options?.onStream,
          onThinkingStream: options?.onThinkingStream,
          format: (options as any)?.format, // Structured output schema
          topicId: options?.topicId,
          context: cachedContext,
          tools, // Pass tools to Ollama
          num_ctx: (options as any)?.num_ctx // Override context window size
        },
        baseUrl
      );

      // Extract and cache context from response (if present)
      // Use the passed cache from LLMManager for consistency
      if (options?.topicId && contextCache && typeof response === 'object' && response !== null && '_hasContext' in response) {
        const contextArray = (response as any).context;
        if (contextArray && Array.isArray(contextArray)) {
          contextCache.set(options.topicId, contextArray);
          MessageBus.send('debug', `Cached context for topic ${options.topicId} (${contextArray.length} tokens)`);
        }
      }

      return this.normalizeResponse(response);
    } catch (error: any) {
      // If structured output was requested and failed, surface this
      if ((options as any)?.format && error.message?.includes('generated no response')) {
        throw new Error(
          `Model ${modelName} does not support structured output. ` +
          `The model failed to generate a response with JSON schema constraints.`
        );
      }
      throw error;
    }
  }

  /**
   * Normalize Ollama response to standard ChatResult
   */
  private normalizeResponse(response: any): ChatResult {
    if (typeof response === 'string') {
      return { content: response };
    }

    if (typeof response === 'object') {
      // Ollama returns { content, thinking, context, toolCalls, ... }
      return {
        content: response.content || response.response || response.message?.content || '',
        thinking: response.thinking, // Preserve thinking from reasoning models (gpt-oss, deepseek-r1)
        toolCalls: response.toolCalls, // Native tool calls from models with function calling support
        usage: response.eval_count ? {
          promptTokens: response.prompt_eval_count || 0,
          completionTokens: response.eval_count || 0,
          totalTokens: (response.prompt_eval_count || 0) + (response.eval_count || 0)
        } : undefined,
        finishReason: response.toolCalls?.length > 0 ? 'tool_calls' : (response.done ? 'stop' : undefined),
        raw: response
      };
    }

    return { content: String(response) };
  }

  /**
   * Test connection to Ollama server
   */
  async testConnection(llm: LLM): Promise<{ success: boolean; error?: string }> {
    const baseUrl = llm.server || 'http://localhost:11434';

    try {
      const response = await fetch(`${baseUrl}/api/tags`);
      if (!response.ok) {
        return { success: false, error: `HTTP ${response.status}` };
      }
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  /**
   * List available models from Ollama server
   */
  async listModels(llm: LLM): Promise<Array<{ id: string; name: string; size?: number }>> {
    const baseUrl = llm.server || 'http://localhost:11434';

    try {
      const response = await fetch(`${baseUrl}/api/tags`);
      if (!response.ok) {
        return [];
      }
      const data = await response.json() as any;
      return (data.models || []).map((m: any) => ({
        id: m.name,
        name: m.name,
        size: m.size
      }));
    } catch {
      return [];
    }
  }

}
