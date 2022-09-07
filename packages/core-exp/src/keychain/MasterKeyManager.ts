import type {Salt, SymmetricKey} from '../crypto/encryption';
import {
    createRandomSalt,
    deriveSymmetricKeyFromSecret,
    ensureSalt,
    symmetricDecryptAndRemoveNonce,
    symmetricEncryptAndEmbedNonce
} from '../crypto/encryption';
import {readBinaryPrivateFile, writeBinaryPrivateFile} from './PrivateStorageSectionIO';

/**
 * This class encapsulates the master key in such a way that it is harder to be leaked.
 *
 * The reason why it is a class and not a simple module is, so that we can move it to another file without exposing
 * the functions to other modules except the keychain. Other files can use it, but they won't have access to the object
 * that holds the real master key.
 */
export class MasterKeyManager {
    #masterKey: SymmetricKey | null = null;
    readonly #keychainSaltFileName: string;

    constructor(keychainSaltFileName: string) {
        this.#keychainSaltFileName = keychainSaltFileName;
    }

    /**
     * Sets the master key to the correct value.
     *
     * This will derive a key from the secret and store the master key in memory.
     *
     * @param {string} secret
     * @returns {Promise<void>}
     */
    async computeAndSetMasterkey(secret: string): Promise<void> {
        if (this.#masterKey !== null) {
            throw new Error('A master key is already in memory.');
        }

        const salt = await this.getOrCreateKeyDerivationSalt();
        this.#masterKey = await deriveSymmetricKeyFromSecret(secret, salt);
    }

    /**
     * Erase the master key from memory.
     */
    eraseMasterKey(): void {
        if (this.#masterKey === null) {
            return;
        }

        this.#masterKey.fill(0);
        this.#masterKey = null;
    }

    /**
     * Ensures, that we have a master key.
     *
     * Throws error if the masterkey is null.
     */
    ensureMasterKeyIsSet(): void {
        if (this.#masterKey === null) {
            throw new Error('No masterkey available');
        }
    }

    /**
     * Encrypt data with the master key.
     *
     * Only works if the master key was previously set.
     *
     * @param {Uint8Array} data
     * @returns {Uint8Array}
     */
    encryptDataWithMasterKey(data: Uint8Array): Uint8Array {
        if (this.#masterKey === null) {
            throw new Error('No masterkey available for encryption');
        }

        return symmetricEncryptAndEmbedNonce(data, this.#masterKey);
    }

    /**
     * Decrypt data with the master key.
     *
     * Only works if the master key was previously set.
     *
     * @param {Uint8Array} cypherAndNonce - The data to decrpyt
     * @returns {Uint8Array}
     */
    decryptDataWithMasterKey(cypherAndNonce: Uint8Array): Uint8Array {
        if (this.#masterKey === null) {
            throw new Error('No masterkey available for decryption');
        }

        return symmetricDecryptAndRemoveNonce(cypherAndNonce, this.#masterKey);
    }

    /**
     * Manages the salt for the key derivation function.
     *
     * Initially this will create a new salt and store it in a file with a constant name.
     * If a stored salt exists, it will return this salt.
     * @returns {Promise<Salt>}
     */
    private async getOrCreateKeyDerivationSalt(): Promise<Salt> {
        try {
            const salt = await readBinaryPrivateFile(this.#keychainSaltFileName);
            return ensureSalt(salt);
        } catch (e) {
            if (e.name !== 'FileNotFoundError') {
                throw e;
            }

            const salt = createRandomSalt();
            await writeBinaryPrivateFile(this.#keychainSaltFileName, salt);
            return salt;
        }
    }
}
