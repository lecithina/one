/**
 * Browser-based TTS provider using kokoro-js
 *
 * Runs TTS inference in a Web Worker for non-blocking UI.
 * Uses Kokoro TTS with WebGPU acceleration.
 *
 * Call initWebGPU() before creating this provider for optimal performance.
 */

import type { LocalTTSProvider } from './LocalTTSProvider.js';
import type { ModelStatus, ModelLoadProgress, TTSModelId, TTSSynthesizeOptions, TTSSynthesizeResult } from './types.js';
import { MODELS } from './ModelRegistry.js';
import { isWebGPUInitialized, getPreferredDevice, getWebGPUStatus } from './WebGPUManager.js';

/**
 * Worker message types
 */
interface WorkerMessage {
  type: 'load' | 'synthesize' | 'unload' | 'status' | 'preload-voice';
  id: string;
  modelId?: string;
  text?: string;
  options?: TTSSynthesizeOptions;
}

interface WorkerResponse {
  type: 'loaded' | 'audio' | 'unloaded' | 'status' | 'error' | 'progress' | 'voice-loaded';
  id: string;
  data?: any;
  error?: string;
}

/**
 * Generate unique message ID
 */
function generateId(): string {
  return `tts-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Browser TTS provider using Web Worker
 */
export class BrowserTTSProvider implements LocalTTSProvider {
  private worker: Worker | null = null;
  private pendingRequests = new Map<string, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  private _status: ModelStatus = 'unloaded';
  private _modelId: TTSModelId;
  private _sampleRate: number;

  onProgress?: (progress: ModelLoadProgress) => void;
  onError?: (error: Error) => void;

  constructor(modelId: TTSModelId = 'kokoro') {
    this._modelId = modelId;
    const modelInfo = MODELS[modelId];
    this._sampleRate = modelInfo?.sampleRate ?? 24000;
  }

  get modelId(): TTSModelId {
    return this._modelId;
  }

  get status(): ModelStatus {
    return this._status;
  }

  get sampleRate(): number {
    return this._sampleRate;
  }

  /**
   * Initialize the worker with the provided worker URL or script
   *
   * @param workerUrl - URL to the worker script (platform-specific)
   */
  initWorker(workerUrl: URL | string): void {
    if (this.worker) {
      this.worker.terminate();
    }

    this.worker = new Worker(workerUrl, { type: 'module' });

    // Send WebGPU status to worker if we already initialized it
    if (isWebGPUInitialized()) {
      const status = getWebGPUStatus();
      this.worker.postMessage({
        type: 'webgpu-status',
        available: status.available,
        device: getPreferredDevice(),
        capability: status,
      });
    }

    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const { type, id, data, error } = event.data;

      // Handle progress updates
      if (type === 'progress') {
        this._status = 'downloading';
        this.onProgress?.({
          stage: 'download',
          percent: data.percent
        });
        return;
      }

      // Resolve pending request
      const pending = this.pendingRequests.get(id);
      if (pending) {
        this.pendingRequests.delete(id);

        if (type === 'error') {
          this._status = 'error';
          const err = new Error(error || 'Unknown error');
          this.onError?.(err);
          pending.reject(err);
        } else {
          pending.resolve(data);
        }
      }

      // Update status based on response type
      switch (type) {
        case 'loaded':
          this._status = 'ready';
          this._sampleRate = data.sampleRate;
          break;
        case 'unloaded':
          this._status = 'unloaded';
          break;
        case 'error':
          this._status = 'error';
          break;
      }
    };

    this.worker.onerror = (error) => {
      this._status = 'error';
      const err = new Error(error.message);
      this.onError?.(err);
    };
  }

  /**
   * Send message to worker and wait for response
   */
  private sendMessage<T = any>(message: Omit<WorkerMessage, 'id'>): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.worker) {
        reject(new Error('Worker not initialized. Call initWorker() first.'));
        return;
      }

      const id = generateId();
      this.pendingRequests.set(id, { resolve, reject });
      this.worker.postMessage({ ...message, id });
    });
  }

  async load(): Promise<void> {
    if (!this.worker) {
      throw new Error('Worker not initialized. Call initWorker() first.');
    }

    this._status = 'loading';
    await this.sendMessage({ type: 'load', modelId: this._modelId });
  }

  async unload(): Promise<void> {
    if (!this.worker) return;

    await this.sendMessage({ type: 'unload' });
    this._status = 'unloaded';
  }

  async synthesize(text: string, options?: TTSSynthesizeOptions): Promise<TTSSynthesizeResult> {
    if (this._status !== 'ready') {
      throw new Error('Model not ready. Call load() first.');
    }

    const result = await this.sendMessage<{ audio: Float32Array; sampleRate: number }>({
      type: 'synthesize',
      text,
      options
    });

    return {
      audio: result.audio,
      sampleRate: result.sampleRate
    };
  }

  async preloadVoice(audioUrl: string): Promise<void> {
    if (this._status !== 'ready') {
      throw new Error('Model not ready. Call load() first.');
    }

    await this.sendMessage({
      type: 'preload-voice',
      options: { referenceAudioUrl: audioUrl }
    });
  }

  supportsVoiceCloning(): boolean {
    const modelInfo = MODELS[this._modelId];
    return modelInfo?.supportsVoiceCloning ?? false;
  }

  /**
   * Terminate the worker
   */
  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pendingRequests.clear();
    this._status = 'unloaded';
  }
}
