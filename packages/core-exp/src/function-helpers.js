// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/*
 * Last version of this module before deletion, with only a debounce() function:
 * https://github.com/winpuc/one/blob/fadf88d2a1751a07c194ba346e0b9f2e553bbeee/src/function-helpers.js
 * Look there if debounce() is needed. Use case for debounce, and debounce() vs throttle():
 * http://drupalmotion.com/article/debounce-and-throttle-visual-explanation
 */

/**
 * Takes a function and returns a wrapper function that caches the results of the given function.
 * @param {Function} fn The function whose results are to be cached
 * @param {Function} [hashFn] An optional function to create a key for the cache. By default the
 * first argument to the fn function is used.
 * @returns {Function} Returns a function that returns the cached result if it is available
 */
// module.exports.memoize = function <T> (
//     fn: () => T,
//     hashFn: Function = (...args) => args[0]
// ): () => T {
//     const cache: Map<mixed, T> = new Map();
//
//     return (...args): T => {
//         const hashKey = hashFn(args);
//         const cachedResult: void | T = cache.get(hashKey);
//
//         if (cachedResult === undefined) {
//             const result: T = fn(...args);
//             cache.set(hashKey, result);
//             return result;
//         } else {
//             return cachedResult;
//         }
//     };
// };
