/**
 * Flux Image Adapter
 *
 * Handles communication with DGX Spark / diffusers servers running Flux models.
 * Implements the ImageAdapter interface for text-to-image generation.
 *
 * Expected server API (Python FastAPI):
 * - POST /generate - Generate images from text prompt
 * - GET /models - List available models
 * - GET /health - Health check
 */

import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';
import type {
  InferenceServer,
  ModelRef,
  ImageAdapter,
  ImageAdapterCapabilities,
  ImageGenerationRequest,
  ImageGenerationResult,
  GenerationProgress,
  GeneratedImage,
  InferenceCapability,
} from '../inference-types.js';

const MessageBus = createMessageBus('FluxAdapter');

/** Default generation parameters for Flux.2 */
const FLUX_DEFAULTS = {
  width: 1024,
  height: 1024,
  steps: 4, // Flux.2 is optimized for 4 steps
  guidance: 3.5,
  format: 'png' as const,
};

/** Request timeout in milliseconds */
const GENERATION_TIMEOUT = 120000; // 2 minutes for image generation

/**
 * Flux adapter for DGX Spark / diffusers servers
 */
export class FluxAdapter implements ImageAdapter {
  readonly id = 'flux';
  readonly name = 'Flux (DGX/Diffusers)';
  readonly capabilities: ImageAdapterCapabilities = {
    textToImage: true,
    imageToImage: false, // TODO: Add img2img support
    inpainting: false, // TODO: Add inpainting support
    outpainting: false,
    maxResolution: { width: 2048, height: 2048 },
    outputFormats: ['png', 'jpeg', 'webp'],
  };

  /** Progress callback (optional) */
  private onProgress?: (progress: GenerationProgress) => void;

  /**
   * Set progress callback for generation updates
   */
  setProgressCallback(callback: (progress: GenerationProgress) => void): void {
    this.onProgress = callback;
  }

  /**
   * Check if this adapter can handle the given server
   */
  canHandle(server: InferenceServer): boolean {
    return server.type === 'dgx' && server.capabilities.includes('image');
  }

  /**
   * Generate images from a text prompt
   */
  async generateImage(
    server: InferenceServer,
    request: ImageGenerationRequest
  ): Promise<ImageGenerationResult> {
    const startTime = Date.now();

    // Build request body
    const body = {
      prompt: request.prompt,
      negative_prompt: request.negativePrompt,
      width: request.width ?? FLUX_DEFAULTS.width,
      height: request.height ?? FLUX_DEFAULTS.height,
      num_inference_steps: request.steps ?? FLUX_DEFAULTS.steps,
      guidance_scale: request.guidance ?? FLUX_DEFAULTS.guidance,
      seed: request.seed,
      num_images: request.numImages ?? 1,
      model: request.modelId,
    };

    MessageBus.send(
      'debug',
      `Flux generate: ${body.prompt.slice(0, 50)}... (${body.width}x${body.height}, ${body.num_inference_steps} steps)`
    );

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (server.authToken) {
      headers['Authorization'] = `Bearer ${server.authToken}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), GENERATION_TIMEOUT);

    try {
      const response = await fetch(`${server.endpoint}/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`Generation failed: HTTP ${response.status} - ${errorText}`);
      }

      const data = (await response.json()) as {
        image?: string;
        images?: Array<string | { base64?: string; image?: string; format?: string; width?: number; height?: number; seed?: number }>;
        format?: string;
        width?: number;
        height?: number;
        seed?: number;
        model?: string;
      };

      const generationTimeMs = Date.now() - startTime;

      // Parse response - handle both single image and array formats
      const images: GeneratedImage[] = [];
      if (data.image) {
        // Single image response
        images.push({
          base64: data.image,
          format: (data.format as 'png' | 'jpeg' | 'webp') ?? FLUX_DEFAULTS.format,
          width: data.width ?? body.width,
          height: data.height ?? body.height,
          seed: data.seed,
        });
      } else if (data.images && Array.isArray(data.images)) {
        // Multiple images response
        for (const img of data.images) {
          const imgFormat = typeof img === 'object' && img.format ? img.format as 'png' | 'jpeg' | 'webp' : FLUX_DEFAULTS.format;
          images.push({
            base64: typeof img === 'string' ? img : img.base64 ?? img.image ?? '',
            format: imgFormat,
            width: (typeof img === 'object' && img.width) || body.width,
            height: (typeof img === 'object' && img.height) || body.height,
            seed: typeof img === 'object' ? img.seed : undefined,
          });
        }
      } else {
        throw new Error('Invalid response format: no image data found');
      }

      MessageBus.send('debug', `Flux generated ${images.length} image(s) in ${generationTimeMs}ms`);

      return {
        images,
        modelId: data.model ?? request.modelId ?? 'flux.2-dev',
        generationTimeMs,
        parameters: {
          prompt: request.prompt,
          negativePrompt: request.negativePrompt,
          width: body.width,
          height: body.height,
          steps: body.num_inference_steps,
          guidance: body.guidance_scale,
          seed: data.seed ?? request.seed,
        },
      };
    } catch (error) {
      clearTimeout(timeout);
      if ((error as Error).name === 'AbortError') {
        throw new Error(`Generation timed out after ${GENERATION_TIMEOUT / 1000}s`);
      }
      MessageBus.send('error', `Flux generation failed: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * List available models on the server
   */
  async listModels(server: InferenceServer): Promise<ModelRef[]> {
    const headers: Record<string, string> = {};
    if (server.authToken) {
      headers['Authorization'] = `Bearer ${server.authToken}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(`${server.endpoint}/models`, {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`Failed to list models: HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        models?: Array<{ id: string; name?: string; size?: number }>;
      };
      const models: ModelRef[] = (data.models || []).map((m) => ({
        id: m.id,
        name: m.name || m.id,
        capability: 'image' as InferenceCapability,
        size: m.size,
      }));

      return models;
    } catch (error) {
      clearTimeout(timeout);
      MessageBus.send('error', `Failed to list Flux models: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * Test connection to the server
   */
  async testConnection(server: InferenceServer): Promise<{ success: boolean; error?: string }> {
    const headers: Record<string, string> = {};
    if (server.authToken) {
      headers['Authorization'] = `Bearer ${server.authToken}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(`${server.endpoint}/health`, {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        return { success: false, error: `HTTP ${response.status}` };
      }

      const data = (await response.json()) as { status?: string; error?: string };
      if (data.status === 'ok' || data.status === 'healthy') {
        return { success: true };
      }
      return { success: false, error: data.error || 'Unknown status' };
    } catch (error) {
      clearTimeout(timeout);
      return { success: false, error: (error as Error).message };
    }
  }
}

// Singleton instance
let fluxAdapterInstance: FluxAdapter | null = null;

/**
 * Get the global Flux adapter instance
 */
export function getFluxAdapter(): FluxAdapter {
  if (!fluxAdapterInstance) {
    fluxAdapterInstance = new FluxAdapter();
  }
  return fluxAdapterInstance;
}
