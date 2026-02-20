/**
 * Media Codec Registry
 *
 * Central registry for codec adapters.
 * Register adapters at startup, lookup by MIME type.
 */

import type { MediaCodecAdapter } from './MediaCodecAdapter.js';

/**
 * Media Codec Registry
 */
export class MediaCodecRegistry {
    private adapters: Map<string, MediaCodecAdapter> = new Map();

    /**
     * Register an adapter for a MIME type
     */
    register(adapter: MediaCodecAdapter): void {
        this.adapters.set(adapter.mimeType, adapter);
    }

    /**
     * Get adapter for MIME type
     */
    get(mimeType: string): MediaCodecAdapter | undefined {
        // Try exact match first
        const exact = this.adapters.get(mimeType);
        if (exact) {
            return exact;
        }

        // Try without parameters (e.g., 'audio/webm;codecs=opus' -> 'audio/opus')
        const baseMime = mimeType.split(';')[0].trim();
        return this.adapters.get(baseMime);
    }

    /**
     * Check if MIME type is supported
     */
    supports(mimeType: string): boolean {
        return this.get(mimeType) !== undefined;
    }

    /**
     * Detect MIME type from data using registered adapters
     */
    detect(data: Uint8Array): string | undefined {
        for (const adapter of this.adapters.values()) {
            if (adapter.validateChunk(data)) {
                return adapter.mimeType;
            }
        }
        return undefined;
    }

    /**
     * Get all registered MIME types
     */
    getSupportedTypes(): string[] {
        return Array.from(this.adapters.keys());
    }
}

/**
 * Create and initialize registry with default adapters
 */
export function createMediaCodecRegistry(): MediaCodecRegistry {
    const registry = new MediaCodecRegistry();

    // Import and register default adapters
    // Done lazily to avoid circular dependencies
    return registry;
}

/**
 * Global registry instance
 */
let globalRegistry: MediaCodecRegistry | null = null;

/**
 * Get or create the global registry
 */
export function getMediaCodecRegistry(): MediaCodecRegistry {
    if (!globalRegistry) {
        globalRegistry = new MediaCodecRegistry();
    }
    return globalRegistry;
}
