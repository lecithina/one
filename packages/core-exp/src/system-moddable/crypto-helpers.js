// @flow
'use strict';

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

/* eslint-disable import/no-unresolved */

import {Digest} from 'crypt';
import Hex from 'hex';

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
    const d: moddable$Digest = new Digest('SHA256');

    d.write(s);

    // Uses characters 0123456789ABCDEF
    const digest: string = Hex.toString(d.close());

    // Flow type-cast to SHA256Hash
    return Promise.resolve((
        (digest.toLowerCase(): any): SHA256Hash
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
    // HACK: quick and not all that dirty random string creation that works anywhere.
    // We don't have any requirements for security, we don't use these for encryption, so no
    // need to use a great source of randomness. All we want is a quick random string.
    let rnd: string = '';

    while (rnd.length < length) {
        rnd += Math.floor(Math.random() * Number.MAX_SAFE_INTEGER).toString(16);
    }

    return rnd.substr(0, length);
}
