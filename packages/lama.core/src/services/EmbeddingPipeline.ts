/**
 * EmbeddingPipeline - Fire-and-forget embedding generation via worker threads.
 *
 * Submits embedding jobs to a JobManager-backed worker. The main thread
 * handles ONE.core storage and HNSW indexing via result listeners.
 *
 * Gated on model availability: only operational when Ollama + nomic-embed-text
 * are confirmed available at init time.
 */

/** Minimal interface for job submission (satisfied by worker.core JobManager) */
interface JobSubmitter {
  submit<P, Pr, R>(definition: { type: string; payload: P }): {
    readonly id: string;
    readonly result: Promise<R>;
  };
}

export interface EmbedJobResult {
  objectHash: string;
  embedding: number[];
  sourceText: string;
}

type ResultListener = (result: EmbedJobResult) => void;

export class EmbeddingPipeline {
  private resultListeners = new Set<ResultListener>();
  private pendingJobs = new Map<string, { objectHash: string; sourceText: string }>();
  private _available = true;

  constructor(
    private jobManager: JobSubmitter,
    private ollamaUrl: string,
    private model: string = 'nomic-embed-text',
  ) {}

  /**
   * Fire-and-forget. Submits an embedding job for the given text.
   * Results arrive asynchronously via onResult listeners.
   */
  submit(text: string, objectHash: string): void {
    if (!this._available) {
      console.warn('[EmbeddingPipeline] Pipeline disabled, skipping job');
      return;
    }

    const handle = this.jobManager.submit<
      { text: string; ollamaUrl: string; model: string },
      void,
      { embedding: number[] }
    >({
      type: 'embed-subject',
      payload: { text, ollamaUrl: this.ollamaUrl, model: this.model },
    });

    this.pendingJobs.set(handle.id, { objectHash, sourceText: text });
    console.log(`[EmbeddingPipeline] Job ${handle.id} submitted for ${objectHash.substring(0, 16)}`);

    handle.result
      .then((result) => {
        const meta = this.pendingJobs.get(handle.id);
        this.pendingJobs.delete(handle.id);
        if (!meta) return;

        const embedResult: EmbedJobResult = {
          objectHash: meta.objectHash,
          embedding: result.embedding,
          sourceText: meta.sourceText,
        };

        for (const listener of this.resultListeners) {
          try {
            listener(embedResult);
          } catch (e) {
            console.warn('[EmbeddingPipeline] Listener error:', e);
          }
        }

        console.log(`[EmbeddingPipeline] Indexed embedding for ${meta.objectHash.substring(0, 16)}`);
      })
      .catch((error) => {
        this.pendingJobs.delete(handle.id);
        console.warn(`[EmbeddingPipeline] Job ${handle.id} failed:`, error);
      });
  }

  /** Register callback for completed embeddings. Returns unsubscribe function. */
  onResult(cb: ResultListener): () => void {
    this.resultListeners.add(cb);
    return () => this.resultListeners.delete(cb);
  }

  /** Whether the pipeline is operational (model available at init time). */
  get available(): boolean {
    return this._available;
  }

  /** Mark pipeline as unavailable (e.g., if Ollama goes down). */
  disable(): void {
    this._available = false;
  }
}
