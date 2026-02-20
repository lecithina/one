/**
 * Registry of available models with metadata
 */

import type { ModelId } from './types.js';

/**
 * Information about a model
 */
export interface ModelInfo {
  /**
   * Unique model identifier
   */
  id: ModelId;

  /**
   * Human-readable name
   */
  name: string;

  /**
   * Model type
   */
  type: 'embedding' | 'whisper' | 'text-generation' | 'tts';

  /**
   * Approximate size in bytes
   */
  sizeBytes: number;

  /**
   * Whether this is a quantized model
   */
  quantized: boolean;

  /**
   * Whether this model is bundled with the app
   */
  bundled: boolean;

  /**
   * HuggingFace repository for download
   */
  huggingFaceRepo: string;

  /**
   * Embedding dimensions (for embedding models)
   */
  dimensions?: number;

  /**
   * Context length (for text generation models)
   */
  contextLength?: number;

  /**
   * Model family name for AI Person display (e.g., "Granite", "Phi")
   */
  familyName?: string;

  /**
   * Sample rate for TTS models (e.g., 24000 for Chatterbox)
   */
  sampleRate?: number;

  /**
   * Whether the model supports voice cloning (for TTS models)
   */
  supportsVoiceCloning?: boolean;

  /**
   * Default voice URL for TTS models
   */
  defaultVoiceUrl?: string;

  /**
   * Supported languages (for multilingual TTS)
   */
  languages?: string[];
}

/**
 * Registry of all available models
 *
 * Note: For embeddings, we standardize on nomic-embed-text-v1.5 (768 dims)
 * for ecosystem-wide compatibility. All LAMA embeddings use this model.
 */
export const MODELS: Record<ModelId, ModelInfo> = {
  'nomic-embed-text-v1.5': {
    id: 'nomic-embed-text-v1.5',
    name: 'Nomic Embed',
    type: 'embedding',
    sizeBytes: 500_000_000, // ~500MB
    quantized: false,
    bundled: false,
    huggingFaceRepo: 'nomic-ai/nomic-embed-text-v1.5',
    dimensions: 768
  },
  'whisper-tiny': {
    id: 'whisper-tiny',
    name: 'Whisper Tiny',
    type: 'whisper',
    sizeBytes: 75_000_000, // ~75MB
    quantized: false,
    bundled: true,
    huggingFaceRepo: 'Xenova/whisper-tiny'
  },
  'whisper-base': {
    id: 'whisper-base',
    name: 'Whisper Base',
    type: 'whisper',
    sizeBytes: 150_000_000, // ~150MB
    quantized: false,
    bundled: false,
    huggingFaceRepo: 'Xenova/whisper-base'
  },
  'whisper-small': {
    id: 'whisper-small',
    name: 'Whisper Small',
    type: 'whisper',
    sizeBytes: 500_000_000, // ~500MB
    quantized: false,
    bundled: false,
    huggingFaceRepo: 'Xenova/whisper-small'
  },

  // Text Generation Models
  'granite-4.0-350m': {
    id: 'granite-4.0-350m',
    name: 'Granite 4.0 Nano (350M)',
    type: 'text-generation',
    sizeBytes: 700_000_000, // ~700MB quantized
    quantized: true,
    bundled: false,
    huggingFaceRepo: 'onnx-community/granite-4.0-350m-ONNX-web',
    contextLength: 32768,
    familyName: 'Granite'
  },
  'granite-4.0-micro': {
    id: 'granite-4.0-micro',
    name: 'Granite 4.0 Micro (3B)',
    type: 'text-generation',
    sizeBytes: 3_000_000_000, // ~3GB quantized
    quantized: true,
    bundled: false,
    huggingFaceRepo: 'onnx-community/granite-4.0-micro-ONNX-web',
    contextLength: 128000,
    familyName: 'Granite'
  },
  'phi-3.5-mini-instruct': {
    id: 'phi-3.5-mini-instruct',
    name: 'Phi 3.5 Mini Instruct',
    type: 'text-generation',
    sizeBytes: 2_500_000_000, // ~2.5GB quantized
    quantized: true,
    bundled: false,
    huggingFaceRepo: 'onnx-community/Phi-3.5-mini-instruct-onnx-web',
    contextLength: 4096,
    familyName: 'Phi'
  },

  // TTS Models
  'kokoro': {
    id: 'kokoro',
    name: 'Kokoro TTS',
    type: 'tts',
    sizeBytes: 350_000_000, // ~350MB fp32
    quantized: false,
    bundled: false,
    huggingFaceRepo: 'onnx-community/Kokoro-82M-v1.0-ONNX',
    sampleRate: 24000,
    supportsVoiceCloning: false,
    languages: ['en']
  },
  'chatterbox-turbo': {
    id: 'chatterbox-turbo',
    name: 'Chatterbox Turbo TTS',
    type: 'tts',
    sizeBytes: 500_000_000, // ~500MB
    quantized: false,
    bundled: false,
    huggingFaceRepo: 'spacekaren/chatterbox-turbo-webgpu',
    sampleRate: 24000,
    supportsVoiceCloning: true,
    languages: ['en']
  }
};

/**
 * Get bundled models (shipped with app)
 */
export function getBundledModels(): ModelInfo[] {
  return Object.values(MODELS).filter((m) => m.bundled);
}

/**
 * Get downloadable models (not bundled)
 */
export function getDownloadableModels(): ModelInfo[] {
  return Object.values(MODELS).filter((m) => !m.bundled);
}

/**
 * Get models by type
 */
export function getModelsByType(type: 'embedding' | 'whisper' | 'text-generation'): ModelInfo[] {
  return Object.values(MODELS).filter((m) => m.type === type);
}

/**
 * Get text generation models
 */
export function getTextGenerationModels(): ModelInfo[] {
  return Object.values(MODELS).filter((m) => m.type === 'text-generation');
}

/**
 * Get TTS (Text-to-Speech) models
 */
export function getTTSModels(): ModelInfo[] {
  return Object.values(MODELS).filter((m) => m.type === 'tts');
}

/**
 * Format bytes as human-readable string
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}
