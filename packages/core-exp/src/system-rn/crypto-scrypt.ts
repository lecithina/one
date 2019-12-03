/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import {createError} from '../errors';

/**
 * @private
 * @module
 */

declare function RNscrypt(
    passwd: string,
    salt: number[],
    N: number,
    r: number,
    p: number,
    dkLen: number
): Promise<string>;

// https://github.com/Crypho/react-native-scrypt
// import RNscrypt from 'react-native-scrypt';

/**
 * @private
 * @param {string} hexString
 * @returns {Uint8Array}
 */
function fromHexString(hexString: string): Uint8Array {
    return new Uint8Array((hexString.match(/.{1,2}/g) as string[]).map(byte => parseInt(byte, 16)));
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
export async function scrypt(
    password: Uint8Array,
    salt: Uint8Array,
    N: number = 1024,
    r: number = 8,
    p: number = 1,
    dkLen: number = 32
): Promise<Uint8Array> {
    // TODO https://stackoverflow.com/questions/8936984/uint8array-to-string-in-javascript
    // TEMPORARY HACK password.toString() to shut up tsc
    return fromHexString(await RNscrypt(password.toString(), Array.from(salt), N, r, p, dkLen));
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
    // TODO Convert "secret" to Uint8Array (or number[] here in React Native) and call scrypt
    return Promise.reject(createError('TODO'));
}
