/**
 * Media Chunk Cache
 *
 * LRU cache for media chunk binary data.
 * Caches BLOB data in memory for fast playback.
 */

import type { SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { BLOB } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * Cache entry with metadata
 */
interface CacheEntry {
    data: Uint8Array;
    size: number;
    lastAccess: number;
    streamId?: string;
}

/**
 * Cache options
 */
export interface MediaChunkCacheOptions {
    /** Maximum cache size in bytes (default: 50MB) */
    maxSizeBytes?: number;
    /** Maximum entry age in ms (default: 5 minutes) */
    maxAgeMs?: number;
}

/**
 * Cache statistics
 */
export interface CacheStats {
    hits: number;
    misses: number;
    sizeBytes: number;
    entryCount: number;
}

/**
 * BLOB fetch function type
 */
export type BlobFetcher = (hash: SHA256Hash<BLOB>) => Promise<Uint8Array>;

/**
 * Media Chunk Cache
 *
 * LRU cache with size and age limits.
 * Prefetches upcoming chunks for smooth playback.
 */
export class MediaChunkCache {
    private cache: Map<string, CacheEntry> = new Map();
    private currentSize: number = 0;
    private readonly maxSizeBytes: number;
    private readonly maxAgeMs: number;
    private hits: number = 0;
    private misses: number = 0;
    private blobFetcher: BlobFetcher | null = null;

    constructor(options: MediaChunkCacheOptions = {}) {
        this.maxSizeBytes = options.maxSizeBytes ?? 50 * 1024 * 1024; // 50MB
        this.maxAgeMs = options.maxAgeMs ?? 5 * 60 * 1000; // 5 minutes
    }

    /**
     * Set the BLOB fetcher function
     */
    setBlobFetcher(fetcher: BlobFetcher): void {
        this.blobFetcher = fetcher;
    }

    /**
     * Get chunk data, fetching from BLOB store if not cached
     */
    async get(blobHash: SHA256Hash<BLOB>, streamId?: string): Promise<Uint8Array> {
        const key = blobHash as string;
        const entry = this.cache.get(key);

        if (entry) {
            // Check if expired
            if (Date.now() - entry.lastAccess > this.maxAgeMs) {
                this.remove(key);
            } else {
                // Update access time and return
                entry.lastAccess = Date.now();
                this.hits++;
                return entry.data;
            }
        }

        // Cache miss - fetch from BLOB store
        this.misses++;

        if (!this.blobFetcher) {
            throw new Error('No BLOB fetcher configured');
        }

        const data = await this.blobFetcher(blobHash);
        this.set(key, data, streamId);
        return data;
    }

    /**
     * Check if hash is cached (without fetching)
     */
    has(blobHash: SHA256Hash<BLOB>): boolean {
        return this.cache.has(blobHash as string);
    }

    /**
     * Manually set cache entry
     */
    set(key: string, data: Uint8Array, streamId?: string): void {
        // Remove existing entry if present
        if (this.cache.has(key)) {
            this.remove(key);
        }

        // Evict until we have space
        while (this.currentSize + data.length > this.maxSizeBytes && this.cache.size > 0) {
            this.evictOldest();
        }

        // Add entry
        this.cache.set(key, {
            data,
            size: data.length,
            lastAccess: Date.now(),
            streamId
        });
        this.currentSize += data.length;
    }

    /**
     * Schedule prefetch for upcoming chunks
     */
    prefetch(streamId: string, blobHashes: SHA256Hash<BLOB>[]): void {
        // Queue hashes that aren't already cached
        const toFetch = blobHashes.filter(h => !this.has(h));

        if (toFetch.length === 0) {
            return;
        }

        // Fetch in background
        for (const hash of toFetch) {
            this.get(hash, streamId).catch(() => {
                // Ignore prefetch errors
            });
        }
    }

    /**
     * Evict all chunks for a stream
     */
    evictStream(streamId: string): void {
        for (const [key, entry] of this.cache.entries()) {
            if (entry.streamId === streamId) {
                this.remove(key);
            }
        }
    }

    /**
     * Clear entire cache
     */
    clear(): void {
        this.cache.clear();
        this.currentSize = 0;
    }

    /**
     * Get cache statistics
     */
    stats(): CacheStats {
        return {
            hits: this.hits,
            misses: this.misses,
            sizeBytes: this.currentSize,
            entryCount: this.cache.size
        };
    }

    /**
     * Remove entry by key
     */
    private remove(key: string): void {
        const entry = this.cache.get(key);
        if (entry) {
            this.currentSize -= entry.size;
            this.cache.delete(key);
        }
    }

    /**
     * Evict oldest entry (LRU)
     */
    private evictOldest(): void {
        let oldestKey: string | null = null;
        let oldestTime = Infinity;

        for (const [key, entry] of this.cache.entries()) {
            if (entry.lastAccess < oldestTime) {
                oldestTime = entry.lastAccess;
                oldestKey = key;
            }
        }

        if (oldestKey) {
            this.remove(oldestKey);
        }
    }
}

/**
 * Global cache instance
 */
let globalCache: MediaChunkCache | null = null;

/**
 * Get or create the global cache
 */
export function getMediaChunkCache(): MediaChunkCache {
    if (!globalCache) {
        globalCache = new MediaChunkCache();
    }
    return globalCache;
}
