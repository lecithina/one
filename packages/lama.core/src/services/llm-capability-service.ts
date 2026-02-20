/**
 * LLM Capability Service
 *
 * Single source of truth for model capabilities.
 * Provides consistent capability resolution throughout the codebase.
 *
 * Resolution priority:
 * 1. Cached capabilities (from previous resolution in session)
 * 2. LLM Registry (discovery-time capabilities)
 * 3. LLM Storage (persisted capabilities)
 * 4. Known profiles (capability-resolver.ts)
 * 5. Conservative defaults
 */

import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';
import { resolveCapabilities, getCapabilityHints } from './capability-resolver.js';
import type { LLMCapabilities } from '../models/ai/types.js';
import type { LLMRegistry } from './llm-registry.js';

const MessageBus = createMessageBus('LLMCapabilityService');

/**
 * Function type for getting LLM from storage
 */
export type GetLLMFromStorage = (modelId: string) => Promise<any | null>;

/**
 * LLM Capability Service
 *
 * Centralizes capability resolution to ensure consistent behavior
 * across SystemPromptBuilder, LLMManager, and other consumers.
 */
export class LLMCapabilityService {
  /** Cache for resolved capabilities (per-session) */
  private cache: Map<string, LLMCapabilities> = new Map();

  constructor(
    private llmRegistry: LLMRegistry,
    private getLLMFromStorage: GetLLMFromStorage
  ) {
    MessageBus.send('debug', 'LLMCapabilityService initialized');
  }

  /**
   * Get capabilities for a model
   *
   * Uses cache for consistency within a session.
   * Resolves from registry → storage → known profiles → defaults.
   *
   * @param modelId - Model identifier (e.g., "gpt-oss:latest", "claude-sonnet-4-20250514")
   * @returns Resolved LLMCapabilities
   */
  async getCapabilities(modelId: string): Promise<LLMCapabilities> {
    // Check cache first
    const cached = this.cache.get(modelId);
    if (cached) {
      MessageBus.send('debug', `Capabilities cache hit for ${modelId}`);
      return cached;
    }

    // Try registry first (has fresh discovery data)
    let llm = this.llmRegistry.get(modelId);

    // Fall back to storage
    if (!llm) {
      try {
        llm = await this.getLLMFromStorage(modelId);
      } catch (error) {
        MessageBus.send('debug', `Failed to get LLM from storage: ${error}`);
      }
    }

    // Resolve capabilities with all available context
    const capabilities = resolveCapabilities(
      modelId,
      llm?.capabilities,
      llm?.provider,
      llm?.contextLength
    );

    // Cache for this session
    this.cache.set(modelId, capabilities);

    MessageBus.send('debug', `Resolved capabilities for ${modelId}: tools=${capabilities.supportsTools}, vision=${capabilities.supportsVision}, thinking=${capabilities.supportsThinking}`);

    return capabilities;
  }

  /**
   * Check if model supports tool/function calling
   *
   * @param modelId - Model identifier
   * @returns true if model supports tools
   */
  async supportsTools(modelId: string): Promise<boolean> {
    const caps = await this.getCapabilities(modelId);
    return caps.supportsTools === true;
  }

  /**
   * Check if model supports vision/image input
   *
   * @param modelId - Model identifier
   * @returns true if model supports vision
   */
  async supportsVision(modelId: string): Promise<boolean> {
    const caps = await this.getCapabilities(modelId);
    return caps.supportsVision === true;
  }

  /**
   * Check if model supports extended thinking/reasoning
   *
   * @param modelId - Model identifier
   * @returns true if model supports thinking
   */
  async supportsThinking(modelId: string): Promise<boolean> {
    const caps = await this.getCapabilities(modelId);
    return caps.supportsThinking === true;
  }

  /**
   * Check if model supports streaming responses
   *
   * @param modelId - Model identifier
   * @returns true if model supports streaming
   */
  async supportsStreaming(modelId: string): Promise<boolean> {
    const caps = await this.getCapabilities(modelId);
    return caps.supportsStreaming === true;
  }

  /**
   * Check if model supports structured JSON output
   *
   * @param modelId - Model identifier
   * @returns true if model supports structured output
   */
  async supportsStructuredOutput(modelId: string): Promise<boolean> {
    const caps = await this.getCapabilities(modelId);
    return caps.supportsStructuredOutput === true;
  }

  /**
   * Get context window size for a model
   *
   * @param modelId - Model identifier
   * @returns Context window size in tokens
   */
  async getContextWindow(modelId: string): Promise<number> {
    const caps = await this.getCapabilities(modelId);
    return caps.contextWindow;
  }

  /**
   * Get capability hints for inclusion in prompts
   *
   * @param modelId - Model identifier
   * @returns Array of hint strings describing model capabilities
   */
  async getHints(modelId: string): Promise<string[]> {
    const caps = await this.getCapabilities(modelId);
    return getCapabilityHints(caps);
  }

  /**
   * Invalidate cached capabilities for a model
   *
   * Call this after model rediscovery or configuration change.
   *
   * @param modelId - Model identifier to invalidate
   */
  invalidate(modelId: string): void {
    const hadCache = this.cache.has(modelId);
    this.cache.delete(modelId);
    if (hadCache) {
      MessageBus.send('debug', `Invalidated capabilities cache for ${modelId}`);
    }
  }

  /**
   * Clear all cached capabilities
   *
   * Call this on full rediscovery or configuration reset.
   */
  clearCache(): void {
    const count = this.cache.size;
    this.cache.clear();
    MessageBus.send('debug', `Cleared capabilities cache (${count} entries)`);
  }

  /**
   * Get cache statistics for debugging
   */
  getCacheStats(): { size: number; modelIds: string[] } {
    return {
      size: this.cache.size,
      modelIds: Array.from(this.cache.keys())
    };
  }
}
