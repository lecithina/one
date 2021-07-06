/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2020
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */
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
 * @param {string} s - A string
 * @param {number} start - A non-negative integer start position
 * @param {number} [length=s.length-start] - A non-negative length. If omitted, it is calculated
 * as `s.length - start`
 * @returns {string}
 */
export declare function substrForceMemCopy(s: string, start: number, length?: number): string;
//# sourceMappingURL=string.d.ts.map