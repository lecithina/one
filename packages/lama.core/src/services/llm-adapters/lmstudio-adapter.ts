/**
 * LM Studio LLM Adapter
 *
 * Handles communication with LM Studio's OpenAI-compatible API.
 * LM Studio runs locally and doesn't require an API key.
 */

import type { LLM } from '@OneObjectInterfaces';
import type { LLMAdapter, AdapterCapabilities, ChatMessage, ChatOptions, ChatResult } from './types.js';
import * as lmstudio from '../lmstudio.js';
import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';

const MessageBus = createMessageBus('LMStudioAdapter');

export class LMStudioAdapter implements LLMAdapter {
  readonly id = 'lmstudio';
  readonly name = 'LM Studio';

  readonly capabilities: AdapterCapabilities = {
    chat: true,
    streaming: true,
    structuredOutput: false, // LM Studio support varies by model
    thinking: false,
    toolCalls: false, // No native tool support
    embeddings: false
  };

  /**
   * Check if this adapter can handle the given LLM
   */
  canHandle(llm: LLM): boolean {
    return llm.provider === 'lmstudio';
  }

  /**
   * Execute chat with LM Studio
   */
  async chat(llm: LLM, messages: ChatMessage[], options?: ChatOptions): Promise<ChatResult> {
    const modelName = llm.modelId || llm.name || 'default';

    MessageBus.send('debug', `Calling LM Studio with model: ${modelName}`);

    // Get temperature and maxTokens from LLM object or options
    const temperature = options?.temperature ?? llm.temperature ?? 0.7;
    const maxTokens = options?.maxTokens ?? llm.maxTokens ?? 1000;

    // Format messages for LM Studio (OpenAI format)
    const lmstudioMessages = messages.map(m => ({
      role: m.role,
      content: m.content
    }));

    try {
      const response = await lmstudio.chatWithLMStudio(
        modelName,
        lmstudioMessages,
        {
          temperature,
          max_tokens: maxTokens,
          stream: false
        }
      );

      // LM Studio returns string content
      if (typeof response === 'string') {
        return { content: response };
      }

      // Handle object response
      return {
        content: response?.content || response?.message?.content || String(response)
      };
    } catch (error: any) {
      MessageBus.send('error', `LM Studio chat failed: ${error.message}`);
      throw error;
    }
  }
}
