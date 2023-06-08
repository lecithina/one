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

import {createError} from '../errors.js';

/**
 * @static
 * @param {Uint8Array} _password
 * @param {Uint8Array} _salt
 * @param {number} [_N=1024]
 * @param {number} [_r=8]
 * @param {number} [_p=1]
 * @param {number} [_dkLen=32]
 * @returns {Promise<Uint8Array>}
 */
export function scrypt(
    _password: Uint8Array,
    _salt: Uint8Array,
    _N: number = 1024,
    _r: number = 8,
    _p: number = 1,
    _dkLen: number = 32
): Promise<Uint8Array> {
    return Promise.reject(createError('DUMMY'));
}

/**
 * @static
 * @param {string} _secret
 * @param {Uint8Array} _salt
 * @param {number} [_len=32]
 * @returns {Promise<Uint8Array>}
 */
export function deriveBinaryKey(
    _secret: string,
    _salt: Uint8Array,
    _len = 32
): Promise<Uint8Array> {
    return Promise.reject(createError('DUMMY'));
}
