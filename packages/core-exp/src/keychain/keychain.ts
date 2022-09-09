import {getObject} from '../storage';
import type {UnversionedObjectResult} from '../storage';
import type {SHA256Hash, SHA256IdHash} from '../util/type-checks';
import type {Instance, Keys, Person} from '../recipes';
import {hexToUint8Array, uint8arrayToHexString} from '../util/arraybuffer-to-and-from-hex-string';
import {storeUnversionedObject} from '../storage-unversioned-objects';
import {getAllEntries} from '../reverse-map-query';
import type {KeyPair, PublicKey, SecretKey} from '../crypto/encryption';
import {createKeyPair, ensurePublicKey, ensureSecretKey} from '../crypto/encryption';
import type {PublicSignKey, SecretSignKey, SignKeyPair} from '../crypto/sign';
import {createSignKeyPair, ensurePublicSignKey, ensureSecretSignKey} from '../crypto/sign';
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
export async function changeKeyChainSecret(oldSecret: string, newSecret: string): Promise<void> {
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
        const keys = await Promise.any(keyHashes.map(personKeyPairs));
        return new CryptoApi(keys.encryptionKeyPair, keys.signKeyPair);
    } catch (ignore) {
        throw new Error('You do not have private keys for this person.');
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
        const keys = await Promise.any(keyHashes.map(instanceKeyPairs));
        return new CryptoApi(keys.encryptionKeyPair);
    } catch (_e) {
        throw new Error('You do not have private keys for this instance.');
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
    const flags = await Promise.all(keys.map(key => hasPersonKeysObjSecretKeys(key)));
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
    const flags = await Promise.all(keys.map(key => hasInstanceKeysObjSecretKeys(key)));
    return flags.some(f => f);
}

// ######## Create keys ########

/**
 * Create new encryption and sign keypairs for a person.
 *
 * If a keypair already exists, this function will fail. At the moment this is to ensure, that we only have a single
 * private key for a person (will change in the future - but makes things easier right now).
 *
 * @param {SHA256IdHash<Person>} personId
 * @param {KeyPair} encryptionKeyPair - If specified use this key pair instead of generating new
 * ones
 * @param {KeyPair} signKeyPair - If specified use this key pair instead of generating new ones
 * @returns {Promise<void>}
 */
export async function createPersonKeyPair(
    personId: SHA256IdHash<Person>,
    encryptionKeyPair?: KeyPair,
    signKeyPair?: SignKeyPair
): Promise<UnversionedObjectResult<Keys>> {
    masterKeyManager.isMasterKeyLoaded();

    if (await hasPersonSecretKeys(personId)) {
        throw new Error('Multiple secret keys for the same person are not supported, yet');
    }

    // Create the new key-pairs (encryption and sign keys)
    const finalEncryptionKeyPair = encryptionKeyPair || createKeyPair();
    const finalSignKeyPair = signKeyPair || createSignKeyPair();

    // Write the public portions into the Keys object
    const keysObjectResult = await storeUnversionedObject({
        $type$: 'Keys',
        owner: personId,
        publicKey: uint8arrayToHexString(finalEncryptionKeyPair.publicKey),
        publicSignKey: uint8arrayToHexString(finalSignKeyPair.publicKey)
    });

    // Encrypt and write secret keys to disk with the keysObjects hash as name
    await writeBinaryPrivateFile(
        filenameForPersonEncryptionKey(keysObjectResult.hash),
        masterKeyManager.encryptDataWithMasterKey(finalEncryptionKeyPair.secretKey)
    );
    await writeBinaryPrivateFile(
        filenameForPersonSignKey(keysObjectResult.hash),
        masterKeyManager.encryptDataWithMasterKey(finalSignKeyPair.secretKey)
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
 * @param {KeyPair} encryptionKeyPair - If specified use this key pair instead of generating new
 * ones
 * @returns {Promise<void>}
 */
export async function createInstanceKeyPair(
    instanceId: SHA256IdHash<Instance>,
    encryptionKeyPair?: KeyPair
): Promise<UnversionedObjectResult<Keys>> {
    masterKeyManager.isMasterKeyLoaded();

    if (await hasInstanceSecretKeys(instanceId)) {
        throw new Error('Multiple secret keys for the same instance are not supported, yet');
    }

    // Create the new key-pair
    const finalEncryptionKeypair = encryptionKeyPair || createKeyPair();

    // Write the public portions into the Keys object
    const keysObjectResult = await storeUnversionedObject({
        $type$: 'Keys',
        owner: instanceId,
        publicKey: uint8arrayToHexString(finalEncryptionKeypair.publicKey)
    });

    // Encrypt and write secret keys to disk with the keysObjects hash as name
    await writeBinaryPrivateFile(
        filenameForInstanceEncryptionKey(keysObjectResult.hash),
        masterKeyManager.encryptDataWithMasterKey(finalEncryptionKeypair.secretKey)
    );

    return keysObjectResult;
}

// ######## Private interface - load keys and key-pairs based on Keys object (person) ########

/**
 * Get the person encryption and sign key-pairs.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {Promise<{encryptionKeyPair: KeyPair, signKeyPair: SignKeyPair}>}
 */
async function personKeyPairs(keysObjHash: SHA256Hash<Keys>): Promise<{
    encryptionKeyPair: KeyPair;
    signKeyPair: SignKeyPair;
}> {
    const secretKeys = await personSecretKeys(keysObjHash);
    const publicKeys = await personPublicKeys(keysObjHash);
    return {
        encryptionKeyPair: {
            publicKey: publicKeys.publicEncryptionKey,
            secretKey: secretKeys.secretEncryptionKey
        },
        signKeyPair: {
            publicKey: publicKeys.publicSignKey,
            secretKey: secretKeys.secretSignKey
        }
    };
}

/**
 * Get the public keys from the Keys object.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {Promise<{publicEncryptionKey: PublicKey, publicSignKey: PublicSignKey}>}
 */
async function personPublicKeys(
    keysObjHash: SHA256Hash<Keys>
): Promise<{publicEncryptionKey: PublicKey; publicSignKey: PublicSignKey}> {
    const keysObj = await getObject(keysObjHash);

    if (keysObj.publicSignKey === undefined) {
        throw new Error('A person Keys object needs a sign key');
    }

    return {
        publicEncryptionKey: ensurePublicKey(hexToUint8Array(keysObj.publicKey)),
        publicSignKey: ensurePublicSignKey(hexToUint8Array(keysObj.publicSignKey))
    };
}

/**
 * Get the secret keys belonging to a Keys object.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {Promise<{secretEncryptionKey: SecretKey, secretSignKey: SecretSignKey}>}
 */
async function personSecretKeys(
    keysObjHash: SHA256Hash<Keys>
): Promise<{secretEncryptionKey: SecretKey; secretSignKey: SecretSignKey}> {
    return {
        secretEncryptionKey: ensureSecretKey(
            masterKeyManager.decryptDataWithMasterKey(
                await readBinaryPrivateFile(filenameForPersonEncryptionKey(keysObjHash))
            )
        ),
        secretSignKey: ensureSecretSignKey(
            masterKeyManager.decryptDataWithMasterKey(
                await readBinaryPrivateFile(filenameForPersonSignKey(keysObjHash))
            )
        )
    };
}

/**
 * Check whether we have secret keys for the passed keys object.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {Promise<boolean>}
 */
async function hasPersonKeysObjSecretKeys(keysObjHash: SHA256Hash<Keys>): Promise<boolean> {
    try {
        await personSecretKeys(keysObjHash);
        return true;
    } catch (e) {
        if (e.name !== 'FileNotFoundError') {
            throw e;
        }

        return false;
    }
}

// ######## Private interface - load keys and keypairs based on Keys object (person) ########

/**
 * Get the instance encryption keypair.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {Promise<{encryptionKeyPair: KeyPair}>}
 */
async function instanceKeyPairs(keysObjHash: SHA256Hash<Keys>): Promise<{
    encryptionKeyPair: KeyPair;
}> {
    const secretKeys = await instanceSecretKeys(keysObjHash);
    const publicKeys = await instancePublicKeys(keysObjHash);
    return {
        encryptionKeyPair: {
            publicKey: publicKeys.publicEncryptionKey,
            secretKey: secretKeys.secretEncryptionKey
        }
    };
}

/**
 * Get the public keys from the Keys object.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {Promise<{publicEncryptionKey: PublicKey}>}
 */
async function instancePublicKeys(
    keysObjHash: SHA256Hash<Keys>
): Promise<{publicEncryptionKey: PublicKey}> {
    const keysObj = await getObject(keysObjHash);

    if (keysObj.publicSignKey !== undefined) {
        throw new Error('A instance Keys object has no sign key');
    }

    return {
        publicEncryptionKey: ensurePublicKey(hexToUint8Array(keysObj.publicKey))
    };
}

/**
 * Get the secret keys belonging to a Keys object.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {Promise<{secretEncryptionKey: SecretKey}>}
 */
async function instanceSecretKeys(
    keysObjHash: SHA256Hash<Keys>
): Promise<{secretEncryptionKey: SecretKey}> {
    return {
        secretEncryptionKey: ensureSecretKey(
            masterKeyManager.decryptDataWithMasterKey(
                await readBinaryPrivateFile(filenameForInstanceEncryptionKey(keysObjHash))
            )
        )
    };
}

/**
 * Check whether we have secret keys for the passed keys object.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {Promise<boolean>}
 */
async function hasInstanceKeysObjSecretKeys(keysObjHash: SHA256Hash<Keys>): Promise<boolean> {
    try {
        await instanceSecretKeys(keysObjHash);
        return true;
    } catch (e) {
        if (e.name !== 'FileNotFoundError') {
            throw e;
        }

        return false;
    }
}

// ######## Private interface - filenames ########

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
