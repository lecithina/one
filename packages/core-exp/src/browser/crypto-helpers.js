// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from '../object-recipes';

const sha256 = require('js-sha256').sha256;

/**
 * Helper function to have one place where the crypto hash of a UTF-8 string is calculated. The
 * implementation depends on the platform.
 * @param {string} s The input string
 * @returns {SHA256Hash} Crypto-hash over the input string
 */
module.exports.createCryptoHash = function (s: string): SHA256Hash {
    return sha256(s);
};

/**
 * Helper function that creates a random string consisting of hexadecimal characters. It is used
 * to create temporary filenames (see
 * {@link module:storage-base-common.createTempFileName|storage-base-common.createTempFileName()}).
 * The implementation depends on the platform.
 * @param {number} [length=80] Length must be an even number
 * @returns {string} A random string consisting of hexadecimal characters of the given length or 64
 * characters long
 */
module.exports.createRandomHexString = function (length: number = 80): string {
    return window.crypto
    .getRandomValues(new Uint8Array(Math.floor(length / 2)))
    .reduce(
        (prev: string, curr: number): string => prev + ('0' + curr.toString(16)).substr(-2),
        ''
    );
};
