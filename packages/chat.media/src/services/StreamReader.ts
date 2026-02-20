/**
 * Stream Reader
 *
 * Reads media chunks from a Stream for playback.
 * Queries chunks via cube, caches for smooth playback.
 */

import type { SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { BLOB } from '@refinio/one.core-exp/lib/recipes.js';
import type { Stream } from '../recipes/StreamRecipe.js';
import type { MediaChunk } from '../recipes/MediaChunkRecipe.js';
import type { MediaChunkCache } from './MediaChunkCache.js';
import { ticksToMs } from '../constants/time.js';

/**
 * Dependencies for StreamReader
 */
export interface StreamReaderDeps {
    /** Query chunks by stream ID, ordered by sequence */
    queryChunks: (streamId: string, options?: {
        fromSequence?: number;
        limit?: number;
        keyframeOnly?: boolean;
    }) => Promise<MediaChunk[]>;
    /** Get stream by ID */
    getStream: (streamId: string) => Promise<Stream | null>;
    /** Subscribe to new chunks (for live streams) */
    onChunkCreated?: (callback: (chunk: MediaChunk) => void) => () => void;
}

/**
 * Reader position
 */
export interface ReaderPosition {
    sequence: number;
    timestampTicks: number;
    timestampMs: number;
}

/**
 * Stream Reader
 *
 * Usage:
 * ```typescript
 * const reader = new StreamReader(deps, cache, streamId);
 * await reader.load();
 *
 * while (await reader.peek()) {
 *   const chunk = await reader.next();
 *   playChunk(chunk);
 * }
 * ```
 */
export class StreamReader {
    private stream: Stream | null = null;
    private chunks: MediaChunk[] = [];
    private currentIndex: number = 0;
    private loaded: boolean = false;
    private waitResolvers: Array<(chunk: MediaChunk | null) => void> = [];
    private unsubscribe: (() => void) | null = null;

    constructor(
        private readonly deps: StreamReaderDeps,
        private readonly cache: MediaChunkCache,
        private readonly streamId: string
    ) {}

    /**
     * Load stream metadata and initial chunks
     */
    async load(): Promise<void> {
        this.stream = await this.deps.getStream(this.streamId);
        if (!this.stream) {
            throw new Error(`Stream not found: ${this.streamId}`);
        }

        // Load all chunks for finalized streams
        // For live streams, load what's available
        this.chunks = await this.deps.queryChunks(this.streamId);
        this.loaded = true;

        // Subscribe to new chunks for live streams
        if (this.stream.status === 'recording' && this.deps.onChunkCreated) {
            this.unsubscribe = this.deps.onChunkCreated((chunk) => {
                if (chunk.streamId === this.streamId) {
                    this.chunks.push(chunk);
                    // Wake up any waiters
                    const resolver = this.waitResolvers.shift();
                    if (resolver) {
                        resolver(chunk);
                    }
                }
            });
        }
    }

    /**
     * Get next chunk (advances position)
     */
    async next(): Promise<MediaChunk | null> {
        if (!this.loaded) {
            await this.load();
        }

        if (this.currentIndex >= this.chunks.length) {
            return null;
        }

        const chunk = this.chunks[this.currentIndex];
        this.currentIndex++;

        // Prefetch next chunks
        this.prefetchAhead();

        return chunk;
    }

    /**
     * Peek at next chunk without advancing
     */
    async peek(): Promise<MediaChunk | null> {
        if (!this.loaded) {
            await this.load();
        }

        if (this.currentIndex >= this.chunks.length) {
            return null;
        }

        return this.chunks[this.currentIndex];
    }

    /**
     * Get chunk data (binary)
     */
    async getChunkData(chunk: MediaChunk): Promise<Uint8Array> {
        return this.cache.get(chunk.blobHash, this.streamId);
    }

    /**
     * Seek to timestamp (finds nearest chunk)
     */
    async seek(timestampTicks: number): Promise<void> {
        if (!this.loaded) {
            await this.load();
        }

        // Binary search for nearest chunk
        let left = 0;
        let right = this.chunks.length - 1;

        while (left < right) {
            const mid = Math.floor((left + right) / 2);
            if (this.chunks[mid].timestamp < timestampTicks) {
                left = mid + 1;
            } else {
                right = mid;
            }
        }

        this.currentIndex = left;
    }

    /**
     * Seek to nearest keyframe at or before timestamp
     */
    async seekToKeyframe(timestampTicks: number): Promise<void> {
        if (!this.loaded) {
            await this.load();
        }

        // Find the keyframe at or before timestamp
        let keyframeIndex = 0;
        for (let i = 0; i < this.chunks.length; i++) {
            if (this.chunks[i].timestamp > timestampTicks) {
                break;
            }
            if (this.chunks[i].keyframe) {
                keyframeIndex = i;
            }
        }

        this.currentIndex = keyframeIndex;
    }

    /**
     * Wait for next chunk (for live streams)
     */
    async waitForNext(timeoutMs: number): Promise<MediaChunk | null> {
        const chunk = await this.peek();
        if (chunk) {
            return this.next();
        }

        // Wait for new chunk or timeout
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                const index = this.waitResolvers.indexOf(resolve);
                if (index >= 0) {
                    this.waitResolvers.splice(index, 1);
                }
                resolve(null);
            }, timeoutMs);

            this.waitResolvers.push((chunk) => {
                clearTimeout(timer);
                resolve(chunk);
            });
        });
    }

    /**
     * Get current position
     */
    position(): ReaderPosition {
        const chunk = this.chunks[this.currentIndex];
        const timestampTicks = chunk?.timestamp ?? 0;

        return {
            sequence: this.currentIndex,
            timestampTicks,
            timestampMs: ticksToMs(timestampTicks)
        };
    }

    /**
     * Is stream still recording?
     */
    isLive(): boolean {
        return this.stream?.status === 'recording';
    }

    /**
     * Get stream metadata
     */
    getStream(): Stream | null {
        return this.stream;
    }

    /**
     * Get total duration in ticks (0 if unknown/live)
     */
    getDurationTicks(): number {
        if (this.chunks.length === 0) {
            return 0;
        }

        const lastChunk = this.chunks[this.chunks.length - 1];
        return lastChunk.timestamp + (lastChunk.duration ?? 0);
    }

    /**
     * Get total chunk count
     */
    getChunkCount(): number {
        return this.chunks.length;
    }

    /**
     * Reset to beginning
     */
    reset(): void {
        this.currentIndex = 0;
    }

    /**
     * Cleanup
     */
    dispose(): void {
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = null;
        }
        this.waitResolvers = [];
    }

    /**
     * Prefetch upcoming chunks
     */
    private prefetchAhead(): void {
        const prefetchCount = 5;
        const hashes: SHA256Hash<BLOB>[] = [];

        for (let i = this.currentIndex; i < Math.min(this.currentIndex + prefetchCount, this.chunks.length); i++) {
            hashes.push(this.chunks[i].blobHash);
        }

        if (hashes.length > 0) {
            this.cache.prefetch(this.streamId, hashes);
        }
    }
}
