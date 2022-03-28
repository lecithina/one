/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module contains crypto functions based on the {@link Instance} and the {@link Person} of
 * the instance owner. During runtime it will hold the decrypted secret key of the instance
 * owner. It exports functions to use the owner's secret key to enc- and to decrypt messages.
 * The secret key remains private within this module.
 * @module
 */

/**
 * An object with crypto functions bound to a specific instances crypto keys created by module
 * instance-crypto's `createCryptoAPI` function.
 * {@link instance-crypto.createCryptoAPI}
 * @global
 * @typedef {object} CryptoAPI
 * @property {function():HexString} getPublicEncryptionKeyAsHex - Returns the instance's owner's
 * public encryption key in hex string format.
 * @property {function():HexString} getPublicSignKeyAsHex - Returns the instance's owner's public
 * signature key in hex string format.
 * @property {function():HexString} getPublicInstanceEncryptionKeyAsHex - Returns the instance's
 * public encryption key in hex string format.
 * @property {function():Uint8Array} getPublicEncryptionKeyAsUint8Array - Returns the instance's
 * owner's public encryption key as Uint8Array.
 * @property {function(Uint8Array,Uint8Array):Uint8Array} encryptWithPersonPublicKey
 * @property {function(Uint8Array,Uint8Array):Uint8Array} decryptWithPersonPublicKey
 * @property {function(Uint8Array,Uint8Array):Uint8Array} encryptWithInstancePublicKey
 * @property {function(Uint8Array,Uint8Array):Uint8Array} decryptWithInstancePublicKey
 * @property {function(string):Uint8Array} encryptStringWithOwnerKey - Encrypts a string with
 * the instance owner's secret key, after converting the string to a Uint8Array. The (binary)
 * message can be decrypted by others using the public key of the owner. Returns a Uint8Array
 * buffer with the nonce value and the encrypted message.
 * @property {function(Uint8Array):string|null} decryptStringWithOwnerKey - Decrypts a binary
 * Uint8Array buffer with the instance owner's secret key. The message was a string (or so we
 * presume) encrypted by others using the public key of the owner. Returns a Uint8Array buffer
 * with the decrypted message, or `null` if the message could not be decrypted
 * @property {function(Uint8Array):Uint8Array} createSignature - Creates a signature with
 * tweetnacl.detached.verify.
 * @property {function(Uint8Array):Uint8Array} createSignature - Creates a signed message
 * (signature + message) with tweetnacl.sign. Use tweetnacl.sign.open to get the original signed
 * message.
 */
export interface CryptoAPI {
    getPublicEncryptionKeyAsHex: () => HexString;
    getPublicSignKeyAsHex: () => HexString;
    getPublicInstanceEncryptionKeyAsHex: () => HexString;
    getPublicEncryptionKeyAsUint8Array: () => Uint8Array;
    encryptWithPersonPublicKey: (
        receiverPublicKey: Uint8Array,
        messageUint8: Uint8Array
    ) => Uint8Array;
    decryptWithPersonPublicKey: (
        receiverPublicKey: Uint8Array,
        messageWithNonceAsUint8Array: Uint8Array
    ) => Uint8Array;
    encryptWithInstancePublicKey: (
        receiverPublicKey: Uint8Array,
        messageUint8: Uint8Array
    ) => Uint8Array;
    decryptWithInstancePublicKey: (
        receiverPublicKey: Uint8Array,
        messageWithNonceAsUint8Array: Uint8Array
    ) => Uint8Array;
    encryptStringWithOwnerKey: (msg: string) => Uint8Array;
    decryptStringWithOwnerKey: (encryptedBox: Uint8Array) => string | null;
    createSignature: (msg: Uint8Array) => Uint8Array;
    createSignedMessage: (msg: Uint8Array) => Uint8Array;
}

/*
 * Construct an interface type where null is removed from all property types
 */
type NoNullProps<T> = {[P in keyof T]-?: Exclude<T[P], null>};

/*
 * Use Json type for messages that would be encrypted so the implementation
 * will be a generic one which will accept any type of object that ca be
 * converted to a JSON format.
 */
type Json = null | boolean | number | string | Json[] | {[prop: string]: Json};

type JsonCompatible<T> = {
    [P in keyof T]: T[P] extends Json
        ? T[P]
        : Pick<T, P> extends Required<Pick<T, P>>
        ? never
        : JsonCompatible<T[P]>;
};

/**
 * This key should never be exposed so that PROGRAMMERS don't do something bad with it. This
 * guards against coding errors from people e.g. saving or transmitting or otherwise exposing
 * the key in code somehow - it is not meant as a runtime security feature (anyone able to read
 * RAM can get it no matter in which module or scope it is "hidden", here it is "private" at
 * least for other JS code).
 * @private
 * @typedef {object} AvailableKeys
 * @property {null|Uint8Array} secretEncryptionKey - The value is set to the owner's secret key
 * only after authenticateOwner() was able to authenticate the owner by using a secret to
 * decrypt the stored encrypted secret key.
 * @property {null|Uint8Array} publicEncryptionKey
 * @property {null|Uint8Array} secretSignKey - Same as {@link secretEncryptionKey} but for the
 * secret signature key.
 * @property {null|Uint8Array} publicSignKey
 * @property {null|Uint8Array} secretInstanceEncryptionKey - See {@link }secretEncryptionKey}.
 * The value is set to the instance's secret key only after loadInstanceKeys() was able to load
 * the instance keys by using a secret to decrypt the stored encrypted secret key.
 * @property {null|Uint8Array} publicInstanceEncryptionKey
 */
interface AvailableKeys {
    secretEncryptionKey: null | Uint8Array;
    publicEncryptionKey: null | Uint8Array;
    secretSignKey: null | Uint8Array;
    publicSignKey: null | Uint8Array;
    secretInstanceEncryptionKey: null | Uint8Array;
    publicInstanceEncryptionKey: null | Uint8Array;
}

import {box, randomBytes, secretbox, sign} from 'tweetnacl';

import {createError} from './errors';
import {createMessageBus} from './message-bus';
import type {Instance, Keys, Person} from './recipes';
import {getAllEntries} from './reverse-map-query';
import type {FileCreationStatus} from './storage';
import {getObjectWithType} from './storage-unversioned-objects';
import {getIdObject} from './storage-versioned-objects';
import {deriveBinaryKey} from './system/crypto-scrypt';
import {readUTF8TextFile, writeUTF8TextFile} from './system/storage-base';
import {deleteFile} from './system/storage-base-delete-file';
import type {HexString} from './util/arraybuffer-to-and-from-hex-string';
import {
    hexToUint8ArrayWithCheck,
    uint8arrayToHexString
} from './util/arraybuffer-to-and-from-hex-string';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';
import {isString} from './util/type-checks-basic';

const MessageBus = createMessageBus('instance-crypto');

const KeysMap = new Map<SHA256IdHash<Instance>, AvailableKeys>();

/**
 * Converts a UTF-8 JavaScript string to a binary view Uint8Array
 * @static
 * @param {string} s
 * @returns {Uint8Array}
 */
export function stringToUint8Array(s: string): Uint8Array {
    const encoder = new TextEncoder();
    return encoder.encode(s);
}

/**
 * Converts a binary view Uint8Array to a UTF-8 JavaScript string
 * @static
 * @param {ArrayBuffer|Uint8Array} buf
 * @returns {string}
 */
export function Uint8ArrayToString(buf: ArrayBuffer | Uint8Array): string {
    const decoder = new TextDecoder();
    return decoder.decode(buf);
}

/**
 * Not a complete test for checking if this is a valid TweetNaCl key. It catches when the
 * instance is created with an encrypted key and is attempted to be started without secret, which
 * would bypass the crypto-check of the key since the file would then be loaded as-is.
 * This would lead to problems when the file is attempted to be used as key, but we want
 * an error to be thrown as early as possible.
 * @private
 * @param {string} filename - Expecting filenames to end in either ".sign" or ".encrypt" for
 * sign- and for encryption-keys derived using (TweetNaCl) `sign` or `box` respectively.
 * @param {Uint8Array} key - A decrypted TweetNaCl encryption or sign key
 * @param {string|null} secret - Only included for error messages. This parameter is included
 * only to add it to a possible Error message.
 * @returns {undefined}
 */
function checkSecretKeyLength(filename: string, key: Uint8Array, secret: null | string): void {
    const expectedKeyLength = filename.endsWith('.sign')
        ? sign.secretKeyLength
        : filename.endsWith('.encrypt')
        ? box.secretKeyLength
        : undefined;

    if (expectedKeyLength === undefined) {
        throw createError('IC-CSKL1', {filename});
    }

    if (key.byteLength !== expectedKeyLength) {
        throw createError('IC-CSKL2', {
            expectedKeyLength,
            keyLength: key.byteLength,
            filename,
            typeOfSecret: secret === null ? 'null' : typeof secret
        });
    }
}

/**
 * This function uses a given secret to encrypt a given private key and store it in the
 * "private" storage area.
 *
 * Given a null as secret, write the given key as hex string.
 *
 * Given a string as secret, derive a binary key using the SCRYPT algorithm, then use that
 * derived key to encrypt the given binary secret key (the public key of the pair is written to
 * a {@link Keys} object by the caller) before writing it.
 * area.
 * @static
 * @async
 * @param {(string|null)} secret - A value of `null` means no encryption. The string will be
 * {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/normalize|normalized}.
 * @param {Uint8Array} key
 * @param {string} filename
 * @returns {Promise<FileCreationStatus>}
 */
export async function writeSecretKey(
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
 * Helper function for owner authentication to bundle handling of the decryption of both the
 * owner's
 * encrypted secret encryption key and the encrypted secret signature key. They are stored in
 * files encrypted using a key derived from a "secret" (string), or in unencrypted form if
 * secret is `null`.
 * @static
 * @async
 * @param {(string|null)} secret - A value of `null` means no encryption. In this case the file is
 * returned as-is, after conversion to a Uint8Array. That means there is no integrity check. If
 * this is not a valid key this function will not detect it, if there is no encryption. The
 * string will be
 * {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/normalize|normalized}.
 * @param {string} filename - Expecting filenames to end in either ".sign" or ".encrypt" for
 * sign- and for encryption-keys derived using (TweetNaCl) `sign` or `box` respectively.
 * @returns {Promise<Uint8Array|null>} Returns null if authentication fails, the buffer view of
 * the decrypted binary key otherwise
 */
export async function decryptSecretKey(
    secret: string | null,
    filename: string
): Promise<Uint8Array | null> {
    const encryptedHexKey = await readUTF8TextFile(filename, 'private');
    const fileContents = hexToUint8ArrayWithCheck(encryptedHexKey);

    if (secret === null) {
        // If the file's contents was encrypted the length will not match (with/without nonce)
        checkSecretKeyLength(filename, fileContents, secret);
        return fileContents;
    }

    const nonce = fileContents.slice(0, secretbox.nonceLength);
    const encryptedSecretKey = fileContents.slice(secretbox.nonceLength);
    const derivedKey = await deriveBinaryKey(secret, nonce, secretbox.keyLength);

    const decryptedKey = secretbox.open(encryptedSecretKey, nonce, derivedKey);

    if (decryptedKey !== null) {
        checkSecretKeyLength(filename, decryptedKey, secret);
    }

    return decryptedKey;
}

/**
 * The main purpose of this function is to load the private and public keys for encryption (two
 * key pairs: instance owner and instance) and for signing (one key pair: instance owner)
 *
 * This function has a 2nd indirect role - it is used for _authentication_ because decrypting the
 * keys stored in encrypted form requires the "secret".
 *
 * Look for the (one and only) PersonKey object for the given owner Person ID. We only need
 * the hash and not the object itself. The hash leads to the file in the "private" storage
 * area holding the secret key encrypted using the "secret".
 *
 * We attempt to decrypt this file using the secret given to us. We don't actually use any of
 * the public or secret keys of the owner - merely decrypting the secret key *is* the
 * authentication. That works because TweetNaCl's  encrypted box format includes authentication.
 * That means we don't need to check the decrypted result for validity anymore.
 *
 * Next, look for the InstanceKey object for the given Instance ID. We only need
 * the hash and not the object itself. The hash leads to the file in the "private" storage
 * area holding the secret key encrypted using the "secret".
 *
 * We attempt to decrypt this file using the secret given to us. We don't actually use any of
 * the public or secret keys of the owner - merely decrypting the secret key *is* the
 * authentication. That works because TweetNaCl's  encrypted box format includes authentication.
 * That means we don't need to check the decrypted result for validity anymore.
 * @static
 * @async
 * @param {(string|null)} secret - The secret used to encrypt the secret encryption as well as the
 * secret signature keys of the owner to be able to decrypt those files. A `null` secret skips
 * en- and decryption but can only be used if the instance was created with a `null` secret to
 * disable storing the cryptographic keys in encrypted form. The string will be
 * {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/normalize|normalized}.
 * @param {SHA256IdHash<Person>} owner - The ID of the owner of the instance
 * @param {SHA256IdHash<Instance>} instance - The ID of the instance
 * @returns {Promise<void>}
 */
export async function loadPersonAndInstanceKeys(
    secret: string | null,
    owner: SHA256IdHash<Person>,
    instance: SHA256IdHash<Instance>
): Promise<void> {
    const keys: AvailableKeys = {
        secretEncryptionKey: null,
        publicEncryptionKey: null,
        secretSignKey: null,
        publicSignKey: null,
        secretInstanceEncryptionKey: null,
        publicInstanceEncryptionKey: null
    };

    // =======================================================================
    // Person (owner) - encryption- and sign keys
    // =======================================================================

    const personKeyLink = await getAllEntries(owner, 'Keys');

    if (personKeyLink.length === 0) {
        throw createError('IC-KEYS1', {owner});
    }

    const personPubKeys = await getObjectWithType(personKeyLink[0], 'Keys');

    // Recipe for "Keys" has this property as optional, so the TypeScript interface is the same
    // Should be an impossible error.
    if (personPubKeys.publicSignKey === undefined) {
        throw createError('IC-KEYS2', {owner, keys: personPubKeys});
    }

    keys.publicEncryptionKey = hexToUint8ArrayWithCheck(personPubKeys.publicKey);
    keys.publicSignKey = hexToUint8ArrayWithCheck(personPubKeys.publicSignKey);

    [keys.secretEncryptionKey, keys.secretSignKey] = await Promise.all([
        decryptSecretKey(secret, `${personKeyLink[0]}.owner.encrypt`),
        decryptSecretKey(secret, `${personKeyLink[0]}.owner.sign`)
    ]);

    if (keys.secretEncryptionKey === null || keys.secretSignKey === null) {
        throw createError('IC-AUTH', {owner});
    }

    // =======================================================================
    // Instance - encryption key
    // =======================================================================

    const instanceKeyLink = await getAllEntries(instance, 'Keys');

    // RIGHT NOW there should only ever be a single key (encryption key pair)
    // This if() added to force action when adding functionality to support more keys.
    if (instanceKeyLink.length !== 1) {
        throw createError('IC-KEYS3', {instance, l: instanceKeyLink.length});
    }

    const instancePubKeys = await getObjectWithType(
        instanceKeyLink[instanceKeyLink.length - 1],
        'Keys'
    );

    keys.publicInstanceEncryptionKey = hexToUint8ArrayWithCheck(instancePubKeys.publicKey);

    keys.secretInstanceEncryptionKey = await decryptSecretKey(
        secret,
        `${instanceKeyLink[instanceKeyLink.length - 1]}.instance.encrypt`
    );

    if (keys.secretInstanceEncryptionKey === null) {
        throw createError('IC-KEYS4', {instance});
    }

    KeysMap.set(instance, keys);

    MessageBus.send(
        'log',
        `Owner ${owner} authenticated; Keys loaded for owner and for instance ${instance}`
    );
}

/**
 * Takes the latest Keys object for the given user and overwrites the existing keys with the new
 * pair.
 * @static
 * @async
 * @param {(string|null)} secret - The secret used to encrypt the secret encryption as well as the
 * secret signature keys of the owner to be able to decrypt those files. The string will be
 * {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/normalize|normalized}.
 * @param {SHA256IdHash<Person>} owner - The ID of the owner of the instance
 * @param {SHA256IdHash<Instance>} instance - The ID of the instance
 * @returns {Promise<void>}
 */
export async function reloadPersonKeys(
    secret: string | null,
    owner: SHA256IdHash<Person>,
    instance: SHA256IdHash<Instance>
): Promise<void> {
    const keys = KeysMap.get(instance);

    if (keys === undefined) {
        throw createError('IC-RPK1', {owner});
    }

    const personKeyLink = await getAllEntries(owner, 'Keys');
    const pubKeys = await getObjectWithType(personKeyLink[personKeyLink.length - 1], 'Keys');

    keys.publicEncryptionKey = hexToUint8ArrayWithCheck(pubKeys.publicKey);

    if (pubKeys.publicSignKey) {
        keys.publicSignKey = hexToUint8ArrayWithCheck(pubKeys.publicSignKey);
    }

    [keys.secretEncryptionKey, keys.secretSignKey] = await Promise.all([
        decryptSecretKey(secret, `${personKeyLink[personKeyLink.length - 1]}.owner.encrypt`),
        decryptSecretKey(secret, `${personKeyLink[personKeyLink.length - 1]}.owner.sign`)
    ]);

    if (keys.secretEncryptionKey === null || keys.secretSignKey === null) {
        throw createError('IC-RPK2', {owner});
    }

    MessageBus.send('log', `Instance owner ${owner} keys reloaded`);
}

/**
 * @private
 * @param {string} filename - Filename of the "private" storage section file to create a backup of
 * @returns {Promise<string>} Returns the filename of the backup file that this function created
 */
async function createFileBackup(filename: string): Promise<string> {
    const encryptedHexKey = await readUTF8TextFile(filename, 'private');
    const backupFileName = `${filename}.bak`;
    await writeUTF8TextFile(encryptedHexKey, backupFileName, 'private');
    return backupFileName;
}

/**
 * @private
 * @param {string} keyFile
 * @param {string | null} oldSecret
 * @param {string} newSecret
 * @returns {Promise<string>}
 */
async function changePasswordForKeyFile(
    keyFile: string,
    oldSecret: string | null,
    newSecret: string
): Promise<string> {
    const key = await decryptSecretKey(oldSecret, keyFile);

    if (key === null) {
        throw createError('IC-CPWKF1', {keyFile});
    }

    const backupFileName = await createFileBackup(`${keyFile}.bak`);

    await writeSecretKey(newSecret, key, keyFile);

    return backupFileName;
}

/**
 * @private
 * @param {SHA256Hash<Keys>} keysHash
 * @param {string | null} oldSecret
 * @param {string} newSecret
 * @returns {Promise<[string, string]>}
 */
async function changePasswordForOwnerKeysObj(
    keysHash: SHA256Hash<Keys>,
    oldSecret: string | null,
    newSecret: string
): Promise<[string, string]> {
    const {publicKey, publicSignKey} = await getObjectWithType(keysHash, 'Keys');
    return await Promise.all([
        await changePasswordForKeyFile(`${publicKey}.owner.encrypt`, oldSecret, newSecret),
        await changePasswordForKeyFile(`${publicSignKey}.owner.sign`, oldSecret, newSecret)
    ]);
}

/**
 * @private
 * @param {SHA256Hash<Keys>} keysHash
 * @param {string | null} oldSecret
 * @param {string} newSecret
 * @returns {Promise<string>}
 */
async function changePasswordForInstanceKeysObj(
    keysHash: SHA256Hash<Keys>,
    oldSecret: string | null,
    newSecret: string
): Promise<string> {
    const {publicKey} = await getObjectWithType(keysHash, 'Keys');
    return await changePasswordForKeyFile(`${publicKey}.instance.encrypt`, oldSecret, newSecret);
}

/**
 * For all secret key in hex string format stored encrypted with a key derived from a secret and
 * stored in the "private" storage area:
 * - Use the given old password to read and decrypt the secret keys
 * - Store a copy of the secret-key file with the same name and the extension .bak
 * - Encrypt the secret key with a key derived from the new secret
 * - Store the new encrypted secret-key in place of the old one
 * - When all keys are re-encrypted, remove all the .bak files that were created.
 * @static
 * @async
 * @param {SHA256IdHash<Instance>} instanceId - The instance for which to change the password
 * @param {(string|null)} oldSecret
 * @param {string} newSecret
 * @returns {Promise<void>}
 */
export async function changePassword(
    instanceId: SHA256IdHash<Instance>,
    oldSecret: string | null,
    newSecret: string
): Promise<void> {
    if (!isString(oldSecret) || oldSecret === null) {
        throw createError('IC-CPW1');
    }

    if (!isString(newSecret)) {
        throw createError('IC-CPW2');
    }

    const backupFileNames = [] as string[];

    const instanceEncryptionKeys = await getAllEntries(instanceId, 'Keys');

    for (const keysHash of instanceEncryptionKeys) {
        backupFileNames.push(
            // eslint-disable-next-line no-await-in-loop
            await changePasswordForInstanceKeysObj(keysHash, oldSecret, newSecret)
        );
    }

    const {owner} = await getIdObject(instanceId);
    const ownerEncryptionKeys = await getAllEntries(owner, 'Keys');

    for (const keysHash of ownerEncryptionKeys) {
        backupFileNames.push(
            // eslint-disable-next-line no-await-in-loop
            ...(await changePasswordForOwnerKeysObj(keysHash, oldSecret, newSecret))
        );
    }

    for (const backupFileName of backupFileNames) {
        // eslint-disable-next-line no-await-in-loop
        await deleteFile(backupFileName, 'private');
    }
}

/**
 * @param {Uint8Array} receiverPublicKey
 * @param {string} messageUint8
 * @param {Uint8Array} senderPrivateKey
 * @returns {Uint8Array}
 */
export function encryptWithPublicKey(
    receiverPublicKey: Uint8Array,
    messageUint8: Uint8Array,
    senderPrivateKey: Uint8Array
): Uint8Array {
    const secretOrSharedKey = box.before(receiverPublicKey, senderPrivateKey);
    const nonce = randomBytes(box.nonceLength);
    const encrypted = box.after(messageUint8, nonce, secretOrSharedKey);

    const fullMessage = new Uint8Array(nonce.length + encrypted.length);
    fullMessage.set(nonce);
    fullMessage.set(encrypted, nonce.length);

    return fullMessage;
}

/**
 * If the decryption (including message authentication) fails an error is thrown.
 * @param {Uint8Array} theirPublicKey
 * @param {string} messageWithNonceAsUint8Array
 * @param {Uint8Array} ourPrivateKey
 * @returns {Uint8Array}
 */
export function decryptWithPublicKey(
    theirPublicKey: Uint8Array,
    messageWithNonceAsUint8Array: Uint8Array,
    ourPrivateKey: Uint8Array
): Uint8Array {
    const secretOrSharedKey = box.before(theirPublicKey, ourPrivateKey);
    const nonce = messageWithNonceAsUint8Array.slice(0, box.nonceLength);
    const message = messageWithNonceAsUint8Array.slice(
        box.nonceLength,
        messageWithNonceAsUint8Array.length
    );

    const decrypted = box.open.after(message, nonce, secretOrSharedKey);

    if (decrypted === null) {
        throw createError('IC-DECP1');
    }

    return decrypted;
}

/**
 * @param {Uint8Array} key
 * @param {JSON} message
 * @returns {Uint8Array}
 */
export function encryptWithSymmetricKey<T extends JsonCompatible<T>>(
    key: Uint8Array,
    message: T
): Uint8Array {
    const nonce = randomBytes(secretbox.nonceLength);
    const messageUint8 = stringToUint8Array(JSON.stringify(message));
    const symmetricKeyBox = secretbox(messageUint8, nonce, key);

    const fullMessage = new Uint8Array(nonce.length + symmetricKeyBox.length);
    fullMessage.set(nonce);
    fullMessage.set(symmetricKeyBox, nonce.length);

    return fullMessage;
}

/**
 * @param {Uint8Array} key
 * @param {Uint8Array} messageWithNonceAsUint8Array
 * @returns {Uint8Array}
 */
export function decryptWithSymmetricKey(
    key: Uint8Array,
    messageWithNonceAsUint8Array: Uint8Array
): Uint8Array {
    const nonce = messageWithNonceAsUint8Array.slice(0, secretbox.nonceLength);
    const message = messageWithNonceAsUint8Array.slice(
        secretbox.nonceLength,
        messageWithNonceAsUint8Array.length
    );

    const decrypted = secretbox.open(message, nonce, key);

    if (decrypted === null) {
        throw createError('IC-DECS1');
    }

    return decrypted;
}

/**
 * This function gets the {@link AvailableKeys} for the given instance. This object is available
 * once an instance was initialized (actual or anonymous temporary ones). The function also
 * tests and thereby ensures that all keys are present. There will be no `null` values.
 * @private
 * @param {SHA256IdHash} instanceIdHash
 * @returns {NoNullProps<AvailableKeys>}
 */
function getCryptoKeysForInstance(
    instanceIdHash: SHA256IdHash<Instance>
): NoNullProps<AvailableKeys> {
    const keys = KeysMap.get(instanceIdHash);

    if (keys === undefined) {
        throw createError('IC-EAKA1');
    }

    for (const prop in keys) {
        if (keys[prop as keyof AvailableKeys] === null) {
            throw createError('IC-EAKA2', {prop, instanceIdHash});
        }
    }

    return keys as NoNullProps<AvailableKeys>;
}

/**
 * @static
 * @param {SHA256IdHash<Instance>} instanceIdHash - The ID hash of the main or an anonymous
 * secondary instance whose crypto keys should be used
 * @returns {CryptoAPI}
 */
export function createCryptoAPI(instanceIdHash: SHA256IdHash<Instance>): CryptoAPI {
    const keys = getCryptoKeysForInstance(instanceIdHash);

    function getPublicEncryptionKeyAsHex(): HexString {
        return uint8arrayToHexString(keys.publicEncryptionKey);
    }

    function getPublicSignKeyAsHex(): HexString {
        return uint8arrayToHexString(keys.publicSignKey);
    }

    function getPublicInstanceEncryptionKeyAsHex(): HexString {
        return uint8arrayToHexString(keys.publicInstanceEncryptionKey);
    }

    function getPublicEncryptionKeyAsUint8Array(): Uint8Array {
        return keys.publicEncryptionKey;
    }

    function encryptWithPersonPublicKey(
        receiverPublicKey: Uint8Array,
        messageUint8: Uint8Array
    ): Uint8Array {
        return encryptWithPublicKey(receiverPublicKey, messageUint8, keys.secretEncryptionKey);
    }

    function decryptWithPersonPublicKey(
        receiverPublicKey: Uint8Array,
        messageWithNonceAsUint8Array: Uint8Array
    ): Uint8Array {
        // Throws IC-DECP1 if unsuccessful
        return decryptWithPublicKey(
            receiverPublicKey,
            messageWithNonceAsUint8Array,
            keys.secretEncryptionKey
        );
    }

    function encryptWithInstancePublicKey(
        receiverPublicKey: Uint8Array,
        messageUint8: Uint8Array
    ): Uint8Array {
        return encryptWithPublicKey(
            receiverPublicKey,
            messageUint8,
            keys.secretInstanceEncryptionKey
        );
    }

    function decryptWithInstancePublicKey(
        receiverPublicKey: Uint8Array,
        messageWithNonceAsUint8Array: Uint8Array
    ): Uint8Array {
        // Throws IC-DECP1 if unsuccessful
        return decryptWithPublicKey(
            receiverPublicKey,
            messageWithNonceAsUint8Array,
            keys.secretInstanceEncryptionKey
        );
    }

    function encryptStringWithOwnerKey(msg: string): Uint8Array {
        const nonce = randomBytes(secretbox.nonceLength);
        const encryptedMsg = secretbox(stringToUint8Array(msg), nonce, keys.secretEncryptionKey);

        const encryptedNonceAndMsg = new Uint8Array(
            secretbox.nonceLength + encryptedMsg.byteLength
        );

        encryptedNonceAndMsg.set(nonce, 0);
        encryptedNonceAndMsg.set(encryptedMsg, nonce.byteLength);

        return encryptedNonceAndMsg;
    }

    function decryptStringWithOwnerKey(encryptedBox: Uint8Array): string | null {
        const decrypted = secretbox.open(
            encryptedBox.slice(secretbox.nonceLength),
            encryptedBox.slice(0, secretbox.nonceLength),
            keys.secretEncryptionKey
        );

        if (decrypted === null) {
            throw createError('IC-DSWOK');
        }

        return Uint8ArrayToString(decrypted);
    }

    function createSignature(msg: Uint8Array): Uint8Array {
        return sign.detached(msg, keys.secretSignKey);
    }

    function createSignedMessage(msg: Uint8Array): Uint8Array {
        return sign(msg, keys.secretSignKey);
    }

    return {
        createSignature,
        createSignedMessage,
        getPublicEncryptionKeyAsHex,
        getPublicSignKeyAsHex,
        getPublicInstanceEncryptionKeyAsHex,
        getPublicEncryptionKeyAsUint8Array,
        encryptWithPersonPublicKey,
        decryptWithPersonPublicKey,
        encryptWithInstancePublicKey,
        decryptWithInstancePublicKey,
        encryptStringWithOwnerKey,
        decryptStringWithOwnerKey
    };
}
