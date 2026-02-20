/**
 * Platform-agnostic LLM types for lama.ui
 *
 * These types define the data structures used by LLM UI components.
 * Components accept lama.core Plan instances (LLMConfigPlan, AIPlan) directly.
 */

/**
 * Model provider types
 */
export type ModelProvider =
  | 'ollama'
  | 'anthropic'
  | 'openai'
  | 'deepseek'
  | 'qwen'
  | 'lmstudio'
  | 'google'
  | 'cohere'
  | 'mistral'
  | 'perplexity'
  | 'x.ai'
  | 'local'

/**
 * GPU capability information for local model inference
 */
export interface GPUCapability {
  /** Whether WebGPU is available for GPU-accelerated inference */
  available: boolean
  /** GPU adapter name if available */
  adapterName?: string
  /** GPU vendor if available */
  vendor?: string
  /** Architecture if available */
  architecture?: string
  /** Error message if detection failed */
  error?: string
}

/**
 * Device type for local model inference
 */
export type InferenceDevice = 'webgpu' | 'wasm'

/**
 * Model option in selection UI
 */
export interface ModelOption {
  /** Unique model identifier (e.g., 'claude-sonnet-4-5-20250929', 'ollama:llama3.2:latest') */
  id: string
  /** Human-readable name */
  name: string
  /** Size indicator (e.g., '3.2GB', 'Cloud') */
  size: string
  /** Brief description of capabilities */
  description: string
  /** Whether model needs to be downloaded */
  requiresDownload: boolean
  /** Whether model requires API key */
  apiKey?: boolean
  /** Model provider */
  provider?: ModelProvider
}

/**
 * Model selection result passed to onComplete callbacks
 */
export interface ModelSelection {
  /** Model identifier */
  id: string
  /** Model provider - determines which chat method to use */
  provider?: ModelProvider
}

/**
 * Ollama-specific model info
 */
export interface OllamaModelInfo {
  /** Model name (e.g., 'llama3.2:latest') */
  name: string
  /** Size in bytes */
  size: number
  /** Model digest hash */
  digest?: string
  /** Modified timestamp */
  modified_at?: string
  /** Additional details */
  details?: {
    family?: string
    parameter_size?: string
    quantization_level?: string
  }
}

/**
 * LLM configuration object (stored in ONE.core)
 */
export interface LLMConfig {
  /** Configuration ID (SHA256IdHash) */
  id: string
  /** Model identifier */
  modelId: string
  /** Human-readable model name */
  modelName: string
  /** Provider name */
  provider: string
  /** Custom system prompt */
  systemPrompt?: string
  /** Whether this is the active/default model */
  active: boolean
  /** Creation timestamp */
  created: number
  /** Last modified timestamp */
  modified: number
  /** Encrypted API key (if applicable) */
  encryptedApiKey?: string
}

/**
 * Ollama server information
 */
export interface OllamaServer {
  /** Server URL */
  url: string
  /** Whether server is reachable */
  available: boolean
  /** Server version (if available) */
  version?: string
}

/**
 * Download progress information
 */
export interface DownloadProgress {
  /** Model being downloaded */
  modelId: string
  /** Download status */
  status?: 'downloading' | 'completed' | 'failed' | 'cancelled'
  /** Bytes downloaded */
  downloaded: number
  /** Total bytes to download */
  total: number
  /** Progress percentage (0-100) */
  percentage: number
  /** Current download speed (bytes/sec) */
  speed?: number
  /** Estimated time remaining (milliseconds) */
  estimatedTime?: number
  /** Error message if failed */
  error?: string
  /** Device being used for inference (webgpu or wasm) */
  device?: InferenceDevice
}

/**
 * Minimal interfaces matching lama.core Plan methods
 *
 * These interfaces define ONLY the methods that UI components need.
 * They match the signatures from lama.core Plans (LLMConfigPlan, AIPlan)
 * but without creating a build-time dependency.
 *
 * Platforms pass their Plan instances directly - duck typing ensures compatibility.
 */

/** Minimal interface for LLM configuration operations */
export interface LLMConfigOperations {
  /** Get all LLM configurations */
  getAllConfigs: () => Promise<Array<{
    id: string
    modelId: string
    modelName: string
    provider: string
    systemPrompt?: string
    active: boolean
    created: number
    modified: number
    encryptedApiKey?: string
  }>>

  /** Update system prompt */
  updateSystemPrompt: (params: { llmId: string; systemPrompt: string }) => Promise<void>

  /** Regenerate system prompt to default */
  regenerateSystemPrompt: (params: { llmId: string }) => Promise<{ success: boolean; systemPrompt?: string; error?: string }>

  /** Update API key (encrypted) */
  updateApiKey: (params: { llmId: string; apiKey: string }) => Promise<void>

  /** Test Ollama connection (without model list - use testConnectionAndDiscoverModels for that) */
  testConnection: (params: { server: string; authToken?: string }) => Promise<{
    success: boolean
    error?: string
    models?: any[]
  }>

  /** Test connection AND refresh LLMManager's model list - ensures UI shows registered models */
  testConnectionAndDiscoverModels: (params: { server: string; authToken?: string; serviceName?: string }) => Promise<{
    success: boolean
    version?: string
    error?: string
    errorCode?: string
    models?: any[]
    needsSetup?: boolean
  }>

  /** Get available Ollama models */
  getAvailableModels: (params?: { server?: string; authToken?: string }) => Promise<{
    success: boolean
    models?: any[]
    error?: string
  }>

  /** Set/create LLM configuration */
  setConfig: (params: {
    modelType: 'local' | 'remote'
    modelName: string
    setAsActive: boolean
    server?: string
    authToken?: string
  }) => Promise<{
    success: boolean
    configHash?: string
    error?: string
  }>

  /** Get server's default URLs for local LLM servers (respects env vars for Docker) */
  getServerDefaults?: () => Promise<{
    success: boolean
    data?: {
      ollamaUrl: string
      lmstudioUrl: string
    }
    error?: string
  }>
}

/** AI personality configuration */
export interface AIPersonality {
  creationContext?: {
    device: string
    locale: string
    time: number
    app: string
  }
  traits?: string[]
  /** Knowledge work plugin skills (e.g., ["sales", "productivity"]) */
  skills?: string[]
  systemPromptAddition?: string
}

/** AI object with personality data */
export interface AIInfo {
  aiId: string
  displayName: string
  modelId: string
  personality?: AIPersonality
}

/** Minimal interface for AI operations */
export interface AIOperations {
  /** Set default model with optional display name and email from AI creation */
  setDefaultModel: (modelId: string, displayName?: string, email?: string) => Promise<void>

  /** Get current default model */
  getDefaultModel: () => Promise<string | null>

  /** Generate a name for an AI using the specified model */
  generateAIName?: (modelId: string) => Promise<{
    success: boolean
    name?: string
    email?: string
    error?: string
  }>

  /** Get AI info by person ID hash string (for AI personality editing) */
  getAIByPersonIdHash?: (personIdHash: string) => AIInfo | null

  /** Update AI personality (system prompt addition, traits) */
  updateAIPersonality?: (personIdHash: string, personality: { systemPromptAddition?: string; traits?: string[] }) => Promise<void>
}

/** Combined operations (for convenience) */
export interface LLMPlanOperations extends LLMConfigOperations, AIOperations {}
