/**
 * Interface for local TTS (Text-to-Speech) providers
 *
 * Implemented by platform-specific providers (Browser, Electron, iOS)
 * for on-device speech synthesis using transformers.js or similar.
 */

import type { ModelStatus, ModelLoadProgress, TTSModelId, TTSSynthesizeOptions, TTSSynthesizeResult } from './types.js';

/**
 * Local TTS provider interface
 *
 * Platforms implement this to provide on-device text-to-speech capabilities.
 */
export interface LocalTTSProvider {
  /**
   * Model identifier
   */
  readonly modelId: TTSModelId;

  /**
   * Current model status
   */
  readonly status: ModelStatus;

  /**
   * Sample rate of the model output (e.g., 24000 for Chatterbox)
   */
  readonly sampleRate: number;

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
   * Synthesize speech from text
   *
   * @param text - Text to convert to speech
   * @param options - Synthesis options (exaggeration, reference audio)
   * @returns Audio samples and sample rate
   */
  synthesize(text: string, options?: TTSSynthesizeOptions): Promise<TTSSynthesizeResult>;

  /**
   * Pre-load a reference voice for faster synthesis
   *
   * @param audioUrl - URL to the reference audio file
   */
  preloadVoice?(audioUrl: string): Promise<void>;

  /**
   * Check if voice cloning is supported
   */
  supportsVoiceCloning?(): boolean;
}
