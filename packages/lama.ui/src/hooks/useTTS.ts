/**
 * React hook for Text-to-Speech using local models
 *
 * Provides an easy-to-use interface for browser-based TTS.
 * Uses Kokoro TTS with WebGPU acceleration via kokoro-js.
 *
 * Uses a singleton worker that persists across component mounts/unmounts
 * to avoid restarting model loads when navigating between conversations.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import type { TTSModelId, TTSSynthesizeOptions } from '@refinio/local.core';

export type TTSStatus = 'idle' | 'loading' | 'ready' | 'synthesizing' | 'error';

export interface TTSState {
  status: TTSStatus;
  modelId: TTSModelId | null;
  device: 'webgpu' | 'wasm' | null;
  progress: number;
  error: string | null;
  sampleRate: number | null;
}

export interface UseTTSOptions {
  /**
   * URL to the TTS worker script
   * Each platform must provide this based on their bundler setup
   */
  workerUrl?: URL | string;
}

export interface UseTTSResult {
  state: TTSState;
  loadModel: (modelId: TTSModelId) => Promise<void>;
  synthesize: (text: string, options?: TTSSynthesizeOptions) => Promise<AudioBuffer | null>;
  preloadVoice: (audioUrl: string) => Promise<void>;
  unload: () => void;
  playAudio: (audioBuffer: AudioBuffer) => void;
  stopAudio: () => void;
}

// Worker message types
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
 * Convert Float32Array to AudioBuffer
 */
function createAudioBuffer(audioData: Float32Array, sampleRate: number): AudioBuffer {
  const audioContext = new AudioContext({ sampleRate });
  const audioBuffer = audioContext.createBuffer(1, audioData.length, sampleRate);
  const channelData = new Float32Array(audioData.length);
  channelData.set(audioData);
  audioBuffer.copyToChannel(channelData, 0);
  return audioBuffer;
}

// ============================================================================
// SINGLETON WORKER MANAGER
// Persists across component mounts/unmounts to avoid restarting model loads
// ============================================================================

interface SingletonState {
  worker: Worker | null;
  workerUrl: URL | string | null;
  state: TTSState;
  pendingRequests: Map<string, { resolve: (value: any) => void; reject: (error: Error) => void }>;
  listeners: Set<(state: TTSState) => void>;
  lastProgressUpdate: number;
  loadPromise: Promise<void> | null;  // Track ongoing load to prevent duplicate loads
}

const singleton: SingletonState = {
  worker: null,
  workerUrl: null,
  state: {
    status: 'idle',
    modelId: null,
    device: null,
    progress: 0,
    error: null,
    sampleRate: null
  },
  pendingRequests: new Map(),
  listeners: new Set(),
  lastProgressUpdate: 0,
  loadPromise: null
};

function updateSingletonState(updates: Partial<TTSState>) {
  singleton.state = { ...singleton.state, ...updates };
  // Notify all listeners
  singleton.listeners.forEach(listener => listener(singleton.state));
}

function initSingletonWorker(workerUrl: URL | string): void {
  // Don't recreate if same URL and worker exists
  if (singleton.worker && singleton.workerUrl === workerUrl) {
    return;
  }

  // If different URL, terminate old worker
  if (singleton.worker && singleton.workerUrl !== workerUrl) {
    console.log('[useTTS] Worker URL changed, terminating old worker');
    singleton.worker.terminate();
    singleton.worker = null;
    singleton.loadPromise = null;
  }

  singleton.workerUrl = workerUrl;
  const worker = new Worker(workerUrl, { type: 'module' });

  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    const { type, id, data, error } = event.data;

    // Handle progress updates (throttled to max 4 updates per second to reduce re-renders)
    if (type === 'progress') {
      const now = Date.now();
      if (now - singleton.lastProgressUpdate >= 250 || data.percent >= 100) {
        singleton.lastProgressUpdate = now;
        updateSingletonState({ progress: data.percent });
      }
      return;
    }

    // Resolve pending request
    const pending = singleton.pendingRequests.get(id);
    if (pending) {
      singleton.pendingRequests.delete(id);

      if (type === 'error') {
        updateSingletonState({ status: 'error', error: error || 'Unknown error' });
        pending.reject(new Error(error || 'Unknown error'));
      } else {
        pending.resolve(data);
      }
    }

    // Update state based on response type
    switch (type) {
      case 'loaded':
        console.log('[useTTS] ✅ Model loaded! Transitioning to ready state:', data);
        updateSingletonState({
          status: 'ready',
          modelId: data.modelId,
          device: data.device,
          sampleRate: data.sampleRate,
          progress: 100,
          error: null
        });
        break;

      case 'unloaded':
        updateSingletonState({
          status: 'idle',
          modelId: null,
          device: null,
          progress: 0,
          error: null,
          sampleRate: null
        });
        singleton.loadPromise = null;
        break;

      case 'error':
        updateSingletonState({
          status: 'error',
          error: error || 'Unknown error'
        });
        singleton.loadPromise = null;
        break;
    }
  };

  worker.onerror = (error) => {
    console.error('[useTTS] Worker error:', error);
    updateSingletonState({ status: 'error', error: error.message });
    singleton.loadPromise = null;
  };

  singleton.worker = worker;
}

/**
 * Get current TTS state (for checking status outside React render cycle)
 */
export function getTTSState(): TTSState {
  return singleton.state;
}

/**
 * Preload TTS model at app startup
 * Call this early (e.g., in App.tsx) to ensure model is ready before user interaction.
 * Uses singleton pattern so calling multiple times is safe.
 */
export async function preloadTTSModel(workerUrl: URL | string, modelId: TTSModelId = 'kokoro'): Promise<void> {
  // Initialize worker if needed
  initSingletonWorker(workerUrl);

  // Skip if already loaded or loading
  if (singleton.state.status === 'ready' && singleton.state.modelId === modelId) {
    console.log('[preloadTTSModel] Model already loaded:', modelId);
    return;
  }

  if (singleton.state.status === 'loading' && singleton.loadPromise) {
    console.log('[preloadTTSModel] Model already loading, waiting...');
    return singleton.loadPromise;
  }

  console.log('[preloadTTSModel] Starting model preload:', modelId);
  updateSingletonState({ status: 'loading', progress: 0, error: null });

  singleton.loadPromise = (async () => {
    try {
      // 10 minute timeout for initial model download
      await sendSingletonMessage({ type: 'load', modelId }, 600000);
      console.log('[preloadTTSModel] Model preloaded successfully');
    } catch (error) {
      updateSingletonState({
        status: 'error',
        error: error instanceof Error ? error.message : 'Failed to preload TTS model'
      });
      singleton.loadPromise = null;
      throw error;
    }
  })();

  return singleton.loadPromise;
}

function sendSingletonMessage<T = any>(message: Omit<WorkerMessage, 'id'>, timeoutMs = 120000): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!singleton.worker) {
      reject(new Error('Worker not initialized'));
      return;
    }

    const id = generateId();

    // Add timeout to prevent infinite waiting if worker hangs
    const timeoutId = setTimeout(() => {
      if (singleton.pendingRequests.has(id)) {
        singleton.pendingRequests.delete(id);
        updateSingletonState({ status: 'error', error: `TTS worker timeout after ${timeoutMs / 1000}s` });
        reject(new Error(`TTS worker timeout after ${timeoutMs / 1000}s`));
      }
    }, timeoutMs);

    singleton.pendingRequests.set(id, {
      resolve: (value) => {
        clearTimeout(timeoutId);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timeoutId);
        reject(error);
      }
    });
    singleton.worker.postMessage({ ...message, id });
  });
}

// ============================================================================
// HOOK
// ============================================================================

/**
 * Hook for Text-to-Speech functionality
 *
 * Uses a singleton worker that persists across component mounts/unmounts.
 * This prevents restarting model loads when navigating between conversations.
 *
 * @param options - Configuration options including worker URL
 */
export function useTTS(options: UseTTSOptions = {}): UseTTSResult {
  // Local state synced from singleton
  const [state, setState] = useState<TTSState>(singleton.state);

  const audioContextRef = useRef<AudioContext | null>(null);
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null);

  // Initialize worker and subscribe to state changes
  useEffect(() => {
    if (options.workerUrl) {
      initSingletonWorker(options.workerUrl);
    }

    // Sync initial state
    setState(singleton.state);

    // Subscribe to state updates
    const listener = (newState: TTSState) => setState(newState);
    singleton.listeners.add(listener);

    return () => {
      singleton.listeners.delete(listener);
      // DON'T terminate worker on unmount - that's the whole point of singleton
    };
  }, [options.workerUrl]);

  /**
   * Load a TTS model (deduped - won't restart if already loading)
   */
  const loadModel = useCallback(async (modelId: TTSModelId): Promise<void> => {
    // If already loading or ready with same model, return existing promise or resolve immediately
    if (singleton.state.status === 'ready' && singleton.state.modelId === modelId) {
      console.log('[useTTS] Model already loaded:', modelId);
      return;
    }

    if (singleton.state.status === 'loading' && singleton.loadPromise) {
      console.log('[useTTS] Model already loading, waiting for existing load');
      return singleton.loadPromise;
    }

    if (!singleton.worker) {
      throw new Error('Worker not initialized. Provide workerUrl option.');
    }

    updateSingletonState({ status: 'loading', progress: 0, error: null });

    singleton.loadPromise = (async () => {
      try {
        // 10 minute timeout for initial model download (can be 1GB+)
        await sendSingletonMessage({ type: 'load', modelId }, 600000);
      } catch (error) {
        // Reset to error state if load fails (prevents permanent loading spinner)
        updateSingletonState({
          status: 'error',
          error: error instanceof Error ? error.message : 'Failed to load TTS model'
        });
        singleton.loadPromise = null;
        throw error;
      }
    })();

    return singleton.loadPromise;
  }, []);

  /**
   * Synthesize speech from text
   */
  const synthesize = useCallback(async (
    text: string,
    synthOptions: TTSSynthesizeOptions = {}
  ): Promise<AudioBuffer | null> => {
    if (singleton.state.status !== 'ready') {
      throw new Error('Model not ready');
    }

    updateSingletonState({ status: 'synthesizing' });

    try {
      const result = await sendSingletonMessage<{ audio: Float32Array; sampleRate: number }>({
        type: 'synthesize',
        text,
        options: synthOptions
      });

      updateSingletonState({ status: 'ready' });
      return createAudioBuffer(result.audio, result.sampleRate);
    } catch (error) {
      updateSingletonState({ status: 'ready' });
      throw error;
    }
  }, []);

  /**
   * Pre-load a custom voice
   */
  const preloadVoice = useCallback(async (audioUrl: string): Promise<void> => {
    await sendSingletonMessage({ type: 'preload-voice', options: { referenceAudioUrl: audioUrl } });
  }, []);

  /**
   * Unload the current model
   */
  const unload = useCallback((): void => {
    if (singleton.worker) {
      singleton.worker.postMessage({ type: 'unload', id: generateId() });
      singleton.loadPromise = null;
    }
  }, []);

  /**
   * Play audio buffer
   */
  const playAudio = useCallback((audioBuffer: AudioBuffer): void => {
    // Stop any currently playing audio
    if (currentSourceRef.current) {
      currentSourceRef.current.stop();
      currentSourceRef.current = null;
    }

    // Create or reuse audio context
    if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
      audioContextRef.current = new AudioContext({ sampleRate: audioBuffer.sampleRate });
    }

    const source = audioContextRef.current.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(audioContextRef.current.destination);
    source.start();

    currentSourceRef.current = source;

    source.onended = () => {
      currentSourceRef.current = null;
    };
  }, []);

  /**
   * Stop currently playing audio
   */
  const stopAudio = useCallback((): void => {
    if (currentSourceRef.current) {
      currentSourceRef.current.stop();
      currentSourceRef.current = null;
    }
  }, []);

  return {
    state,
    loadModel,
    synthesize,
    preloadVoice,
    unload,
    playAudio,
    stopAudio
  };
}
