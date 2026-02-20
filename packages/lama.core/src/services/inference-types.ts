/**
 * Inference Types
 *
 * Core types for the unified inference system that supports
 * multiple capabilities (text, image, audio, embedding) across
 * different server backends (Ollama, DGX, cloud APIs).
 */

/**
 * Capabilities that inference servers/models can provide
 */
export type InferenceCapability = 'text' | 'image' | 'audio' | 'embedding' | 'video';

/**
 * Server type - determines protocol and discovery mechanism
 */
export type ServerType = 'ollama' | 'lmstudio' | 'dgx' | 'cloud' | 'local';

/**
 * Server health status
 */
export type ServerStatus = 'online' | 'offline' | 'unknown' | 'error';

/**
 * Reference to a model on a server
 */
export interface ModelRef {
  /** Model identifier (e.g., "flux.2-dev", "llama3:latest") */
  id: string;
  /** Human-readable name */
  name: string;
  /** What this model can do */
  capability: InferenceCapability;
  /** Model size in bytes (if known) */
  size?: number;
}

/**
 * Inference server - a backend that can run models
 *
 * Examples:
 * - Ollama server at localhost:11434
 * - DGX Spark running diffusers at 192.168.1.100:8000
 * - Cloud API endpoint (Anthropic, OpenAI)
 */
export interface InferenceServer {
  /** Unique identifier (e.g., "dgx-spark-home", "ollama-local") */
  id: string;
  /** Human-readable name */
  name: string;
  /** Server endpoint URL (e.g., "http://192.168.1.100:8000") */
  endpoint: string;
  /** Server type - determines protocol */
  type: ServerType;
  /** What capabilities this server provides */
  capabilities: InferenceCapability[];
  /** Models available on this server (populated by discovery) */
  models: ModelRef[];
  /** Current health status */
  status: ServerStatus;
  /** Last successful health check timestamp */
  lastSeen: number;
  /** Last error message (if status is 'error') */
  lastError?: string;
  /** Whether this server was manually configured vs discovered */
  manual: boolean;
  /** Optional authentication token */
  authToken?: string;
}

/**
 * Configuration for adding a new server
 */
export interface ServerConfig {
  /** Unique identifier */
  id: string;
  /** Human-readable name */
  name: string;
  /** Server endpoint URL */
  endpoint: string;
  /** Server type */
  type: ServerType;
  /** Expected capabilities (verified on connect) */
  capabilities?: InferenceCapability[];
  /** Optional auth token */
  authToken?: string;
}

/**
 * Result of a server health check
 */
export interface HealthCheckResult {
  status: ServerStatus;
  latencyMs?: number;
  error?: string;
  capabilities?: InferenceCapability[];
  models?: ModelRef[];
}

/**
 * Events emitted by ServerRegistry
 */
export interface ServerRegistryEvents {
  /** Server added to registry */
  onServerAdded: (server: InferenceServer) => void;
  /** Server removed from registry */
  onServerRemoved: (serverId: string) => void;
  /** Server status changed */
  onServerStatusChanged: (server: InferenceServer, oldStatus: ServerStatus) => void;
  /** Models discovered on server */
  onModelsDiscovered: (serverId: string, models: ModelRef[]) => void;
}

/**
 * Image generation request
 */
export interface ImageGenerationRequest {
  /** Text prompt describing the image */
  prompt: string;
  /** Negative prompt (what to avoid) */
  negativePrompt?: string;
  /** Output image width in pixels */
  width?: number;
  /** Output image height in pixels */
  height?: number;
  /** Number of inference steps (more = higher quality, slower) */
  steps?: number;
  /** Guidance scale (how closely to follow the prompt) */
  guidance?: number;
  /** Random seed for reproducibility */
  seed?: number;
  /** Number of images to generate */
  numImages?: number;
  /** Optional model ID (uses default if not specified) */
  modelId?: string;
}

/**
 * Generated image result
 */
export interface GeneratedImage {
  /** Image data as base64-encoded string */
  base64: string;
  /** Image format (png, jpeg, webp) */
  format: 'png' | 'jpeg' | 'webp';
  /** Image width */
  width: number;
  /** Image height */
  height: number;
  /** Seed used for this image */
  seed?: number;
}

/**
 * Image generation result
 */
export interface ImageGenerationResult {
  /** Generated images */
  images: GeneratedImage[];
  /** Model used for generation */
  modelId: string;
  /** Generation time in milliseconds */
  generationTimeMs: number;
  /** Parameters used */
  parameters: {
    prompt: string;
    negativePrompt?: string;
    width: number;
    height: number;
    steps: number;
    guidance: number;
    seed?: number;
  };
}

/**
 * Image adapter capabilities
 */
export interface ImageAdapterCapabilities {
  /** Supports text-to-image generation */
  textToImage: boolean;
  /** Supports image-to-image transformation */
  imageToImage: boolean;
  /** Supports inpainting */
  inpainting: boolean;
  /** Supports outpainting/extending */
  outpainting: boolean;
  /** Maximum output resolution */
  maxResolution: {
    width: number;
    height: number;
  };
  /** Supported output formats */
  outputFormats: ('png' | 'jpeg' | 'webp')[];
}

/**
 * Image generation adapter interface
 *
 * Adapters handle communication with image generation backends
 * (DGX/diffusers, cloud APIs like DALL-E, etc.)
 */
export interface ImageAdapter {
  /** Unique identifier */
  readonly id: string;
  /** Human-readable name */
  readonly name: string;
  /** What this adapter can do */
  readonly capabilities: ImageAdapterCapabilities;

  /**
   * Check if this adapter can handle the given server
   */
  canHandle(server: InferenceServer): boolean;

  /**
   * Generate images from a text prompt
   */
  generateImage(server: InferenceServer, request: ImageGenerationRequest): Promise<ImageGenerationResult>;

  /**
   * Get available models on the server
   */
  listModels?(server: InferenceServer): Promise<ModelRef[]>;

  /**
   * Test connection to the server
   */
  testConnection?(server: InferenceServer): Promise<{ success: boolean; error?: string }>;
}

/**
 * Progress callback for long-running generation
 */
export interface GenerationProgress {
  /** Current step */
  step: number;
  /** Total steps */
  totalSteps: number;
  /** Estimated time remaining in ms */
  estimatedTimeMs?: number;
  /** Preview image (low quality intermediate) */
  preview?: string;
}
