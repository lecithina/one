/**
 * Stream Recipe for ONE.core
 *
 * A Stream represents a sequence of media chunks over time.
 * Single images, voice messages, and video calls are all Streams.
 *
 * Identity fields (isId: true): id
 * Mutable fields: status, metadata
 */

import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * Stream status
 */
export type StreamStatus = 'recording' | 'finalized' | 'aborted';

/**
 * Stream interface
 *
 * A single image is a Stream with one chunk.
 * A voice message is a Stream with many audio chunks.
 * A video call is a Stream with interleaved audio+video chunks.
 */
export interface Stream {
    $type$: 'Stream';

    // ===== IDENTITY FIELDS (isId: true) =====
    /** UUID - stable identifier */
    id: string;

    // ===== IMMUTABLE FIELDS =====
    /** Who created this stream */
    creator: SHA256IdHash<Person>;
    /** Unix timestamp when stream was created */
    created: number;
    /** MIME type: 'image/png', 'audio/opus', 'video/h264', etc. */
    mimeType: string;

    // ===== MUTABLE FIELDS =====
    /** Stream status */
    status: StreamStatus;
    /** Codec-specific metadata (dimensions, sample rate, etc.) */
    metadata?: Record<string, unknown>;
}

export const StreamRecipe: Recipe = {
    $type$: 'Recipe' as const,
    name: 'Stream',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^Stream$/ }
        },
        // ===== IDENTITY FIELDS =====
        {
            itemprop: 'id',
            itemtype: { type: 'string' },
            isId: true
        },
        // ===== IMMUTABLE FIELDS =====
        {
            itemprop: 'creator',
            itemtype: {
                type: 'referenceToId',
                allowedTypes: new Set(['Person'])
            }
        },
        {
            itemprop: 'created',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'mimeType',
            itemtype: { type: 'string' }
        },
        // ===== MUTABLE FIELDS =====
        {
            itemprop: 'status',
            itemtype: {
                type: 'string',
                regexp: /^(recording|finalized|aborted)$/
            }
        },
        {
            itemprop: 'metadata',
            itemtype: { type: 'stringifiable' },
            optional: true
        }
    ]
};
