/**
 * Media Time Base Constants
 *
 * LCM of common audio sample rates (8000, 16000, 24000, 44100, 48000)
 * and video frame rates (24, 25, 30, 50, 60).
 *
 * Enables pure integer math throughout the media pipeline.
 */

/**
 * Ticks per second - divides evenly into all common media rates
 *
 * 7,056,000 = 2^5 × 3^2 × 5^3 × 7^2
 *
 * Division factors:
 * - 48000 Hz → 147 ticks/sample
 * - 44100 Hz → 160 ticks/sample
 * - 24000 Hz → 294 ticks/sample
 * - 16000 Hz → 441 ticks/sample
 * - 8000 Hz → 882 ticks/sample
 * - 60 fps → 117,600 ticks/frame
 * - 30 fps → 235,200 ticks/frame
 * - 25 fps → 282,240 ticks/frame
 * - 24 fps → 294,000 ticks/frame
 */
export const MEDIA_TIME_BASE = 7_056_000;

/**
 * Convert ticks to milliseconds
 */
export function ticksToMs(ticks: number): number {
    return (ticks * 1000) / MEDIA_TIME_BASE;
}

/**
 * Convert milliseconds to ticks
 */
export function msToTicks(ms: number): number {
    return Math.round((ms * MEDIA_TIME_BASE) / 1000);
}

/**
 * Convert ticks to samples at given sample rate (always integer)
 */
export function ticksToSamples(ticks: number, sampleRate: number): number {
    return (ticks * sampleRate) / MEDIA_TIME_BASE;
}

/**
 * Convert samples to ticks at given sample rate (always integer)
 */
export function samplesToTicks(samples: number, sampleRate: number): number {
    return (samples * MEDIA_TIME_BASE) / sampleRate;
}

/**
 * Convert ticks to frames at given frame rate (always integer)
 */
export function ticksToFrames(ticks: number, fps: number): number {
    return (ticks * fps) / MEDIA_TIME_BASE;
}

/**
 * Convert frames to ticks at given frame rate (always integer)
 */
export function framesToTicks(frames: number, fps: number): number {
    return (frames * MEDIA_TIME_BASE) / fps;
}

/**
 * Ticks per sample for common sample rates
 */
export const TICKS_PER_SAMPLE = {
    8000: 882,
    16000: 441,
    24000: 294,
    44100: 160,
    48000: 147
} as const;

/**
 * Ticks per frame for common frame rates
 */
export const TICKS_PER_FRAME = {
    24: 294000,
    25: 282240,
    30: 235200,
    50: 141120,
    60: 117600
} as const;
