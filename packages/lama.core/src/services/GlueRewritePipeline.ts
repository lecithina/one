/**
 * GlueRewritePipeline - Fire-and-forget content rewriting via worker threads.
 *
 * Submits rewrite jobs to a JobManager-backed worker that calls Ollama /api/chat
 * to transform RSS/YouTube/document content into glue.one-audience posts.
 * The main thread handles ONE.core storage and event emission via result listeners.
 *
 * Follows the same pattern as EmbeddingPipeline: fire-and-forget submission
 * with async result delivery through registered listeners.
 */

/** Minimal interface for job submission (satisfied by worker.core JobManager) */
interface JobSubmitter {
  submit<P, Pr, R>(definition: { type: string; payload: P }): {
    readonly id: string;
    readonly result: Promise<R>;
  };
}

export interface RewriteJobResult {
  sourceUrl: string;
  sourceType: 'rss' | 'youtube' | 'document';
  sourceTitle: string;
  originalContent: string;
  rewrittenContent: string;
  memoryHash?: string;
}

type ResultListener = (result: RewriteJobResult) => void;

export class GlueRewritePipeline {
  private resultListeners = new Set<ResultListener>();
  private pendingJobs = new Map<string, {
    sourceUrl: string;
    sourceType: 'rss' | 'youtube' | 'document';
    sourceTitle: string;
    originalContent: string;
    memoryHash?: string;
  }>();
  private _available = true;

  constructor(
    private jobManager: JobSubmitter,
    private ollamaUrl: string,
    private model: string,
  ) {}

  /**
   * Fire-and-forget. Submits a rewrite job for the given content.
   * Results arrive asynchronously via onResult listeners.
   */
  submit(params: {
    sourceUrl: string;
    sourceType: 'rss' | 'youtube' | 'document';
    sourceTitle: string;
    originalContent: string;
    memoryHash?: string;
  }): void {
    if (!this._available) {
      console.warn('[GlueRewritePipeline] Pipeline disabled, skipping job');
      return;
    }

    const handle = this.jobManager.submit<
      {
        sourceTitle: string;
        originalContent: string;
        sourceType: string;
        sourceUrl: string;
        ollamaUrl: string;
        model: string;
      },
      void,
      { rewrittenContent: string }
    >({
      type: 'rewrite-for-glue',
      payload: {
        sourceTitle: params.sourceTitle,
        originalContent: params.originalContent,
        sourceType: params.sourceType,
        sourceUrl: params.sourceUrl,
        ollamaUrl: this.ollamaUrl,
        model: this.model,
      },
    });

    this.pendingJobs.set(handle.id, {
      sourceUrl: params.sourceUrl,
      sourceType: params.sourceType,
      sourceTitle: params.sourceTitle,
      originalContent: params.originalContent,
      memoryHash: params.memoryHash,
    });
    console.log(`[GlueRewritePipeline] Job ${handle.id} submitted for ${params.sourceUrl}`);

    handle.result
      .then((result) => {
        const meta = this.pendingJobs.get(handle.id);
        this.pendingJobs.delete(handle.id);
        if (!meta) return;

        const rewriteResult: RewriteJobResult = {
          ...meta,
          rewrittenContent: result.rewrittenContent,
        };

        for (const listener of this.resultListeners) {
          try {
            listener(rewriteResult);
          } catch (e) {
            console.warn('[GlueRewritePipeline] Listener error:', e);
          }
        }

        console.log(`[GlueRewritePipeline] Rewrite completed for ${meta.sourceUrl}`);
      })
      .catch((error) => {
        this.pendingJobs.delete(handle.id);
        console.warn(`[GlueRewritePipeline] Job ${handle.id} failed:`, error);
      });
  }

  /** Register callback for completed rewrites. Returns unsubscribe function. */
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
