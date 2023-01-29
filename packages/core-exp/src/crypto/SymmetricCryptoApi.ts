/**
 * @author Erik Haßlmeyer <erik.hasslmeyer@refinio.net>
 * @copyright REFINIO GmbH 2022
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {Nonce, SymmetricKey} from './encryption';
import {
    symmetricDecrypt,
    symmetricDecryptWithEmbeddedNonce,
    symmetricEncrypt,
    symmetricEncryptAndEmbedNonce
} from './encryption';

/**
 * Class provides functions for symmetric encryption and decryption.
 */
export class SymmetricCryptoApi {
    readonly #symmetricKey: SymmetricKey;

    constructor(symmetricKey: SymmetricKey) {
        this.#symmetricKey = symmetricKey;
    }

    /**
     * Same as encryption.ts:symmetricEncrypt
     *
     * @param {Uint8Array} data
     * @param {Nonce} nonce
     * @returns {Uint8Array}
     */
    encrypt(data: Uint8Array, nonce: Nonce): Uint8Array {
        return symmetricEncrypt(data, this.#symmetricKey, nonce);
    }

    /**
     * Same as encryption.ts:symmetricEncryptAndEmbedNonce
     *
     * @param {Uint8Array} data
     * @param {Nonce} nonce
     * @returns {Uint8Array}
     */
    encryptAndEmbedNonce(data: Uint8Array, nonce?: Nonce): Uint8Array {
        return symmetricEncryptAndEmbedNonce(data, this.#symmetricKey, nonce);
    }

    /**
     * Same as encryption.ts:symmetricDecrypt
     *
     * @param {Uint8Array} cypher
     * @param {Nonce} nonce
     * @returns {Uint8Array}
     */
    decrypt(cypher: Uint8Array, nonce: Nonce): Uint8Array {
        return symmetricDecrypt(cypher, this.#symmetricKey, nonce);
    }

    /**
     * Same as encryption.ts:symmetricDecryptAndRemoveNonce
     *
     * @param {Uint8Array} cypherAndNonce
     * @returns {Uint8Array}
     */
    decryptWithEmbeddedNonce(cypherAndNonce: Uint8Array): Uint8Array {
        return symmetricDecryptWithEmbeddedNonce(cypherAndNonce, this.#symmetricKey);
    }
}
