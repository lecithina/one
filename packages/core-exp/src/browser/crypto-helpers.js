// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

// TODO: Use https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest

// const sha256 = require('js-sha256').sha256;

/**
 * Helper function to have one place where the crypto hash of a UTF-8 string is calculated. The
 * implementation depends on the platform. This function is asynchronous because the hash
 * function of the crypto API implemented in browsers is asynchronous.
 * @param {string} s The input string
 * @returns {Promise.<SHA256Hash>} Returns a promise that resolves with the SHA-256 hash over the
 * input string
 */
module.exports.createCryptoHash = async function (s: string): Promise<SHA256Hash> {
    const encoder = new TextEncoder();

    // $FlowIssue - does not know "crypto" - https://github.com/facebook/flow/issues/5019
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(s));

    const hashArray = Array.from(new Uint8Array(hashBuffer));

    return hashArray.map(b => ('00' + b.toString(16)).slice(-2)).join('');
};

/**
 * Helper function that creates a random string consisting of hexadecimal characters.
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
