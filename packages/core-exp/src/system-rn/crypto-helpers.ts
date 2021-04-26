/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/no-unsafe-call */

/**
 * @private
 * @module
 */

// https://github.com/LinusU/react-native-get-random-values
// Simulates browser function window.crypto.getRandomValues by installing in global namespace a
// function global.crypto.getRandomValues
import 'react-native-get-random-values';

// @ts-ignore
import {sha256} from 'react-native-sha256';

import type {CLOB, OneObjectTypes} from '../recipes';
import type {SHA256Hash} from '../util/type-checks';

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
    return sha256(s) as Promise<SHA256Hash<T>>;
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
    // NOTE: max length <=65,536 is enforced by package 'react-native-get-random-values' because
    // it emulates the browser function including the limits and errors
    return new Promise((resolve, _reject) => {
        // Chars needs to contain 2^n elements with n <= 8 to get an even distribution
        // of characters.
        // THESE ARE 64 CHARACTERS ("magic number" constant used as index below)
        // THE FIRST 16 ARE HEX CHARACTERS
        const CHARS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-';

        // crypto: installed by "react-native-get-random-values"
        const arr = crypto.getRandomValues(new Uint8Array(length));

        // For a hexadecimal string all we have to do is to only use the first 16 characters.
        const n = hex ? 16 : 64;

        for (const [i, v] of arr.entries()) {
            arr[i] = CHARS.charCodeAt(v % n);
        }

        resolve(new TextDecoder().decode(arr));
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
