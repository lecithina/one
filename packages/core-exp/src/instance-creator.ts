/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * **This is a module that is used with a Plan creation function.** It creates the initial
 * {@link Instance} and {@link Person} (for the instance owner) objects.
 * @private
 * @module
 */

/**
 * @typedef {object} InstanceUpdateOptions
 * @property {string} name - The name given to the instance is part of the instance ID
 * @property {string} email - The uniquely identifying email address of the instance owner
 * @property {string} [ownerName] - The name of the owner (optional)
 * @property {HexString} [secretEncryptionKey] - Hex string format secret encryption key of the
 * instance owner. If provided, **all four keys** must be provided together. In that case no new
 * keys will be created upon instance creation, instead these keys will be used. The keys are
 * only used for a new instance. If they are provided but an instance already exists nothing
 * will happen.
 * @property {HexString} [publicEncryptionKey] - Hex string format public encryption key of the
 * instance owner. Also see the description for `secretEncryptionKey`.
 * @property {HexString} [secretSignKey] - Hex string format secret sign key of the instance owner.
 * Also see the description for `secretEncryptionKey`.
 * @property {HexString} [publicSignKey] - Hex string format public sign key of the instance owner.
 * Also see the description for `secretEncryptionKey`.
 * @property {string|null} secret - A secret known to the owner. It is used to derive a key to
 * encrypt the private keys created (only!) during initial instance creation. If `null` the
 * private keys of the instance owner (sign and encryption keys) and the instance (encryption
 * key) are stored as-is and are not encrypted.
 * @property {Recipe[]} [recipes=[]]
 * @property {Map<OneObjectTypeNames,undefined|string[]>} [enabledReverseMapTypes=new Map()]
 */
export interface InstanceCreatorOptions {
    name: InstanceOptions['name'];
    email: string;
    ownerName?: string;
    secretEncryptionKey?: HexString;
    publicEncryptionKey?: HexString;
    secretSignKey?: HexString;
    publicSignKey?: HexString;
    secretInstanceEncryptionKey?: HexString;
    publicInstanceEncryptionKey?: HexString;
    secret: string | null;
    initialRecipes: InstanceOptions['initialRecipes'];
    initiallyEnabledReverseMapTypes: InstanceOptions['initiallyEnabledReverseMapTypes'];
}

import {box, randomBytes, secretbox, sign} from 'tweetnacl';
import {addRecipesToRuntimeAndStorage} from './crdt-recipes';

import {createError} from './errors';
import type {InstanceOptions} from './instance';
import type {Instance, Person} from './recipes';
import {getAllEntries} from './reverse-map-query';
import type {FileCreationStatus, VersionedObjectResult, WriteStorageApi} from './storage';
import {deriveBinaryKey} from './system/crypto-scrypt';
import {writeUTF8TextFile} from './system/storage-base';
import type {HexString} from './util/arraybuffer-to-and-from-hex-string';
import {
    uint8arrayToHexString,
    hexToUint8ArrayWithCheck
} from './util/arraybuffer-to-and-from-hex-string';
import type {SHA256IdHash} from './util/type-checks';

/**
 * @private
 * @param {string|null} secret - A value of `null` means no encryption
 * @param {Uint8Array} key
 * @param {string} filename
 * @returns {Promise<FileCreationStatus>}
 */
async function writePrivateKey(
    secret: string | null,
    key: Uint8Array,
    filename: string
): Promise<FileCreationStatus> {
    if (secret === null) {
        return await writeUTF8TextFile(uint8arrayToHexString(key), filename, 'private');
    }

    const nonce = randomBytes(secretbox.nonceLength);
    const derivedKey = await deriveBinaryKey(secret, nonce, secretbox.keyLength);
    const encrypted = secretbox(key, nonce, derivedKey);
    const encryptedKey = new Uint8Array(secretbox.nonceLength + encrypted.byteLength);
    encryptedKey.set(nonce, 0);
    encryptedKey.set(encrypted, nonce.byteLength);
    return await writeUTF8TextFile(uint8arrayToHexString(encryptedKey), filename, 'private');
}

/**
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {InstanceOptions["publicEncryptionKey"]} publicEncryptionKey
 * @param {InstanceOptions["secretEncryptionKey"]} secretEncryptionKey
 * @param {InstanceOptions["publicSignKey"]} publicSignKey
 * @param {InstanceOptions["secretSignKey"]} secretSignKey
 * @param {InstanceOptions["secret"]} secret
 * @param {SHA256IdHash<Person>} ownerId
 * @returns {Promise<void>}
 */
async function createOwnerKeys(
    WriteStorage: WriteStorageApi,
    publicEncryptionKey: InstanceOptions['publicEncryptionKey'],
    secretEncryptionKey: InstanceOptions['secretEncryptionKey'],
    publicSignKey: InstanceOptions['publicSignKey'],
    secretSignKey: InstanceOptions['secretSignKey'],
    secret: InstanceOptions['secret'],
    ownerId: SHA256IdHash<Person>
): Promise<void> {
    const ownerEncryptionKeys =
        publicEncryptionKey !== undefined && secretEncryptionKey !== undefined
            ? {
                  publicKey: hexToUint8ArrayWithCheck(publicEncryptionKey),
                  secretKey: hexToUint8ArrayWithCheck(secretEncryptionKey)
              }
            : box.keyPair();

    const ownerSignKeys =
        publicSignKey !== undefined && secretSignKey !== undefined
            ? {
                  publicKey: hexToUint8ArrayWithCheck(publicSignKey),
                  secretKey: hexToUint8ArrayWithCheck(secretSignKey)
              }
            : sign.keyPair();

    const personKeys = await WriteStorage.storeUnversionedObject({
        $type$: 'Keys',
        owner: ownerId,
        publicKey: uint8arrayToHexString(ownerEncryptionKeys.publicKey),
        publicSignKey: uint8arrayToHexString(ownerSignKeys.publicKey)
    });

    // NOTE: File names *must* end in .encrypt or .sign. Module instance-crypto uses these
    // filename endings to determine if it is an encryption or a sign key, which differ in
    // length. The consideration to store the key type in the file was rejected - no good
    // reason to add even minor complexity. We think we can safely rely on the filename.

    await Promise.all([
        writePrivateKey(secret, ownerEncryptionKeys.secretKey, `${personKeys.hash}.owner.encrypt`),
        writePrivateKey(secret, ownerSignKeys.secretKey, `${personKeys.hash}.owner.sign`)
    ]);
}

/**
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {InstanceOptions["publicInstanceEncryptionKey"]} publicInstanceEncryptionKey
 * @param {InstanceOptions["secretInstanceEncryptionKey"]} secretInstanceEncryptionKey
 * @param {InstanceOptions["secret"]} secret
 * @param {SHA256IdHash<Instance>} instanceId
 * @returns {Promise<void>}
 */
async function createInstanceKeys(
    WriteStorage: WriteStorageApi,
    publicInstanceEncryptionKey: InstanceOptions['publicInstanceEncryptionKey'],
    secretInstanceEncryptionKey: InstanceOptions['secretInstanceEncryptionKey'],
    secret: InstanceOptions['secret'],
    instanceId: SHA256IdHash<Instance>
): Promise<void> {
    const instanceEncryptionKeys =
        publicInstanceEncryptionKey !== undefined && secretInstanceEncryptionKey !== undefined
            ? {
                  publicKey: hexToUint8ArrayWithCheck(publicInstanceEncryptionKey),
                  secretKey: hexToUint8ArrayWithCheck(secretInstanceEncryptionKey)
              }
            : box.keyPair();

    const instanceKeys = await WriteStorage.storeUnversionedObject({
        $type$: 'Keys',
        owner: instanceId,
        publicKey: uint8arrayToHexString(instanceEncryptionKeys.publicKey)
    });

    await writePrivateKey(
        secret,
        instanceEncryptionKeys.secretKey,
        `${instanceKeys.hash}.instance.encrypt` // Filename MUST end with ".encrypt"
    );
}

/**
 * Use this module through {@link instance.module:ts.registerRecipes|instance.registerRecipes} for
 * your convenience. It provides the `name` and `owner` from the active instance
 * and registers any given {@link Recipe|Recipes} with the currently running instance, which
 * this function does not do since you could create or update an inactive instance.
 * Note that recipes are *not* added to the runtime, since you might be updating an inactive
 * Instance object.
 * @static
 * @async
 * @param {WriteStorageApi} WriteStorage - Storage API-object with write functions
 * @param {InstanceUpdaterOptions} options
 * @returns {Promise<ObjectCreation[]>} Returns the result of creating the Instance object and,
 * if provided Recipe and Module objects. The Instance object creation result always is in the
 * first position and always exists. The {@link Person} object creation result is in second
 * place, but it only exists if the Person object had to be created. {@link Recipe} and
 * {@link Module} creation results only exist if any recipes or modules were provided.
 */
export async function createObjects(
    WriteStorage: WriteStorageApi,
    {
        name,
        email,
        ownerName,
        secretEncryptionKey,
        publicEncryptionKey,
        secretSignKey,
        publicSignKey,
        secretInstanceEncryptionKey,
        publicInstanceEncryptionKey,
        secret,
        initialRecipes = [],
        initiallyEnabledReverseMapTypes = new Map()
    }: InstanceCreatorOptions
): Promise<VersionedObjectResult<Instance>> {
    if (secret === undefined) {
        throw createError('INCR-WPK1', {iName: name});
    }

    if (
        // If any key is provided...
        (secretEncryptionKey !== undefined ||
            publicEncryptionKey !== undefined ||
            secretSignKey !== undefined ||
            publicSignKey !== undefined) &&
        // ... then *all* must be provided.
        (secretEncryptionKey === undefined ||
            publicEncryptionKey === undefined ||
            secretSignKey === undefined ||
            publicSignKey === undefined)
    ) {
        throw createError('INCR-WPK2', {
            iName: name,
            sekType: typeof secretEncryptionKey,
            pekType: typeof publicEncryptionKey,
            sskType: typeof secretSignKey,
            pskType: typeof publicSignKey
        });
    }

    if (
        // If any key is provided...
        (secretInstanceEncryptionKey !== undefined || publicInstanceEncryptionKey !== undefined) &&
        // ... then *all* must be provided.
        (secretInstanceEncryptionKey === undefined || publicInstanceEncryptionKey === undefined)
    ) {
        throw createError('INCR-WPK3', {
            iName: name,
            sekType: typeof secretInstanceEncryptionKey,
            pekType: typeof publicInstanceEncryptionKey
        });
    }

    // ----------------------------------------------------
    // PERSON (instance owner)
    // ----------------------------------------------------

    const owner = await WriteStorage.storeVersionedObject({
        $type$: 'Person',
        email,
        name: ownerName
    });

    // ----------------------------------------------------
    // PUBLIC AND PRIVATE PERSON KEYS (SIGN+ENCRYPTION)
    // ----------------------------------------------------

    // Check if the given Person already has keys or not
    const personKeyLink = await getAllEntries(owner.idHash, 'Keys');

    if (personKeyLink.length === 0) {
        await createOwnerKeys(
            WriteStorage,
            publicEncryptionKey,
            secretEncryptionKey,
            publicSignKey,
            secretSignKey,
            secret,
            owner.idHash
        );
    }

    // ----------------------------------------------------
    // INSTANCE
    // ----------------------------------------------------
    const recipeResults = await addRecipesToRuntimeAndStorage(initialRecipes, WriteStorage);

    const instance = await WriteStorage.storeVersionedObject({
        $type$: 'Instance',
        name,
        owner: owner.idHash,
        recipe: recipeResults.map(r => r.hash),
        module: [],
        enabledReverseMapTypes: initiallyEnabledReverseMapTypes
    } as Instance);

    // ----------------------------------------------------
    // PUBLIC AND PRIVATE INSTANCE KEYS
    // ----------------------------------------------------

    // Check if the given Person already has keys or not
    const instanceKeyLink = await getAllEntries(instance.idHash, 'Keys');

    if (instanceKeyLink.length === 0) {
        await createInstanceKeys(
            WriteStorage,
            publicInstanceEncryptionKey,
            secretInstanceEncryptionKey,
            secret,
            instance.idHash
        );
    }

    return instance;
}
