/**
 * Core types for local inference providers
 */

/**
 * Status of a local model
 */
export type ModelStatus = 'unloaded' | 'downloading' | 'loading' | 'ready' | 'error';

/**
 * Device type for local model inference
 */
export type InferenceDevice = 'webgpu' | 'wasm';

/**
 * GPU capability information
 */
export interface GPUCapability {
  /** Whether WebGPU is available for GPU-accelerated inference */
  available: boolean;
  /** GPU adapter name if available */
  adapterName?: string;
  /** GPU vendor if available */
  vendor?: string;
  /** Architecture if available */
  architecture?: string;
  /** Error message if detection failed */
  error?: string;
}

/**
 * Progress information during model loading
 */
export interface ModelLoadProgress {
  stage: 'download' | 'load' | 'warmup';
  percent: number; // 0-100
  bytesLoaded?: number;
  bytesTotal?: number;
}

/**
 * Supported model identifiers
 */
export type ModelId =
  | 'nomic-embed-text-v1.5' // Standard embedding model (768 dims)
  | 'whisper-tiny' // bundled
  | 'whisper-base'
  | 'whisper-small'
  // Text generation models
  | 'granite-4.0-350m'
  | 'granite-4.0-micro'
  | 'phi-3.5-mini-instruct'
  // TTS models
  | 'kokoro'
  | 'chatterbox-turbo';

/**
 * Text generation model identifiers
 */
export type TextGenModelId =
  | 'granite-4.0-350m'
  | 'granite-4.0-micro'
  | 'phi-3.5-mini-instruct';

/**
 * Standard embedding model (for EmbeddingProvider compatibility)
 * All LAMA embeddings use nomic-embed-text-v1.5 (768 dimensions)
 */
export type EmbeddingModel = 'nomic-embed-text-v1.5';

/**
 * Chat message format for text generation
 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Options for text generation
 */
export interface TextGenerationOptions {
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  topK?: number;
  onStream?: (chunk: string) => void;
}

/**
 * TTS (Text-to-Speech) model identifiers
 */
export type TTSModelId = 'kokoro' | 'chatterbox-turbo';

/**
 * Options for TTS synthesis
 */
export interface TTSSynthesizeOptions {
  /** URL to reference audio for voice cloning */
  referenceAudioUrl?: string;
  /** Raw audio data for voice cloning (Float32Array at model's sample rate) */
  referenceAudioData?: Float32Array;
  /** Emotion/expression intensity (0.0-1.0, default 0.5) */
  exaggeration?: number;
  /**
   * Playback speed multiplier (0.5-2.0, default 1.0)
   * Note: Applied as audio post-processing after synthesis
   */
  speed?: number;
  /**
   * Pitch multiplier (0.5-2.0, default 1.0)
   * Note: Applied as audio post-processing after synthesis
   */
  pitch?: number;
}

/**
 * Voice configuration for per-contact TTS
 */
export interface VoiceConfig {
  /** Voice identifier (maps to a reference audio URL) */
  voiceId: string;
  /** Playback speed (0.5-2.0) */
  speed?: number;
  /** Pitch adjustment (0.5-2.0) */
  pitch?: number;
}

/**
 * Registry entry for a TTS voice
 */
export interface VoiceRegistryEntry {
  id: string;
  name: string;
  /** URL to the reference audio for voice cloning */
  referenceAudioUrl: string;
  /** Provider: 'local' for bundled voices, 'custom' for user-uploaded */
  provider: 'local' | 'custom';
  /** Language code (e.g., 'en', 'de') */
  language?: string;
  /** Gender hint for voice selection */
  gender?: 'male' | 'female' | 'neutral';
}

/**
 * Result from TTS synthesis
 */
export interface TTSSynthesizeResult {
  /** Generated audio samples */
  audio: Float32Array;
  /** Sample rate of the audio (24000 for Kokoro) */
  sampleRate: number;
}
