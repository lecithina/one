/**
 * Local Whisper provider interface for speech-to-text
 */

import type { LocalInferenceProvider } from './LocalInferenceProvider.js';

/**
 * Options for transcription
 */
export interface TranscribeOptions {
  /**
   * Language code (e.g., 'en', 'de', 'es')
   * If not specified, language is auto-detected
   */
  language?: string;

  /**
   * Task type
   * - 'transcribe': Transcribe in the original language
   * - 'translate': Translate to English
   */
  task?: 'transcribe' | 'translate';
}

/**
 * Result of transcription
 */
export interface TranscribeResult {
  /**
   * Full transcribed text
   */
  text: string;

  /**
   * Optional segments with timestamps
   */
  segments?: TranscribeSegment[];
}

/**
 * A segment of transcribed text with timing
 */
export interface TranscribeSegment {
  /**
   * Start time in seconds
   */
  start: number;

  /**
   * End time in seconds
   */
  end: number;

  /**
   * Transcribed text for this segment
   */
  text: string;
}

/**
 * Chunk from streaming transcription
 */
export interface TranscribeChunk {
  /**
   * Transcribed text so far
   */
  text: string;

  /**
   * Whether this is the final result
   */
  isFinal: boolean;
}

/**
 * Local Whisper provider for speech-to-text
 *
 * @example
 * ```typescript
 * const whisper = new ONNXWhisperProvider('whisper-tiny');
 * await whisper.load();
 *
 * // Transcribe audio buffer
 * const result = await whisper.transcribe(audioData, { language: 'en' });
 * console.log(result.text);
 *
 * // Stream transcription
 * for await (const chunk of whisper.transcribeStream(audioStream)) {
 *   console.log(chunk.text, chunk.isFinal);
 * }
 *
 * await whisper.unload();
 * ```
 */
export interface LocalWhisperProvider extends LocalInferenceProvider {
  /**
   * Transcribe audio buffer
   *
   * @param audio - Audio data as Float32Array (mono, 16kHz)
   * @param options - Transcription options
   * @returns Transcription result
   */
  transcribe(audio: Float32Array, options?: TranscribeOptions): Promise<TranscribeResult>;

  /**
   * Stream transcription from audio chunks
   *
   * @param audio - Async iterable of audio chunks
   * @returns Async iterable of transcription chunks
   */
  transcribeStream(audio: AsyncIterable<Float32Array>): AsyncIterable<TranscribeChunk>;
}
