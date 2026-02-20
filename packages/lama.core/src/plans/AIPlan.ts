/**
 * AI Plan (Pure Business Logic)
 *
 * Transport-agnostic plan for AI operations.
 * Can be used from any transport: Electron IPC, HTTP, MCP, headless.
 *
 * All business logic lives here. Platform adapters (ai.ts in lama.cube)
 * are thin wrappers that inject platform-specific callbacks (streaming, progress).
 */

import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { Topic } from '@refinio/one.models-exp/lib/recipes/ChatRecipes.js';
import { storeVersionedObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { AICreationService } from '../services/AICreateService.js';
import { CreationContextCollector, type CreationContextProvider } from '../services/CreateContextCollector.js';

// Request/Response types
export interface ChatRequest {
  messages: Array<{ role: string; content: string }>;
  modelId?: string;
  stream?: boolean;
  topicId?: string;
}

export interface ChatResponse {
  success: boolean;
  data?: {
    response: string;
    modelId: string;
    streamed?: boolean;
  };
  error?: string;
}

export interface GetModelsRequest {
  // No parameters
}

export interface GetModelsResponse {
  success: boolean;
  data?: {
    models: Array<{
      id: string;
      name: string;
      provider: string;
      isLoaded: boolean;
      isDefault: boolean;
    }>;
    defaultModelId: string | null;
  };
  error?: string;
}

export interface SetDefaultModelRequest {
  modelId: string;
}

export interface SetDefaultModelResponse {
  success: boolean;
  modelId?: string;
  modelName?: string;
  error?: string;
}

export interface SetApiKeyRequest {
  provider: string;
  apiKey: string;
}

export interface SetApiKeyResponse {
  success: boolean;
  data?: { provider: string };
  error?: string;
}

export interface GetToolsRequest {
  // No parameters
}

export interface GetToolsResponse {
  success: boolean;
  data?: {
    tools: any[];
    count: number;
  };
  error?: string;
}

export interface ExecuteToolRequest {
  toolName: string;
  parameters: any;
}

export interface ExecuteToolResponse {
  success: boolean;
  data?: any;
  error?: string;
}

export interface InitializeLLMRequest {
  // No parameters
}

export interface InitializeLLMResponse {
  success: boolean;
  data?: {
    initialized: boolean;
    modelCount: number;
    toolCount: number;
  };
  error?: string;
}

export interface DebugToolsRequest {
  // No parameters
}

export interface DebugToolsResponse {
  success: boolean;
  data?: any;
  error?: string;
}

export interface GetOrCreateContactRequest {
  modelId: string;
}

export interface GetOrCreateContactResponse {
  success: boolean;
  data?: {
    personId: string;
    modelId: string;
  };
  error?: string;
}

export interface TestApiKeyRequest {
  provider: string;
  apiKey: string;
}

export interface TestApiKeyResponse {
  success: boolean;
  data?: { valid: boolean };
  error?: string;
}

export interface GetDefaultModelRequest {
  // No parameters
}

export interface GetDefaultModelResponse {
  success: boolean;
  model?: string;
  error?: string;
}

export interface EnsureDefaultChatsRequest {
  // No parameters
}

export interface EnsureDefaultChatsResponse {
  success: boolean;
  message?: string;
  error?: string;
}

export interface DiscoverClaudeModelsRequest {
  apiKey?: string;
}

export interface DiscoverClaudeModelsResponse {
  success: boolean;
  data?: {
    models: any[];
    count: number;
  };
  error?: string;
}

export interface StopStreamingRequest {
  topicId: string;
}

export interface GetActiveStreamRequest {
  topicId: string;
}

export interface DiscoverOllamaModelsRequest {
  serverUrl?: string;
}

export interface SetAISettingsRequest {
  topicId: string;
  aiPersonId: string;
  setting: 'analyse' | 'respond' | 'ignore';
  enabled: boolean;
}

export interface GenerateAINameRequest {
  modelId: string;
  provider?: string;
}

export interface GenerateAINameResponse {
  success: boolean;
  data?: {
    name: string;
    email: string;
    creationContext?: {
      device: string;
      locale: string;
      time: number;
      app: string;
      creationStory?: string;
    };
  };
  error?: string;
}

/**
 * Platform-injected callback to get API key for a provider.
 * In lama.cube: reads from UserSettingsManager (Electron keychain).
 * In headless: reads from environment variables.
 */
export type GetApiKeyFn = (provider: string) => Promise<string | null>;

/**
 * Platform-injected callback to set API key for a provider.
 */
export type SetApiKeyFn = (provider: string, apiKey: string) => Promise<void>;

/**
 * Platform-injected provider for local on-device models (Electron-specific).
 * Returns installed model list and loaded status.
 */
export interface LocalModelProvider {
  listTextGenModels(): Promise<any[]>;
  getTextGenStatus(): Promise<{ modelId: string | null }>;
}

/**
 * Platform-injected callback to emit AI creation progress to UI.
 */
export type ProgressEmitterFn = (step: number, total: number, message: string, name?: string) => void;

/**
 * AIPlan - Pure business logic for AI operations
 */
export class AIPlan {
  static get name(): string { return 'AI'; }
  static get description(): string { return 'Manages AI chat, models, tools, and API keys'; }
  static get version(): string { return '1.0.0'; }

  // Core deps (set via constructor or setModels)
  private llmManager: any = null;
  private nodeOneCore: any = null;
  private aiAssistantModel: any = null;
  private topicModel: TopicModel | null = null;
  private stateManager: any = null;

  // Extended deps (set via setModels)
  private mcpManager: any = null;
  private settingsPlan: any = null;
  private getApiKey: GetApiKeyFn | null = null;
  private setApiKeyFn: SetApiKeyFn | null = null;
  private localModelProvider: LocalModelProvider | null = null;
  private progressEmitter: ProgressEmitterFn | null = null;
  private contextProvider: CreationContextProvider | null = null;

  constructor(nodeOneCore?: any) {
    this.nodeOneCore = nodeOneCore || null;
  }

  /**
   * Set models and platform dependencies after initialization.
   * Called by AIModule.initTopicAnalysis() once all deps are ready.
   */
  setModels(
    llmManager: any,
    aiAssistantModel: any,
    topicModel: TopicModel,
    nodeOneCore?: any,
    stateManager?: any,
    extended?: {
      mcpManager?: any;
      settingsPlan?: any;
      getApiKey?: GetApiKeyFn;
      setApiKeyFn?: SetApiKeyFn;
      localModelProvider?: LocalModelProvider;
      progressEmitter?: ProgressEmitterFn;
      contextProvider?: CreationContextProvider;
    }
  ): void {
    this.llmManager = llmManager;
    this.aiAssistantModel = aiAssistantModel;
    this.topicModel = topicModel;
    if (nodeOneCore) this.nodeOneCore = nodeOneCore;
    if (stateManager) this.stateManager = stateManager;

    // Extended deps
    if (extended) {
      if (extended.mcpManager) this.mcpManager = extended.mcpManager;
      if (extended.settingsPlan) this.settingsPlan = extended.settingsPlan;
      if (extended.getApiKey) this.getApiKey = extended.getApiKey;
      if (extended.setApiKeyFn) this.setApiKeyFn = extended.setApiKeyFn;
      if (extended.localModelProvider) this.localModelProvider = extended.localModelProvider;
      if (extended.progressEmitter) this.progressEmitter = extended.progressEmitter;
      if (extended.contextProvider) this.contextProvider = extended.contextProvider;
    }
  }

  /**
   * Chat with AI.
   * Uses llmManager.chat() directly (not chatWithAnalysis — that's the old path).
   * API key injection for Claude models uses platform-injected getApiKey.
   *
   * @param request - Chat request with messages, modelId, stream flag, topicId
   * @param onStream - Optional streaming callback (platform provides this)
   */
  async chat(
    request: ChatRequest,
    onStream?: (chunk: string, topicId?: string) => void
  ): Promise<ChatResponse> {
    console.log('[AIPlan] Chat request:', request.messages?.length || 0, 'messages, model:', request.modelId, 'stream:', request.stream);

    try {
      if (!this.llmManager) {
        return { success: false, error: 'LLM Manager not initialized' };
      }

      if (!request.modelId) {
        return { success: false, error: 'Model ID is required' };
      }

      // Build options object
      const options: any = {};

      if (request.stream && onStream) {
        options.onStream = (chunk: string) => {
          onStream(chunk, request.topicId);
        };
      }

      // Inject API key for Claude models
      if (request.modelId.startsWith('claude:') && this.getApiKey) {
        try {
          const apiKey = await this.getApiKey('anthropic');
          if (apiKey) {
            options.apiKey = apiKey;
          } else {
            return { success: false, error: 'Claude API key not configured. Please add your Anthropic API key in settings.' };
          }
        } catch (error: any) {
          console.error('[AIPlan] Failed to retrieve Claude API key:', error);
          return { success: false, error: 'Failed to retrieve API key from settings' };
        }
      }

      const response = await this.llmManager.chat(request.messages, request.modelId, options);

      return {
        success: true,
        data: {
          response: response,
          modelId: request.modelId,
          streamed: request.stream
        }
      };
    } catch (error) {
      console.error('[AIPlan] Chat error:', error);
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Get available AI models (cloud/server + local on-device).
   * Auto-discovers Ollama and Claude models before returning.
   * Merges local on-device models from platform-injected localModelProvider.
   */
  async getModels(_request: GetModelsRequest): Promise<GetModelsResponse> {
    try {
      if (!this.llmManager) {
        return { success: false, error: 'LLM Manager not initialized', data: { models: [], defaultModelId: null } };
      }

      // Auto-discover Ollama models
      try {
        await this.llmManager.discoverOllamaModels();
      } catch (err: any) {
        console.log('[AIPlan] getModels: Ollama discovery failed:', err.message);
      }

      // Auto-discover Claude models if API key is available
      if (this.getApiKey) {
        try {
          const apiKey = await this.getApiKey('anthropic');
          if (apiKey) {
            await this.llmManager.discoverClaudeModels(apiKey);
          }
        } catch (err: any) {
          console.log('[AIPlan] getModels: Claude discovery skipped:', err.message);
        }
      }

      // Get local text-gen models if localModelProvider is available
      let localModels: any[] = [];
      let loadedModelId: string | null = null;
      if (this.localModelProvider) {
        try {
          localModels = await this.localModelProvider.listTextGenModels();
          const status = await this.localModelProvider.getTextGenStatus();
          loadedModelId = status.modelId;
        } catch (err: any) {
          console.log('[AIPlan] getModels: local model listing failed:', err.message);
        }
      }

      const localModelIds = new Set(localModels.map(m => m.id));

      const allModelsFromStorage = await this.llmManager.getAvailableModels();

      // Filter out on-device models from storage — we get them fresh from localModelProvider.
      // This prevents duplicates since local models are also stored in ONE.core.
      const cloudAndServerModels = allModelsFromStorage.filter((m: any) =>
        m.inferenceType !== 'ondevice' &&
        m.modelType !== 'ondevice' &&
        m.provider !== 'local-onnx' &&
        m.provider !== 'onnx' &&
        m.provider !== 'transformers' &&
        !localModelIds.has(m.id)
      );

      // Filter to only available (installed/ready/loaded) local models
      const availableLocalModels = localModels.filter(m =>
        m.status === 'installed' || m.status === 'ready' || m.id === loadedModelId
      );

      // Map local models to common format
      const localModelsFormatted = availableLocalModels.map(m => ({
        id: m.id,
        name: m.name,
        description: `On-device ${m.familyName || 'ONNX'} model`,
        provider: 'local-onnx',
        server: 'local',
        inferenceType: 'ondevice' as const,
        modelType: 'ondevice' as const,
        capabilities: ['chat', 'text-generation'],
        contextLength: m.contextLength || 2048,
        maxTokens: m.contextLength || 2048,
        size: m.sizeBytes || 0,
        isLoaded: m.id === loadedModelId,
        isDefault: false
      }));

      const allModels = [
        ...localModelsFormatted,
        ...cloudAndServerModels.map((m: any) => ({
          id: m.id,
          name: m.name,
          description: m.description || '',
          provider: m.provider,
          server: m.server || '',
          inferenceType: m.inferenceType || 'cloud',
          modelType: m.modelType || 'unknown',
          capabilities: m.capabilities || [],
          contextLength: m.contextLength || 0,
          maxTokens: m.maxTokens || 0,
          size: m.size || 0,
          isLoaded: m.isLoaded || false,
          isDefault: m.isDefault || false
        }))
      ];

      return {
        success: true,
        data: {
          models: allModels,
          defaultModelId: null
        }
      };
    } catch (error) {
      console.error('[AIPlan] Get models error:', error);
      return { success: false, error: (error as Error).message, data: { models: [], defaultModelId: null } };
    }
  }

  /**
   * Set default AI model
   */
  async setDefaultModel(
    request: SetDefaultModelRequest,
    eventSender?: { getAllWindows: () => Array<{ webContents: { send: (channel: string, data: any) => void } }> }
  ): Promise<SetDefaultModelResponse> {
    console.log('[AIPlan] ==========================================');
    console.log('[AIPlan] SET DEFAULT MODEL CALLED');
    console.log('[AIPlan] Model ID:', request.modelId);
    console.log('[AIPlan] ==========================================');

    try {
      if (!this.llmManager) {
        return { success: false, error: 'LLM Manager not initialized' };
      }

      if (!(this.llmManager as any).isInitialized) {
        await (this.llmManager as any).init();
      }

      const model = (this.llmManager as any).getModel(request.modelId);
      if (!model) {
        throw new Error(`Model ${request.modelId} not found`);
      }

      // AI Assistant is the single source of truth for default model
      console.log('[AIPlan] Creating AI contact for newly selected model:', request.modelId);
      await this.nodeOneCore.aiAssistantModel.createAIContact(request.modelId, model.name);

      // Set default model through AI Assistant
      await this.nodeOneCore.aiAssistantModel.setDefaultModel(request.modelId);

      // Don't create chats here - wait for user to navigate to chat view
      console.log('[AIPlan] Model set successfully, chats will be created when accessed');

      // Notify all windows that the model has changed
      if (eventSender) {
        eventSender.getAllWindows().forEach(window => {
          window.webContents.send('ai:defaultModelChanged', { modelId: request.modelId, modelName: model.name });
        });
      }

      return {
        success: true,
        modelId: request.modelId,
        modelName: model.name
      };
    } catch (error) {
      console.error('[AIPlan] Set default model error:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Set API key for a provider
   * DEPRECATED: Use 'settings:setApiKey' instead for proper UserSettings integration.
   * Delegates to platform-injected setApiKeyFn for backward compatibility.
   */
  async setApiKey(request: SetApiKeyRequest): Promise<SetApiKeyResponse> {
    console.log('[AIPlan] Set API key for:', request.provider);

    try {
      if (this.setApiKeyFn) {
        await this.setApiKeyFn(request.provider, request.apiKey);
      } else {
        throw new Error('setApiKey callback not configured - use settings:setApiKey instead');
      }

      return {
        success: true,
        data: { provider: request.provider }
      };
    } catch (error) {
      console.error('[AIPlan] Set API key error:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Get available MCP tools
   */
  async getTools(_request: GetToolsRequest): Promise<GetToolsResponse> {
    console.log('[AIPlan] Get MCP tools request');

    try {
      if (!this.llmManager) {
        return {
          success: false,
          error: 'LLM Manager not initialized',
          data: { tools: [], count: 0 }
        };
      }

      if (!(this.llmManager as any).isInitialized) {
        await (this.llmManager as any).init();
      }

      const tools = Array.from((this.llmManager as any).mcpTools.values());

      return {
        success: true,
        data: {
          tools,
          count: tools.length
        }
      };
    } catch (error) {
      console.error('[AIPlan] Get tools error:', error);
      return {
        success: false,
        error: (error as Error).message,
        data: {
          tools: [],
          count: 0
        }
      };
    }
  }

  /**
   * Execute an MCP tool
   */
  async executeTool(request: ExecuteToolRequest): Promise<ExecuteToolResponse> {
    console.log('[AIPlan] Execute tool:', request.toolName);

    try {
      if (!this.mcpManager) {
        return { success: false, error: 'MCP Manager not initialized' };
      }

      const result = await this.mcpManager.executeTool(request.toolName, request.parameters, {});
      return { success: true, data: result };
    } catch (error) {
      console.error('[AIPlan] Tool execution error:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Initialize LLM manager
   */
  async initializeLLM(_request: InitializeLLMRequest): Promise<InitializeLLMResponse> {
    console.log('[AIPlan] Initialize LLM request');

    try {
      if (!this.llmManager) {
        return { success: false, error: 'LLM Manager not initialized' };
      }

      if ((this.llmManager as any).isInitialized) {
        return {
          success: true,
          data: {
            initialized: true,
            modelCount: (this.llmManager as any).models.size,
            toolCount: (this.llmManager as any).mcpTools.size
          }
        };
      }

      await (this.llmManager as any).init();

      return {
        success: true,
        data: {
          initialized: true,
          modelCount: (this.llmManager as any).models.size,
          toolCount: (this.llmManager as any).mcpTools.size
        }
      };
    } catch (error) {
      console.error('[AIPlan] Initialize error:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Debug MCP tools registration
   */
  async debugTools(_request: DebugToolsRequest): Promise<DebugToolsResponse> {
    console.log('[AIPlan] Debug tools request');

    try {
      if (!this.llmManager) {
        return { success: false, error: 'LLM Manager not initialized' };
      }

      const debugInfo = (this.llmManager as any).debugToolsState();
      return {
        success: true,
        data: debugInfo
      };
    } catch (error) {
      console.error('[AIPlan] Debug tools error:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Get or create AI contact for a model
   */
  async getOrCreateContact(
    request: GetOrCreateContactRequest,
    eventSender?: { getAllWindows: () => Array<{ webContents: { send: (channel: string) => void } }> }
  ): Promise<GetOrCreateContactResponse> {
    console.log('[AIPlan] Get or create AI contact for model:', request.modelId);

    try {
      // Use the nodeOneCore instance
      if (!this.nodeOneCore || !this.nodeOneCore.aiAssistantModel) {
        throw new Error('AI system not initialized');
      }

      // Ensure the AI contact exists for this model
      const personId = await this.nodeOneCore.aiAssistantModel.ensureAIContactForModel(request.modelId);

      if (!personId) {
        throw new Error(`Failed to create AI contact for model ${request.modelId}`);
      }

      // Emit contacts:updated event to notify UI
      if (eventSender) {
        eventSender.getAllWindows().forEach(window => {
          window.webContents.send('contacts:updated');
        });
        console.log('[AIPlan] Emitted contacts:updated event after creating AI contact');
      }

      return {
        success: true,
        data: {
          personId: personId.toString(),
          modelId: request.modelId
        }
      };
    } catch (error) {
      console.error('[AIPlan] Get/create AI contact error:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Test an API key with the provider
   * TODO: Implement real API key testing per provider
   */
  async testApiKey(_request: TestApiKeyRequest): Promise<TestApiKeyResponse> {
    // Stub - returns true for now (matches ai.ts behavior)
    return { success: true, data: { valid: true } };
  }

  /**
   * Get the default model ID from AI settings.
   * Returns null if model is not available (e.g., Claude without API key).
   *
   * Validation chain:
   * 1. Get from AIAssistantModel (loads from SettingsPlan if needed)
   * 2. Fallback: read directly from SettingsPlan
   * 3. Verify AI Persons exist for this model (authoritative check)
   * 4. If no AI Persons, check if model is available in llmManager
   */
  async getDefaultModel(): Promise<GetDefaultModelResponse> {
    try {
      const aiAssistant = this.aiAssistantModel || this.nodeOneCore?.aiAssistantModel;
      let modelId: string | null = null;

      // Get from AIAssistantModel which loads from SettingsPlan
      if (aiAssistant?.getDefaultModel) {
        const model = await aiAssistant.getDefaultModel();
        if (model) {
          modelId = typeof model === 'string' ? model : model.id;
        }
      }

      // Fallback: Read directly from SettingsPlan if aiAssistantModel not available
      if (!modelId && (this.settingsPlan || this.nodeOneCore?.settingsPlan)) {
        const sp = this.settingsPlan || this.nodeOneCore.settingsPlan;
        const response = await sp.getSection({ moduleId: 'ai' });
        if (response.values?.defaultModelId) {
          console.log('[AIPlan] getDefaultModel fallback - found modelId:', response.values.defaultModelId);
          modelId = response.values.defaultModelId;
        }
      }

      // Verify AI Persons exist — this is the authoritative check.
      // If AI Persons exist for this model, trust the persistence (model may not be
      // in llmManager yet during early init, e.g., Ollama discovery hasn't completed)
      if (modelId && aiAssistant) {
        if (aiAssistant.getAIManager) {
          const allAIs = aiAssistant.getAIManager().getAllAIs();
          const hasAIForModel = allAIs.some((ai: any) => ai.modelId === modelId && ai.active);

          if (hasAIForModel) {
            console.log(`[AIPlan] getDefaultModel: AI Persons exist for ${modelId}, returning modelId`);
            return { success: true, model: modelId };
          }

          if (!allAIs || allAIs.length === 0) {
            // After "delete all data", settings may have stale modelId but no AI Person
            console.log(`[AIPlan] getDefaultModel: no AI Persons exist, returning null`);
            return { success: true, model: undefined };
          }
        }

        // No AI Persons for this specific model — check if model is available
        if (this.llmManager) {
          const availableModels = await this.llmManager.getAvailableModels();
          const modelExists = availableModels.some((m: any) => m.id === modelId || m.modelId === modelId);
          if (!modelExists) {
            console.log(`[AIPlan] getDefaultModel: stored model ${modelId} not available and no AI Persons for it, returning null`);
            return { success: true, model: undefined };
          }
        }
      }

      return {
        success: true,
        model: modelId || undefined
      };
    } catch (error) {
      console.error('[AIPlan] Error getting default model:', error);
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Ensure default AI chats exist when user navigates to chat view
   * This is called lazily when the chat view is accessed, not during model selection
   * DELEGATES to AIAssistantModel - we do NOT create chats here
   */
  async ensureDefaultChats(_request: EnsureDefaultChatsRequest): Promise<EnsureDefaultChatsResponse> {
    try {
      if (!this.nodeOneCore?.initialized) {
        console.log('[AIPlan] Node not initialized');
        return { success: false, error: 'Node not initialized' };
      }

      if (!this.nodeOneCore.aiAssistantModel) {
        console.log('[AIPlan] AIAssistantModel not initialized');
        return { success: false, error: 'AIAssistantModel not initialized' };
      }

      // DELEGATE to AIAssistantModel - it owns default chat creation
      console.log('[AIPlan] Delegating default chat creation to AIAssistantModel');
      await this.nodeOneCore.aiAssistantModel.ensureDefaultChats();

      return {
        success: true,
        message: 'Default chats ensured by AIAssistantModel'
      };
    } catch (error) {
      console.error('[AIPlan] Ensure default chats error:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Discover Claude models from Anthropic API.
   * If no API key in request, falls back to platform-injected getApiKey.
   */
  async discoverClaudeModels(
    request: DiscoverClaudeModelsRequest
  ): Promise<DiscoverClaudeModelsResponse> {
    console.log('[AIPlan] Discovering Claude models from API...');

    try {
      if (!this.llmManager) {
        return { success: false, error: 'LLM Manager not initialized' };
      }

      let apiKey = request.apiKey;

      // If no API key provided, try platform-injected getApiKey
      if (!apiKey && this.getApiKey) {
        try {
          apiKey = await this.getApiKey('anthropic') || undefined;
        } catch (error) {
          console.log('[AIPlan] No stored API key found for anthropic');
        }
      }

      // Pass API key to discover models (may be undefined — llmManager handles that)
      await this.llmManager.discoverClaudeModels(apiKey);

      // Get discovered Claude models to return to UI
      const allModels = await this.llmManager.getAvailableModels();
      const claudeModels = allModels.filter((m: any) => m.provider === 'anthropic');

      console.log(`[AIPlan] Discovered ${claudeModels.length} Claude models`);

      return {
        success: true,
        data: {
          models: claudeModels,
          count: claudeModels.length
        }
      };
    } catch (error) {
      console.error('[AIPlan] Discover Claude models error:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Generate AI name on first launch.
   * Uses AICreationService to generate a unique name from LLM inference.
   *
   * @param request - modelId to use for generation
   * @returns Generated name, email, and creation context
   */
  async generateAIName(request: GenerateAINameRequest): Promise<GenerateAINameResponse> {
    const t0 = performance.now();
    console.log(`[AIPlan] generateAIName START - model: ${request.modelId}`);

    if (!request.modelId) {
      return { success: false, error: 'modelId is required - cannot generate name without selecting a model' };
    }

    // Progress: Step 1 - Connecting to model
    this.progressEmitter?.(1, 5, 'Connecting to model...');

    try {
      // Collect context (device, locale, time) using platform-injected contextProvider
      const contextProvider = this.contextProvider;
      if (!contextProvider) {
        return { success: false, error: 'Context provider not configured' };
      }

      const t1 = performance.now();
      const contextCollector = new CreationContextCollector(contextProvider);
      const context = await contextCollector.collect();
      console.log(`[AIPlan] Context collected: ${(performance.now() - t1).toFixed(0)}ms`);

      // On-device inference models
      const isOnDeviceModel = request.modelId.startsWith('granite-');

      // Create service with llmManager chat wrapper
      let thinkingStarted = false;
      let generatingStarted = false;
      let activeTimer: ReturnType<typeof setInterval> | null = null;
      const clearTimer = () => { if (activeTimer) { clearInterval(activeTimer); activeTimer = null; } };

      const creationService = new AICreationService(async (messages, reqModelId) => {
        let response: string;
        const tLLM = performance.now();

        // Progress: Step 2 - Loading model
        this.progressEmitter?.(2, 5, 'Loading model...');
        activeTimer = setInterval(() => {
          const elapsed = Math.round((performance.now() - tLLM) / 1000);
          this.progressEmitter?.(2, 5, `Loading model... (${elapsed}s)`);
        }, 3000);

        const streamCallbacks = {
          disableTools: true,
          onStream: (_token: string) => {
            if (!generatingStarted) {
              generatingStarted = true;
              clearTimer();
              this.progressEmitter?.(2, 5, 'Generating name...');
            }
          },
          onThinkingStream: (_thinking: string) => {
            if (!thinkingStarted) {
              thinkingStarted = true;
              clearTimer();
              const thinkingStart = performance.now();
              this.progressEmitter?.(2, 5, 'Thinking...');
              activeTimer = setInterval(() => {
                const elapsed = Math.round((performance.now() - thinkingStart) / 1000);
                this.progressEmitter?.(2, 5, `Thinking... (${elapsed}s)`);
              }, 3000);
            }
          }
        };

        try {
          if (isOnDeviceModel && this.llmManager.chatLocalDirect) {
            response = await this.llmManager.chatLocalDirect(reqModelId, messages, { ...streamCallbacks, maxTokens: 2048 });
          } else {
            const result = await this.llmManager.chat(messages, reqModelId, { ...streamCallbacks, maxTokens: 2048, num_ctx: 2048 });
            if (typeof result === 'string') {
              response = result;
            } else if (result && typeof result === 'object') {
              const r = result as { content?: string; thinking?: string };
              response = [r.content, r.thinking].filter(Boolean).join('\n');
            } else {
              response = JSON.stringify(result);
            }
          }
        } finally {
          clearTimer();
        }

        console.log(`[AIPlan] LLM inference: ${(performance.now() - tLLM).toFixed(0)}ms`);
        return response;
      });

      // Generate name
      const t2 = performance.now();
      const result = await creationService.generateName(context, request.modelId);
      console.log(`[AIPlan] creationService.generateName: ${(performance.now() - t2).toFixed(0)}ms`);

      // Progress: Update with generated name
      this.progressEmitter?.(2, 5, 'Name generated!', result.name);

      console.log(`[AIPlan] generateAIName TOTAL: ${(performance.now() - t0).toFixed(0)}ms - name: ${result.name}`);

      return {
        success: true,
        data: {
          name: result.name,
          email: result.email,
          creationContext: result.creationContext
        }
      };
    } catch (error: any) {
      console.error('[AIPlan] Name generation failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Set AI settings for a specific AI participant in a topic.
   * Updates Topic.aiParticipants with the new setting value.
   */
  async setAISettings(request: SetAISettingsRequest): Promise<{ success: boolean; error?: string }> {
    try {
      console.log(`[AIPlan] setAISettings: topicId=${request.topicId}, aiPersonId=${request.aiPersonId.substring(0, 8)}..., ${request.setting}=${request.enabled}`);

      const topicModel = this.topicModel || this.nodeOneCore?.topicModel;
      if (!topicModel) {
        return { success: false, error: 'TopicModel not initialized' };
      }

      // Find the topic
      const topic = await topicModel.findTopic(request.topicId as SHA256IdHash<Topic>);
      if (!topic) {
        return { success: false, error: `Topic not found: ${request.topicId}` };
      }

      // Initialize aiParticipants if it doesn't exist
      if (!topic.aiParticipants) {
        topic.aiParticipants = new Map();
      }

      // Get or create settings for this AI participant
      let aiSettings = topic.aiParticipants.get(request.aiPersonId as SHA256IdHash<Person>);
      if (!aiSettings) {
        aiSettings = {
          analyse: true,
          respond: false,
          ignore: false,
          joinedAt: Date.now()
        };
      }

      // Update the specific setting
      aiSettings[request.setting] = request.enabled;
      topic.aiParticipants.set(request.aiPersonId as SHA256IdHash<Person>, aiSettings);

      // Store updated topic as new version
      await storeVersionedObject({
        $type$: 'Topic',
        participants: topic.participants,
        originalName: topic.originalName,
        channel: topic.channel,
        displayName: topic.displayName,
        aiParticipants: topic.aiParticipants
      });

      console.log(`[AIPlan] AI settings updated: ${request.setting}=${request.enabled} for AI ${request.aiPersonId.substring(0, 8)}... in topic ${request.topicId.substring(0, 8)}...`);
      return { success: true };
    } catch (error) {
      console.error('[AIPlan] setAISettings error:', error);
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Stop streaming for a specific topic
   */
  async stopStreaming(request: StopStreamingRequest): Promise<{ success: boolean; cancelled?: boolean; error?: string }> {
    try {
      if (!this.llmManager) {
        return { success: false, error: 'LLM Manager not initialized' };
      }
      const cancelled = this.llmManager.stopStreaming(request.topicId);
      return { success: true, cancelled };
    } catch (error) {
      console.error('[AIPlan] stopStreaming error:', error);
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Get active stream state for a topic (used to restore UI on navigation)
   * Returns the current accumulated content if streaming is in progress
   */
  async getActiveStream(request: GetActiveStreamRequest): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      if (!this.aiAssistantModel) {
        return { success: false, error: 'AI Assistant not initialized' };
      }
      const messageProcessor = this.aiAssistantModel.getMessageProcessor();
      const activeStream = messageProcessor.getActiveStream(request.topicId);
      return { success: true, data: activeStream };
    } catch (error) {
      console.error('[AIPlan] getActiveStream error:', error);
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Discover Ollama models from local Ollama instance
   */
  async discoverOllamaModels(_request: DiscoverOllamaModelsRequest): Promise<{ success: boolean; data?: { models: any[] }; error?: string }> {
    try {
      if (!this.llmManager) {
        return { success: false, error: 'LLM Manager not initialized' };
      }

      await this.llmManager.discoverOllamaModels();

      const allModels = await this.llmManager.getAvailableModels();
      const ollamaModels = allModels.filter((m: any) => m.provider === 'ollama');

      return {
        success: true,
        data: { models: ollamaModels }
      };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }
}
