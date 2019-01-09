// @flow
'use strict';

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

import {createHash, randomBytes} from 'crypto';

/**
 * Helper function to have one place where the crypto hash of a UTF-8 string is calculated. The
 * implementation depends on the platform. This function is asynchronous because the hash
 * function of the crypto API implemented in browsers is asynchronous.
 * @static
 * @param {string} s - The input string
 * @returns {Promise<SHA256Hash>} Returns a promise that resolves with the SHA-256 hash over the
 * input string
 */
export function createCryptoHash (s: string): Promise<SHA256Hash> {
    // Flow type-cast to SHA256Hash
    return Promise.resolve((
        (
            createHash('sha256')
            .update(s, 'utf8')
            .digest('hex'): any
        ): SHA256Hash
    ));
}

/**
 * Helper function that creates a random string consisting of hexadecimal characters.
 * @static
 * @param {number} [length=80] - Length must be an even number
 * @returns {string} A random string consisting of hexadecimal characters of the given length or 80
 * characters long
 */
export function createRandomHexString (length: number = 80): string {
    return randomBytes(Math.floor(length / 2)).toString('hex');
}
