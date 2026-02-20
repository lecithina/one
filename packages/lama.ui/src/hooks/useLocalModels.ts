/**
 * Hook for managing local on-device models
 *
 * Provides unified state management for all local model types (TTS, Whisper, Embeddings, etc.)
 * Uses a singleton pattern to persist state across component mounts.
 */

import { useState, useEffect, useCallback } from 'react';
import { MODELS, formatBytes, type ModelInfo as _ModelInfo } from '@refinio/local.core';
import { useTTS, type TTSState } from './useTTS';

export type LocalModelStatus = 'idle' | 'downloading' | 'loading' | 'ready' | 'error';

export interface LocalModelState {
  modelId: string;
  name: string;
  type: 'embedding' | 'whisper' | 'text-generation' | 'tts';
  status: LocalModelStatus;
  progress: number; // 0-100
  error: string | null;
  device: 'webgpu' | 'wasm' | null;
  sizeBytes: number;
  sizeFormatted: string;
  bundled: boolean;
}

export interface UseLocalModelsOptions {
  /** URL to the TTS worker script */
  ttsWorkerUrl?: URL | string;
  /** Optional loader for text-generation models (provided by platform) */
  loadTextGenModel?: (modelId: string, onProgress?: (progress: number) => void) => Promise<void>;
  /** Optional unloader for text-generation models */
  unloadTextGenModel?: (modelId: string) => Promise<void>;
}

export interface UseLocalModelsResult {
  /** All local models with their current state */
  models: LocalModelState[];
  /** Models grouped by type */
  modelsByType: Record<string, LocalModelState[]>;
  /** Load a specific model */
  loadModel: (modelId: string) => Promise<void>;
  /** Unload a specific model */
  unloadModel: (modelId: string) => void;
  /** Whether any model is currently loading */
  isAnyLoading: boolean;
  /** Get a specific model's state */
  getModelState: (modelId: string) => LocalModelState | undefined;
}

/**
 * Map TTS status to local model status
 */
function mapTTSStatus(ttsStatus: TTSState['status']): LocalModelStatus {
  switch (ttsStatus) {
    case 'idle': return 'idle';
    case 'loading': return 'downloading'; // TTS loading includes download
    case 'ready': return 'ready';
    case 'synthesizing': return 'ready'; // Still ready, just busy
    case 'error': return 'error';
    default: return 'idle';
  }
}

/**
 * Hook for managing local on-device models
 */
export function useLocalModels(options: UseLocalModelsOptions = {}): UseLocalModelsResult {
  const { ttsWorkerUrl, loadTextGenModel, unloadTextGenModel } = options;

  // Use existing TTS hook for TTS models
  const {
    state: ttsState,
    loadModel: loadTTSModel,
    unload: unloadTTS
  } = useTTS({ workerUrl: ttsWorkerUrl });

  // Build model states from registry + runtime state
  const [models, setModels] = useState<LocalModelState[]>([]);

  // Track text-gen loading state
  const [textGenLoading, setTextGenLoading] = useState<{ modelId: string; progress: number } | null>(null);

  // Update models when TTS state or text-gen loading changes
  useEffect(() => {
    const allModels = Object.values(MODELS);

    const modelStates: LocalModelState[] = allModels.map(model => {
      // For TTS models, use actual TTS state
      if (model.type === 'tts') {
        const isCurrentModel = ttsState.modelId === model.id;
        return {
          modelId: model.id,
          name: model.name,
          type: model.type,
          status: isCurrentModel ? mapTTSStatus(ttsState.status) : 'idle',
          progress: isCurrentModel ? ttsState.progress : 0,
          error: isCurrentModel ? ttsState.error : null,
          device: isCurrentModel ? ttsState.device : null,
          sizeBytes: model.sizeBytes,
          sizeFormatted: formatBytes(model.sizeBytes),
          bundled: model.bundled
        };
      }

      // For text-generation models, use textGenLoading state
      if (model.type === 'text-generation') {
        const isLoading = textGenLoading?.modelId === model.id;
        return {
          modelId: model.id,
          name: model.name,
          type: model.type,
          status: isLoading ? 'downloading' as LocalModelStatus : 'idle' as LocalModelStatus,
          progress: isLoading ? textGenLoading.progress : 0,
          error: null,
          device: null,
          sizeBytes: model.sizeBytes,
          sizeFormatted: formatBytes(model.sizeBytes),
          bundled: model.bundled
        };
      }

      // For other model types, show as idle
      return {
        modelId: model.id,
        name: model.name,
        type: model.type,
        status: 'idle' as LocalModelStatus,
        progress: 0,
        error: null,
        device: null,
        sizeBytes: model.sizeBytes,
        sizeFormatted: formatBytes(model.sizeBytes),
        bundled: model.bundled
      };
    });

    setModels(modelStates);
  }, [ttsState, textGenLoading]);

  // Group models by type
  const modelsByType = models.reduce((acc, model) => {
    const typeKey = model.type;
    if (!acc[typeKey]) {
      acc[typeKey] = [];
    }
    acc[typeKey].push(model);
    return acc;
  }, {} as Record<string, LocalModelState[]>);

  // Load a model
  const loadModel = useCallback(async (modelId: string) => {
    const model = MODELS[modelId as keyof typeof MODELS];
    if (!model) {
      throw new Error(`Unknown model: ${modelId}`);
    }

    if (model.type === 'tts') {
      await loadTTSModel(modelId as any);
    } else if (model.type === 'text-generation' && loadTextGenModel) {
      setTextGenLoading({ modelId, progress: 0 });
      try {
        await loadTextGenModel(modelId, (progress) => {
          setTextGenLoading({ modelId, progress });
        });
        setTextGenLoading(null);
      } catch (error) {
        setTextGenLoading(null);
        throw error;
      }
    } else {
      console.warn(`[useLocalModels] Loading ${model.type} models not yet implemented`);
    }
  }, [loadTTSModel, loadTextGenModel]);

  // Unload a model
  const unloadModel = useCallback(async (modelId: string) => {
    const model = MODELS[modelId as keyof typeof MODELS];
    if (!model) return;

    if (model.type === 'tts') {
      unloadTTS();
    } else if (model.type === 'text-generation' && unloadTextGenModel) {
      await unloadTextGenModel(modelId);
    } else {
      console.warn(`[useLocalModels] Unloading ${model.type} models not yet implemented`);
    }
  }, [unloadTTS, unloadTextGenModel]);

  // Check if any model is loading
  const isAnyLoading = models.some(m =>
    m.status === 'downloading' || m.status === 'loading'
  );

  // Get specific model state
  const getModelState = useCallback((modelId: string) => {
    return models.find(m => m.modelId === modelId);
  }, [models]);

  return {
    models,
    modelsByType,
    loadModel,
    unloadModel,
    isAnyLoading,
    getModelState
  };
}
