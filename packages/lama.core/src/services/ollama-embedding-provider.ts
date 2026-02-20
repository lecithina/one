/**
 * OllamaEmbeddingProvider - EmbeddingProvider implementation using Ollama
 *
 * Uses Ollama's /api/embeddings endpoint with the standard model.
 * Model: nomic-embed-text (768 dimensions)
 *
 * All LAMA embeddings use the same model for ecosystem-wide compatibility.
 * Auto-pulls the model if not available.
 */

import type { EmbeddingProvider } from '@refinio/meaning.core';
import { embedWithOllama, embedBatchWithOllama } from './ollama.js';

/**
 * Standard Ollama embedding model name
 * This maps to nomic-embed-text-v1.5 (768 dimensions)
 */
export const OLLAMA_EMBEDDING_MODEL = 'nomic-embed-text';

export interface OllamaEmbeddingConfig {
  /** Ollama base URL (default: 'http://localhost:11434') */
  baseUrl?: string;
  /** Optional auth headers */
  authHeaders?: Record<string, string>;
  /** Auto-pull model if not available (default: true) */
  autoPull?: boolean;
}

/**
 * EmbeddingProvider implementation for Ollama
 *
 * Uses the standard embedding model (nomic-embed-text) for all embeddings.
 * Auto-pulls the model on first use if not available.
 */
export class OllamaEmbeddingProvider implements EmbeddingProvider {
  private readonly baseUrl: string;
  private readonly authHeaders?: Record<string, string>;
  private readonly autoPull: boolean;
  private modelReady: boolean = false;
  private pullPromise: Promise<void> | null = null;

  constructor(config: OllamaEmbeddingConfig = {}) {
    this.baseUrl = config.baseUrl || 'http://localhost:11434';
    this.authHeaders = config.authHeaders;
    this.autoPull = config.autoPull ?? true;
  }

  /**
   * Check if the embedding model is available, pull if not
   */
  private async ensureModel(): Promise<void> {
    if (this.modelReady) return;
    if (this.pullPromise) return this.pullPromise;

    this.pullPromise = this.checkAndPullModel();
    await this.pullPromise;
    this.pullPromise = null;
  }

  private async checkAndPullModel(): Promise<void> {
    try {
      // Check if model exists
      const response = await fetch(`${this.baseUrl}/api/tags`, {
        headers: this.authHeaders,
        signal: AbortSignal.timeout(5000)
      });

      if (!response.ok) {
        console.warn(`[OllamaEmbeddingProvider] Failed to check models: ${response.statusText}`);
        return;
      }

      const data = await response.json() as { models?: Array<{ name: string }> };
      const models = data.models || [];
      const hasModel = models.some(m =>
        m.name === OLLAMA_EMBEDDING_MODEL ||
        m.name.startsWith(`${OLLAMA_EMBEDDING_MODEL}:`)
      );

      if (hasModel) {
        console.log(`[OllamaEmbeddingProvider] Model ${OLLAMA_EMBEDDING_MODEL} available`);
        this.modelReady = true;
        return;
      }

      if (!this.autoPull) {
        console.warn(`[OllamaEmbeddingProvider] Model ${OLLAMA_EMBEDDING_MODEL} not found and autoPull disabled`);
        return;
      }

      // Pull the model
      console.log(`[OllamaEmbeddingProvider] Pulling model ${OLLAMA_EMBEDDING_MODEL}...`);
      const pullResponse = await fetch(`${this.baseUrl}/api/pull`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.authHeaders
        },
        body: JSON.stringify({ name: OLLAMA_EMBEDDING_MODEL, stream: false })
      });

      if (!pullResponse.ok) {
        const errorText = await pullResponse.text();
        console.error(`[OllamaEmbeddingProvider] Failed to pull model: ${errorText}`);
        return;
      }

      console.log(`[OllamaEmbeddingProvider] Model ${OLLAMA_EMBEDDING_MODEL} pulled successfully`);
      this.modelReady = true;

    } catch (error) {
      console.warn(`[OllamaEmbeddingProvider] Model check/pull failed:`, error);
    }
  }

  /**
   * Generate embedding for text (768-dim vector)
   */
  async embed(text: string): Promise<number[]> {
    await this.ensureModel();
    return embedWithOllama(
      OLLAMA_EMBEDDING_MODEL,
      text,
      this.baseUrl,
      this.authHeaders
    );
  }

  /**
   * Generate embeddings for multiple texts
   */
  async embedBatch(texts: string[]): Promise<number[][]> {
    await this.ensureModel();
    return embedBatchWithOllama(
      OLLAMA_EMBEDDING_MODEL,
      texts,
      this.baseUrl,
      this.authHeaders
    );
  }
}

/**
 * Create OllamaEmbeddingProvider with settings from config
 */
export function createOllamaEmbeddingProvider(
  ollamaBaseUrl?: string,
  authHeaders?: Record<string, string>
): OllamaEmbeddingProvider {
  return new OllamaEmbeddingProvider({
    baseUrl: ollamaBaseUrl,
    authHeaders
  });
}
