/**
 * Local embedding provider interface
 *
 * Extends both EmbeddingProvider (for compatibility with meaning.core)
 * and LocalInferenceProvider (for lifecycle management).
 *
 * All providers use the standard embedding model (nomic-embed-text-v1.5, 768 dims).
 */

import type { LocalInferenceProvider } from './LocalInferenceProvider.js';

/**
 * Base embedding provider interface (mirrors meaning.core's EmbeddingProvider)
 *
 * This is redefined here to avoid a dependency on meaning.core,
 * keeping local.core dependency-free.
 *
 * All providers use the standard embedding model (nomic-embed-text-v1.5, 768 dims).
 */
export interface EmbeddingProvider {
  /**
   * Generate embedding for a single text (768-dim vector)
   */
  embed(text: string): Promise<number[]>;

  /**
   * Generate embeddings for multiple texts
   */
  embedBatch(texts: string[]): Promise<number[][]>;
}

/**
 * Local embedding provider with lifecycle management
 *
 * Combines EmbeddingProvider interface (for meaning.core compatibility)
 * with LocalInferenceProvider (for lifecycle management).
 *
 * @example
 * ```typescript
 * const provider = new ONNXEmbeddingProvider();
 * await provider.load();
 *
 * const embedding = await provider.embed('Hello world');
 *
 * // Pass to MeaningDimension - same interface
 * const meaning = new MeaningDimension({ embeddingProvider: provider });
 *
 * await provider.unload();
 * ```
 */
export interface LocalEmbeddingProvider extends EmbeddingProvider, LocalInferenceProvider {
  // Inherits embed(), embedBatch() from EmbeddingProvider
  // Inherits load(), unload(), status from LocalInferenceProvider
}
