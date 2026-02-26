/**
 * @author REFINIO GmbH
 * @copyright REFINIO GmbH 2024
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import * as expoCrypto from 'expo-crypto';
import {createError} from '@refinio/one.core/lib/errors.js';
import type {BLOB, CLOB, OneObjectTypes} from '@refinio/one.core/lib/recipes.js';
import type {SHA256Hash} from '@refinio/one.core/lib/util/type-checks.js';
import {createMessageBus} from '@refinio/one.core/lib/message-bus.js';
import {getUint8Array} from '@refinio/one.core/lib/util/buffer.js';

const MessageBus = createMessageBus('crypto-helpers');

// Helper function to convert bytes to hex string
function bytesToHex(bytes: Uint8Array): string {
    return Array.from(bytes)
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
}

/**
 * Creates a cryptographic hash of the input string.
 * Uses SHA-256 directly for consistent hashing across all platforms.
 * FIXED: Now uses exact same approach as reference implementation.
 * @param {string} s - The input string to hash
 * @returns {Promise<SHA256Hash<T>>} - The SHA-256 hash of the input string
 */
export async function createCryptoHash<T extends OneObjectTypes | CLOB>(
    s: string
): Promise<SHA256Hash<T>> {
    // Use expo-crypto for SHA-256 hashing
    const hash = await expoCrypto.digestStringAsync(
        expoCrypto.CryptoDigestAlgorithm.SHA256,
        s,
        { encoding: expoCrypto.CryptoEncoding.HEX }
    );
    
    return hash as unknown as SHA256Hash<T>;
}

/**
 * Creates a random string of specified length.
 * Uses expo-crypto for cryptographic security.
 * @param {number} length - The length of the random string
 * @param {boolean} hex - Whether to return the string in hex format
 * @returns {Promise<string>} - The random string
 */
export function createRandomString(length: number = 64, hex: boolean = false): Promise<string> {
    if (length > 65536) {
        return Promise.reject(createError('CR-RS1', {length}));
    }

    try {
        // Use expo-crypto for random values
        const bytes = new Uint8Array(length);
        expoCrypto.getRandomValues(bytes);

        // Chars needs to contain 2^n elements with n <= 8 to get an even distribution
        // of characters. These are 64 characters, and the first 16 are hex characters
        const CHARS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-';
        const n = hex ? 16 : 64;

        let result = '';

        for (const byte of bytes) {
            result += CHARS[byte % n];
        }

        return Promise.resolve(result);
    } catch (err) {
        return Promise.reject(
            createError('CR-RS2', {
                message: 'Failed to create random string',
                cause: err instanceof Error ? err : new Error(String(err))
            })
        );
    }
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

/**
 * Custom random number implementation.
 * Under the hood one.core will use `tweetnacl.setPRNG(customPRNG)` while importing the platform modules.
 * Depending on the packagemanager, this will not patch tweetnacl globally, but only the version imported
 * in one.core.
 * Other modules that use tweetnacl might manaully make the same call to `setPRNG` using their import.
 */
export function customPRNG(x: Uint8Array, n: number): void {
        // Generate n random bytes using expo-crypto
        const randomBytes = expoCrypto.getRandomBytes(n);
        
        // Copy the random bytes into the provided Uint8Array x
        x.set(randomBytes);
}

