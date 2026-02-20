/**
 * @refinio/local.core - Platform-agnostic local inference interfaces
 *
 * Provides interfaces for local ML inference (embeddings, speech-to-text, text generation)
 * via ONNX/transformers.js across all platforms.
 *
 * @example
 * ```typescript
 * import type { LocalEmbeddingProvider, LocalWhisperProvider, LocalTextGenerationProvider } from '@refinio/local.core';
 * import { MODELS, getBundledModels, getTextGenerationModels } from '@refinio/local.core';
 *
 * // Platform implementations implement these interfaces
 * const embedder: LocalEmbeddingProvider = new ONNXEmbeddingProvider();
 * const whisper: LocalWhisperProvider = new ONNXWhisperProvider();
 * const textGen: LocalTextGenerationProvider = new ONNXTextGenerationProvider();
 * ```
 */

// Types
export type {
  ModelStatus,
  ModelLoadProgress,
  ModelId,
  EmbeddingModel,
  TextGenModelId,
  ChatMessage,
  TextGenerationOptions,
  TTSModelId,
  TTSSynthesizeOptions,
  TTSSynthesizeResult,
  VoiceConfig,
  VoiceRegistryEntry,
  InferenceDevice,
  GPUCapability
} from './types.js';

// Interfaces
export type { LocalInferenceProvider } from './LocalInferenceProvider.js';
export type { EmbeddingProvider, LocalEmbeddingProvider } from './LocalEmbeddingProvider.js';
export type {
  LocalWhisperProvider,
  TranscribeOptions,
  TranscribeResult,
  TranscribeSegment,
  TranscribeChunk
} from './LocalWhisperProvider.js';
export type { LocalTextGenerationProvider } from './LocalTextGenerationProvider.js';
export type { LocalTTSProvider } from './LocalTTSProvider.js';

// Model Registry
export type { ModelInfo } from './ModelRegistry.js';
export {
  MODELS,
  getBundledModels,
  getDownloadableModels,
  getModelsByType,
  getTextGenerationModels,
  getTTSModels,
  formatBytes
} from './ModelRegistry.js';

// Browser Implementations - import directly to avoid bundling @huggingface/transformers:
// import { BrowserWhisperProvider } from '@refinio/local.core/BrowserWhisperProvider.js';
// import { BrowserTTSProvider } from '@refinio/local.core/BrowserTTSProvider.js';

// WebGPU Management
export {
  initWebGPU,
  isWebGPUReady,
  isWebGPUInitialized,
  getWebGPUStatus,
  getPreferredDevice,
  getGPUAdapter,
  getGPUDevice,
  resetWebGPU,
  createWebGPUStatusMessage
} from './WebGPUManager.js';
export type { WebGPUStatusMessage } from './WebGPUManager.js';
