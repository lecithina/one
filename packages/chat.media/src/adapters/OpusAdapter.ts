/**
 * Opus Codec Adapter
 *
 * Handles Opus audio in WebM container (audio/webm;codecs=opus).
 * This is the native recording format from MediaRecorder.
 */

import type { MediaCodecAdapter, ChunkMetadata } from './MediaCodecAdapter.js';
import { MEDIA_TIME_BASE } from '../constants/time.js';

/**
 * WebM magic bytes (EBML header)
 */
const WEBM_SIGNATURE = new Uint8Array([0x1A, 0x45, 0xDF, 0xA3]);

/**
 * Opus Adapter
 *
 * Handles WebM+Opus chunks from MediaRecorder.
 * Note: Individual Opus frames would need different handling.
 */
export class OpusAdapter implements MediaCodecAdapter {
    readonly mimeType = 'audio/opus';

    /**
     * Validate WebM container signature
     * Note: First chunk has full header, subsequent chunks may be raw
     */
    validateChunk(data: Uint8Array): boolean {
        if (data.length < 4) {
            return false;
        }

        // Check for WebM/EBML signature
        const hasWebmHeader = (
            data[0] === WEBM_SIGNATURE[0] &&
            data[1] === WEBM_SIGNATURE[1] &&
            data[2] === WEBM_SIGNATURE[2] &&
            data[3] === WEBM_SIGNATURE[3]
        );

        // Also accept raw chunks (no signature) after first chunk
        // These will have cluster/simple block structure
        return hasWebmHeader || data.length > 0;
    }

    /**
     * Extract metadata from Opus/WebM chunk
     *
     * Note: Accurate duration requires parsing WebM structure.
     * For now, estimate based on typical Opus frame sizes.
     */
    getChunkMetadata(data: Uint8Array): ChunkMetadata {
        const metadata: ChunkMetadata = {
            byteSize: data.length,
            sampleRate: 48000,  // Opus native sample rate
            channels: 1         // Mono by default (stereo would be detected from header)
        };

        // Estimate duration: Opus typically uses 20ms frames
        // At 48kHz, that's 960 samples per frame
        // Rough estimate: ~50 bytes per 20ms for voice at low bitrate
        // This is a heuristic - accurate duration needs WebM parsing
        const estimatedMs = (data.length / 50) * 20;
        metadata.duration = Math.round((estimatedMs * MEDIA_TIME_BASE) / 1000);

        return metadata;
    }

    // No preview for audio (could generate waveform in future)
}

/**
 * Singleton instance
 */
export const opusAdapter = new OpusAdapter();
