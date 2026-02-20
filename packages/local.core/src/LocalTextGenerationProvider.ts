/**
 * Interface for local text generation providers
 *
 * Implemented by platform-specific providers (Electron, Browser, iOS)
 * for on-device LLM inference using transformers.js or similar.
 */

import type { ModelStatus, ModelLoadProgress, TextGenModelId, ChatMessage, TextGenerationOptions } from './types.js';

/**
 * Local text generation provider interface
 *
 * Platforms implement this to provide on-device LLM chat capabilities.
 */
export interface LocalTextGenerationProvider {
  /**
   * Model identifier
   */
  readonly modelId: TextGenModelId;

  /**
   * Current model status
   */
  readonly status: ModelStatus;

  /**
   * Progress callback during model loading
   */
  onProgress?: (progress: ModelLoadProgress) => void;

  /**
   * Error callback
   */
  onError?: (error: Error) => void;

  /**
   * Load the model into memory
   *
   * Downloads the model if not cached locally.
   */
  load(): Promise<void>;

  /**
   * Unload the model from memory
   */
  unload(): Promise<void>;

  /**
   * Generate a chat response
   *
   * @param messages - Conversation history
   * @param options - Generation options (temperature, maxTokens, streaming)
   * @returns Generated response text
   */
  chat(messages: ChatMessage[], options?: TextGenerationOptions): Promise<string>;

  /**
   * Check if the model supports structured output (JSON schema)
   */
  supportsStructuredOutput?(): boolean;
}
