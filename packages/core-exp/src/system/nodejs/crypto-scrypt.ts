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

import {scrypt as nativeScrypt} from 'crypto';
import {TextEncoder} from 'util';

import {createError} from '../../errors.js';
import {ensureUint8ArrayisArrayBuffer} from '../../util/ensure-arraybuffer.js';

/**
 * On node.js this is the promisified version of that platforms crypto module's asynchronous
 * "scrypt" key derivation function (KDF).
 * @internal
 * @static
 * @param {Uint8Array<ArrayBuffer>} password
 * @param {Uint8Array<ArrayBuffer>} salt
 * @param {number} N
 * @param {number} r
 * @param {number} p
 * @param {number} [dkLen=32]
 * @returns {Promise<Uint8Array<ArrayBuffer>>}
 */
export function scrypt(
    password: Uint8Array<ArrayBuffer>,
    salt: Uint8Array<ArrayBuffer>,
    N: number = 1024,
    r: number = 8,
    p: number = 1,
    dkLen: number = 32
): Promise<Uint8Array<ArrayBuffer>> {
    return new Promise((resolve, reject) => {
        nativeScrypt(password, salt, dkLen, {N, r, p}, (err, derivedKey) => {
            if (err) {
                return reject(createError('CRS-SCR1', err));
            }

            const derivedKeyArrayBuffer = ensureUint8ArrayisArrayBuffer(derivedKey);

            resolve(
                new Uint8Array(
                    // Copy to be on the safe side: Because this is small it comes from a much
                    // larger shared buffer. That is why offset and length are necessary too!
                    derivedKeyArrayBuffer.buffer.slice(
                        derivedKeyArrayBuffer.byteOffset,
                        derivedKeyArrayBuffer.byteOffset + derivedKey.byteLength
                    )
                )
            );
        });
    });
}

/**
 * @internal
 * @static
 * @param {string} secret - The string will be
 * {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/normalize|normalized}.
 * @param {Uint8Array<ArrayBuffer>} salt
 * @param {number} [len=32]
 * @returns {Promise<Uint8Array<ArrayBuffer>>}
 */
export async function deriveBinaryKey(
    secret: string,
    salt: Uint8Array<ArrayBuffer>,
    len = 32
): Promise<Uint8Array<ArrayBuffer>> {
    const encoder = new TextEncoder();
    return await scrypt(
        ensureUint8ArrayisArrayBuffer(encoder.encode(secret.normalize('NFKC'))),
        salt,
        1024,
        8,
        1,
        len
    );
}
