/**
 * Image Adapter Registry
 *
 * Central registry for image generation adapters. Platforms register adapters
 * at startup, and the InferenceManager uses this registry to find the
 * appropriate adapter for each server.
 *
 * Selection priority:
 * 1. Exact match on server type
 * 2. canHandle() check for edge cases
 */

import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';
import type { InferenceServer, ImageAdapter, ServerType } from '../inference-types.js';

const MessageBus = createMessageBus('ImageAdapterRegistry');

/**
 * Registry interface for image adapters
 */
export interface ImageAdapterRegistry {
  /** Register an adapter */
  register(adapter: ImageAdapter): void;
  /** Get adapter for a server */
  getAdapter(server: InferenceServer): ImageAdapter | null;
  /** Get all registered adapters */
  getAllAdapters(): ImageAdapter[];
  /** Check if an adapter exists for the given type */
  hasAdapter(adapterId: string): boolean;
}

/**
 * Implementation of ImageAdapterRegistry
 */
class ImageAdapterRegistryImpl implements ImageAdapterRegistry {
  private adapters: Map<string, ImageAdapter> = new Map();

  /**
   * Register an adapter
   */
  register(adapter: ImageAdapter): void {
    if (this.adapters.has(adapter.id)) {
      MessageBus.send('debug', `Replacing existing image adapter: ${adapter.id}`);
    }
    this.adapters.set(adapter.id, adapter);
    MessageBus.send('debug', `Registered image adapter: ${adapter.id} (${adapter.name})`);
  }

  /**
   * Get the appropriate adapter for a server
   *
   * Selection logic:
   * 1. Try canHandle() check across all adapters
   * 2. Fall back to server type matching
   */
  getAdapter(server: InferenceServer): ImageAdapter | null {
    // Check if server has image capability
    if (!server.capabilities.includes('image')) {
      MessageBus.send('debug', `Server ${server.id} does not have image capability`);
      return null;
    }

    // Try canHandle() check
    for (const adapter of this.adapters.values()) {
      if (adapter.canHandle(server)) {
        MessageBus.send('debug', `Found image adapter by canHandle: ${adapter.id}`);
        return adapter;
      }
    }

    // Try server type to adapter mapping
    const typeToAdapter: Partial<Record<ServerType, string>> = {
      dgx: 'flux',
      // Add more mappings as needed
    };

    const adapterId = typeToAdapter[server.type];
    if (adapterId) {
      const adapter = this.adapters.get(adapterId);
      if (adapter) {
        MessageBus.send('debug', `Found image adapter by server type: ${adapterId}`);
        return adapter;
      }
    }

    MessageBus.send('error', `No image adapter found for server: ${server.id} (type: ${server.type})`);
    return null;
  }

  /**
   * Get all registered adapters
   */
  getAllAdapters(): ImageAdapter[] {
    return Array.from(this.adapters.values());
  }

  /**
   * Check if an adapter exists
   */
  hasAdapter(adapterId: string): boolean {
    return this.adapters.has(adapterId);
  }

  /**
   * Clear all adapters (useful for testing)
   */
  clear(): void {
    this.adapters.clear();
  }
}

// Singleton instance
let registryInstance: ImageAdapterRegistry | null = null;

/**
 * Get the global image adapter registry instance
 */
export function getImageAdapterRegistry(): ImageAdapterRegistry {
  if (!registryInstance) {
    registryInstance = new ImageAdapterRegistryImpl();
  }
  return registryInstance;
}

/**
 * Register an image adapter in the global registry
 */
export function registerImageAdapter(adapter: ImageAdapter): void {
  getImageAdapterRegistry().register(adapter);
}

/**
 * Initialize default image adapters
 * Call this at startup to register built-in adapters
 */
export async function initializeImageAdapters(): Promise<void> {
  const { getFluxAdapter } = await import('./flux-adapter.js');
  registerImageAdapter(getFluxAdapter());
  MessageBus.send('log', 'Initialized default image adapters');
}
