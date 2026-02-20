/**
 * Server Registry
 *
 * In-memory registry of inference servers (Ollama, DGX, cloud APIs).
 * Follows the same pattern as LLMRegistry - servers are runtime resources
 * discovered or configured, not identity data.
 *
 * Pattern: Demand/Supply
 * - Discovery/configuration supplies servers to registry
 * - InferenceManager demands servers by capability
 * - No identity coupling (no leuteModel, no channels)
 */

import { OEvent } from '@refinio/one.models-exp/lib/misc/OEvent.js';
import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';
import type {
  InferenceServer,
  InferenceCapability,
  ServerType,
  ServerStatus,
  ServerConfig,
  ModelRef,
  HealthCheckResult,
} from './inference-types.js';

const MessageBus = createMessageBus('ServerRegistry');

/**
 * Registry entry wrapping a server with metadata
 */
export interface ServerRegistryEntry {
  /** The server configuration */
  server: InferenceServer;
  /** When this server was first registered */
  registeredAt: number;
  /** When models were last discovered */
  lastDiscoveryAt: number;
  /** Health check interval handle (if auto-checking) */
  healthCheckInterval?: ReturnType<typeof setInterval>;
}

/**
 * Server Registry - In-memory tracking of inference servers
 */
export class ServerRegistry {
  /** Registry entries keyed by server ID */
  private entries: Map<string, ServerRegistryEntry> = new Map();

  /** Event: Server added */
  onServerAdded = new OEvent<(server: InferenceServer) => void>();
  /** Event: Server removed */
  onServerRemoved = new OEvent<(serverId: string) => void>();
  /** Event: Server status changed */
  onServerStatusChanged = new OEvent<(server: InferenceServer, oldStatus: ServerStatus) => void>();
  /** Event: Models discovered on server */
  onModelsDiscovered = new OEvent<(serverId: string, models: ModelRef[]) => void>();
  /** Event: Registry cleared */
  onCleared = new OEvent<() => void>();

  /**
   * Register a server in the registry
   */
  register(config: ServerConfig): InferenceServer {
    const existing = this.entries.get(config.id);
    const now = Date.now();

    if (existing) {
      // Update existing server config
      existing.server.name = config.name;
      existing.server.endpoint = config.endpoint;
      existing.server.type = config.type;
      if (config.capabilities) {
        existing.server.capabilities = config.capabilities;
      }
      if (config.authToken !== undefined) {
        existing.server.authToken = config.authToken;
      }
      MessageBus.send('debug', `Updated server in registry: ${config.id}`);
      return existing.server;
    }

    // Create new server entry
    const server: InferenceServer = {
      id: config.id,
      name: config.name,
      endpoint: normalizeEndpoint(config.endpoint),
      type: config.type,
      capabilities: config.capabilities ?? [],
      models: [],
      status: 'unknown',
      lastSeen: 0,
      manual: true,
      authToken: config.authToken,
    };

    const entry: ServerRegistryEntry = {
      server,
      registeredAt: now,
      lastDiscoveryAt: 0,
    };

    this.entries.set(config.id, entry);
    MessageBus.send('debug', `Registered server: ${config.id} (${config.type})`);
    this.onServerAdded.emit(server);

    return server;
  }

  /**
   * Register a server from discovery (not manual)
   */
  registerDiscovered(
    id: string,
    name: string,
    endpoint: string,
    type: ServerType,
    capabilities: InferenceCapability[] = []
  ): InferenceServer {
    const server = this.register({ id, name, endpoint, type, capabilities });
    server.manual = false;
    return server;
  }

  /**
   * Get a server by ID
   */
  get(serverId: string): InferenceServer | null {
    return this.entries.get(serverId)?.server ?? null;
  }

  /**
   * Get registry entry (includes metadata)
   */
  getEntry(serverId: string): ServerRegistryEntry | null {
    return this.entries.get(serverId) ?? null;
  }

  /**
   * Check if a server exists
   */
  has(serverId: string): boolean {
    return this.entries.has(serverId);
  }

  /**
   * Get all servers
   */
  getAll(): InferenceServer[] {
    return Array.from(this.entries.values()).map((e) => e.server);
  }

  /**
   * Get all registry entries
   */
  getAllEntries(): ServerRegistryEntry[] {
    return Array.from(this.entries.values());
  }

  /**
   * Get servers by type
   */
  getByType(type: ServerType): InferenceServer[] {
    return this.getAll().filter((s) => s.type === type);
  }

  /**
   * Get servers by capability
   */
  getByCapability(capability: InferenceCapability): InferenceServer[] {
    return this.getAll().filter((s) => s.capabilities.includes(capability));
  }

  /**
   * Get online servers only
   */
  getOnline(): InferenceServer[] {
    return this.getAll().filter((s) => s.status === 'online');
  }

  /**
   * Get online servers with a specific capability
   */
  getOnlineWithCapability(capability: InferenceCapability): InferenceServer[] {
    return this.getAll().filter((s) => s.status === 'online' && s.capabilities.includes(capability));
  }

  /**
   * Find a server that has a specific model
   */
  findServerWithModel(modelId: string): InferenceServer | null {
    for (const entry of this.entries.values()) {
      if (entry.server.models.some((m) => m.id === modelId)) {
        return entry.server;
      }
    }
    return null;
  }

  /**
   * Update server status
   */
  updateStatus(serverId: string, status: ServerStatus, error?: string): void {
    const entry = this.entries.get(serverId);
    if (!entry) {
      MessageBus.send('warn', `Cannot update status for unknown server: ${serverId}`);
      return;
    }

    const oldStatus = entry.server.status;
    if (oldStatus === status) {
      return; // No change
    }

    entry.server.status = status;
    entry.server.lastError = error;
    if (status === 'online') {
      entry.server.lastSeen = Date.now();
    }

    MessageBus.send('debug', `Server ${serverId} status: ${oldStatus} → ${status}`);
    this.onServerStatusChanged.emit(entry.server, oldStatus);
  }

  /**
   * Update server models (from discovery)
   */
  updateModels(serverId: string, models: ModelRef[]): void {
    const entry = this.entries.get(serverId);
    if (!entry) {
      MessageBus.send('warn', `Cannot update models for unknown server: ${serverId}`);
      return;
    }

    entry.server.models = models;
    entry.lastDiscoveryAt = Date.now();

    // Update capabilities based on discovered models
    const discoveredCapabilities = new Set(models.map((m) => m.capability));
    for (const cap of discoveredCapabilities) {
      if (!entry.server.capabilities.includes(cap)) {
        entry.server.capabilities.push(cap);
      }
    }

    MessageBus.send('debug', `Server ${serverId}: discovered ${models.length} models`);
    this.onModelsDiscovered.emit(serverId, models);
  }

  /**
   * Apply health check result to server
   */
  applyHealthCheck(serverId: string, result: HealthCheckResult): void {
    const entry = this.entries.get(serverId);
    if (!entry) {
      return;
    }

    this.updateStatus(serverId, result.status, result.error);

    if (result.capabilities) {
      entry.server.capabilities = result.capabilities;
    }
    if (result.models) {
      this.updateModels(serverId, result.models);
    }
  }

  /**
   * Remove a server from registry
   */
  remove(serverId: string): boolean {
    const entry = this.entries.get(serverId);
    if (!entry) {
      return false;
    }

    // Clear any health check interval
    if (entry.healthCheckInterval) {
      clearInterval(entry.healthCheckInterval);
    }

    this.entries.delete(serverId);
    MessageBus.send('debug', `Removed server from registry: ${serverId}`);
    this.onServerRemoved.emit(serverId);
    return true;
  }

  /**
   * Remove all servers of a specific type
   */
  removeByType(type: ServerType): number {
    let count = 0;
    for (const [serverId, entry] of this.entries) {
      if (entry.server.type === type) {
        if (entry.healthCheckInterval) {
          clearInterval(entry.healthCheckInterval);
        }
        this.entries.delete(serverId);
        this.onServerRemoved.emit(serverId);
        count++;
      }
    }
    if (count > 0) {
      MessageBus.send('debug', `Removed ${count} servers of type: ${type}`);
    }
    return count;
  }

  /**
   * Clear all entries
   */
  clear(): void {
    // Clear all health check intervals
    for (const entry of this.entries.values()) {
      if (entry.healthCheckInterval) {
        clearInterval(entry.healthCheckInterval);
      }
    }
    const count = this.entries.size;
    this.entries.clear();
    if (count > 0) {
      MessageBus.send('debug', `Cleared ${count} servers from registry`);
      this.onCleared.emit();
    }
  }

  /**
   * Get count of registered servers
   */
  get size(): number {
    return this.entries.size;
  }

  /**
   * Debug: Get summary of registry contents
   */
  getSummary(): {
    total: number;
    byType: Record<string, number>;
    byStatus: Record<string, number>;
    byCapability: Record<string, number>;
  } {
    const byType: Record<string, number> = {};
    const byStatus: Record<string, number> = {};
    const byCapability: Record<string, number> = {};

    for (const entry of this.entries.values()) {
      const { server } = entry;
      byType[server.type] = (byType[server.type] || 0) + 1;
      byStatus[server.status] = (byStatus[server.status] || 0) + 1;
      for (const cap of server.capabilities) {
        byCapability[cap] = (byCapability[cap] || 0) + 1;
      }
    }

    return {
      total: this.entries.size,
      byType,
      byStatus,
      byCapability,
    };
  }
}

/**
 * Normalize endpoint URL (ensure no trailing slash, add protocol if missing)
 */
function normalizeEndpoint(endpoint: string): string {
  let normalized = endpoint.trim();

  // Add protocol if missing
  if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
    normalized = `http://${normalized}`;
  }

  // Remove trailing slash
  if (normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }

  return normalized;
}

// Singleton instance
let registryInstance: ServerRegistry | null = null;

/**
 * Get the global server registry instance
 */
export function getServerRegistry(): ServerRegistry {
  if (!registryInstance) {
    registryInstance = new ServerRegistry();
  }
  return registryInstance;
}

/**
 * Register a server in the global registry
 * Convenience function for configuration code
 */
export function registerServer(config: ServerConfig): InferenceServer {
  return getServerRegistry().register(config);
}
