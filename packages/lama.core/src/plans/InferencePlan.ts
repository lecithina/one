/**
 * Inference Plan
 *
 * Exposes image generation and inference capabilities as an AI tool.
 * Wraps the InferenceManager from lama.core to provide:
 * - Image generation from text prompts
 * - Server management (add, remove, probe)
 * - Supply/capability queries
 *
 * Tool names exposed via PlanRegistry:
 * - inference:generateImage
 * - inference:getSupply
 * - inference:getServers
 * - inference:addServer
 * - inference:removeServer
 * - inference:probeServer
 */

import { getInferenceManager } from '../services/index.js';
import type {
  ImageGenerationRequest,
  ImageGenerationResult,
  ServerConfig,
  InferenceServer,
} from '../services/inference-types.js';

/**
 * Inference Plan
 *
 * AI tool for image generation and inference server management
 */
export class InferencePlan {
  /**
   * Generate an image from a text prompt
   *
   * @param request - Image generation parameters
   * @returns Generated image(s) with metadata
   */
  async generateImage(request: ImageGenerationRequest): Promise<ImageGenerationResult> {
    const manager = getInferenceManager();
    return manager.generateImage(request);
  }

  /**
   * Get available inference supply (online servers, capabilities, models)
   *
   * Returns what's currently available for inference:
   * - capabilities: ['text', 'image', etc.]
   * - servers: Online servers with their models
   * - models: Available models by capability
   */
  async getSupply() {
    const manager = getInferenceManager();
    return manager.getSupply();
  }

  /**
   * List all registered inference servers
   *
   * Returns all servers (online and offline)
   */
  async getServers(): Promise<InferenceServer[]> {
    const manager = getInferenceManager();
    return manager.getServers();
  }

  /**
   * Add a new inference server
   *
   * @param config - Server configuration (id, name, endpoint, type, capabilities)
   * @returns The registered server info
   */
  async addServer(config: ServerConfig): Promise<InferenceServer> {
    const manager = getInferenceManager();
    return manager.registerServer(config);
  }

  /**
   * Remove an inference server
   *
   * @param params - Server identification
   * @returns Whether the server was removed
   */
  async removeServer(params: { id: string }): Promise<{ removed: boolean }> {
    const manager = getInferenceManager();
    const removed = manager.removeServer(params.id);
    return { removed };
  }

  /**
   * Probe a server to check health and discover models
   *
   * @param params - Server identification
   * @returns Whether the server is online
   */
  async probeServer(params: { id: string }): Promise<{ online: boolean }> {
    const manager = getInferenceManager();
    const online = await manager.probeServer(params.id);
    return { online };
  }
}
