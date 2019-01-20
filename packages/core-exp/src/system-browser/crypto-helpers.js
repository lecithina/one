// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

/**
 * @private
 * @param {Uint8Array} array
 * @returns {string}
 */
const uint8ArrayToHex = (array: Uint8Array): string => {
    return array.reduce(
        (prev: string, curr: number): string => prev + ('0' + curr.toString(16)).slice(-2),
        ''
    );
};

/**
 * Helper function to have one place where the crypto hash of a UTF-8 string is calculated. The
 * implementation depends on the platform. This function is asynchronous because the hash
 * function of the crypto API implemented in browsers is asynchronous.
 * @static
 * @async
 * @param {string} s - The input string
 * @returns {Promise<SHA256Hash>} Returns a promise that resolves with the SHA-256 hash over the
 * input string
 */
export async function createCryptoHash (s: string): Promise<SHA256Hash> {
    const encoder: TextEncoder = new TextEncoder();

    // See https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest
    // $FlowIssue - does not know "crypto" - https://github.com/facebook/flow/issues/5019
    const hashBuffer: ArrayBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(s));
    const hashArray: Uint8Array = new Uint8Array(hashBuffer);

    // Flow type cast: The resulting string is "SHA256Hash" because the length of "hashArray" is 32
    return ((uint8ArrayToHex(hashArray): any): SHA256Hash);
}

/**
 * Helper function that creates a random string consisting of hexadecimal characters.
 * @static
 * @param {number} [length=80] - Length must be an even number
 * @returns {string} A random string consisting of hexadecimal characters of the given length or 64
 * characters long
 */
export function createRandomHexString (length: number = 80): string {
    return uint8ArrayToHex(
        window.crypto.getRandomValues(new Uint8Array(Math.floor(length / 2)))
    );
}
