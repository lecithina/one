/**
 * Media Codec Adapters
 */

// Interface
export type {
    MediaCodecAdapter,
    ChunkMetadata,
    PreviewOptions
} from './MediaCodecAdapter.js';

// Registry
export {
    MediaCodecRegistry,
    createMediaCodecRegistry,
    getMediaCodecRegistry
} from './MediaCodecRegistry.js';

// Adapters
export { PngAdapter, pngAdapter } from './PngAdapter.js';
export { OpusAdapter, opusAdapter } from './OpusAdapter.js';

// Helper to initialize registry with all default adapters
import { getMediaCodecRegistry } from './MediaCodecRegistry.js';
import { pngAdapter } from './PngAdapter.js';
import { opusAdapter } from './OpusAdapter.js';

/**
 * Initialize the global registry with all default adapters
 */
export function initializeDefaultAdapters(): void {
    const registry = getMediaCodecRegistry();
    registry.register(pngAdapter);
    registry.register(opusAdapter);
}
