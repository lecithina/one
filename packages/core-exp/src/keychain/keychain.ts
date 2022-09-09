import type {UnversionedObjectResult} from '../storage';
import type {SHA256Hash, SHA256IdHash} from '../util/type-checks';
import type {Instance, Keys, Person} from '../recipes';
import {uint8arrayToHexString} from '../util/arraybuffer-to-and-from-hex-string';
import {storeUnversionedObject} from '../storage-unversioned-objects';
import {getAllEntries} from '../reverse-map-query';
import {createKeyPair, ensureSecretKey} from '../crypto/encryption';
import {createSignKeyPair, ensureSecretSignKey} from '../crypto/sign';
import {CryptoApi} from '../crypto/CryptoApi';
import {MasterKeyManager} from './MasterKeyManager';
import {readBinaryPrivateFile, writeBinaryPrivateFile} from './PrivateStorageSectionIO';

const masterKeyManager = new MasterKeyManager('keychain_masterkey', 'keychain_salt');

// ######## Keychain lock / unlock ########

/**
 * Unlock the keychain.
 *
 * This will derive a key from the secret and store the master key in memory.
 *
 * @param {string} secret
 * @returns {Promise<void>}
 */
export async function unlockOrCreateKeyChain(secret: string): Promise<void> {
    await masterKeyManager.loadOrCreateMasterKey(secret);
}

/**
 * Lock the keychain.
 *
 * The master key is purged from memory and all other keychain functions won't work anymore.
 */
export function lockKeyChain(): void {
    masterKeyManager.unloadMasterKey();
}

/**
 * Changes the secret used to unlock the keychain.
 *
 * @param {string} oldSecret
 * @param {string} newSecret
 */
export async function changeSecret(oldSecret: string, newSecret: string): Promise<void> {
    await masterKeyManager.changeSecret(oldSecret, newSecret);
}

// ######## get crypto apis ########

/**
 * Get crypto functions for a person.
 *
 * @param {SHA256IdHash<Person>} personId - The person for which to construct the crypto functions
 * @returns {Promise<CryptoApi>}
 */
export async function personCryptoApi(personId: SHA256IdHash<Person>): Promise<CryptoApi> {
    const keyHashes = await personKeys(personId);

    try {
        const secretKeys = await Promise.any(
            keyHashes.map(async keyHash => {
                const secretEncryptionKey = await readBinaryPrivateFile(
                    filenameForPersonEncryptionKey(keyHash)
                );
                const secretSignKey = await readBinaryPrivateFile(
                    filenameForPersonSignKey(keyHash)
                );
                return {
                    encryptionKey: ensureSecretKey(
                        masterKeyManager.decryptDataWithMasterKey(secretEncryptionKey)
                    ),
                    signKey: ensureSecretSignKey(
                        masterKeyManager.decryptDataWithMasterKey(secretSignKey)
                    )
                };
            })
        );

        return new CryptoApi(secretKeys.encryptionKey, secretKeys.signKey);
    } catch (ignore) {
        throw new Error('You do not have private keys for person.');
    }
}

/**
 * Get crypto functions for an instance.
 *
 * @param {SHA256IdHash<Instance>} instanceId - The instance for which to construct the crypto functions
 * @returns {Promise<CryptoApi>}
 */
export async function instanceCryptoApi(instanceId: SHA256IdHash<Instance>): Promise<CryptoApi> {
    const keyHashes = await instanceKeys(instanceId);

    try {
        const secretKey = await Promise.any(
            keyHashes.map(async keyHash => {
                const secretEncryptionkey = await readBinaryPrivateFile(
                    filenameForInstanceEncryptionKey(keyHash)
                );
                return ensureSecretKey(secretEncryptionkey);
            })
        );

        return new CryptoApi(secretKey);
    } catch (_e) {
        throw new Error('You do not have private keys for instance.');
    }
}

// ######## key management ########

/**
 * Get the keys associated with a person.
 *
 * Note: You should not trust this association, this will simply return all key objects - also from untrusted sources.
 *
 * @param {SHA256IdHash<Person>} personId
 * @returns {Promise<Array<SHA256Hash<Keys>>>}
 */
export async function personKeys(personId: SHA256IdHash<Person>): Promise<Array<SHA256Hash<Keys>>> {
    return await getAllEntries(personId, 'Keys');
}

/**
 * Get the keys associated with an instance.
 *
 * Note: You should not trust this association, this will simply return all key objects - also from untrusted sources.
 *
 * @param {SHA256IdHash<Instance>} instanceId
 * @returns {Promise<Array<SHA256Hash<Keys>>>}
 */
export async function instanceKeys(
    instanceId: SHA256IdHash<Instance>
): Promise<Array<SHA256Hash<Keys>>> {
    return await getAllEntries(instanceId, 'Keys');
}

/**
 * Returns whether we have a complete keypair for a person.
 *
 * @param {SHA256IdHash<Person>} personId
 * @returns {Promise<boolean>}
 */
export async function hasPersonSecretKeys(personId: SHA256IdHash<Person>): Promise<boolean> {
    const keys = await personKeys(personId);
    const flags = await Promise.all(keys.map(key => hasSecretKeys(key)));
    return flags.some(f => f);
}

/**
 * Returns whether we have a complete keypair for an instance.
 *
 * @param {SHA256IdHash<Instance>} instanceId
 * @returns {Promise<boolean>}
 */
export async function hasInstanceSecretKeys(instanceId: SHA256IdHash<Instance>): Promise<boolean> {
    const keys = await instanceKeys(instanceId);
    const flags = await Promise.all(keys.map(key => hasSecretKeys(key)));
    return flags.some(f => f);
}

/**
 * Check whether we have the secret keys for the passed keys object.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {Promise<boolean>}
 */
export async function hasSecretKeys(keysObjHash: SHA256Hash<Keys>): Promise<boolean> {
    try {
        await readBinaryPrivateFile(filenameForPersonEncryptionKey(keysObjHash));
        return true;
    } catch (e) {
        if (e.name !== 'FileNotFoundError') {
            throw e;
        }
    }

    try {
        await readBinaryPrivateFile(filenameForInstanceEncryptionKey(keysObjHash));
        return true;
    } catch (e) {
        if (e.name !== 'FileNotFoundError') {
            throw e;
        }
    }

    return false;
}

// ######## Create keys ########

/**
 * Create new encryption and sign keypairs for a person.
 *
 * If a keypair already exists, this function will fail. At the moment this is to ensure, that we only have a single
 * private key for a person (will change in the future - but makes things easier right now).
 *
 * @param {SHA256IdHash<Person>} personId
 * @returns {Promise<void>}
 */
export async function createPersonKeyPair(
    personId: SHA256IdHash<Person>
): Promise<UnversionedObjectResult<Keys>> {
    masterKeyManager.isMasterKeyLoaded();

    if (await hasPersonSecretKeys(personId)) {
        throw new Error('Multiple secret keys for the same person are not supported, yet');
    }

    // Create the new keypairs (encryption and sign keys)
    const encryptionKeypair = createKeyPair();
    const signKeypair = createSignKeyPair();

    // Write the public portions into the Keys object
    const keysObjectResult = await storeUnversionedObject({
        $type$: 'Keys',
        owner: personId,
        publicKey: uint8arrayToHexString(encryptionKeypair.publicKey),
        publicSignKey: uint8arrayToHexString(signKeypair.publicKey)
    });

    // Encrypt and write secret keys to disk with the keysObjects hash as name
    await writeBinaryPrivateFile(
        filenameForPersonEncryptionKey(keysObjectResult.hash),
        masterKeyManager.encryptDataWithMasterKey(encryptionKeypair.secretKey)
    );
    await writeBinaryPrivateFile(
        filenameForPersonSignKey(keysObjectResult.hash),
        masterKeyManager.encryptDataWithMasterKey(signKeypair.secretKey)
    );

    return keysObjectResult;
}

/**
 * Create new encryption and sign keypairs for an instance.
 *
 * If a keypair already exists, this function will fail. At the moment this is to ensure, that we only have a single
 * private key for a person (will change in the future - but makes things easier right now).
 *
 * @param {SHA256IdHash<Instance>} instanceId
 * @returns {Promise<void>}
 */
export async function createInstanceKeyPair(
    instanceId: SHA256IdHash<Instance>
): Promise<UnversionedObjectResult<Keys>> {
    masterKeyManager.isMasterKeyLoaded();

    if (await hasInstanceSecretKeys(instanceId)) {
        throw new Error('Multiple secret keys for the same instance are not supported, yet');
    }

    // Create the new keypairs (encryption and sign keys)
    const encryptionKeypair = createKeyPair();

    // Write the public portions into the Keys object
    const keysObjectResult = await storeUnversionedObject({
        $type$: 'Keys',
        owner: instanceId,
        publicKey: uint8arrayToHexString(encryptionKeypair.publicKey)
    });

    // Encrypt and write secret keys to disk with the keysObjects hash as name
    await writeBinaryPrivateFile(
        filenameForInstanceEncryptionKey(keysObjectResult.hash),
        masterKeyManager.encryptDataWithMasterKey(encryptionKeypair.secretKey)
    );

    return keysObjectResult;
}

// ######## Private interface ########

/**
 * Filename for a secret encryption key of a person.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {string}
 */
function filenameForPersonEncryptionKey(keysObjHash: SHA256Hash<Keys>): string {
    return `${keysObjHash}.person.encrypt`;
}

/**
 * Filename for a secret sign key of a person.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {string}
 */
function filenameForPersonSignKey(keysObjHash: SHA256Hash<Keys>): string {
    return `${keysObjHash}.person.sign`;
}

/**
 * Filename for a secret encryption key of an instance.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {string}
 */
function filenameForInstanceEncryptionKey(keysObjHash: SHA256Hash<Keys>): string {
    return `${keysObjHash}.instance.encrypt`;
}
