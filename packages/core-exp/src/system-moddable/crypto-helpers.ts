/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2019
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import {CLOB, OneObjectTypes, SHA256Hash} from '@OneCoreTypes';

// eslint-disable-next-line @typescript-eslint/ban-ts-ignore
// @ts-ignore
import {Digest} from 'crypt';
// eslint-disable-next-line @typescript-eslint/ban-ts-ignore
// @ts-ignore
import Hex from 'hex';

import {createError} from '../errors';

/**
 * Helper function to have one place where the crypto hash of a UTF-8 string is calculated. The
 * implementation depends on the platform. This function is asynchronous because the hash
 * function of the crypto API implemented in browsers is asynchronous.
 * @static
 * @param {string} s - The input string
 * @returns {Promise<SHA256Hash>} Returns a promise that resolves with the SHA-256 hash over the
 * input string
 */
export function createCryptoHash<T extends OneObjectTypes | CLOB>(
    s: string
): Promise<SHA256Hash<T>> {
    const d = new Digest('SHA256');

    d.write(s);

    // Uses characters 0123456789ABCDEF
    const digest: string = Hex.toString(d.close());

    return Promise.resolve(digest.toLowerCase() as SHA256Hash<T>);
}

/**
 * Helper function that creates a *secure* random string characters.
 *
 * It uses crypto-functions of the respective platform to create a *secure* random string.
 *
 * node.js: crypto.randomBytes()
 * low.js: crypto.randomBytes() (low.js implementation)
 * moddable: NOT SECURE: There is no native method so we use Math.random()
 * browser: crypto.getRandomValues()
 * rn: package LinusU/react-native-get-random-values, i.e.
 *     - iOS: secrandomcopybytes()
 *       https://developer.apple.com/documentation/security/1399291-secrandomcopybytes
 *     - Android: class SecureRandom
 *       https://developer.android.com/reference/java/security/SecureRandom
 *
 * Different platforms set different limits for our implementation, which, for portability, we
 * enforce on all platforms:
 *
 * - Maximum string length of 65,536 characters
 * - Returns a promise because on node.js the (preferred way to call the native) method is
 *   asynchronous
 *
 * @static
 * @param {number} [length=64] - Desired length of the random string. The maximum allowed is
 * 65,536 (platform limit in browsers, enforced on all our platforms for portability).
 * @param {boolean} [hex=false] - If true the random string will only contain characters
 * `0123456789abcdef` (hexadecimal, lowercase). If false the string will contain characters from
 * the set `0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-`
 * @returns {Promise<string>} A random string
 */
export function createRandomString(length: number = 64, hex: boolean = false): Promise<string> {
    return new Promise((resolve, reject) => {
        // The size limitation exists on some of the supported platforms, so we enfroce it on all.
        if (length > 65536) {
            return reject(createError('CR-RS1', {length}));
        }

        // THESE ARE 64 CHARACTERS ("magic number" constant used as index below)
        // THE FIRST 16 ARE HEX CHARACTERS
        const CHARS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-';

        // HACK: quick and not all that dirty random string creation that works anywhere.
        // We don't have any requirements for security, we don't use these for encryption, so no
        // need to use a great source of randomness. All we want is a quick random string.
        let rnd = '';

        // For a hexadecimal string all we have to do is to only use the first 16 characters.
        const n = hex ? 16 : 64;

        while (rnd.length < length) {
            rnd += CHARS[Math.floor(Math.random() * n)];
        }

        resolve(rnd);
    });
}

/**
 * This function is a frontend for `createRandomString` to correctly type-annotate the special case
 * when a random hex string of exactly 64 characters is created: The result will then be a
 * SHA-256 hash.
 * @returns {Promise<SHA256Hash>}
 */
export function createRandomSHA256Hash(): Promise<SHA256Hash<any>> {
    return createRandomString(64, true) as Promise<SHA256Hash<any>>;
}
