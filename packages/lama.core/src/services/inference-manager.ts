/**
 * Inference Manager
 *
 * Unified entry point for all inference operations across capabilities
 * (text, image, audio, embedding). Routes requests to appropriate adapters
 * based on capability and server availability.
 *
 * Architecture:
 * - ServerRegistry: Tracks available inference servers
 * - AdapterRegistry (LLM): Routes text/embedding to Ollama/Anthropic/etc.
 * - ImageAdapterRegistry: Routes image generation to Flux/etc.
 * - InferenceManager: Orchestrates all of the above
 *
 * Usage:
 *   const manager = getInferenceManager();
 *
 *   // Text generation
 *   const text = await manager.generateText('Write a poem about cats');
 *
 *   // Image generation
 *   const image = await manager.generateImage('A cat wearing sunglasses');
 */

import { OEvent } from '@refinio/one.models-exp/lib/misc/OEvent.js';
import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';
import type {
  InferenceCapability,
  InferenceServer,
  ServerConfig,
  ImageGenerationRequest,
  ImageGenerationResult,
  ModelRef,
} from './inference-types.js';
import { getServerRegistry, ServerRegistry } from './server-registry.js';
import { probeServer, probeAllServers } from './server-discovery.js';
import { getImageAdapterRegistry, type ImageAdapterRegistry } from './llm-adapters/image-adapter-registry.js';
import { getAdapterRegistry, type LLMAdapterRegistry, type ChatMessage, type ChatOptions } from './llm-adapters/index.js';
import { getLLMRegistry, type LLMRegistry } from './llm-registry.js';
import type { LLM } from '@OneObjectInterfaces';

const MessageBus = createMessageBus('InferenceManager');

/**
 * Text generation request
 */
export interface TextGenerationRequest {
  /** The prompt or message to generate from */
  prompt: string;
  /** System prompt (optional) */
  systemPrompt?: string;
  /** Previous messages for context (optional) */
  messages?: ChatMessage[];
  /** Model ID to use (optional - uses best available) */
  modelId?: string;
  /** Server ID to use (optional - auto-selects) */
  serverId?: string;
  /** Generation options */
  options?: ChatOptions;
}

/**
 * Text generation result
 */
export interface TextGenerationResult {
  /** Generated text content */
  content: string;
  /** Model used */
  modelId: string;
  /** Server used */
  serverId: string;
  /** Thinking content (if model supports it) */
  thinking?: string;
  /** Token usage */
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

/**
 * Preferences for model/server selection
 */
export interface InferencePreferences {
  /** Prefer local/on-device inference */
  preferLocal?: boolean;
  /** Prefer specific server */
  preferServerId?: string;
  /** Prefer specific provider (ollama, anthropic, etc.) */
  preferProvider?: string;
  /** Required capabilities */
  requiredCapabilities?: InferenceCapability[];
}

/**
 * Inference Manager - Unified interface for all inference operations
 */
export class InferenceManager {
  private serverRegistry: ServerRegistry;
  private llmRegistry: LLMRegistry;
  private llmAdapters: LLMAdapterRegistry;
  private imageAdapters: ImageAdapterRegistry;

  /** Event: Inference started */
  onInferenceStart = new OEvent<(capability: InferenceCapability, serverId: string) => void>();
  /** Event: Inference completed */
  onInferenceComplete = new OEvent<(capability: InferenceCapability, serverId: string, durationMs: number) => void>();
  /** Event: Inference error */
  onInferenceError = new OEvent<(capability: InferenceCapability, serverId: string, error: Error) => void>();

  constructor(
    serverRegistry?: ServerRegistry,
    llmRegistry?: LLMRegistry,
    llmAdapters?: LLMAdapterRegistry,
    imageAdapters?: ImageAdapterRegistry
  ) {
    this.serverRegistry = serverRegistry ?? getServerRegistry();
    this.llmRegistry = llmRegistry ?? getLLMRegistry();
    this.llmAdapters = llmAdapters ?? getAdapterRegistry();
    this.imageAdapters = imageAdapters ?? getImageAdapterRegistry();
  }

  // ===========================================================================
  // Server Management
  // ===========================================================================

  /**
   * Register a new inference server
   */
  registerServer(config: ServerConfig): InferenceServer {
    return this.serverRegistry.register(config);
  }

  /**
   * Get all registered servers
   */
  getServers(): InferenceServer[] {
    return this.serverRegistry.getAll();
  }

  /**
   * Get servers with a specific capability
   */
  getServersByCapability(capability: InferenceCapability): InferenceServer[] {
    return this.serverRegistry.getByCapability(capability);
  }

  /**
   * Get online servers with a specific capability
   */
  getOnlineServers(capability: InferenceCapability): InferenceServer[] {
    return this.serverRegistry.getOnlineWithCapability(capability);
  }

  /**
   * Probe a server to check health and discover models
   */
  async probeServer(serverId: string): Promise<boolean> {
    const server = this.serverRegistry.get(serverId);
    if (!server) {
      MessageBus.send('warn', `Server not found: ${serverId}`);
      return false;
    }
    const result = await probeServer(server);
    this.serverRegistry.applyHealthCheck(serverId, result);
    return result.status === 'online';
  }

  /**
   * Probe all registered servers
   */
  async probeAllServers(): Promise<void> {
    await probeAllServers();
  }

  /**
   * Remove a server
   */
  removeServer(serverId: string): boolean {
    return this.serverRegistry.remove(serverId);
  }

  // ===========================================================================
  // Capability Queries
  // ===========================================================================

  /**
   * Check if a capability is available (has at least one online server)
   */
  hasCapability(capability: InferenceCapability): boolean {
    return this.serverRegistry.getOnlineWithCapability(capability).length > 0;
  }

  /**
   * Get all available capabilities
   */
  getAvailableCapabilities(): InferenceCapability[] {
    const capabilities = new Set<InferenceCapability>();
    for (const server of this.serverRegistry.getOnline()) {
      for (const cap of server.capabilities) {
        capabilities.add(cap);
      }
    }
    return Array.from(capabilities);
  }

  /**
   * Get tool definitions based on current supply
   * Only returns tools for capabilities that are actually available
   */
  getToolDefinitions(): Array<{
    name: string;
    description: string;
    params: Array<{ name: string; type: string; description: string; required: boolean }>;
    returns: string;
  }> {
    const tools: Array<{
      name: string;
      description: string;
      params: Array<{ name: string; type: string; description: string; required: boolean }>;
      returns: string;
    }> = [];

    // Only expose image generation if we have image capability
    if (this.hasCapability('image')) {
      tools.push({
        name: 'generateImage',
        description: 'Generate an image from a text description. Use when the user asks for a picture, image, illustration, or visual content.',
        params: [
          { name: 'prompt', type: 'string', description: 'Detailed description of the image to generate (15-40 words recommended)', required: true },
          { name: 'width', type: 'number', description: 'Image width in pixels (default: 1024)', required: false },
          { name: 'height', type: 'number', description: 'Image height in pixels (default: 1024)', required: false },
          { name: 'steps', type: 'number', description: 'Number of inference steps, more = higher quality (default: 4)', required: false }
        ],
        returns: 'Generated image data with base64 encoding'
      });
    }

    return tools;
  }

  /**
   * Get models for a capability
   */
  getModels(capability: InferenceCapability): ModelRef[] {
    const models: ModelRef[] = [];
    for (const server of this.serverRegistry.getOnlineWithCapability(capability)) {
      for (const model of server.models) {
        if (model.capability === capability) {
          models.push(model);
        }
      }
    }
    return models;
  }

  // ===========================================================================
  // Text Generation
  // ===========================================================================

  /**
   * Generate text from a prompt
   */
  async generateText(request: TextGenerationRequest): Promise<TextGenerationResult>;
  async generateText(prompt: string, options?: ChatOptions): Promise<TextGenerationResult>;
  async generateText(
    promptOrRequest: string | TextGenerationRequest,
    options?: ChatOptions
  ): Promise<TextGenerationResult> {
    // Normalize arguments
    const request: TextGenerationRequest =
      typeof promptOrRequest === 'string' ? { prompt: promptOrRequest, options } : promptOrRequest;

    // Find server and model
    const { server, llm } = await this.resolveTextModel(request.modelId, request.serverId);

    const startTime = Date.now();
    this.onInferenceStart.emit('text', server.id);

    try {
      // Build messages array
      const messages: ChatMessage[] = [];
      if (request.systemPrompt) {
        messages.push({ role: 'system', content: request.systemPrompt });
      }
      if (request.messages) {
        messages.push(...request.messages);
      }
      messages.push({ role: 'user', content: request.prompt });

      // Get adapter and execute
      const adapter = this.llmAdapters.getAdapter(llm);
      if (!adapter) {
        throw new Error(`No adapter found for model: ${llm.modelId}`);
      }

      const result = await adapter.chat(llm, messages, request.options);

      const durationMs = Date.now() - startTime;
      this.onInferenceComplete.emit('text', server.id, durationMs);
      MessageBus.send('debug', `Text generation completed in ${durationMs}ms`);

      return {
        content: result.content,
        modelId: llm.modelId || llm.name,
        serverId: server.id,
        thinking: result.thinking,
        usage: result.usage,
      };
    } catch (error) {
      this.onInferenceError.emit('text', server.id, error as Error);
      throw error;
    }
  }

  /**
   * Chat with streaming
   */
  async *streamText(request: TextGenerationRequest): AsyncGenerator<string, TextGenerationResult, unknown> {
    const { server, llm } = await this.resolveTextModel(request.modelId, request.serverId);

    const startTime = Date.now();
    this.onInferenceStart.emit('text', server.id);

    // Build messages
    const messages: ChatMessage[] = [];
    if (request.systemPrompt) {
      messages.push({ role: 'system', content: request.systemPrompt });
    }
    if (request.messages) {
      messages.push(...request.messages);
    }
    messages.push({ role: 'user', content: request.prompt });

    // Collect streamed content
    let fullContent = '';

    // Create streaming options
    const streamOptions: ChatOptions = {
      ...request.options,
      onStream: (chunk: string) => {
        fullContent += chunk;
      },
    };

    try {
      const adapter = this.llmAdapters.getAdapter(llm);
      if (!adapter) {
        throw new Error(`No adapter found for model: ${llm.modelId}`);
      }

      // Execute with streaming
      const resultPromise = adapter.chat(llm, messages, streamOptions);

      // Yield chunks as they arrive
      // Note: This is a simplified implementation - full streaming would need
      // a more sophisticated approach with async iterators from the adapter
      const result = await resultPromise;

      const durationMs = Date.now() - startTime;
      this.onInferenceComplete.emit('text', server.id, durationMs);

      return {
        content: result.content,
        modelId: llm.modelId || llm.name,
        serverId: server.id,
        thinking: result.thinking,
        usage: result.usage,
      };
    } catch (error) {
      this.onInferenceError.emit('text', server.id, error as Error);
      throw error;
    }
  }

  /**
   * Resolve a text model from modelId/serverId or find best available
   */
  private async resolveTextModel(
    modelId?: string,
    serverId?: string
  ): Promise<{ server: InferenceServer; llm: LLM }> {
    // If modelId specified, look it up in LLM registry
    if (modelId) {
      const llm = this.llmRegistry.get(modelId);
      if (llm) {
        // Find server for this LLM
        const server = serverId ? this.serverRegistry.get(serverId) : this.findServerForLLM(llm);
        if (!server) {
          throw new Error(`No server available for model: ${modelId}`);
        }
        return { server, llm };
      }
    }

    // If serverId specified, get first available model on that server
    if (serverId) {
      const server = this.serverRegistry.get(serverId);
      if (!server) {
        throw new Error(`Server not found: ${serverId}`);
      }
      const textModel = server.models.find((m) => m.capability === 'text');
      if (!textModel) {
        throw new Error(`No text model found on server: ${serverId}`);
      }
      const llm = this.llmRegistry.get(textModel.id);
      if (!llm) {
        throw new Error(`Model not in registry: ${textModel.id}`);
      }
      return { server, llm };
    }

    // Find best available text model
    const available = this.llmRegistry.getAvailable();
    if (available.length === 0) {
      throw new Error('No text models available');
    }

    // Prefer local/server over cloud
    const sorted = available.sort((a, b) => {
      const priority: Record<string, number> = { ondevice: 0, server: 1, cloud: 2 };
      const aPriority = priority[a.inferenceType || 'cloud'] ?? 2;
      const bPriority = priority[b.inferenceType || 'cloud'] ?? 2;
      return aPriority - bPriority;
    });

    const llm = sorted[0];
    const server = this.findServerForLLM(llm);
    if (!server) {
      throw new Error(`No server available for model: ${llm.modelId}`);
    }

    return { server, llm };
  }

  /**
   * Find a server that can run the given LLM
   */
  private findServerForLLM(llm: LLM): InferenceServer | null {
    // Try by server URL
    if (llm.server) {
      const servers = this.serverRegistry.getAll();
      const match = servers.find((s) => s.endpoint === llm.server);
      if (match && match.status === 'online') {
        return match;
      }
    }

    // Fall back to any online server with text capability
    const textServers = this.serverRegistry.getOnlineWithCapability('text');
    return textServers[0] ?? null;
  }

  // ===========================================================================
  // Image Generation
  // ===========================================================================

  /**
   * Generate an image from a text prompt
   */
  async generateImage(request: ImageGenerationRequest): Promise<ImageGenerationResult>;
  async generateImage(prompt: string, options?: Partial<ImageGenerationRequest>): Promise<ImageGenerationResult>;
  async generateImage(
    promptOrRequest: string | ImageGenerationRequest,
    options?: Partial<ImageGenerationRequest>
  ): Promise<ImageGenerationResult> {
    // Normalize arguments
    const request: ImageGenerationRequest =
      typeof promptOrRequest === 'string' ? { prompt: promptOrRequest, ...options } : promptOrRequest;

    // Find server with image capability
    const server = await this.resolveImageServer(request.modelId);

    const startTime = Date.now();
    this.onInferenceStart.emit('image', server.id);

    try {
      // Get adapter for this server
      const adapter = this.imageAdapters.getAdapter(server);
      if (!adapter) {
        throw new Error(`No image adapter found for server: ${server.id}`);
      }

      const result = await adapter.generateImage(server, request);

      const durationMs = Date.now() - startTime;
      this.onInferenceComplete.emit('image', server.id, durationMs);
      MessageBus.send('debug', `Image generation completed in ${durationMs}ms`);

      return result;
    } catch (error) {
      this.onInferenceError.emit('image', server.id, error as Error);
      throw error;
    }
  }

  /**
   * Resolve an image server from modelId or find best available
   */
  private async resolveImageServer(modelId?: string): Promise<InferenceServer> {
    // If modelId specified, find server with that model
    if (modelId) {
      const server = this.serverRegistry.findServerWithModel(modelId);
      if (server && server.status === 'online') {
        return server;
      }
    }

    // Find any online server with image capability
    const imageServers = this.serverRegistry.getOnlineWithCapability('image');
    if (imageServers.length === 0) {
      throw new Error('No image generation servers available');
    }

    return imageServers[0];
  }

  // ===========================================================================
  // Generic Inference
  // ===========================================================================

  /**
   * Route inference by capability
   */
  async infer(capability: 'text', request: TextGenerationRequest): Promise<TextGenerationResult>;
  async infer(capability: 'image', request: ImageGenerationRequest): Promise<ImageGenerationResult>;
  async infer(
    capability: InferenceCapability,
    request: TextGenerationRequest | ImageGenerationRequest
  ): Promise<TextGenerationResult | ImageGenerationResult> {
    switch (capability) {
      case 'text':
        return this.generateText(request as TextGenerationRequest);
      case 'image':
        return this.generateImage(request as ImageGenerationRequest);
      case 'audio':
        throw new Error('Audio inference not yet implemented');
      case 'embedding':
        throw new Error('Embedding inference not yet implemented');
      case 'video':
        throw new Error('Video inference not yet implemented');
      default:
        throw new Error(`Unknown capability: ${capability}`);
    }
  }

  // ===========================================================================
  // Status and Supply (Demand/Supply Pattern)
  // ===========================================================================

  /**
   * Get available supply - only what's actually online and usable
   *
   * Demand/Supply Pattern:
   * - Consumers DEMAND capabilities (text, image, etc.)
   * - Servers/models SUPPLY those capabilities
   * - This method returns current supply state
   */
  getSupply(): {
    capabilities: InferenceCapability[];
    servers: Array<{
      id: string;
      name: string;
      type: string;
      capabilities: InferenceCapability[];
      models: ModelRef[];
    }>;
    models: {
      text: Array<{ id: string; name: string; serverId: string }>;
      image: Array<{ id: string; name: string; serverId: string }>;
    };
  } {
    // Only online servers contribute to supply
    const onlineServers = this.serverRegistry.getOnline();

    // Collect available capabilities from online servers
    const capabilitySet = new Set<InferenceCapability>();
    for (const server of onlineServers) {
      for (const cap of server.capabilities) {
        capabilitySet.add(cap);
      }
    }

    // Also check LLM registry for text capabilities
    if (this.llmRegistry.getAvailable().length > 0) {
      capabilitySet.add('text');
    }

    // Build server supply list
    const servers = onlineServers.map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      capabilities: s.capabilities,
      models: s.models,
    }));

    // Build model lists by capability
    const textModels: Array<{ id: string; name: string; serverId: string }> = [];
    const imageModels: Array<{ id: string; name: string; serverId: string }> = [];

    // Text models from LLM registry
    for (const llm of this.llmRegistry.getAvailable()) {
      const serverId = this.findServerForLLM(llm)?.id ?? 'unknown';
      textModels.push({
        id: llm.modelId || llm.name,
        name: llm.name,
        serverId,
      });
    }

    // Image models from servers
    for (const server of onlineServers) {
      for (const model of server.models) {
        if (model.capability === 'image') {
          imageModels.push({
            id: model.id,
            name: model.name,
            serverId: server.id,
          });
        }
      }
    }

    return {
      capabilities: Array.from(capabilitySet),
      servers,
      models: {
        text: textModels,
        image: imageModels,
      },
    };
  }

  /**
   * Check if demand can be satisfied
   *
   * @param capability - The capability being demanded
   * @param modelId - Optional specific model being demanded
   * @returns Whether supply can satisfy the demand
   */
  canSatisfy(capability: InferenceCapability, modelId?: string): boolean {
    const supply = this.getSupply();

    // Check capability is available
    if (!supply.capabilities.includes(capability)) {
      return false;
    }

    // If specific model demanded, check it exists
    if (modelId) {
      if (capability === 'text') {
        return supply.models.text.some((m) => m.id === modelId);
      }
      if (capability === 'image') {
        return supply.models.image.some((m) => m.id === modelId);
      }
    }

    return true;
  }

  /**
   * Get human-readable status (for UI)
   */
  getStatus(): string {
    const supply = this.getSupply();

    if (supply.servers.length === 0) {
      return 'No inference servers available';
    }

    const parts: string[] = [];
    if (supply.capabilities.includes('text')) {
      parts.push(`${supply.models.text.length} text model(s)`);
    }
    if (supply.capabilities.includes('image')) {
      parts.push(`${supply.models.image.length} image model(s)`);
    }

    return `${supply.servers.length} server(s) online: ${parts.join(', ')}`;
  }
}

// =============================================================================
// Singleton and Convenience Functions
// =============================================================================

let managerInstance: InferenceManager | null = null;

/**
 * Get the global InferenceManager instance
 */
export function getInferenceManager(): InferenceManager {
  if (!managerInstance) {
    managerInstance = new InferenceManager();
  }
  return managerInstance;
}

/**
 * Generate text (convenience function)
 */
export async function generateText(prompt: string, options?: ChatOptions): Promise<TextGenerationResult> {
  return getInferenceManager().generateText(prompt, options);
}

/**
 * Generate image (convenience function)
 */
export async function generateImage(
  prompt: string,
  options?: Partial<ImageGenerationRequest>
): Promise<ImageGenerationResult> {
  return getInferenceManager().generateImage(prompt, options);
}

/**
 * Check if a capability is available (convenience function)
 */
export function hasCapability(capability: InferenceCapability): boolean {
  return getInferenceManager().hasCapability(capability);
}
