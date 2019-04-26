'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/no-unused-vars */

/**
 * @module
 */

import {SHA256Hash} from '../core-types.js';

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
export function createCryptoHash (s: string): Promise<SHA256Hash> {
    throw new Error('dummy');
}

/**
 * Helper function that creates a random string consisting of hexadecimal characters.
 * @static
 * @param {number} [length=80] - Length must be an even number
 * @returns {string} A random string consisting of hexadecimal characters of the given length or 80
 * characters long
 */
export function createRandomHexString (length: number = 80): string {
    throw new Error('dummy');
}
