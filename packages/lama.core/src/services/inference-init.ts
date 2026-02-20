/**
 * Inference System Initialization
 *
 * Single entry point for initializing the inference infrastructure.
 * Handles adapter registration, server discovery, and health checking.
 *
 * Usage:
 *   import { initializeInference } from '@lama/core/services';
 *
 *   await initializeInference({
 *     servers: [
 *       { id: 'dgx', name: 'DGX Spark', endpoint: 'http://192.168.1.100:8000', type: 'dgx' }
 *     ],
 *     autoDiscover: { ollama: true, lmstudio: true },
 *     healthCheck: { enabled: true, intervalMs: 30000 }
 *   });
 */

import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';
import type { ServerConfig, InferenceCapability, InferenceServer, ServerType } from './inference-types.js';
import { getServerRegistry, registerServer } from './server-registry.js';
import { discoverOllamaServers, probeAllServers, startHealthChecks } from './server-discovery.js';
import { getInferenceManager } from './inference-manager.js';
import { registerDefaultAdapters } from './llm-adapters/index.js';

const MessageBus = createMessageBus('InferenceInit');

/**
 * Default Ollama endpoints to check
 */
const DEFAULT_OLLAMA_ENDPOINTS = ['http://localhost:11434'];

/**
 * Default LM Studio endpoints to check
 */
const DEFAULT_LMSTUDIO_ENDPOINTS = ['http://localhost:1234'];

/**
 * Auto-discovery configuration
 */
export interface AutoDiscoveryConfig {
  /** Discover Ollama servers */
  ollama?: boolean | string[];
  /** Discover LM Studio servers */
  lmstudio?: boolean | string[];
  /** Custom discovery endpoints to probe */
  custom?: Array<{
    endpoint: string;
    type: 'ollama' | 'lmstudio' | 'dgx';
  }>;
}

/**
 * Health check configuration
 */
export interface HealthCheckConfig {
  /** Enable periodic health checks */
  enabled?: boolean;
  /** Interval between health checks in ms (default: 30000) */
  intervalMs?: number;
  /** Probe all servers on startup */
  probeOnStartup?: boolean;
}

/**
 * Inference initialization options
 */
export interface InferenceInitOptions {
  /** Manually configured servers */
  servers?: ServerConfig[];
  /** Auto-discovery configuration */
  autoDiscover?: AutoDiscoveryConfig;
  /** Health check configuration */
  healthCheck?: HealthCheckConfig;
  /** Skip adapter registration (if already done) */
  skipAdapters?: boolean;
  /** Callback for initialization progress */
  onProgress?: (stage: string, detail: string) => void;
}

/**
 * Initialization result
 */
export interface InferenceInitResult {
  /** Number of servers registered */
  serversRegistered: number;
  /** Number of servers discovered */
  serversDiscovered: number;
  /** Number of servers online after probing */
  serversOnline: number;
  /** Available capabilities */
  capabilities: InferenceCapability[];
  /** Cleanup function to stop health checks */
  cleanup: () => void;
}

/**
 * Initialize the inference system
 *
 * This is the main entry point for setting up inference capabilities.
 * Call this once at application startup.
 */
export async function initializeInference(options: InferenceInitOptions = {}): Promise<InferenceInitResult> {
  const {
    servers = [],
    autoDiscover = {},
    healthCheck = { enabled: true, probeOnStartup: true },
    skipAdapters = false,
    onProgress,
  } = options;

  const progress = (stage: string, detail: string) => {
    MessageBus.send('log', `[${stage}] ${detail}`);
    onProgress?.(stage, detail);
  };

  let cleanupFn: (() => void) | undefined;

  // Step 1: Register adapters
  if (!skipAdapters) {
    progress('adapters', 'Registering LLM and image adapters');
    registerDefaultAdapters();
  }

  // Step 2: Register manually configured servers
  let serversRegistered = 0;
  if (servers.length > 0) {
    progress('servers', `Registering ${servers.length} configured server(s)`);
    for (const config of servers) {
      registerServer(config);
      serversRegistered++;
      progress('servers', `Registered: ${config.name} (${config.endpoint})`);
    }
  }

  // Step 3: Auto-discover servers
  let serversDiscovered = 0;

  // Ollama discovery
  if (autoDiscover.ollama !== false) {
    const ollamaEndpoints =
      typeof autoDiscover.ollama === 'object' ? autoDiscover.ollama : DEFAULT_OLLAMA_ENDPOINTS;

    progress('discovery', `Discovering Ollama servers at ${ollamaEndpoints.length} endpoint(s)`);

    try {
      const discovered = await discoverOllamaServers(ollamaEndpoints);
      serversDiscovered += discovered.length;
      progress('discovery', `Found ${discovered.length} Ollama server(s)`);
    } catch (error) {
      progress('discovery', `Ollama discovery failed: ${error}`);
    }
  }

  // LM Studio discovery
  if (autoDiscover.lmstudio) {
    const lmstudioEndpoints =
      typeof autoDiscover.lmstudio === 'object' ? autoDiscover.lmstudio : DEFAULT_LMSTUDIO_ENDPOINTS;

    progress('discovery', `Discovering LM Studio servers at ${lmstudioEndpoints.length} endpoint(s)`);

    for (const endpoint of lmstudioEndpoints) {
      try {
        const serverId = `lmstudio-${endpoint.replace(/[^a-zA-Z0-9]/g, '-')}`;
        const server = registerServer({
          id: serverId,
          name: `LM Studio (${endpoint})`,
          endpoint,
          type: 'lmstudio' as ServerType,
          capabilities: ['text'],
        });
        server.manual = false;
        serversDiscovered++;
        progress('discovery', `Registered LM Studio at ${endpoint}`);
      } catch (error) {
        progress('discovery', `LM Studio discovery failed at ${endpoint}: ${error}`);
      }
    }
  }

  // Custom endpoint discovery
  if (autoDiscover.custom && autoDiscover.custom.length > 0) {
    progress('discovery', `Probing ${autoDiscover.custom.length} custom endpoint(s)`);

    for (const { endpoint, type } of autoDiscover.custom) {
      try {
        const serverId = `${type}-${endpoint.replace(/[^a-zA-Z0-9]/g, '-')}`;
        registerServer({
          id: serverId,
          name: `${type.toUpperCase()} (${endpoint})`,
          endpoint,
          type: type as ServerType,
        });
        serversDiscovered++;
        progress('discovery', `Registered ${type} at ${endpoint}`);
      } catch (error) {
        progress('discovery', `Custom discovery failed at ${endpoint}: ${error}`);
      }
    }
  }

  // Step 4: Probe all servers
  let serversOnline = 0;
  if (healthCheck.probeOnStartup !== false) {
    progress('probe', 'Probing all servers for health and models');
    try {
      await probeAllServers();
      const registry = getServerRegistry();
      serversOnline = registry.getOnline().length;
      progress('probe', `${serversOnline} server(s) online`);
    } catch (error) {
      progress('probe', `Probe failed: ${error}`);
    }
  }

  // Step 5: Start health checks
  if (healthCheck.enabled !== false) {
    const intervalMs = healthCheck.intervalMs ?? 30000;
    progress('health', `Starting health checks (interval: ${intervalMs}ms)`);
    cleanupFn = startHealthChecks(intervalMs);
  }

  // Get available capabilities
  const manager = getInferenceManager();
  const supply = manager.getSupply();

  progress('complete', manager.getStatus());

  return {
    serversRegistered,
    serversDiscovered,
    serversOnline,
    capabilities: supply.capabilities,
    cleanup: () => {
      cleanupFn?.();
      MessageBus.send('log', 'Inference system cleanup complete');
    },
  };
}

/**
 * Quick initialization with sensible defaults
 *
 * Discovers local Ollama, registers adapters, starts health checks.
 */
export async function initializeInferenceDefaults(): Promise<InferenceInitResult> {
  return initializeInference({
    autoDiscover: {
      ollama: true,
      lmstudio: false,
    },
    healthCheck: {
      enabled: true,
      intervalMs: 30000,
      probeOnStartup: true,
    },
  });
}

/**
 * Initialize with a DGX Spark server
 *
 * Convenience function for DGX Spark setup.
 */
export async function initializeWithDGX(
  dgxEndpoint: string,
  options: {
    name?: string;
    authToken?: string;
    alsoDiscoverOllama?: boolean;
  } = {}
): Promise<InferenceInitResult> {
  const { name = 'DGX Spark', authToken, alsoDiscoverOllama = true } = options;

  return initializeInference({
    servers: [
      {
        id: 'dgx-spark',
        name,
        endpoint: dgxEndpoint,
        type: 'dgx' as ServerType,
        capabilities: ['image'],
        authToken,
      },
    ],
    autoDiscover: {
      ollama: alsoDiscoverOllama,
    },
    healthCheck: {
      enabled: true,
      probeOnStartup: true,
    },
  });
}

/**
 * Shutdown inference system
 *
 * Call this when the application is shutting down.
 */
export function shutdownInference(): void {
  const registry = getServerRegistry();
  registry.clear();
  MessageBus.send('log', 'Inference system shutdown');
}

// =============================================================================
// Re-export commonly used functions for convenience
// =============================================================================
export { getInferenceManager, generateText, generateImage, hasCapability } from './inference-manager.js';
export { registerServer, getServerRegistry } from './server-registry.js';
export { registerDefaultAdapters } from './llm-adapters/index.js';
