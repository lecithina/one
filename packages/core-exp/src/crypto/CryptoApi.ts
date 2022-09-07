import type {Nonce, PublicKey, SecretKey} from './encryption';
import {
    decrypt,
    decryptAndRemoveNonce,
    deriveSymmetricKeyFromKeypair,
    encrypt,
    encryptAndEmbedNonce
} from './encryption';
import type {SecretSignKey} from './sign';
import {sign} from './sign';
import {SymmetricCryptoApi} from './SymmetricCryptoApi';

/**
 * This api is a wrapper for crypto functions that operate on secret keys.
 *
 * Through this wrapper you can expose crypto functionality without exposing the private key. This is exactly what the
 * keychain implementation does. It will never give you direct access to private keys, only the functions needed to work
 * with those keys.
 */
export class CryptoApi {
    readonly #encryptionSecretKey: SecretKey;
    readonly #signSecretKey?: SecretSignKey;

    constructor(encryptionSecretKey: SecretKey, signSecretKey?: SecretSignKey) {
        this.#encryptionSecretKey = encryptionSecretKey;
        this.#signSecretKey = signSecretKey;
    }

    /**
     * Same as encryption.ts:encrypt
     *
     * @param {Uint8Array} data
     * @param {PublicKey} otherPublicKey
     * @param {Nonce} nonce
     * @returns {Uint8Array}
     */
    encrypt(data: Uint8Array, otherPublicKey: PublicKey, nonce: Nonce): Uint8Array {
        return encrypt(data, this.#encryptionSecretKey, otherPublicKey, nonce);
    }

    /**
     * Same as encryption.ts:encryptAndEmbedNonce
     *
     * @param {Uint8Array} data
     * @param {PublicKey} otherPublicKey
     * @param {Nonce} nonce
     * @returns {Uint8Array}
     */
    encryptAndEmbedNonce(data: Uint8Array, otherPublicKey: PublicKey, nonce?: Nonce): Uint8Array {
        return encryptAndEmbedNonce(data, this.#encryptionSecretKey, otherPublicKey, nonce);
    }

    /**
     * Same as encryption.ts:decrypt
     *
     * @param {Uint8Array} cypher
     * @param {PublicKey} otherPublicKey
     * @param {Nonce} nonce
     * @returns {Uint8Array}
     */
    decrypt(cypher: Uint8Array, otherPublicKey: PublicKey, nonce: Nonce): Uint8Array {
        return decrypt(cypher, this.#encryptionSecretKey, otherPublicKey, nonce);
    }

    /**
     * Same as encryption.ts:decryptWithEmbeddedNonce
     *
     * @param {Uint8Array} cypherAndNonce
     * @param {PublicKey} otherPublicKey
     * @returns {Uint8Array}
     */
    decryptWithEmbeddedNonce(cypherAndNonce: Uint8Array, otherPublicKey: PublicKey): Uint8Array {
        return decryptAndRemoveNonce(cypherAndNonce, this.#encryptionSecretKey, otherPublicKey);
    }

    /**
     * Construct an encryption/decryption api based on the public key of someone else.
     *
     * All encryption & decryption calls from this crypto API, require the public key of
     * somebody else. By using the api returned by this function, you do not have to specify the
     * key of the other side each time. This is also slightly faster if multiple functions are
     * called, because this call derives the symmetric key only once.
     *
     * @param {PublicKey} otherPublicKey
     * @returns {EncryptionApi}
     */
    encryptionApiWith(otherPublicKey: PublicKey): SymmetricCryptoApi {
        const symmetricKey = deriveSymmetricKeyFromKeypair(
            this.#encryptionSecretKey,
            otherPublicKey
        );
        return new SymmetricCryptoApi(symmetricKey);
    }

    /**
     * Sign the passed data.
     *
     * This only returns the signature, not a complete signed message.
     *
     * @param {Uint8Array} data
     * @returns {Uint8Array}
     */
    sign(data: Uint8Array): Uint8Array {
        if (this.#signSecretKey === undefined) {
            throw new Error('The secret sign key was not specified');
        }

        return sign(data, this.#signSecretKey);
    }
}
