/**
 * WebGPU Manager - Proactive GPU initialization for local inference
 *
 * This module provides centralized WebGPU initialization that should be called
 * early during app startup (splash screen, loading phase) rather than lazily
 * on first model use.
 *
 * Usage:
 * ```typescript
 * import { initWebGPU, getWebGPUStatus, isWebGPUReady } from '@refinio/local.core';
 *
 * // Call during app startup
 * await initWebGPU();
 *
 * // Check status anywhere
 * if (isWebGPUReady()) {
 *   console.log('GPU acceleration available');
 * }
 * ```
 */

import type { InferenceDevice, GPUCapability } from './types.js';

/**
 * Cached WebGPU state
 */
interface WebGPUState {
  initialized: boolean;
  available: boolean;
  adapter: GPUAdapter | null;
  device: GPUDevice | null;
  capability: GPUCapability;
  initPromise: Promise<GPUCapability> | null;
}

const state: WebGPUState = {
  initialized: false,
  available: false,
  adapter: null,
  device: null,
  capability: { available: false },
  initPromise: null,
};

/**
 * Initialize WebGPU proactively
 *
 * Call this during app startup (splash screen, loading phase) to:
 * 1. Request GPU adapter early (avoids delay on first model load)
 * 2. Cache adapter info for status display
 * 3. Warm up the GPU driver
 *
 * Safe to call multiple times - subsequent calls return cached result.
 *
 * @param options.timeout - Timeout in ms for adapter request (default: 5000)
 * @returns GPU capability information
 */
export async function initWebGPU(options?: { timeout?: number }): Promise<GPUCapability> {
  // Return cached result if already initialized
  if (state.initialized) {
    return state.capability;
  }

  // Return in-progress promise if initialization is running
  if (state.initPromise) {
    return state.initPromise;
  }

  // Start initialization
  state.initPromise = doInitWebGPU(options?.timeout ?? 5000);

  try {
    state.capability = await state.initPromise;
    state.initialized = true;
    state.available = state.capability.available;
    return state.capability;
  } finally {
    state.initPromise = null;
  }
}

/**
 * Internal initialization logic
 */
async function doInitWebGPU(timeout: number): Promise<GPUCapability> {
  // Check if WebGPU API exists
  if (typeof navigator === 'undefined' || !navigator.gpu) {
    console.log('[WebGPUManager] WebGPU API not available');
    return {
      available: false,
      error: 'WebGPU not supported in this environment',
    };
  }

  try {
    // Request adapter with timeout
    const timeoutPromise = new Promise<null>((_, reject) =>
      setTimeout(() => reject(new Error('WebGPU adapter request timed out')), timeout)
    );

    console.log('[WebGPUManager] Requesting GPU adapter...');
    const adapter = (await Promise.race([
      navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }),
      timeoutPromise,
    ])) as GPUAdapter | null;

    if (!adapter) {
      console.log('[WebGPUManager] No GPU adapter found');
      return {
        available: false,
        error: 'No GPU adapter found',
      };
    }

    // Get adapter info (requestAdapterInfo may not be in all TypeScript lib versions)
    const info = await (adapter as any).requestAdapterInfo?.() ?? {};
    console.log('[WebGPUManager] GPU adapter found:', info.device || info.vendor || 'Unknown');

    // Request device to fully initialize GPU
    console.log('[WebGPUManager] Requesting GPU device...');
    const device = await adapter.requestDevice();

    // Store for reuse
    state.adapter = adapter;
    state.device = device;

    const capability: GPUCapability = {
      available: true,
      adapterName: info.device || undefined,
      vendor: info.vendor || undefined,
      architecture: info.architecture || undefined,
    };

    console.log('[WebGPUManager] WebGPU initialized successfully');
    return capability;
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'GPU initialization failed';
    console.warn('[WebGPUManager] WebGPU initialization failed:', errorMsg);
    return {
      available: false,
      error: errorMsg,
    };
  }
}

/**
 * Check if WebGPU is ready for use
 *
 * Returns true only after initWebGPU() has completed successfully.
 * Use this for synchronous checks in hot paths.
 */
export function isWebGPUReady(): boolean {
  return state.available;
}

/**
 * Check if WebGPU has been initialized (regardless of success)
 */
export function isWebGPUInitialized(): boolean {
  return state.initialized;
}

/**
 * Get current WebGPU status
 *
 * Returns cached capability info. Call initWebGPU() first for accurate results.
 */
export function getWebGPUStatus(): GPUCapability {
  return state.capability;
}

/**
 * Get the preferred inference device based on WebGPU availability
 *
 * Call after initWebGPU() for accurate results.
 */
export function getPreferredDevice(): InferenceDevice {
  return state.available ? 'webgpu' : 'wasm';
}

/**
 * Get the cached GPU adapter (if available)
 *
 * Returns null if WebGPU not initialized or not available.
 * Useful for passing to transformers.js or other libraries.
 */
export function getGPUAdapter(): GPUAdapter | null {
  return state.adapter;
}

/**
 * Get the cached GPU device (if available)
 *
 * Returns null if WebGPU not initialized or not available.
 */
export function getGPUDevice(): GPUDevice | null {
  return state.device;
}

/**
 * Reset WebGPU state (mainly for testing)
 */
export function resetWebGPU(): void {
  if (state.device) {
    state.device.destroy();
  }
  state.initialized = false;
  state.available = false;
  state.adapter = null;
  state.device = null;
  state.capability = { available: false };
  state.initPromise = null;
}

/**
 * Message type for communicating WebGPU status to workers
 */
export interface WebGPUStatusMessage {
  type: 'webgpu-status';
  available: boolean;
  device: InferenceDevice;
  capability: GPUCapability;
}

/**
 * Create a status message for sending to workers
 *
 * Workers cannot access navigator.gpu directly in some environments,
 * so the main thread should send status via postMessage.
 */
export function createWebGPUStatusMessage(): WebGPUStatusMessage {
  return {
    type: 'webgpu-status',
    available: state.available,
    device: getPreferredDevice(),
    capability: state.capability,
  };
}
