/**
 * Media Dimensions for cube.core indexing
 *
 * Defines cube dimensions for efficient MediaChunk queries.
 * Enables O(log n) lookups by stream, sequence, and timestamp.
 */

/**
 * Dimension interface from cube.core
 */
export interface Dimension {
    $type$: 'Dimension';
    name: string;
    dataType: 'number' | 'hash' | 'string';
    standard: boolean;
    shared: boolean;
    packageName?: string;
}

/**
 * Media-specific dimensions for cube indexing
 */
export const MEDIA_DIMENSIONS: Dimension[] = [
    {
        $type$: 'Dimension',
        name: 'streamId',
        dataType: 'string',      // Stream.id
        standard: false,
        shared: true,
        packageName: 'chat.media'
    },
    {
        $type$: 'Dimension',
        name: 'sequence',
        dataType: 'number',      // MediaChunk.sequence
        standard: false,
        shared: true,
        packageName: 'chat.media'
    },
    {
        $type$: 'Dimension',
        name: 'mediaTimestamp',
        dataType: 'number',      // MediaChunk.timestamp in MEDIA_TIME_BASE ticks
        standard: false,
        shared: true,
        packageName: 'chat.media'
    },
    {
        $type$: 'Dimension',
        name: 'mimeType',
        dataType: 'string',      // Stream.mimeType for filtering by media type
        standard: false,
        shared: true,
        packageName: 'chat.media'
    },
    {
        $type$: 'Dimension',
        name: 'keyframe',
        dataType: 'number',      // 1 for keyframe, 0 otherwise (for seeking)
        standard: false,
        shared: true,
        packageName: 'chat.media'
    }
];

/**
 * Get a media dimension by name
 */
export function getMediaDimension(name: string): Dimension | undefined {
    return MEDIA_DIMENSIONS.find(d => d.name === name);
}

/**
 * Dimension names as constants for type safety
 */
export const MEDIA_DIMENSION_NAMES = {
    STREAM_ID: 'streamId',
    SEQUENCE: 'sequence',
    MEDIA_TIMESTAMP: 'mediaTimestamp',
    MIME_TYPE: 'mimeType',
    KEYFRAME: 'keyframe'
} as const;

export type MediaDimensionName = typeof MEDIA_DIMENSION_NAMES[keyof typeof MEDIA_DIMENSION_NAMES];
