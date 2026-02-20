/**
 * Media Codec Adapter Interface
 *
 * Minimal adapter interface for codec-specific operations.
 * Adapters validate chunks, extract metadata, and generate previews.
 */

/**
 * Metadata extracted from a media chunk
 */
export interface ChunkMetadata {
    /** Duration in MEDIA_TIME_BASE ticks */
    duration?: number;
    /** True for video keyframes (I-frames) */
    keyframe?: boolean;
    /** Image/video width in pixels */
    width?: number;
    /** Image/video height in pixels */
    height?: number;
    /** Audio sample rate in Hz */
    sampleRate?: number;
    /** Audio channel count */
    channels?: number;
    /** Byte size of the chunk */
    byteSize: number;
}

/**
 * Options for generating previews
 */
export interface PreviewOptions {
    /** Maximum width for preview */
    maxWidth?: number;
    /** Maximum height for preview */
    maxHeight?: number;
    /** Output format */
    format?: 'image/png' | 'image/jpeg';
}

/**
 * Media Codec Adapter interface
 *
 * Implement this for each supported media type.
 * Keep adapters minimal - no transcoding, chunking, or assembly.
 */
export interface MediaCodecAdapter {
    /** MIME type this adapter handles (e.g., 'image/png', 'audio/opus') */
    readonly mimeType: string;

    /**
     * Validate that chunk data is well-formed for this codec
     */
    validateChunk(data: Uint8Array): boolean;

    /**
     * Extract codec-specific metadata from chunk
     */
    getChunkMetadata(data: Uint8Array): ChunkMetadata;

    /**
     * Generate a preview (thumbnail for video, waveform for audio, resize for image)
     * Optional - not all codecs need previews
     */
    generatePreview?(data: Uint8Array, options?: PreviewOptions): Promise<Uint8Array>;
}
