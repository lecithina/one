/**
 * Browser-based Whisper provider using @xenova/transformers
 * Runs in WebWorker context for non-blocking transcription
 */

import type { LocalWhisperProvider, TranscribeOptions, TranscribeResult, TranscribeChunk } from './LocalWhisperProvider.js';
import type { ModelStatus, ModelId, ModelLoadProgress } from './types.js';

export class BrowserWhisperProvider implements LocalWhisperProvider {
  private _status: ModelStatus = 'unloaded';
  private _modelId: ModelId;
  private pipeline: any = null;

  onProgress?: (progress: ModelLoadProgress) => void;
  onError?: (error: Error) => void;

  constructor(modelId: ModelId = 'whisper-base') {
    this._modelId = modelId;
  }

  get status(): ModelStatus {
    return this._status;
  }

  get modelId(): ModelId {
    return this._modelId;
  }

  async load(): Promise<void> {
    if (this._status === 'ready') return;
    if (this._status === 'loading' || this._status === 'downloading') {
      throw new Error('Model is already loading');
    }

    this._status = 'downloading';

    try {
      const { pipeline } = await import('@huggingface/transformers');

      // Map our model IDs to Xenova model names
      const xenovaModelMap: Record<string, string> = {
        'whisper-tiny': 'Xenova/whisper-tiny',
        'whisper-base': 'Xenova/whisper-base',
        'whisper-small': 'Xenova/whisper-small'
      };

      const xenovaModelId = xenovaModelMap[this._modelId] || 'Xenova/whisper-base';

      this.pipeline = await pipeline('automatic-speech-recognition', xenovaModelId, {
        progress_callback: (progress: any) => {
          if (progress.status === 'progress' && this.onProgress) {
            this.onProgress({
              stage: 'download',
              percent: progress.progress || 0,
              bytesLoaded: progress.loaded,
              bytesTotal: progress.total
            });
          }
        }
      });

      this._status = 'ready';
    } catch (error) {
      this._status = 'error';
      if (this.onError) {
        this.onError(error as Error);
      }
      throw error;
    }
  }

  async unload(): Promise<void> {
    this.pipeline = null;
    this._status = 'unloaded';
  }

  async transcribe(audio: Float32Array, options?: TranscribeOptions): Promise<TranscribeResult> {
    if (!this.pipeline) {
      throw new Error('Model not loaded. Call load() first.');
    }

    const result = await this.pipeline(audio, {
      language: options?.language,
      task: options?.task || 'transcribe',
      return_timestamps: true
    });

    return {
      text: result.text.trim(),
      segments: result.chunks?.map((chunk: any) => ({
        start: chunk.timestamp[0],
        end: chunk.timestamp[1],
        text: chunk.text.trim()
      }))
    };
  }

  async *transcribeStream(_audio: AsyncIterable<Float32Array>): AsyncIterable<TranscribeChunk> {
    // Streaming not supported in browser - fall back to batch
    throw new Error('Streaming transcription not supported in browser. Use transcribe() instead.');
  }
}
