/**
 * PNG Codec Adapter
 *
 * Handles PNG image chunks. Validates PNG signature,
 * extracts dimensions from IHDR chunk.
 */

import type { MediaCodecAdapter, ChunkMetadata, PreviewOptions } from './MediaCodecAdapter.js';

/**
 * PNG magic bytes (signature)
 */
const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);

/**
 * Read 4-byte big-endian unsigned integer
 */
function readUInt32BE(data: Uint8Array, offset: number): number {
    return (
        (data[offset] << 24) |
        (data[offset + 1] << 16) |
        (data[offset + 2] << 8) |
        data[offset + 3]
    ) >>> 0;
}

/**
 * PNG Adapter
 */
export class PngAdapter implements MediaCodecAdapter {
    readonly mimeType = 'image/png';

    /**
     * Validate PNG signature (first 8 bytes)
     */
    validateChunk(data: Uint8Array): boolean {
        if (data.length < 8) {
            return false;
        }

        for (let i = 0; i < PNG_SIGNATURE.length; i++) {
            if (data[i] !== PNG_SIGNATURE[i]) {
                return false;
            }
        }

        return true;
    }

    /**
     * Extract width/height from IHDR chunk
     */
    getChunkMetadata(data: Uint8Array): ChunkMetadata {
        const metadata: ChunkMetadata = {
            byteSize: data.length,
            keyframe: true  // Images are always keyframes
        };

        // IHDR chunk starts at byte 8 (after signature)
        // Format: 4-byte length, 4-byte type "IHDR", then width (4) and height (4)
        if (data.length >= 24) {
            const chunkType = String.fromCharCode(
                data[12], data[13], data[14], data[15]
            );

            if (chunkType === 'IHDR') {
                metadata.width = readUInt32BE(data, 16);
                metadata.height = readUInt32BE(data, 20);
            }
        }

        return metadata;
    }

    /**
     * Generate resized preview
     * Note: Requires canvas API - implement in platform-specific code
     */
    async generatePreview(data: Uint8Array, options?: PreviewOptions): Promise<Uint8Array> {
        // For server-side, use sharp or similar
        // For browser, use canvas
        // For now, return original if no resize needed
        const metadata = this.getChunkMetadata(data);
        const maxWidth = options?.maxWidth ?? 256;
        const maxHeight = options?.maxHeight ?? 256;

        if (
            metadata.width &&
            metadata.height &&
            metadata.width <= maxWidth &&
            metadata.height <= maxHeight
        ) {
            return data;
        }

        // TODO: Implement actual resize
        // For now return original
        return data;
    }
}

/**
 * Singleton instance
 */
export const pngAdapter = new PngAdapter();
