/**
 * LLM Manager (Platform-Agnostic)
 * Handles AI model operations with optional MCP integration
 * Can run in Node.js or browser environments
 *
 * TODO: Implement PromptParts handling for abstraction-based context management
 *
 * AIPromptBuilder now returns PromptParts structure:
 * {
 *   part1: { content: string, tokens: number, cacheable: true, cacheKey: string }  // System prompt
 *   part2: { content: string, tokens: number, cacheable: true, cacheKey: string }  // Past subjects
 *   part3: { messages: [], tokens: number, cacheable: boolean }                    // Current messages
 *   part4: { message: string, tokens: number, cacheable: false }                   // New message
 * }
 *
 * LLM Manager should:
 * 1. Detect provider from modelId (Anthropic, OpenAI, Ollama)
 * 2. Format PromptParts appropriately:
 *    - Anthropic: Use formatForAnthropicWithCaching() → system array with cache_control
 *    - OpenAI/Ollama: Use formatForStandardAPI() → messages array
 * 3. Include cache_control metadata in Anthropic API calls
 *
 * Example Anthropic integration:
 *   import { formatForAnthropicWithCaching } from './context-budget-manager.js';
 *   const formatted = formatForAnthropicWithCaching(promptParts);
 *   await chatWithAnthropicHTTP(modelId, {
 *     system: formatted.system,  // Array with cache_control
 *     messages: formatted.messages
 *   });
 */

import { OEvent } from '@refinio/one.models-exp/lib/misc/OEvent.js';
import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';
import { storeVersionedObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { storeUnversionedObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import type { LLMPlatform } from './llm-platform.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { HashGroup, Person } from '@refinio/one.core-exp/lib/recipes.js';

const MessageBus = createMessageBus('LLMManager');
import { LLM_RESPONSE_SCHEMA } from '../schemas/llm-response.schema.js';
import { chatWithOllama, getLocalOllamaModels, parseOllamaModel, cancelAllOllamaRequests, cancelStreamingForTopic } from './ollama.js';
// Browser-compatible HTTP implementations (pure fetch, no SDK dependencies)
import { chatWithAnthropicHTTP, testAnthropicApiKey, listAnthropicModels } from './anthropic-http.js';
import { chatWithOpenAIHTTP, testOpenAIApiKey as testOpenAIKey } from './openai-http.js';
// lmstudio import removed - use LMStudioAdapter instead
import { SystemPromptBuilder } from './system-prompt-builder.js';
import type { SystemPromptContext } from './system-prompt-builder.js';
import { formatForAnthropicWithCaching, formatForStandardAPI, type PromptParts } from './context-budget-manager.js';
import { LLMConcurrencyManager } from './llm-concurrency-manager.js';
import { getAdapterRegistry, registerDefaultAdapters, type LLMAdapterRegistry, type LLMAdapter, type ChatResult } from './llm-adapters/index.js';
import { AIToolExecutor, type ToolExecutionContext } from './AIToolExecutor.js';
import { LLMRegistry, getLLMRegistry, type LLMSource } from './llm-registry.js';
import { LLMCapabilityService } from './llm-capability-service.js';
import { planRegistry } from '@refinio/mcp.core/tools/PlanRegistry.js';

/**
 * LLM connection health status
 */
export enum LLMHealthStatus {
  UNKNOWN = 'unknown',      // Not yet tested
  HEALTHY = 'healthy',      // Last call succeeded
  UNHEALTHY = 'unhealthy',  // Connection/network error (may recover)
  FAILED = 'failed'         // Configuration error (won't recover without intervention)
}

/**
 * Error information with recovery context
 */
export interface LLMErrorContext {
  modelId: string;
  error: Error;
  healthStatus: LLMHealthStatus;
  isRetryable: boolean;
  alternativeModels: string[]; // Available alternatives
  topicId?: string; // Topic that encountered the error
}

class LLMManager {
  name: any;
  description: any;
  onStream: any;
  match: any;
  length: any;
  substring: any;
  // Event for streaming chat responses
  onChatStream = new OEvent<(data: { chunk: string; partial: string }) => void>();
  contextLength: any;
  parameters: any;
  capabilities: any;
  close: any;
  channelManager?: any; // ONE.core channel manager for storage access
  leuteModel?: any; // ONE.core leute model for identity access
  modelSettings: Map<string, any>;
  mcpClients: Map<string, any>;
  mcpTools: Map<string, any>;
  isInitialized: boolean;
  ollamaConfig: any; // Cached Ollama configuration
  platform?: LLMPlatform; // Optional platform abstraction
  mcpManager?: any; // Optional MCP manager (Electron only)
  forwardLog?: (level: string, message: string) => void; // Optional log forwarding
  systemPromptBuilder: SystemPromptBuilder; // System prompt builder for composable context injection
  userSettingsManager?: any; // User settings manager for API keys
  corsProxyUrl?: string; // CORS proxy URL for browser API calls
  private toolExecutor?: AIToolExecutor; // Optional unified tool executor

  // LLM health tracking
  private modelHealth: Map<string, LLMHealthStatus>; // modelId → health status
  private lastHealthCheck: Map<string, number>; // modelId → timestamp
  private readonly HEALTH_CHECK_CACHE_MS = 30000; // Cache health status for 30s

  // Concurrency management
  private concurrencyManager: LLMConcurrencyManager;

  // Ollama context cache for conversation continuation and analytics
  private ollamaContextCache: Map<string, number[]>; // topicId → context array

  // Adapter registry for demand/supply pattern
  private adapterRegistry: LLMAdapterRegistry;

  // LLM registry for in-memory model tracking (replaces channel storage)
  private llmRegistry: LLMRegistry;

  // Capability service for consistent capability resolution
  private capabilityService: LLMCapabilityService;

  // Global LLM settings manager for multi-server config
  private globalSettingsManager?: any;

  constructor(
    platform?: LLMPlatform,
    mcpManager?: any,
    forwardLog?: (level: string, message: string) => void,
    userSettingsManager?: any,
    topicAnalysisModel?: any,
    channelManager?: any
  ) {
    this.platform = platform
    this.mcpManager = mcpManager
    this.forwardLog = forwardLog
    this.userSettingsManager = userSettingsManager
    this.channelManager = channelManager // Store for storage access
    this.modelSettings = new Map()
    this.mcpClients = new Map()
    this.mcpTools = new Map()
    this.isInitialized = false
    this.ollamaConfig = null

    // Initialize health tracking
    this.modelHealth = new Map()
    this.lastHealthCheck = new Map()

    // Initialize concurrency manager
    this.concurrencyManager = new LLMConcurrencyManager()

    // Initialize Ollama context cache
    this.ollamaContextCache = new Map()

    // Initialize adapter registry and register default adapters
    this.adapterRegistry = getAdapterRegistry()
    registerDefaultAdapters()

    // Initialize LLM registry (in-memory model tracking)
    this.llmRegistry = getLLMRegistry()

    // Initialize capability service (single source of truth for model capabilities)
    this.capabilityService = new LLMCapabilityService(
      this.llmRegistry,
      (modelId) => this.getLLMFromStorage(modelId)
    )

    // Propagate platform to adapters that need it (e.g., TransformersAdapter)
    MessageBus.send('debug', `LLMManager: platform=${platform ? 'provided' : 'undefined'}, setPlatform in registry=${('setPlatform' in this.adapterRegistry)}`)
    if (platform && 'setPlatform' in this.adapterRegistry) {
      MessageBus.send('debug', 'LLMManager: Calling registry.setPlatform()')
      ;(this.adapterRegistry as any).setPlatform(platform)
    }

    // Initialize system prompt builder
    this.systemPromptBuilder = new SystemPromptBuilder(
      mcpManager,
      userSettingsManager,
      topicAnalysisModel,
      channelManager
    )

    // Methods are already bound as class methods, no need for explicit binding
}

  /**
   * Set platform for local model inference (can be called after construction)
   * This propagates the platform to adapters that need it (e.g., TransformersAdapter)
   */
  setPlatform(platform: LLMPlatform): void {
    this.platform = platform
    MessageBus.send('debug', 'LLMManager.setPlatform: Setting platform on manager and adapters')
    if ('setPlatform' in this.adapterRegistry) {
      ;(this.adapterRegistry as any).setPlatform(platform)
      MessageBus.send('debug', 'LLMManager.setPlatform: Platform propagated to adapter registry')
    }
  }

  /**
   * Set the AI tool executor for unified tool handling
   */
  setToolExecutor(executor: AIToolExecutor): void {
    this.toolExecutor = executor;
    MessageBus.send('debug', 'AIToolExecutor set');
  }

  /**
   * Set the leuteModel for identity access (called after ONE.core is initialized)
   * @deprecated Use registry-based discovery instead
   */
  setLeuteModel(leuteModel: any): void {
    this.leuteModel = leuteModel;
    MessageBus.send('debug', 'LeuteModel set');
  }

  /**
   * Set the GlobalLLMSettingsManager for multi-server config access
   */
  setGlobalSettingsManager(manager: any): void {
    this.globalSettingsManager = manager;
    MessageBus.send('debug', 'GlobalSettingsManager set');
  }

  /**
   * Discover models from all configured Ollama servers
   * Uses GlobalLLMSettingsManager to get server list
   */
  async discoverFromAllOllamaServers(): Promise<void> {
    if (!this.globalSettingsManager) {
      // Fall back to single server discovery using ollamaConfig
      MessageBus.send('debug', 'No GlobalSettingsManager, using single-server discovery');
      await this.discoverOllamaModels();
      return;
    }

    try {
      const servers = await this.globalSettingsManager.getEnabledOllamaServers();
      MessageBus.send('debug', `Discovering from ${servers.length} Ollama servers...`);

      // Clear existing Ollama models from registry before re-discovery
      this.llmRegistry.removeBySource('ollama');

      // Discover from each server in parallel
      const discoveries = servers.map((server: any) =>
        this.discoverOllamaModels(server.baseUrl, server.id)
          .catch((error: any) => {
            MessageBus.send('alert', `Failed to discover from ${server.name} (${server.baseUrl}): ${error.message}`);
          })
      );

      await Promise.all(discoveries);

      const summary = this.llmRegistry.getSummary();
      MessageBus.send('log', `Multi-server discovery complete: ${summary.bySource['ollama'] || 0} Ollama models`);
    } catch (error: any) {
      MessageBus.send('error', 'Multi-server discovery failed:', error);
      throw error;
    }
  }

  /**
   * Get the participantsHash for the application data channel
   * The 'lama' channel is now identified by participants (owner's personId)
   * @deprecated LLMs are now stored in registry, not channels. Only for legacy storage fallback.
   */
  private async getAppChannelParticipants(): Promise<SHA256Hash<HashGroup<Person>> | null> {
    if (!this.leuteModel) {
      MessageBus.send('alert', 'LeuteModel not available - cannot get participants hash');
      return null;
    }
    const myId = await this.leuteModel.myMainIdentity();
    const hashGroup: HashGroup<Person> = {
      $type$: 'HashGroup',
      person: new Set([myId])
    };
    const result = await storeUnversionedObject(hashGroup);
    return result.hash;
  }

  /**
   * Update SystemPromptBuilder dependencies (called after ONE.core is initialized)
   */
  updateSystemPromptDependencies(
    userSettingsManager?: any,
    topicAnalysisModel?: any,
    channelManager?: any
  ): void {
    MessageBus.send('debug', 'Updating SystemPromptBuilder dependencies')
    MessageBus.send('debug', `userSettingsManager passed: ${userSettingsManager ? 'YES' : 'NO (undefined)'}`)
    this.userSettingsManager = userSettingsManager
    this.channelManager = channelManager // Update channel manager
    MessageBus.send('debug', `this.userSettingsManager after assignment: ${this.userSettingsManager ? 'SET' : 'NOT SET'}`)
    this.systemPromptBuilder = new SystemPromptBuilder(
      this.mcpManager,
      userSettingsManager,
      topicAnalysisModel,
      channelManager
    )
    MessageBus.send('log', 'SystemPromptBuilder dependencies updated')
}

  /**
   * Get all LLMs from ONE.core storage
   * @deprecated Use llmRegistry.getAll() instead. Storage is legacy fallback only.
   */
  private async getAllLLMsFromStorage(): Promise<any[]> {
    if (!this.channelManager) {
      MessageBus.send('alert', 'channelManager not available - cannot read LLMs from storage')
      return []
    }

    try {
      const llms: any[] = []
      const participantsHash = await this.getAppChannelParticipants()
      if (!participantsHash) {
        return []
      }
      const iterator = this.channelManager.objectIteratorWithType('LLM', {
        participants: participantsHash,
      })

      for await (const obj of iterator) {
        if (obj && obj.data && !obj.data.deleted) {
          llms.push(obj.data)
        }
      }

      return llms
    } catch (error) {
      MessageBus.send('error', 'Failed to read LLMs from storage:', error)
      return []
    }
  }

  /**
   * Get specific LLM from ONE.core storage by modelId
   * @deprecated Use llmRegistry.get() instead. Storage is legacy fallback only.
   */
  private async getLLMFromStorage(modelId: string): Promise<any | null> {
    if (!this.channelManager) {
      MessageBus.send('alert', 'channelManager not available - cannot read LLM from storage')
      return null
    }

    try {
      const participantsHash = await this.getAppChannelParticipants()
      if (!participantsHash) {
        return null
      }
      const iterator = this.channelManager.objectIteratorWithType('LLM', {
        participants: participantsHash,
      })

      for await (const obj of iterator) {
        if (obj && obj.data && !obj.data.deleted && obj.data.modelId === modelId) {
          return obj.data
        }
      }

      return null
    } catch (error) {
      MessageBus.send('error', 'Failed to read LLM from storage:', error)
      return null
    }
  }

  /**
   * Load active Ollama configuration
   * Platform-specific code should call this with config loaded from storage
   */
  async loadOllamaConfig(config?: any): Promise<any> {
    if (config) {
      this.ollamaConfig = config
      MessageBus.send('debug', 'Loaded Ollama config:', JSON.stringify({
        modelType: this.ollamaConfig.modelType,
        baseUrl: this.ollamaConfig.baseUrl,
        hasAuth: this.ollamaConfig.hasAuthToken
      }))
      return this.ollamaConfig
    }

    // No config provided, use localhost default
    this.ollamaConfig = {
      modelType: 'local',
      baseUrl: 'http://localhost:11434',
      authType: 'none',
      hasAuthToken: false
    }
    MessageBus.send('debug', 'No Ollama config provided, using localhost default')
    return this.ollamaConfig
  }

  /**
   * Get Ollama base URL from config
   */
  getOllamaBaseUrl(): string {
    return this.ollamaConfig?.baseUrl || 'http://localhost:11434'
  }

  /**
   * Get auth headers if authentication is configured
   */
  async getOllamaAuthHeaders(): Promise<Record<string, string> | undefined> {
    if (!this.ollamaConfig?.hasAuthToken) {
      return undefined
    }

    try {
      // If auth is configured, we need to decrypt the token
      // For now, return undefined - actual decryption would happen in the IPC handler
      // This is handled by the ollama service when making requests
      return undefined
    } catch (error: any) {
      MessageBus.send('error', 'Failed to get auth headers:', error)
      return undefined
    }
  }

  /**
   * Pre-warm the LLM connection to reduce cold start delays
   */
  async preWarmConnection(): Promise<any> {
    MessageBus.send('debug', 'Pre-warming LLM connection...')
    try {
      // Get Ollama base URL from config
      const baseUrl = this.getOllamaBaseUrl()
      const authHeaders = await this.getOllamaAuthHeaders()

      // Send a minimal ping to Ollama to establish connection
      // Use first available model from storage for pre-warming
      const allLLMs = await this.getAllLLMsFromStorage()
      const firstLLM = allLLMs.find(llm => llm.provider === 'ollama')
      const modelToWarm = firstLLM?.modelId || 'llama3.2:latest'

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(authHeaders || {})
      }

      const response: any = await fetch(`${baseUrl}/api/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: modelToWarm,
          prompt: 'Hi',
          stream: false,
          options: {
            num_predict: 1 // Generate minimal response
          }
        })
      })

      if (response.ok) {
        MessageBus.send('log', 'LLM connection pre-warmed successfully to', baseUrl)
      } else {
        MessageBus.send('debug', 'Pre-warm response not OK:', response.status)
      }
    } catch (err: any) {
      MessageBus.send('debug', 'Pre-warm connection error:', err.message)
    }
  }

  /**
   * Preload a specific model into GPU memory with keep_alive=-1
   * This prevents cold-start delays on first chat request (model loading can take 30+ seconds)
   */
  async preloadModel(modelId: string): Promise<boolean> {
    // Only preload Ollama models (local inference)
    const llm = await this.getLLMFromStorage(modelId);
    if (!llm || llm.provider !== 'ollama') {
      MessageBus.send('debug', `Skipping preload for non-Ollama model: ${modelId}`);
      return true; // Not an error, just not applicable
    }

    MessageBus.send('log', `Preloading model: ${modelId}...`);
    try {
      const baseUrl = llm.server || this.getOllamaBaseUrl();
      const authHeaders = await this.getOllamaAuthHeaders();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(authHeaders || {})
      };

      // Send empty prompt with keep_alive=-1 to load model and keep it in memory.
      // CRITICAL: stream: false to get a single JSON response and avoid leaking
      // an unconsumed streaming body that blocks Ollama's concurrency slot.
      const response = await fetch(`${baseUrl}/api/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: llm.modelId,
          prompt: '',
          stream: false,
          keep_alive: -1
        })
      });

      // Consume response body to release the connection
      await response.text();

      if (response.ok) {
        MessageBus.send('log', `✅ Model ${modelId} preloaded successfully`);
        return true;
      } else {
        MessageBus.send('alert', `Failed to preload model ${modelId}: ${response.statusText}`);
        return false;
      }
    } catch (err: any) {
      MessageBus.send('alert', `Error preloading model ${modelId}:`, err.message);
      return false;
    }
  }

  async init(force = false): Promise<any> {
    if (this.isInitialized && !force) {
      MessageBus.send('debug', 'Already initialized')
      return
    }

    MessageBus.send('log', 'Initializing...')

    try {
      // NOTE: Do NOT cancel pending Ollama requests here - it kills concurrent requests
      // like welcome message generation that may have started from AIModule.init()
      // The old cancelAllOllamaRequests() call was causing a race condition

      // Load Ollama network configuration
      await this.loadOllamaConfig()

      // Load saved settings
      await this.loadSettings()

      // Models are now read from ONE.core storage - no registration needed
      // LLM objects are stored via LLMConfigPlan.setConfig() and read on demand

      // MCP initialization moved to MCPInitializationPlan (after NodeOneCore exists)
      // await this.initializeMCP()

      this.isInitialized = true
      MessageBus.send('log', 'Initialized successfully (models read from storage)')

      // Pre-warm LLM connection in background (don't await)
      this.preWarmConnection().catch(err => {
        MessageBus.send('debug', 'Pre-warm failed (non-critical):', err.message)
      })

      // Immediate verification after initialization
      MessageBus.send('debug', `POST-INIT: mcpTools=${this.mcpTools.size}, mcpClients=${this.mcpClients.size}, tools=${Array.from(this.mcpTools.keys()).join(',')}`)
    } catch (error) {
      MessageBus.send('error', 'Initialization failed:', error)
      throw error
    }
  }






  async initializeMCP(): Promise<any> {
    MessageBus.send('debug', 'Initializing MCP servers...')

    // MCP is optional - skip if not available
    if (!this.mcpManager) {
      MessageBus.send('debug', 'MCP manager not available, skipping MCP initialization')
      return
    }

    try {
      // Initialize MCP Manager
      await this.mcpManager.init()

      // Sync tools from MCP Manager
      const tools = this.mcpManager.getAvailableTools()
      this.mcpTools.clear()

      const registeredTools = []
      for (const tool of tools) {
        this.mcpTools.set(tool.fullName || tool.name, tool)
        registeredTools.push(tool.fullName || tool.name)
      }
      // Log all tools at once instead of individually
      if (registeredTools.length > 0) {
        MessageBus.send('debug', `Registered ${registeredTools.length} MCP tools`)
      }

      MessageBus.send('log', `MCP initialized with ${this.mcpTools.size} tools`)
    } catch (error) {
      MessageBus.send('alert', 'MCP initialization failed (non-critical):', error)
      // Continue without MCP - LLM can still work
    }
  }

  async startLamaMCPServer(): Promise<any> {
    try {
      // MCP SDK and path are Node.js only - construct paths dynamically to bypass Vite
      let Client, StdioClientTransport, path
      try {
        // Use dynamic paths to prevent Vite from trying to resolve at build time
        const mcpClient = ['@modelcontextprotocol', 'sdk', 'client', 'index.js'].join('/')
        const mcpTransport = ['@modelcontextprotocol', 'sdk', 'client', 'stdio.js'].join('/')

        // Dynamic imports - MCP SDK only available in Electron/Node.js
        const clientModule = await import(/* @vite-ignore */ mcpClient);
        const transportModule = await import(/* @vite-ignore */ mcpTransport);
        const pathModule = await import(/* @vite-ignore */ 'path');
        Client = clientModule.Client
        StdioClientTransport = transportModule.StdioClientTransport
        path = pathModule.default || pathModule
      } catch (error) {
        MessageBus.send('debug', 'MCP SDK not available (browser platform), skipping LAMA MCP server')
        return
      }

      const lamaMCPPath = path.join(__dirname, '../../lama/electron/mcp-server.js')

      const transport = new StdioClientTransport({
        command: 'node',
        args: [lamaMCPPath]
      })

      const client = new Client({
        name: 'lama-electron-app',
        version: '1.0.0'
      }, {
        capabilities: { tools: {} }
      })

      await client.connect(transport)
      this.mcpClients.set('lama', client)

      // Discover LAMA-specific tools
      const tools: any = await client.listTools()
      if (tools.tools) {
        tools.tools.forEach((tool: any) => {
          this.mcpTools.set(tool.name, {
            ...tool,
            server: 'lama'
          })
          MessageBus.send('debug', `Registered LAMA tool: ${tool.name}`)
        })
      }

      MessageBus.send('log', 'LAMA MCP server started')
    } catch (error) {
      MessageBus.send('alert', 'Failed to start LAMA MCP server:', error)
    }
  }

  async chat(messages: any, modelId: any, options: any = {}): Promise<unknown> {
    // modelId is required - no default
    if (!modelId) {
      throw new Error('Model ID is required for chat')
    }
    const effectiveModelId = modelId

    // Try registry first, then fall back to storage (transition period)
    let llmObject = this.llmRegistry.get(effectiveModelId)
    if (!llmObject) {
      // Fall back to storage for legacy compatibility
      llmObject = await this.getLLMFromStorage(effectiveModelId)
    }
    if (!llmObject) {
      // List available models from both sources
      const registryModels = this.llmRegistry.getAll().map(llm => llm.modelId || llm.name)
      const storageModels = (await this.getAllLLMsFromStorage()).map(llm => llm.modelId)
      const allAvailable = [...new Set([...registryModels, ...storageModels])]
      throw new Error(`Model ${effectiveModelId} not found. Available: ${allAvailable.join(', ')}`)
    }

    // Detect provider from modelId if stored provider is unknown or missing
    let provider = llmObject.provider;
    if (!provider || provider === 'unknown') {
      const modelIdLower = effectiveModelId.toLowerCase();
      if (modelIdLower.includes('claude') || modelIdLower.includes('haiku') || modelIdLower.includes('sonnet') || modelIdLower.includes('opus')) {
        provider = 'anthropic';
        MessageBus.send('debug', `Detected Anthropic provider from modelId: ${effectiveModelId}`);
      } else if (modelIdLower.includes('gpt') || modelIdLower.startsWith('o1-') || modelIdLower.startsWith('o3-')) {
        provider = 'openai';
        MessageBus.send('debug', `Detected OpenAI provider from modelId: ${effectiveModelId}`);
      }
    }

    // Use LLM object directly (registry/storage is source of truth)
    const model = {
      id: llmObject.modelId || llmObject.name,
      name: llmObject.name || llmObject.modelId,
      provider,
      baseUrl: llmObject.server, // Ollama server address
      systemPrompt: llmObject.systemPrompt,
      // Defaults for fields that may not be in storage
      capabilities: llmObject.capabilities || ['chat', 'completion'],
      contextLength: llmObject.contextLength || 8192,
      parameters: {
        modelName: llmObject.modelId || llmObject.name,
        temperature: options.temperature ?? 0.7,
        maxTokens: options.maxTokens ?? llmObject.maxTokens ?? 4096
      }
    }

    // Detect if messages is a PromptResult with promptParts
    let promptParts: PromptParts | undefined;
    let actualMessages: any[];

    if (messages && typeof messages === 'object' && 'promptParts' in messages && messages.promptParts) {
      // New path: Using abstraction-based context management
      promptParts = messages.promptParts;
      actualMessages = messages.messages; // Will be empty, but keep for compatibility
      MessageBus.send('debug', `Chat with ${(model as any).id} using PromptParts, ${this.mcpTools.size} MCP tools`);
      MessageBus.send('debug', `Context budget: ${promptParts.totalTokens} tokens, compression: ${promptParts.budget.compressionMode}, past subjects: ${promptParts.budget.pastSubjectCount}`);
    } else {
      // Legacy path: Using message array directly
      actualMessages = messages;
      MessageBus.send('debug', `Chat with ${(model as any).id} (${actualMessages.length} messages), ${this.mcpTools.size} MCP tools`);
    }

    // Check if structured output is requested
    if ((options as any)?.format) {
      // Check cached capability
      if ((model as any).structuredOutputTested === false) {
        throw new Error(
          `Model ${effectiveModelId} does not support structured output (previously tested and failed). ` +
          `Try a different model or disable analysis features.`
        );
      }
      // If not tested yet, we'll try and cache the result
    }

    // Check if tools should be disabled for this call
    // Tools are disabled if:
    // 1. Explicitly disabled via options.disableTools
    // 2. Model doesn't support tools (checked via capability service)
    let shouldDisableTools = options?.disableTools === true
    if (shouldDisableTools) {
      MessageBus.send('debug', 'Tools explicitly disabled via disableTools option')
    } else {
      // Check model capabilities via capability service
      const modelSupportsTools = await this.capabilityService.supportsTools(effectiveModelId)
      if (!modelSupportsTools) {
        shouldDisableTools = true
        MessageBus.send('debug', `Tools disabled - model ${effectiveModelId} does not support tools`)
      }
    }

    // Prepare messages for LLM call
    let enhancedMessages: any[];

    if (promptParts) {
      // New path: Format PromptParts based on provider
      // Enhancement not needed - context is already built into PromptParts
      enhancedMessages = []; // Will be replaced by provider-specific formatting
    } else {
      // Legacy path: Skip enhancement if system prompt already exists
      // This happens when messages came through the promptParts flow (formatForStandardAPI)
      // which already includes identity. Re-enhancing would add a conflicting fallback identity.
      const hasSystemPrompt = actualMessages.some((m: any) => m.role === 'system');
      if (hasSystemPrompt) {
        MessageBus.send('debug', 'Skipping enhancement - system prompt already present');
        enhancedMessages = actualMessages;
      } else if (shouldDisableTools) {
        enhancedMessages = actualMessages;
      } else {
        // Pass modelId and capability service for tool injection decisions
        enhancedMessages = await this.enhanceMessagesWithContext(actualMessages, {
          modelId: effectiveModelId,
          capabilityService: this.capabilityService
        });
      }
    }

    // Inject API key for Anthropic if not provided
    if ((model as any).provider === 'anthropic' && !(options as any)?.apiKey) {
      if (this.userSettingsManager) {
        const apiKey = await this.userSettingsManager.getApiKey('anthropic')
        if (apiKey) {
          MessageBus.send('debug', 'Injected Claude API key from UserSettings')
          options = { ...options, apiKey }
        } else {
          MessageBus.send('error', 'No Claude API key found in UserSettings')
        }
      } else {
        MessageBus.send('error', 'UserSettingsManager not available, cannot retrieve API key')
      }
    }

    // Inject API key for OpenAI if not provided
    if ((model as any).provider === 'openai' && !(options as any)?.apiKey) {
      if (this.userSettingsManager) {
        const apiKey = await this.userSettingsManager.getApiKey('openai')
        if (apiKey) {
          MessageBus.send('debug', 'Injected OpenAI API key from UserSettings')
          options = { ...options, apiKey }
        } else {
          MessageBus.send('error', 'No OpenAI API key found in UserSettings')
        }
      } else {
        MessageBus.send('error', 'UserSettingsManager not available, cannot retrieve API key')
      }
    }

    // Acquire concurrency slot (waits if necessary based on resource constraints)
    const topicId = options.topicId || 'unknown';
    const topicPriority = options.priority || 5;
    const requestId = await this.concurrencyManager.acquireSlot(effectiveModelId, topicId, topicPriority);

    let response
    let toolCallDetected = false;
    const originalOnStream = options.onStream;

    try {
      // Demand/Supply pattern: LLM object describes what it needs, adapter provides it
      // The adapter registry selects the right adapter based on llmObject properties
      const adapter = this.adapterRegistry.getAdapter(llmObject);

      if (adapter) {
        // Get tools from PlanRegistry if not disabled
        // PlanRegistry holds all registered plans with their tool definitions
        const tools = !options.disableTools
          ? planRegistry.getOpenAITools()
          : undefined;

        if (tools?.length) {
          MessageBus.send('debug', `Passing ${tools.length} tools from PlanRegistry to adapter`);
        }

        // Wrap onStream to intercept tool call output.
        // When the LLM starts outputting a tool call JSON (e.g. {"tool":"inference:generateImage",...}),
        // stop broadcasting raw tokens — the model may hallucinate base64 data after the tool call.
        // After processToolCalls completes, the clean result is streamed separately.
        let preToolContent = '';
        const wrappedOnStream = originalOnStream ? (chunk: string) => {
          if (toolCallDetected) return; // Stop streaming after tool call detected

          preToolContent += chunk;
          // Detect start of a tool call JSON — look for {"tool": pattern
          const toolCallStart = preToolContent.match(/\{[\s]*"tool"\s*:/);
          if (toolCallStart) {
            toolCallDetected = true;
            // Emit only the text before the tool call JSON
            const cleanContent = preToolContent.substring(0, toolCallStart.index).trim();
            if (cleanContent) {
              originalOnStream(cleanContent);
            }
            return;
          }
          originalOnStream(chunk);
        } : undefined;

        // Use adapter-based routing
        const chatResult = await adapter.chat(llmObject, enhancedMessages, {
          ...options,
          onStream: wrappedOnStream,
          promptParts,
          platform: this.platform,
          ollamaContextCache: this.ollamaContextCache,
          tools // Pass tools to adapter
        });
        // DEBUG: Trace content through LLM response
        console.log(`[LLMManager] 🔍 TRACE chatResult:`, {
          hasContent: 'content' in chatResult,
          contentType: typeof chatResult.content,
          contentLength: chatResult.content?.length,
          contentPreview: chatResult.content?.substring?.(0, 100),
          hasThinking: !!chatResult.thinking,
          thinkingLength: chatResult.thinking?.length
        });
        // Preserve thinking, usage, and toolCalls from reasoning models (gpt-oss, deepseek-r1)
        if (chatResult.thinking || chatResult.usage || chatResult.toolCalls) {
          response = {
            content: chatResult.content,
            thinking: chatResult.thinking,
            usage: chatResult.usage,
            toolCalls: chatResult.toolCalls,
            _hasThinking: !!chatResult.thinking
          };
          console.log(`[LLMManager] 🔍 TRACE response (with metadata):`, {
            responseContentLength: (response as any).content?.length,
            responseContentPreview: (response as any).content?.substring?.(0, 100),
            hasUsage: !!(response as any).usage
          });
        } else {
          response = chatResult.content;
          console.log(`[LLMManager] 🔍 TRACE response (plain string):`, {
            responseType: typeof response,
            responseLength: (response as string)?.length,
            responsePreview: (response as string)?.substring?.(0, 100)
          });
        }
      } else {
        // No adapter found - fail fast with helpful error
        // All providers should have adapters registered via registerDefaultAdapters()
        throw new Error(
          `No adapter found for model ${effectiveModelId} ` +
          `(provider: ${llmObject.provider}, inferenceType: ${llmObject.inferenceType}). ` +
          `Ensure the provider adapter is registered via registerDefaultAdapters().`
        );
      }

      // Mark model as healthy after successful call
      this.markModelHealthy(effectiveModelId);
    } catch (error: any) {
      // Mark model as unhealthy/failed
      this.markModelUnhealthy(effectiveModelId, error);

      // Create enhanced error with recovery context
      const errorContext = await this.createErrorContext(effectiveModelId, error, options.topicId);

      // Attach error context to the error object for platform layer
      (error as any).llmErrorContext = errorContext;

      MessageBus.send('error', `Chat failed for model ${effectiveModelId}:`, error.message);
      MessageBus.send('error', `Health: ${errorContext.healthStatus}, Retryable: ${errorContext.isRetryable}`);
      if (errorContext.alternativeModels.length > 0) {
        MessageBus.send('debug', `Alternative models available: ${errorContext.alternativeModels.join(', ')}`);
      }

      throw error;
    } finally {
      // Release concurrency slot when done
      this.concurrencyManager.releaseSlot(requestId);
    }

    // Build context for tool execution
    // callerId is required for AIToolExecutor to route plan: tools (like inference:generateImage)
    const context = {
      modelId: effectiveModelId,
      isPrivateModel: effectiveModelId.endsWith('-private'),
      topicId: options.topicId,
      personId: options.personId,
      callerId: options.personId || options.callerId  // Enable AIToolExecutor for image generation
    }

    // Process tool calls if present (ReACT pattern - tool results go back to LLM)
    // Only skip when caller explicitly disables tools (e.g., Phase 1 streaming, ReACT follow-up).
    // Do NOT skip based on capability service (shouldDisableTools) — thinking models like gpt-oss
    // use text-based tool calling: they receive tool descriptions in the system prompt and output
    // JSON tool calls in their response text. processToolCalls must run to extract and execute those.
    if (!options?.disableTools) {
      response = await this.processToolCalls(response, context, enhancedMessages, modelId, options)
    }

    // If a tool call was intercepted during streaming, stream the final clean result.
    // processToolCalls returns the processed content (e.g. ![alt](stream:xxx) for images)
    // which was NOT streamed during generation since we stopped at the tool call boundary.
    if (toolCallDetected && originalOnStream) {
      const finalContent = typeof response === 'string'
        ? response
        : (response as any)?.content || '';
      if (finalContent) {
        originalOnStream(finalContent);
      }
    }

    return response
  }

  getToolDescriptions(): any {
    return this.mcpManager?.getToolDescriptions() || null
  }

  /**
   * Get the number of available MCP tools
   */
  getMCPToolCount(): number {
    return this.mcpTools?.size || 0;
  }


  /**
   * Enhance messages with composable system prompt context
   * Uses SystemPromptBuilder for flexible context injection
   */
  async enhanceMessagesWithContext(messages: any[], context?: SystemPromptContext): Promise<any[]> {
    // Check if this is a simple welcome message request
    const isWelcomeMessage = messages.some((m: any) =>
      m.content && (
        m.content.includes('Generate a welcome message') ||
        m.content.includes('Generate a brief, friendly welcome')
      )
    )

    // Skip enhancement for welcome messages
    if (isWelcomeMessage) {
      return messages
    }

    MessageBus.send('debug', `Enhancing messages for topic ${context?.topicId || 'none'}, subjects: ${context?.currentSubjects?.join(', ') || 'none'}`)

    try {
      const enhanced = await this.systemPromptBuilder.enhanceMessages(messages, context)
      MessageBus.send('debug', `Enhanced ${enhanced.length} messages`)
      return enhanced
    } catch (error) {
      MessageBus.send('error', 'Failed to enhance messages:', error)
      return messages // Return original on error
    }
  }

  /**
   * Extract complete JSON object from text using brace counting
   * Handles nested objects/arrays robustly
   */
  private extractJsonFromText(text: string): string | null {
    // Try to find JSON with "tool" key (tool calls) or "response" key (structured output)
    let keyIndex = text.indexOf('"tool"')
    if (keyIndex === -1) {
      keyIndex = text.indexOf('"response"')
    }
    if (keyIndex === -1) return null

    // Search backwards from key to find the opening brace
    let startIdx = -1
    for (let i = keyIndex - 1; i >= 0; i--) {
      const char = text[i]
      if (char === '{') {
        startIdx = i
        break
      }
      // Stop if we hit characters that can't be part of JSON structure
      if (char !== ' ' && char !== '\n' && char !== '\t' && char !== '\r' && char !== ',') {
        break
      }
    }

    if (startIdx === -1) return null

    // Count braces to find matching closing brace
    let depth = 0
    let inString = false
    let escape = false

    for (let i = startIdx; i < text.length; i++) {
      const char = text[i]

      // Handle escape sequences in strings
      if (escape) {
        escape = false
        continue
      }

      if (char === '\\' && inString) {
        escape = true
        continue
      }

      // Track string boundaries (JSON strings use double quotes)
      if (char === '"' && !escape) {
        inString = !inString
        continue
      }

      // Only count braces outside of strings
      if (!inString) {
        if (char === '{') {
          depth++
        } else if (char === '}') {
          depth--
          // Found matching closing brace
          if (depth === 0) {
            return text.substring(startIdx, i + 1)
          }
        }
      }
    }

    return null
  }

  async processToolCalls(response: any, context?: any, messages?: any[], modelId?: string, options?: any): Promise<any> {
    // Handle both string responses and object responses (with thinking, toolCalls)
    let responseText: string;
    let hasThinking = false;

    // FIRST: Check for native toolCalls (from models with function calling support)
    // This is the preferred path - no need to parse JSON from text
    if (typeof response === 'object' && response.toolCalls && Array.isArray(response.toolCalls) && response.toolCalls.length > 0) {
      MessageBus.send('debug', `Processing ${response.toolCalls.length} native tool call(s)`);

      // Process each native tool call
      for (const tc of response.toolCalls) {
        const toolCall = {
          tool: tc.name,
          parameters: tc.arguments || {}
        };

        MessageBus.send('debug', `Native tool call: ${toolCall.tool}`);

        // Execute via unified flow (reuse existing execution logic)
        let result: any;
        let toolResultText = '';

        if (this.toolExecutor && context?.callerId) {
          const execContext: ToolExecutionContext = {
            callerId: context.callerId,
            topicId: context.topicId,
            entryPoint: 'internal',
            requestId: crypto.randomUUID()
          };

          // Route tools to correct prefix
          // - Already prefixed with plan: or mcp: → use as-is
          // - domain:method → check PlanRegistry first, fall back to mcp:
          let toolName = toolCall.tool;
          if (!toolCall.tool.startsWith('plan:') && !toolCall.tool.startsWith('mcp:')) {
            if (toolCall.tool.includes(':')) {
              const [domain] = toolCall.tool.split(':');
              if (planRegistry.hasPlan(domain)) {
                toolName = `plan:${toolCall.tool}`;
              } else {
                toolName = `mcp:${toolCall.tool}`;
              }
            }
          }

          const { result: execResult } = await this.toolExecutor.execute(
            toolName,
            toolCall.parameters || {},
            execContext
          );

          result = execResult;
          toolResultText = this.toolExecutor.formatResultForLLM(execResult);
        } else {
          result = await this.mcpManager?.executeTool(
            toolCall.tool,
            toolCall.parameters || {},
            context
          );

          if (result?.content && Array.isArray(result.content)) {
            const textParts = result.content
              .filter((c: any) => c.type === 'text')
              .map((c: any) => c.text);
            toolResultText = textParts.join('\n\n');
          } else if (typeof result === 'string') {
            toolResultText = result;
          } else {
            toolResultText = JSON.stringify(result, null, 2);
          }
        }

        // SPECIAL HANDLING: Image generation results should be returned directly
        if (toolCall.tool === 'inference:generateImage' || toolCall.tool === 'plan:inference:generateImage') {
          MessageBus.send('debug', 'Image generation complete - formatting as markdown')

          const imageData = result?.data as any;
          if (imageData?.images && Array.isArray(imageData.images) && imageData.images.length > 0) {
            const imageMarkdownParts: string[] = [];
            for (let idx = 0; idx < imageData.images.length; idx++) {
              const img = imageData.images[idx];
              const format = img.format || 'png';
              const alt = toolCall.parameters?.prompt || `Generated image ${idx + 1}`;

              if (options?.onImageStored) {
                try {
                  const streamUrl = await options.onImageStored(img.base64, {
                    prompt: toolCall.parameters?.prompt,
                    width: img.width,
                    height: img.height,
                    format
                  });
                  imageMarkdownParts.push(`![${alt}](${streamUrl})`);
                } catch (storeError) {
                  MessageBus.send('alert', 'Failed to store image as stream:', storeError);
                  const dataUrl = `data:image/${format};base64,${img.base64}`;
                  imageMarkdownParts.push(`![${alt}](${dataUrl})`);
                }
              } else {
                const dataUrl = `data:image/${format};base64,${img.base64}`;
                imageMarkdownParts.push(`![${alt}](${dataUrl})`);
              }
            }
            const imageMarkdown = imageMarkdownParts.join('\n\n');
            // Don't stream here — caller streams the final result after processToolCalls returns
            return imageMarkdown;
          } else {
            const errorMsg = result?.error || 'Image generation failed - no images returned';
            return `I tried to generate an image, but it failed: ${errorMsg}`;
          }
        }

        // For non-image tools, use ReACT pattern (send result back to LLM)
        if (messages && modelId && options) {
          MessageBus.send('debug', 'ReACT: Sending native tool result back to LLM')

          const conversationWithToolResult = [
            ...messages,
            {
              role: 'assistant' as const,
              content: response.content || `[Called tool: ${toolCall.tool}]`
            },
            {
              role: 'user' as const,
              content: `Tool result from ${toolCall.tool}:\n\n${toolResultText}\n\nPlease respond naturally to the user based on this information. Do not call any more tools, just provide a conversational response.`
            }
          ];

          const reactOptions = {
            ...options,
            disableTools: true
          };

          const finalResponse = await this.chat(conversationWithToolResult, modelId, reactOptions);

          if (typeof finalResponse === 'object' && finalResponse !== null) {
            (finalResponse as any)._toolResults = toolResultText;
          } else {
            return {
              content: finalResponse,
              _toolResults: toolResultText
            };
          }
          return finalResponse;
        }

        // Fallback - return tool result directly
        return toolResultText;
      }
    }

    // FALLBACK: Parse tool calls from text content (for models without native function calling)
    if (typeof response === 'object' && response._hasThinking) {
      responseText = response.content;
      hasThinking = true;
    } else if (typeof response === 'object' && response.content) {
      responseText = response.content;
      hasThinking = !!response.thinking;
    } else if (typeof response === 'string') {
      responseText = response;
    } else {
      MessageBus.send('alert', 'Unexpected response type:', typeof response);
      return response || '';
    }

    // Check for tool calls in response - try both with and without backticks
    let toolCallMatch = responseText?.match(/```json\s*({[\s\S]*?})\s*```/)
    let toolCallJson = null

    if (!toolCallMatch) {
      // Try to extract plain JSON with robust brace counting
      toolCallJson = this.extractJsonFromText(responseText)
      if (toolCallJson) {
        // Create a match-like array for compatibility with existing code
        toolCallMatch = [toolCallJson, toolCallJson] as RegExpMatchArray
      }
    }

    // Check for various patterns where LLM tried to generate image without proper tool call
    if (!toolCallMatch) {
      let imagePrompt: string | null = null;

      // Pattern 1: Markdown image ![description](url)
      const markdownMatch = responseText?.match(/!\[([^\]]+)\](?:\([^)]*\))?/);
      if (markdownMatch && markdownMatch[1].length > 10) {
        imagePrompt = markdownMatch[1].trim();
      }

      // Pattern 2: [Generated image: description] - from sanitized history
      if (!imagePrompt) {
        const generatedMatch = responseText?.match(/\[Generated image:\s*([^\]]+)\]/i);
        if (generatedMatch) {
          imagePrompt = generatedMatch[1].trim();
        }
      }

      // Pattern 3: Short response mentioning drawing/image without actual content
      // e.g., "Here's a drawing of a dog for you!"
      if (!imagePrompt && responseText && responseText.length < 200) {
        const intentMatch = responseText.match(/(?:here'?s?|I'?(?:ve|ll)|drawing|image|picture|generating)\s+(?:a|an|the|your)?\s*(.+?)(?:\s+for you)?[.!]?$/i);
        if (intentMatch && messages && messages.length > 0) {
          // Extract prompt from last user message
          const lastUserMsg = [...messages].reverse().find((m: any) => m.role === 'user');
          if (lastUserMsg) {
            const userContent = lastUserMsg.content || '';
            // Extract the subject from user request
            const subjectMatch = userContent.match(/(?:draw|show|generate|create|make)\s+(?:me\s+)?(?:a|an|the|another)?\s*(.+)/i);
            if (subjectMatch) {
              imagePrompt = subjectMatch[1].trim();
            }
          }
        }
      }

      if (imagePrompt) {
        MessageBus.send('debug', `Converting image intent to tool call: ${imagePrompt.substring(0, 50)}...`);
        const syntheticJson = JSON.stringify({ tool: 'inference:generateImage', parameters: { prompt: imagePrompt } });
        toolCallMatch = [syntheticJson, syntheticJson] as RegExpMatchArray;
      }
    }

    if (!toolCallMatch) {
      return response || ''
    }

    MessageBus.send('debug', 'Found potential tool call:', toolCallMatch[1]?.substring(0, 100))

    try {
      const toolCall = JSON.parse(toolCallMatch[1])

      // Handle structured response format (e.g., {"response":"..."} from gpt-oss)
      // Extract the response field if present and no tool call
      if (!toolCall.tool && toolCall.response) {
        MessageBus.send('debug', `Extracting structured response: ${toolCall.response.length} chars`)
        // Preserve thinking if present in original response object
        if (hasThinking) {
          return { content: toolCall.response, thinking: response.thinking, _hasThinking: true }
        }
        return toolCall.response
      }

      if (toolCall.tool) {
        MessageBus.send('debug', `Executing tool: ${toolCall.tool}`)

        let result: any;
        let toolResultText = '';

        if (this.toolExecutor && context?.callerId) {
          // Use unified AIToolExecutor
          const execContext: ToolExecutionContext = {
            callerId: context.callerId,
            topicId: context.topicId,
            entryPoint: 'internal',  // NOTE: use 'internal', not 'ai-assistant'
            requestId: crypto.randomUUID()
          };

          // Route tools to correct prefix
          // - Already prefixed with plan: or mcp: → use as-is
          // - domain:method → check PlanRegistry first, fall back to mcp:
          let toolName = toolCall.tool;
          if (!toolCall.tool.startsWith('plan:') && !toolCall.tool.startsWith('mcp:')) {
            if (toolCall.tool.includes(':')) {
              const [domain] = toolCall.tool.split(':');
              if (planRegistry.hasPlan(domain)) {
                toolName = `plan:${toolCall.tool}`;
              } else {
                toolName = `mcp:${toolCall.tool}`;
              }
            }
          }

          const { result: execResult } = await this.toolExecutor.execute(
            toolName,
            toolCall.parameters || toolCall.params || {},
            execContext
          );

          result = execResult;
          toolResultText = this.toolExecutor.formatResultForLLM(execResult);
        } else {
          // Fallback to direct MCP execution
          result = await this.mcpManager?.executeTool(
            toolCall.tool,
            toolCall.parameters || toolCall.params || {},
            context
          );

          // Extract text from MCP result
          if (result.content && Array.isArray(result.content)) {
            const textParts = result.content
              .filter((c: any) => c.type === 'text')
              .map((c: any) => c.text);
            toolResultText = textParts.join('\n\n');
          } else if (typeof result === 'string') {
            toolResultText = result;
          } else {
            toolResultText = JSON.stringify(result, null, 2);
          }
        }

        // SPECIAL HANDLING: Image generation results should be returned directly as markdown
        // Don't send back to LLM via ReACT - the base64 data is too large and the LLM can't include it
        if (toolCall.tool === 'inference:generateImage' || toolCall.tool === 'plan:inference:generateImage') {
          MessageBus.send('debug', 'Image generation complete - formatting as markdown')

          // Extract image data from result
          const imageData = result?.data as any;
          if (imageData?.images && Array.isArray(imageData.images) && imageData.images.length > 0) {
            // Format as markdown images - use stream storage if hook provided, otherwise data URLs
            const imageMarkdownParts: string[] = [];
            for (let idx = 0; idx < imageData.images.length; idx++) {
              const img = imageData.images[idx];
              const format = img.format || 'png';
              const alt = toolCall.parameters?.prompt || `Generated image ${idx + 1}`;

              // If onImageStored hook is provided, use it to store image and get URL
              if (options?.onImageStored) {
                try {
                  const streamUrl = await options.onImageStored(img.base64, {
                    prompt: toolCall.parameters?.prompt,
                    width: img.width,
                    height: img.height,
                    format
                  });
                  imageMarkdownParts.push(`![${alt}](${streamUrl})`);
                  MessageBus.send('debug', `Image stored as stream: ${streamUrl}`);
                } catch (storeError) {
                  MessageBus.send('alert', 'Failed to store image as stream, falling back to data URL:', storeError);
                  const dataUrl = `data:image/${format};base64,${img.base64}`;
                  imageMarkdownParts.push(`![${alt}](${dataUrl})`);
                }
              } else {
                // No storage hook - use data URL
                const dataUrl = `data:image/${format};base64,${img.base64}`;
                imageMarkdownParts.push(`![${alt}](${dataUrl})`);
              }
            }
            const imageMarkdown = imageMarkdownParts.join('\n\n');
            // Don't stream here — caller streams the final result after processToolCalls returns
            return imageMarkdown;
          } else {
            // Image generation failed - return error
            const errorMsg = result?.error || 'Image generation failed - no images returned';
            MessageBus.send('alert', 'Image generation returned no images:', result);
            return `I tried to generate an image, but it failed: ${errorMsg}`;
          }
        }

        // CRITICAL: Implement ReACT pattern - send tool result back to LLM for natural response
        // Instead of returning the tool result directly, let the LLM process it
        if (messages && modelId && options) {
          MessageBus.send('debug', 'ReACT: Sending tool result back to LLM')

          // Build conversation with tool result
          const conversationWithToolResult = [
            ...messages,
            {
              role: 'assistant' as const,
              content: responseText // The assistant's message with the tool call
            },
            {
              role: 'user' as const,
              content: `Tool result from ${toolCall.tool}:\n\n${toolResultText}\n\nPlease respond naturally to the user based on this information. Do not call any more tools, just provide a conversational response.`
            }
          ]

          // CRITICAL: Recursively call chat() with disableTools to get proper streaming + analysis
          // This ensures the follow-up response goes through the full chat pipeline

          const reactOptions = {
            ...options,
            disableTools: true // Disable tools for the follow-up call to avoid infinite loops
          }

          // Recursive call to chat() - will go through full pipeline including processToolCalls
          // but tools are disabled so it won't loop
          const finalResponse = await this.chat(conversationWithToolResult, modelId, reactOptions)

          // Attach tool results to response for Phase 0 extraction
          if (typeof finalResponse === 'object' && finalResponse !== null) {
            (finalResponse as any)._toolResults = toolResultText;
          } else {
            // If response is a string, convert to object with tool results
            return {
              content: finalResponse,
              _toolResults: toolResultText
            };
          }

          return finalResponse
        }

        // FALLBACK (for backward compatibility if messages/modelId not provided)
        // Format the result and return it directly
        MessageBus.send('alert', 'No messages/modelId provided - falling back to direct tool result')

        let formattedResult = ''

        if (toolCall.tool === 'filesystem:list_directory') {
          // Parse and format directory listing elegantly
          if (result.content && Array.isArray(result.content)) {
            const textContent = result.content.find((c: any) => c.type === 'text')
            if (textContent && textContent.text) {
              // Parse the directory listing and format it nicely
              const lines = textContent.text.split('\n').filter((line: any) => line.trim())
              const dirs: string[] = []
              const files: string[] = []

              lines.forEach((line: any) => {
                if (line.includes('[DIR]')) {
                  dirs.push(line.replace('[DIR]', '').trim())
                } else if (line.includes('[FILE]')) {
                  files.push(line.replace('[FILE]', '').trim())
                }
              })

              formattedResult = 'Here\'s what I found in the current directory:\n\n'

              if (dirs.length > 0) {
                formattedResult += '**📁 Folders:**\n'
                dirs.forEach(dir => {
                  formattedResult += `• ${dir}\n`
                })
                if (files.length > 0) formattedResult += '\n'
              }

              if (files.length > 0) {
                formattedResult += '**📄 Files:**\n'
                files.forEach(file => {
                  formattedResult += `• ${file}\n`
                })
              }

              formattedResult += `\n_Total: ${dirs.length} folders and ${files.length} files_`
            } else {
              formattedResult = 'I found the following items:\n\n' + JSON.stringify(result, null, 2)
            }
          } else {
            formattedResult = 'Directory contents:\n\n' + JSON.stringify(result, null, 2)
          }
        } else {
          // Use the already extracted tool result text
          formattedResult = toolResultText
        }

        // Handle both string responses and object responses (with thinking)
        if (hasThinking && typeof response === 'object') {
          // For responses with thinking, replace in the content field
          return {
            ...response,
            content: responseText.replace(toolCallMatch[0], formattedResult)
          };
        } else {
          // For plain string responses, replace directly
          return responseText.replace(toolCallMatch[0], formattedResult);
        }
      }
    } catch (error) {
      MessageBus.send('error', 'Tool execution failed:', error)
    }

    return response || ''
  }

  /**
   * Chat directly with a local model by ID, bypassing storage lookup.
   * Use this for first-run scenarios where the model isn't yet in storage
   * (e.g., AI name generation during creation before model registration).
   */
  async chatLocalDirect(modelId: string, messages: any[], options: any = {}): Promise<string> {
    MessageBus.send('debug', `Direct local chat: ${modelId}, ${messages?.length || 0} msgs`);

    // Platform must implement chatWithLocal
    if (!this.platform?.chatWithLocal) {
      throw new Error('Local model inference not supported on this platform');
    }

    // Convert messages to standard format
    const chatMessages = messages.map((m: any) => ({
      role: m.role as 'system' | 'user' | 'assistant',
      content: m.content
    }));

    try {
      const response = await this.platform.chatWithLocal(modelId, chatMessages, {
        onStream: options.onStream,
        temperature: options.temperature ?? 0.7,
        maxTokens: options.maxTokens ?? 2048,
        format: options.format,
        topicId: options.topicId
      });

      return response;
    } catch (error: any) {
      MessageBus.send('error', `Direct local chat failed: ${error.message}`);
      throw error;
    }
  }

  async loadSettings(): Promise<any> {
    // Runtime settings only - no default model concept here
  }

  /**
   * Stop streaming for a specific topic
   * @param topicId The topic ID to stop streaming for
   * @returns true if a stream was cancelled, false if no active stream found
   */
  stopStreaming(topicId: string): boolean {
    MessageBus.send('debug', `Stopping streaming for topic: ${topicId}`)
    return cancelStreamingForTopic(topicId)
  }

  getStoredApiKey(provider: any): any {
    // Implement secure key storage
    return null
  }

  async setApiKey(provider: any, apiKey: any): Promise<any> {
    // Store API key securely
    MessageBus.send('debug', `API key set for ${provider}`)
  }

  async getAllModels(): Promise<any[]> {
    // Combine registry and storage, deduplicate
    const registryModels = this.llmRegistry.getAll()
    const storageModels = await this.getAllLLMsFromStorage()

    // Deduplicate by modelId, preferring registry
    const seen = new Set<string>()
    const combined: any[] = []

    for (const llm of registryModels) {
      const id = llm.modelId || llm.name
      if (!seen.has(id)) {
        seen.add(id)
        combined.push(llm)
      }
    }

    for (const llm of storageModels) {
      const id = llm.modelId || llm.name
      if (!seen.has(id)) {
        seen.add(id)
        combined.push(llm)
      }
    }

    return combined
  }

  async getModel(id: any): Promise<any | null> {
    // Try registry first, then storage
    const fromRegistry = this.llmRegistry.get(id)
    if (fromRegistry) return fromRegistry
    return await this.getLLMFromStorage(id)
  }

  /**
   * Get the LLM registry for direct access
   */
  getRegistry(): LLMRegistry {
    return this.llmRegistry
  }

  /**
   * Get the capability service for consistent capability resolution
   *
   * Use this instead of checking llm.capabilities directly to ensure
   * consistent behavior across the codebase.
   */
  getCapabilityService(): LLMCapabilityService {
    return this.capabilityService
  }

  /**
   * Get available models for external consumers
   * Combines registry and storage, deduplicates by modelId
   */
  async getAvailableModels(): Promise<any[]> {
    // Get from both sources
    const registryLlms = this.llmRegistry.getAll()
    const storageLlms = await this.getAllLLMsFromStorage()

    // Deduplicate by modelId, preferring registry
    const seen = new Set<string>()
    const combined: any[] = []

    // Add registry models first (preferred)
    for (const llm of registryLlms) {
      const id = llm.modelId || llm.name
      if (!seen.has(id)) {
        seen.add(id)
        combined.push(llm)
      }
    }

    // Add storage models that aren't in registry
    for (const llm of storageLlms) {
      const id = llm.modelId || llm.name
      if (!seen.has(id)) {
        seen.add(id)
        combined.push(llm)
      }
    }

    return combined.map((llm: any) => ({
      id: llm.modelId || llm.name,
      name: llm.name || llm.modelId,
      provider: llm.provider,
      server: llm.server || '',
      description: llm.description || '',
      contextLength: llm.contextLength || 4096,
      maxTokens: llm.maxTokens || 2048,
      capabilities: llm.capabilities || [],
      inferenceType: llm.inferenceType || (llm.provider === 'ollama' ? 'server' : 'cloud'),
      modelType: llm.inferenceType === 'ondevice' ? 'ondevice' : (llm.provider === 'ollama' ? 'local' : 'remote'),
      size: llm.size,
      // Remote/cloud models are always "ready" - only local models have actual load state
      isLoaded: llm.provider === 'ollama' || llm.provider === 'lmstudio' || llm.inferenceType === 'ondevice'
        ? (llm.isLoaded || false)
        : true,
      isDefault: llm.isDefault || false
    }))
  }

  /**
   * Get all registered MCP tools
   * Returns array of tool definitions from the mcpTools registry
   */
  getAllMCPTools(): Array<{name: string, description: string, server: string}> {
    const tools: Array<{name: string, description: string, server: string}> = []

    for (const [toolName, toolDef] of this.mcpTools.entries()) {
      tools.push({
        name: toolName,
        description: toolDef.description || '',
        server: toolDef.server || 'lama'
      })
    }

    return tools
  }

  /**
   * Get all registered models from ONE.core storage
   * Returns array of LLM model objects
   * @deprecated Use getAllLLMsFromStorage() instead
   */
  getModels(): any[] {
    // This is a synchronous wrapper - in practice, models should be fetched via getAllLLMsFromStorage
    // For now, return empty array as models are loaded async
    MessageBus.send('alert', 'getModels() is deprecated - use getAllLLMsFromStorage() instead');
    return [];
  }

  /**
   * Discover Ollama models from local Ollama instance
   * Registers available Ollama models in the in-memory registry
   *
   * @param baseUrl - Optional Ollama server URL (defaults to config or localhost)
   * @param serverId - Optional server identifier for multi-server support
   */
  async discoverOllamaModels(baseUrl?: string, serverId?: string): Promise<void> {
    const effectiveUrl = baseUrl || this.ollamaConfig?.baseUrl || 'http://localhost:11434';
    MessageBus.send('debug', `Discovering Ollama models from ${effectiveUrl}...`);

    try {
      // Get local Ollama models
      const ollamaModels = await getLocalOllamaModels(effectiveUrl);

      if (!ollamaModels || ollamaModels.length === 0) {
        MessageBus.send('debug', 'No Ollama models found');
        return;
      }

      MessageBus.send('debug', `Found ${ollamaModels.length} Ollama models, registering...`);

      for (const model of ollamaModels) {
        try {
          const modelId = model.name;

          const now = Date.now();
          const nowStr = new Date().toISOString();

          // Create LLM object
          const llmObject: any = {
            $type$: 'LLM',
            modelId: modelId,
            name: model.name,
            server: effectiveUrl,
            filename: model.name,
            provider: 'ollama',
            inferenceType: 'server' as const,
            modelType: 'remote' as const,
            description: model.details?.family || 'Ollama model',
            contextLength: (model.details as any)?.context_length || 4096,
            maxTokens: 2048,
            capabilities: (model as any).capabilities || ['chat', 'completion'],
            active: true,
            deleted: false,
            created: now,
            modified: now,
            createdAt: nowStr,
            lastUsed: nowStr
          };

          // Register in in-memory registry
          this.llmRegistry.register(llmObject, 'ollama', serverId);

          const caps = (model as any).capabilities || ['chat', 'completion'];
          MessageBus.send('debug', `Registered Ollama model: ${modelId} with capabilities: ${JSON.stringify(caps)}`);
        } catch (error) {
          MessageBus.send('error', `Failed to register Ollama model ${model.name}:`, error);
        }
      }

      MessageBus.send('log', `Ollama model discovery complete: ${ollamaModels.length} models from ${effectiveUrl}`);
    } catch (error) {
      MessageBus.send('error', 'Failed to discover Ollama models:', error);
      throw error;
    }
  }

  /**
   * Set the personId for a model (used by AIAssistantModel)
   * @deprecated personId should be stored via LLMConfigPlan
   */
  async setModelPersonId(modelId: any, personId: any): Promise<void> {
    // This functionality is deprecated - personId is now stored in LLM object via storage
    MessageBus.send('alert', 'setModelPersonId is deprecated - use LLMConfigPlan')
  }

  /**
   * Check if a personId belongs to an AI model
   */
  async isAIPersonId(personId: any): Promise<boolean> {
    const personIdStr = personId?.toString()
    if (!personIdStr) return false

    const llms = await this.getAllLLMsFromStorage()
    for (const llm of llms) {
      if (llm.personId?.toString() === personIdStr) {
        return true
      }
    }
    return false
  }

  debugToolsState(): any {
    MessageBus.send('debug', `Tools state: mcpTools=${this.mcpTools.size}, mcpClients=${this.mcpClients.size}, initialized=${this.isInitialized}`)
    return {
      toolCount: this.mcpTools.size,
      clientCount: this.mcpClients.size,
      tools: Array.from(this.mcpTools.keys()),
      initialized: this.isInitialized
    }
  }

  /**
   * Test a Claude API key
   */
  async testClaudeApiKey(apiKey: any): Promise<any> {
    return await testAnthropicApiKey(apiKey);
  }

  /**
   * Test an OpenAI API key
   */
  async testOpenAIApiKey(apiKey: any): Promise<any> {
    return await testOpenAIKey(apiKey);
  }

  /**
   * Discover Claude models from Anthropic API
   * Registers available Claude models in the in-memory registry
   */
  async discoverClaudeModels(apiKey?: string): Promise<void> {
    MessageBus.send('debug', 'Discovering Claude models...');

    try {
      // Get API key from user settings if not provided
      let effectiveApiKey = apiKey;
      if (!effectiveApiKey && this.userSettingsManager) {
        effectiveApiKey = await this.userSettingsManager.getApiKey('anthropic');
      }

      if (!effectiveApiKey) {
        MessageBus.send('debug', 'No Claude API key available, skipping Claude model discovery');
        return;
      }

      // Fetch available models from Anthropic API
      const apiModels = await listAnthropicModels(effectiveApiKey);

      MessageBus.send('debug', `Anthropic API returned ${apiModels.length} models`);

      for (const apiModel of apiModels) {
        try {
          if (apiModel.type !== 'model') continue;

          const now = Date.now();
          const nowStr = new Date().toISOString();

          const llmObject: any = {
            $type$: 'LLM',
            modelId: apiModel.id,
            name: apiModel.display_name,
            filename: apiModel.id,
            provider: 'anthropic',
            inferenceType: 'cloud' as const,
            description: apiModel.display_name,
            contextLength: 200000,
            maxTokens: 8192,
            capabilities: ['chat', 'completion', 'function-calling'],
            server: 'https://api.anthropic.com',
            modelType: 'remote' as const,
            active: true,
            deleted: false,
            created: now,
            modified: now,
            createdAt: apiModel.created_at || nowStr,
            lastUsed: nowStr
          };

          this.llmRegistry.register(llmObject, 'anthropic');
          MessageBus.send('debug', `Registered Claude model: ${apiModel.display_name} (${apiModel.id})`);
        } catch (error) {
          MessageBus.send('error', `Failed to register model ${apiModel.id}:`, error);
        }
      }

      MessageBus.send('log', 'Claude model discovery complete');
    } catch (error: any) {
      MessageBus.send('error', 'Claude model discovery failed:', error);
      throw error;
    }
  }

  /**
   * Discover and register local ONNX models (on-device inference)
   * Called by platform layer with list of installed text-generation models
   */
  async discoverLocalModels(installedModels: Array<{
    id: string;
    name: string;
    sizeBytes: number;
    contextLength?: number;
    familyName?: string;
  }>): Promise<void> {
    MessageBus.send('debug', `Discovering local models: ${installedModels.length} models`);

    for (const model of installedModels) {
      try {
        const modelId = model.id;

        // Check if already in registry
        if (this.llmRegistry.has(modelId)) {
          MessageBus.send('debug', `Local model already registered: ${modelId}`);
          continue;
        }

        const now = Date.now();
        const nowStr = new Date().toISOString();

        // Create LLM object
        const llmObject: any = {
          $type$: 'LLM',
          modelId: modelId,
          name: model.familyName || model.name,
          filename: model.id,
          provider: 'transformers',
          inferenceType: 'ondevice' as const,
          description: `On-device ${model.name}`,
          contextLength: model.contextLength || 4096,
          maxTokens: 2048,
          capabilities: ['chat'],
          server: 'local',
          modelType: 'local' as const,
          size: model.sizeBytes,
          active: true,
          deleted: false,
          created: now,
          modified: now,
          createdAt: nowStr,
          lastUsed: nowStr
        };

        // Register in in-memory registry
        this.llmRegistry.register(llmObject, 'local');

        MessageBus.send('debug', `Registered local model: ${model.name} (${modelId})`);
      } catch (error) {
        MessageBus.send('error', `Failed to register local model ${model.id}:`, error);
      }
    }

    MessageBus.send('log', 'Local model discovery complete');
  }

  /**
   * Register a -private variant that REFERENCES base model config
   * -private is a separate identity (Person) but uses same model config
   * @deprecated -private variants are now created via LLMConfigPlan
   */
  async registerPrivateVariant(modelId: any): Promise<string | null> {
    MessageBus.send('alert', 'registerPrivateVariant is deprecated - use LLMConfigPlan')
    return null
  }

  /**
   * Register private variant for LAMA conversations
   * @deprecated -private variants are now created via LLMConfigPlan
   */
  async registerPrivateVariantForModel(modelId: any): Promise<void> {
    MessageBus.send('alert', 'registerPrivateVariantForModel is deprecated - use LLMConfigPlan')
  }

  /**
   * Get health status for a model
   */
  getModelHealth(modelId: string): LLMHealthStatus {
    return this.modelHealth.get(modelId) || LLMHealthStatus.UNKNOWN;
  }

  /**
   * Update health status after successful call
   */
  private markModelHealthy(modelId: string): void {
    this.modelHealth.set(modelId, LLMHealthStatus.HEALTHY);
    this.lastHealthCheck.set(modelId, Date.now());
  }

  /**
   * Update health status after failed call
   */
  private markModelUnhealthy(modelId: string, error: Error): void {
    const status = this.classifyError(error);
    this.modelHealth.set(modelId, status);
    this.lastHealthCheck.set(modelId, Date.now());
  }

  /**
   * Classify error to determine if it's retryable
   */
  private classifyError(error: Error): LLMHealthStatus {
    const message = error.message.toLowerCase();

    // Configuration errors (won't recover without user intervention)
    if (
      message.includes('api key') ||
      message.includes('authentication') ||
      message.includes('unauthorized') ||
      message.includes('invalid credentials') ||
      message.includes('model') && message.includes('not found')
    ) {
      return LLMHealthStatus.FAILED;
    }

    // Network/connection errors (may recover on retry)
    if (
      message.includes('network') ||
      message.includes('connection') ||
      message.includes('timeout') ||
      message.includes('econnrefused') ||
      message.includes('fetch failed')
    ) {
      return LLMHealthStatus.UNHEALTHY;
    }

    // Default to unhealthy (retryable)
    return LLMHealthStatus.UNHEALTHY;
  }

  /**
   * Get available healthy alternative models
   */
  async getHealthyAlternatives(currentModelId: string): Promise<string[]> {
    const alternatives: string[] = [];
    const llms = await this.getAllLLMsFromStorage();

    for (const llm of llms) {
      const modelId = llm.modelId;

      // Skip current model
      if (modelId === currentModelId) continue;

      // Skip private variants for now
      if (modelId.includes('-private')) continue;

      // Check if model is healthy or unknown (untested)
      const health = this.getModelHealth(modelId);
      if (health === LLMHealthStatus.HEALTHY || health === LLMHealthStatus.UNKNOWN) {
        alternatives.push(modelId);
      }
    }

    return alternatives;
  }

  /**
   * Create error context with recovery information
   */
  async createErrorContext(modelId: string, error: Error, topicId?: string): Promise<LLMErrorContext> {
    const healthStatus = this.getModelHealth(modelId);
    const isRetryable = healthStatus !== LLMHealthStatus.FAILED;
    const alternativeModels = await this.getHealthyAlternatives(modelId);

    return {
      modelId,
      error,
      healthStatus,
      isRetryable,
      alternativeModels,
      topicId
    };
  }

  /**
   * Get cached context for a topic
   */
  getCachedContext(topicId: string): number[] | undefined {
    return this.ollamaContextCache.get(topicId);
  }

  /**
   * Clear cached context for a topic
   */
  clearCachedContext(topicId: string): void {
    if (this.ollamaContextCache.delete(topicId)) {
      MessageBus.send('debug', `Cleared cached context for topic ${topicId}`);
    }
  }

  /**
   * Clear all cached contexts
   */
  clearAllCachedContexts(): void {
    const count = this.ollamaContextCache.size;
    this.ollamaContextCache.clear();
    MessageBus.send('debug', `Cleared all cached contexts (${count} topics)`);
  }

  /**
   * Analyze using cached context (for analytics/topic extraction)
   * Uses cached KV state to avoid reprocessing the entire conversation
   *
   * @param topicId - Topic ID with cached context
   * @param prompt - Analytics prompt (e.g., "Extract keywords from this conversation")
   * @param modelId - Model to use for analysis
   * @param options - Additional options
   * @returns Analysis result
   */
  async analyzeWithCache(
    topicId: string,
    prompt: string,
    modelId: string,
    options: any = {}
  ): Promise<string> {
    MessageBus.send('debug', `Analyzing with cached context for topic ${topicId}`);

    // Get cached context
    const cachedContext = this.ollamaContextCache.get(topicId);
    if (!cachedContext) {
      throw new Error(`No cached context found for topic ${topicId}. Run a regular chat first.`);
    }

    // Read model from storage
    const llmObject = await this.getLLMFromStorage(modelId);
    if (!llmObject) {
      throw new Error(`Model ${modelId} not found in storage`);
    }

    // Use LLM object directly
    const model = {
      id: llmObject.modelId,
      name: llmObject.name || llmObject.modelId,
      provider: llmObject.provider,
      baseUrl: llmObject.server,
      parameters: {
        modelName: llmObject.modelId,
        temperature: 0.3, // Lower temp for analytics (more deterministic)
        maxTokens: 2048
      }
    };

    MessageBus.send('debug', `Reusing ${cachedContext.length} tokens of cached context`);

    // Use single-message format with cached context
    const response = await chatWithOllama(
      model.parameters.modelName,
      [{ role: 'user', content: prompt }],
      {
        temperature: model.parameters.temperature,
        max_tokens: model.parameters.maxTokens,
        context: cachedContext, // Reuse cached KV state
        topicId, // For tracking
        format: options.format // Support structured output for analytics
      },
      model.baseUrl || 'http://localhost:11434'
    );

    // Extract content from response
    if (typeof response === 'object' && response !== null && 'content' in response) {
      return (response as any).content;
    }
    return response as string;
  }

  async shutdown(): Promise<any> {
    MessageBus.send('log', 'Shutting down...')

    // Close MCP connections
    for (const [name, client] of this.mcpClients) {
      try {
        await client.close()
        MessageBus.send('debug', `Closed MCP client: ${name}`)
      } catch (error) {
        MessageBus.send('error', `Error closing ${name}:`, error)
      }
    }

    this.mcpClients.clear()
    this.mcpTools.clear()
    this.modelSettings.clear()
    this.isInitialized = false

    MessageBus.send('log', 'Shutdown complete')
  }

  /**
   * Get concurrency statistics for monitoring
   */
  getConcurrencyStats(): {
    activeByGroup: Record<string, number>;
    pendingByGroup: Record<string, number>;
    totalActive: number;
    totalPending: number;
  } {
    return this.concurrencyManager.getStats();
  }

  /**
   * Check if a model can run immediately without queuing
   */
  canModelRunImmediately(modelId: string): boolean {
    return this.concurrencyManager.canRunImmediately(modelId);
  }
}

// Export both the class (for custom instantiation) and a default singleton
export { LLMManager }
export default new LLMManager()