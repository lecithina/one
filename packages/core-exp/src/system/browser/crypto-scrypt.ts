/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

// At the time I'm writing this @types/scrypt-js still is for v2.0.3 which used the callback for
// errors, progress and the result, but as of v3.0.0 the callback only reports progress and
// errors and the result are reported through the promise.
// Source: https://github.com/ricmoo/scrypt-js/blob/master/scrypt.js#L443
// @types: https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/types/scrypt-js/index.d.ts
declare function scryptJs(
    password: Buffer | readonly number[] | Uint8Array,
    salt: Buffer | readonly number[] | Uint8Array,
    N: number,
    r: number,
    p: number,
    dklen: number,
    callback?: (progress: number) => void
): Promise<Uint8Array>;

// @ts-ignore
// eslint-disable-next-line no-redeclare
import {scrypt as scryptJs} from 'scrypt-js';

/**
 * Uses https://github.com/ricmoo/scrypt-js
 * @static
 * @param {Uint8Array} password
 * @param {Uint8Array} salt
 * @param {number} [N=1024]
 * @param {number} [r=8]
 * @param {number} [p=1]
 * @param {number} [dkLen=32]
 * @param {Function} [progressCb] - Reports progress as a number between 0 and 1. It always
 * starts with 0, and it always ends with 1, the latter being reported just one JS instruction
 * before resolving the function's promise. **This parameter is specific to the browser
 * implementation of this function.**
 * @returns {Promise<Uint8Array>}
 */
export async function scrypt(
    password: Uint8Array,
    salt: Uint8Array,
    N: number = 1024,
    r: number = 8,
    p: number = 1,
    dkLen: number = 32,
    progressCb?: (progress: number) => void
): Promise<Uint8Array> {
    return await scryptJs(password, salt, N, r, p, dkLen, progressCb);
}

/**
 * @static
 * @param {string} secret - The string will be
 * {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/normalize|normalized}.
 * @param {Uint8Array} salt
 * @param {number} [len=32]
 * @returns {Promise<Uint8Array>}
 */
export async function deriveBinaryKey(
    secret: string,
    salt: Uint8Array,
    len = 32
): Promise<Uint8Array> {
    const encoder = new TextEncoder();
    return await scrypt(encoder.encode(secret.normalize('NFKC')), salt, 1024, 8, 1, len);
}
