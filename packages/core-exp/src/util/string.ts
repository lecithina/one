/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2020
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * Helper function(s) for strings.
 * @module
 */

import {createError} from '../errors';

/**
 * **JS RUNTIME OPTIMIZATION PREVENTION HACK**
 *
 * Workaround for {@link https://bugs.chromium.org/p/v8/issues/detail?id=2869}
 *
 * This is the same as the standard string function `substr`, but it forces the JS runtime to
 * allocate new memory.
 *
 * Modern runtimes internally don't always allocate new memory, instead they keep a reference to
 * the original string as well as start and end within that string if the runtime sees a
 * read-only use of the sub string.
 * @static
 * @param {string} s
 * @param {number} start
 * @param {number} length
 * @returns {string}
 */
export function substrForceMemCopy(s: string, start: number, length: number): string {
    if (length === 0) {
        return '';
    }

    // Adding the last character in a string concatenation operation *should* work around any
    // current string operation optimizations and force the runtime to allocate new memory for the
    // resulting string.
    return s.substr(start, length - 1) + s.charAt(start + length - 1);
}

/**
 * **JS RUNTIME OPTIMIZATION PREVENTION HACK**
 *
 * Workaround for {@link https://bugs.chromium.org/p/v8/issues/detail?id=2869}
 *
 * This is the same as the standard string function `slicer`, but it forces the JS runtime to
 * allocate new memory.
 *
 * Modern runtimes internally don't always allocate new memory, instead they keep a reference to
 * the original string as well as start and end within that string if the runtime sees a
 * read-only use of the sub string.
 * @static
 * @param {string} s
 * @param {number} start
 * @param {number} end
 * @returns {string}
 */
export function sliceForceMemCopy(s: string, start: number, end: number): string {
    if (start === end) {
        return '';
    }

    // No problem for the standard slice() function, but here it is not supported
    if (end < start) {
        throw createError('US-SFMC1');
    }

    // Adding the last character in a string concatenation operation *should* work around any
    // current string operation optimizations and force the runtime to allocate new memory for the
    // resulting string.
    return s.slice(start, end - 1) + s.charAt(end - 1);
}
