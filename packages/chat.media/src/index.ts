/**
 * chat.media - Unified media subsystem for chat
 *
 * Handles images, voice, video, and live streams.
 * Everything is a Stream with codec-native chunks.
 *
 * @example
 * ```typescript
 * import { StreamWriter, StreamReader, MEDIA_TIME_BASE } from '@refinio/chat.media';
 *
 * // Write a stream
 * const writer = new StreamWriter(deps, { creator, mimeType: 'image/png' });
 * await writer.start();
 * await writer.write(imageData);
 * await writer.finalize();
 *
 * // Read a stream
 * const reader = new StreamReader(deps, cache, streamId);
 * await reader.load();
 * while (await reader.peek()) {
 *   const chunk = await reader.next();
 *   const data = await reader.getChunkData(chunk);
 *   // ... play/display data
 * }
 * ```
 */

// Recipes
export {
    CHAT_MEDIA_RECIPES,
    StreamRecipe,
    MediaChunkRecipe,
    type Stream,
    type StreamStatus,
    type MediaChunk
} from './recipes/index.js';

// Constants
export {
    MEDIA_TIME_BASE,
    ticksToMs,
    msToTicks,
    ticksToSamples,
    samplesToTicks,
    ticksToFrames,
    framesToTicks,
    TICKS_PER_SAMPLE,
    TICKS_PER_FRAME
} from './constants/index.js';

// Adapters
export {
    type MediaCodecAdapter,
    type ChunkMetadata,
    type PreviewOptions,
    MediaCodecRegistry,
    getMediaCodecRegistry,
    PngAdapter,
    pngAdapter,
    OpusAdapter,
    opusAdapter,
    initializeDefaultAdapters
} from './adapters/index.js';

// Dimensions
export {
    MEDIA_DIMENSIONS,
    getMediaDimension,
    MEDIA_DIMENSION_NAMES,
    type Dimension,
    type MediaDimensionName
} from './dimensions/index.js';

// Services
export {
    MediaChunkCache,
    getMediaChunkCache,
    type MediaChunkCacheOptions,
    type CacheStats,
    type BlobFetcher,
    StreamWriter,
    type StreamWriterOptions,
    type StreamWriterDeps,
    StreamReader,
    type StreamReaderDeps,
    type ReaderPosition
} from './services/index.js';
