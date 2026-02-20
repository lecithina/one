/**
 * MediaChunk Recipe for ONE.core
 *
 * A chunk of media data within a Stream. Chunks are codec-native
 * (align with codec boundaries like I-frames, audio frames).
 *
 * Timestamps use MEDIA_TIME_BASE (7,056,000 ticks/sec) for integer math.
 *
 * Identity fields: streamId, sequence (composite key)
 */

import type { Recipe, BLOB } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';

/**
 * MediaChunk interface
 *
 * Binary data stored as BLOB for efficient sync.
 * Indexed via cube.core dimensions for O(log n) queries.
 */
export interface MediaChunk {
    $type$: 'MediaChunk';

    // ===== IDENTITY FIELDS (isId: true) =====
    /** Stream this chunk belongs to */
    streamId: string;
    /** Sequence number within stream (0-indexed) */
    sequence: number;

    // ===== DATA FIELDS =====
    /** Reference to binary data BLOB */
    blobHash: SHA256Hash<BLOB>;
    /** Media timestamp in MEDIA_TIME_BASE ticks (from stream start) */
    timestamp: number;
    /** Chunk duration in MEDIA_TIME_BASE ticks */
    duration?: number;

    // ===== CODEC METADATA =====
    /** True for video keyframes (I-frames) - enables seeking */
    keyframe?: boolean;
    /** Byte size of chunk data */
    byteSize?: number;
}

export const MediaChunkRecipe: Recipe = {
    $type$: 'Recipe' as const,
    name: 'MediaChunk',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^MediaChunk$/ }
        },
        // ===== IDENTITY FIELDS =====
        {
            itemprop: 'streamId',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'sequence',
            itemtype: { type: 'number' },
            isId: true
        },
        // ===== DATA FIELDS =====
        {
            itemprop: 'blobHash',
            itemtype: {
                type: 'referenceToBlob'
            }
        },
        {
            itemprop: 'timestamp',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'duration',
            itemtype: { type: 'number' },
            optional: true
        },
        // ===== CODEC METADATA =====
        {
            itemprop: 'keyframe',
            itemtype: { type: 'boolean' },
            optional: true
        },
        {
            itemprop: 'byteSize',
            itemtype: { type: 'number' },
            optional: true
        }
    ]
};
