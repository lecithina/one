/**
 * Server Discovery
 *
 * Probes inference servers to check health and discover available models.
 * Each server type has its own discovery protocol:
 * - Ollama: GET /api/tags
 * - DGX/Diffusers: GET /models, GET /health
 * - LM Studio: GET /v1/models (OpenAI-compatible)
 */

import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';
import { getServerRegistry } from './server-registry.js';
import type { InferenceServer, HealthCheckResult, InferenceCapability, ModelRef } from './inference-types.js';

const MessageBus = createMessageBus('ServerDiscovery');

/** Default timeout for health checks (ms) */
const HEALTH_CHECK_TIMEOUT = 5000;
/** Default timeout for model discovery (ms) */
const DISCOVERY_TIMEOUT = 10000;

/**
 * Probe a server to check health and discover models
 */
export async function probeServer(server: InferenceServer): Promise<HealthCheckResult> {
  const startTime = Date.now();
  try {
    switch (server.type) {
      case 'ollama':
        return await probeOllamaServer(server);
      case 'lmstudio':
        return await probeLMStudioServer(server);
      case 'dgx':
        return await probeDGXServer(server);
      case 'cloud':
        return await probeCloudServer(server);
      case 'local':
        // Local inference doesn't need probing
        return { status: 'online', capabilities: ['text'], models: [] };
      default:
        return { status: 'error', error: `Unknown server type: ${server.type}` };
    }
  } catch (error) {
    const latencyMs = Date.now() - startTime;
    MessageBus.send('debug', `Probe failed for ${server.id}: ${error}`);
    return {
      status: 'error',
      latencyMs,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Probe an Ollama server
 */
async function probeOllamaServer(server: InferenceServer): Promise<HealthCheckResult> {
  const startTime = Date.now();

  const headers: Record<string, string> = {};
  if (server.authToken) {
    headers['Authorization'] = `Bearer ${server.authToken}`;
  }

  // Health check via /api/tags (also returns models)
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DISCOVERY_TIMEOUT);

  try {
    const response = await fetch(`${server.endpoint}/api/tags`, {
      headers,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const latencyMs = Date.now() - startTime;

    if (!response.ok) {
      return {
        status: 'error',
        latencyMs,
        error: `HTTP ${response.status}: ${response.statusText}`,
      };
    }

    const data = await response.json() as { models?: Array<{ name?: string; model?: string; size?: number }> };
    const models: ModelRef[] = (data.models || []).map((m) => ({
      id: m.name || m.model || '',
      name: m.name || m.model || '',
      capability: 'text' as InferenceCapability, // Ollama is text-only for now
      size: m.size,
    }));

    return {
      status: 'online',
      latencyMs,
      capabilities: ['text', 'embedding'], // Ollama supports both
      models,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Probe an LM Studio server (OpenAI-compatible API)
 */
async function probeLMStudioServer(server: InferenceServer): Promise<HealthCheckResult> {
  const startTime = Date.now();

  const headers: Record<string, string> = {};
  if (server.authToken) {
    headers['Authorization'] = `Bearer ${server.authToken}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DISCOVERY_TIMEOUT);

  try {
    const response = await fetch(`${server.endpoint}/v1/models`, {
      headers,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const latencyMs = Date.now() - startTime;

    if (!response.ok) {
      return {
        status: 'error',
        latencyMs,
        error: `HTTP ${response.status}: ${response.statusText}`,
      };
    }

    const data = await response.json() as { data?: Array<{ id: string }> };
    const models: ModelRef[] = (data.data || []).map((m) => ({
      id: m.id,
      name: m.id,
      capability: 'text' as InferenceCapability,
    }));

    return {
      status: 'online',
      latencyMs,
      capabilities: ['text'],
      models,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Probe a DGX/Diffusers server
 *
 * Expected API:
 * - GET /health -> { status: "ok", gpu: "..." }
 * - GET /models -> { models: [{ id, name, config }] }
 */
async function probeDGXServer(server: InferenceServer): Promise<HealthCheckResult> {
  const startTime = Date.now();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (server.authToken) {
    headers['Authorization'] = `Bearer ${server.authToken}`;
  }

  // First check health
  const healthController = new AbortController();
  const healthTimeout = setTimeout(() => healthController.abort(), HEALTH_CHECK_TIMEOUT);

  try {
    const healthResponse = await fetch(`${server.endpoint}/health`, {
      headers,
      signal: healthController.signal,
    });
    clearTimeout(healthTimeout);

    if (!healthResponse.ok) {
      return {
        status: 'error',
        latencyMs: Date.now() - startTime,
        error: `Health check failed: HTTP ${healthResponse.status}`,
      };
    }

    // Now discover models
    const modelsController = new AbortController();
    const modelsTimeout = setTimeout(() => modelsController.abort(), DISCOVERY_TIMEOUT);

    try {
      const modelsResponse = await fetch(`${server.endpoint}/models`, {
        headers,
        signal: modelsController.signal,
      });
      clearTimeout(modelsTimeout);

      const latencyMs = Date.now() - startTime;

      if (!modelsResponse.ok) {
        // Health OK but models failed - server is online but no models discovered
        return {
          status: 'online',
          latencyMs,
          capabilities: ['image'], // Assume image capability for DGX
          models: [],
        };
      }

      const data = await modelsResponse.json() as { models?: Array<{ id: string; name?: string; capability?: InferenceCapability; size?: number }> };
      const models: ModelRef[] = (data.models || []).map((m) => ({
        id: m.id,
        name: m.name || m.id,
        capability: (m.capability || 'image') as InferenceCapability,
        size: m.size,
      }));

      // Derive capabilities from models
      const capabilities = [...new Set(models.map((m) => m.capability))] as InferenceCapability[];

      return {
        status: 'online',
        latencyMs,
        capabilities: capabilities.length > 0 ? capabilities : ['image'],
        models,
      };
    } finally {
      clearTimeout(modelsTimeout);
    }
  } finally {
    clearTimeout(healthTimeout);
  }
}

/**
 * Probe a cloud API server (Anthropic, OpenAI)
 *
 * For cloud APIs we don't discover models dynamically - they're well-known.
 * We just check if the API key is valid.
 */
async function probeCloudServer(server: InferenceServer): Promise<HealthCheckResult> {
  // Cloud servers are assumed online if configured with a token
  // Actual validation happens on first request
  if (!server.authToken) {
    return {
      status: 'error',
      error: 'Cloud server requires authentication token',
    };
  }

  return {
    status: 'online',
    capabilities: ['text'], // Cloud APIs are primarily text
    models: [], // Models are well-known, not discovered
  };
}

/**
 * Discover and register Ollama servers on common ports
 */
export async function discoverOllamaServers(
  endpoints: string[] = ['http://localhost:11434']
): Promise<InferenceServer[]> {
  const registry = getServerRegistry();
  const discovered: InferenceServer[] = [];

  for (const endpoint of endpoints) {
    const serverId = `ollama-${endpoint.replace(/[^a-zA-Z0-9]/g, '-')}`;

    // Register server (or get existing)
    const server = registry.register({
      id: serverId,
      name: `Ollama (${endpoint})`,
      endpoint,
      type: 'ollama',
    });
    server.manual = false; // Mark as discovered

    // Probe it
    const result = await probeServer(server);
    registry.applyHealthCheck(serverId, result);

    if (result.status === 'online') {
      discovered.push(server);
      MessageBus.send('log', `Discovered Ollama at ${endpoint}: ${result.models?.length ?? 0} models`);
    }
  }

  return discovered;
}

/**
 * Probe all registered servers and update their status
 */
export async function probeAllServers(): Promise<Map<string, HealthCheckResult>> {
  const registry = getServerRegistry();
  const results = new Map<string, HealthCheckResult>();
  const servers = registry.getAll();

  MessageBus.send('debug', `Probing ${servers.length} servers`);

  // Probe in parallel
  const probes = servers.map(async (server) => {
    const result = await probeServer(server);
    registry.applyHealthCheck(server.id, result);
    results.set(server.id, result);
  });

  await Promise.all(probes);

  return results;
}

/**
 * Start periodic health checks for all servers
 */
export function startHealthChecks(intervalMs: number = 30000): () => void {
  const interval = setInterval(() => {
    probeAllServers().catch((error) => {
      MessageBus.send('error', `Health check failed: ${error}`);
    });
  }, intervalMs);

  // Return cleanup function
  return () => clearInterval(interval);
}
