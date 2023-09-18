/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import {ensurePlatformLoaded} from './platform.js';

/**
 * @private
 * @module
 */

type CscrBrowser = typeof import('./browser/crypto-scrypt.js');
type CscrNode = typeof import('./nodejs/crypto-scrypt.js');

let CS: CscrBrowser | CscrNode;

export function setPlatformForCs(exports: CscrBrowser | CscrNode): void {
    CS = exports;
}

/**
 * @static
 * @param {Uint8Array} password
 * @param {Uint8Array} salt
 * @param {number} [N=1024]
 * @param {number} [r=8]
 * @param {number} [p=1]
 * @param {number} [dkLen=32]
 * @returns {Promise<Uint8Array>}
 */
export function scrypt(
    password: Uint8Array,
    salt: Uint8Array,
    N: number = 1024,
    r: number = 8,
    p: number = 1,
    dkLen: number = 32
): Promise<Uint8Array> {
    ensurePlatformLoaded();
    return CS.scrypt(password, salt, N, r, p, dkLen);
}

/**
 * @static
 * @param {string} secret
 * @param {Uint8Array} salt
 * @param {number} [len=32]
 * @returns {Promise<Uint8Array>}
 */
export function deriveBinaryKey(secret: string, salt: Uint8Array, len = 32): Promise<Uint8Array> {
    ensurePlatformLoaded();
    return CS.deriveBinaryKey(secret, salt, len);
}
