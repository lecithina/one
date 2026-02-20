/**
 * Stream Writer
 *
 * Writes media chunks to a Stream during recording.
 * Creates Stream object, appends chunks as BLOBs, indexes via cube.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { BLOB, Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { Stream, StreamStatus } from '../recipes/StreamRecipe.js';
import type { MediaChunk } from '../recipes/MediaChunkRecipe.js';
import type { ChunkMetadata } from '../adapters/MediaCodecAdapter.js';
import { getMediaCodecRegistry } from '../adapters/index.js';

/**
 * Stream writer options
 */
export interface StreamWriterOptions {
    /** Creator of the stream */
    creator: SHA256IdHash<Person>;
    /** MIME type of media */
    mimeType: string;
    /** Optional stream metadata */
    metadata?: Record<string, unknown>;
}

/**
 * Dependencies for StreamWriter
 * Injected to avoid direct ONE.core coupling
 */
export interface StreamWriterDeps {
    /** Generate UUID */
    generateId: () => string;
    /** Store versioned object */
    storeVersionedObject: <T>(obj: T) => Promise<{ hash: SHA256Hash<T>; idHash: SHA256IdHash<T> }>;
    /** Store BLOB */
    storeBlob: (data: Uint8Array) => Promise<SHA256Hash<BLOB>>;
    /** Index chunk in cube */
    indexChunk?: (chunk: MediaChunk, streamMimeType: string) => Promise<void>;
}

/**
 * Stream Writer
 *
 * Usage:
 * ```typescript
 * const writer = new StreamWriter(deps, {
 *   creator: myPersonId,
 *   mimeType: 'audio/opus'
 * });
 * const stream = await writer.start();
 * await writer.write(chunk1);
 * await writer.write(chunk2);
 * await writer.finalize();
 * ```
 */
export class StreamWriter {
    private stream: Stream | null = null;
    private streamHash: SHA256Hash<Stream> | null = null;
    private sequence: number = 0;
    private totalDurationTicks: number = 0;
    private readonly deps: StreamWriterDeps;
    private readonly options: StreamWriterOptions;

    constructor(deps: StreamWriterDeps, options: StreamWriterOptions) {
        this.deps = deps;
        this.options = options;
    }

    /**
     * Start recording - creates Stream object
     */
    async start(): Promise<Stream> {
        if (this.stream) {
            throw new Error('Stream already started');
        }

        const stream: Stream = {
            $type$: 'Stream',
            id: this.deps.generateId(),
            creator: this.options.creator,
            created: Date.now(),
            mimeType: this.options.mimeType,
            status: 'recording',
            metadata: this.options.metadata
        };

        const result = await this.deps.storeVersionedObject(stream);
        this.stream = stream;
        this.streamHash = result.hash;

        return stream;
    }

    /**
     * Write a chunk to the stream
     */
    async write(data: Uint8Array, metadata?: Partial<ChunkMetadata>): Promise<MediaChunk> {
        if (!this.stream) {
            throw new Error('Stream not started - call start() first');
        }

        if (this.stream.status !== 'recording') {
            throw new Error(`Cannot write to ${this.stream.status} stream`);
        }

        // Store binary data as BLOB
        const blobHash = await this.deps.storeBlob(data);

        // Get metadata from adapter if not provided
        let chunkMetadata: ChunkMetadata = { byteSize: data.length };
        const registry = getMediaCodecRegistry();
        const adapter = registry.get(this.stream.mimeType);

        if (adapter) {
            chunkMetadata = adapter.getChunkMetadata(data);
        }

        // Merge with provided metadata
        if (metadata) {
            chunkMetadata = { ...chunkMetadata, ...metadata };
        }

        // Create chunk object
        const chunk: MediaChunk = {
            $type$: 'MediaChunk',
            streamId: this.stream.id,
            sequence: this.sequence,
            blobHash,
            timestamp: this.totalDurationTicks,
            duration: chunkMetadata.duration,
            keyframe: chunkMetadata.keyframe,
            byteSize: chunkMetadata.byteSize
        };

        // Store chunk
        await this.deps.storeVersionedObject(chunk);

        // Index in cube if available
        if (this.deps.indexChunk) {
            await this.deps.indexChunk(chunk, this.stream.mimeType);
        }

        // Update counters
        this.sequence++;
        if (chunkMetadata.duration) {
            this.totalDurationTicks += chunkMetadata.duration;
        }

        return chunk;
    }

    /**
     * Finalize stream - marks as complete
     */
    async finalize(): Promise<Stream> {
        if (!this.stream) {
            throw new Error('Stream not started');
        }

        if (this.stream.status !== 'recording') {
            throw new Error(`Cannot finalize ${this.stream.status} stream`);
        }

        // Update status
        const finalizedStream: Stream = {
            ...this.stream,
            status: 'finalized' as StreamStatus
        };

        const result = await this.deps.storeVersionedObject(finalizedStream);
        this.stream = finalizedStream;
        this.streamHash = result.hash;

        return finalizedStream;
    }

    /**
     * Abort stream - marks as abandoned
     */
    async abort(): Promise<void> {
        if (!this.stream) {
            return;
        }

        const abortedStream: Stream = {
            ...this.stream,
            status: 'aborted' as StreamStatus
        };

        await this.deps.storeVersionedObject(abortedStream);
        this.stream = abortedStream;
    }

    /**
     * Get current stream
     */
    getStream(): Stream | null {
        return this.stream;
    }

    /**
     * Get number of chunks written
     */
    getChunkCount(): number {
        return this.sequence;
    }

    /**
     * Get total duration in ticks
     */
    getDurationTicks(): number {
        return this.totalDurationTicks;
    }
}
