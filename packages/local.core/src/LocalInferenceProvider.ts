/**
 * Base interface for local inference providers with lifecycle management
 *
 * This is a mixin interface that provides lifecycle methods (load/unload)
 * and status tracking for any local model - whether ONNX or local Ollama.
 */

import type { ModelStatus, ModelId, ModelLoadProgress } from './types.js';

/**
 * Base interface for all local inference providers
 *
 * Provides lifecycle management that's common to both ONNX-based
 * inference and local Ollama instances.
 */
export interface LocalInferenceProvider {
  /**
   * Current status of the model
   */
  readonly status: ModelStatus;

  /**
   * Identifier of the loaded model
   */
  readonly modelId: ModelId;

  /**
   * Load the model into memory
   * Must be called before inference methods
   */
  load(): Promise<void>;

  /**
   * Unload the model from memory
   * Frees resources, model must be loaded again before use
   */
  unload(): Promise<void>;

  /**
   * Optional callback for load progress
   */
  onProgress?: (progress: ModelLoadProgress) => void;

  /**
   * Optional callback for errors
   */
  onError?: (error: Error) => void;
}
