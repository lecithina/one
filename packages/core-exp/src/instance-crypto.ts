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

import {Instance, Person, SHA256IdHash} from '@OneCoreTypes';

import {fromByteArray, toByteArray} from 'base64-js';
import {box, randomBytes, secretbox, sign} from 'tweetnacl';

import {createError} from './errors';
import {createMessageBus} from './message-bus';
import {getAllValues} from './reverse-map-query';
import {getObjectWithType} from './storage-unversioned-objects';
import {deriveBinaryKey} from './system/crypto-scrypt';
import {readUTF8TextFile} from './system/storage-base';

/**
 * This key should never be exposed so that PROGRAMMERS don't do something bad with it. This
 * guards against coding errors from people e.g. saving or transmitting or otherwise exposing
 * the key in code somehow - it is not meant as a runtime security feature (anyone able to read
 * RAM can get it no matter in which module or scope it is "hidden", here it is "private" at
 * least for other JS code).
 */
interface AvailableKeys {
    /**
     * The value is set to the owner's secret key only after authenticateOwner() was able to
     * authenticate the owner by using a secret to decrypt the stored encrypted secret key.
     * @private
     * @type {null|Uint8Array}
     */
    secretEncryptionKey: null | Uint8Array;
    publicEncryptionKey: null | Uint8Array;
    /**
     * Same as {@link secretEncryptionKey} but for the secret signature key.
     * @private
     * @type {null|Uint8Array}
     */
    secretSignKey: null | Uint8Array;
    publicSignKey: null | Uint8Array;
    /**
     * See secretEncryptionKey
     *
     * The value is set to the instance's secret key only after loadInstanceKeys() was able to
     * load the instance keys by using a secret to decrypt the stored encrypted secret key.
     * @private
     * @type {null|Uint8Array}
     */
    secretInstanceEncryptionKey: null | Uint8Array;
    publicInstanceEncryptionKey: null | Uint8Array;
}

const MessageBus = createMessageBus('instance-crypto');

const instanceKeys: Map<SHA256IdHash<Instance>, AvailableKeys> = new Map<
    SHA256IdHash<Instance>,
    AvailableKeys
>();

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
 * @param {string} filename - Expecting filenames to end in either ".sign" or ".encrypt" for
 * sign- and for encryption-keys derived using (TweetNaCl) `sign` or `box` respectively.
 * @param {Uint8Array} key - A decrypted TweetNaCl encryption- or sign key
 */
function checkSecretKeyLength(filename: string, key: Uint8Array): void {
    const expectedKeyLength = filename.endsWith('.sign')
        ? sign.secretKeyLength
        : filename.endsWith('.encrypt')
        ? box.secretKeyLength
        : undefined;

    if (expectedKeyLength === undefined) {
        throw createError('IN-DSK1', {filename});
    }

    // Not a complete test if this is a valid key, but it catches when the instance is
    // created with an encrypted key and is attempted to be started without secret, which
    // would bypass the crypto-check of the key since the file would then be loaded as-is.
    // This would lead to problems when the file is attempted to be used as key but we want
    // an error to be thrown as early as possible.
    if (key.byteLength !== expectedKeyLength) {
        throw createError('IN-DSK2', {
            expectedKeyLength,
            keyLength: key.byteLength
        });
    }
}

/**
 * Helper function for owner authentication to bundle handling of the decryption of both the owner's
 * encrypted secret encryption key and the encrypted secret signature key. They are stored in
 * files encrypted using a key derived from a "secret" (string), or in unencrypted form if
 * secret is `null`.
 * @static
 * @async
 * @param {string|null} secret - A value of `null` means no encryption. In this case the file is
 * returned as-is, after conversion to a Uint8Array. That means there is no integrity check. If
 * this is not a valid key this function will not detect it, if there is no encryption.
 * @param {string} filename - Expecting filenames to end in either ".sign" or ".encrypt" for
 * sign- and for encryption-keys derived using (TweetNaCl) `sign` or `box` respectively.
 * @returns {Promise<Uint8Array>}
 */
export async function decryptSecretKey(
    secret: string | null,
    filename: string
): Promise<Uint8Array | null> {
    const encryptedBase64Key = await readUTF8TextFile(filename, 'private');
    const fileContents = toByteArray(encryptedBase64Key);

    if (secret === null) {
        // If the file's contents was encrypted the length will not match (key + nonce instead
        // of just key)
        checkSecretKeyLength(filename, fileContents);
        return fileContents;
    }

    const nonce = fileContents.slice(0, secretbox.nonceLength);
    const encryptedSecretKey = fileContents.slice(secretbox.nonceLength);
    const derivedKey = await deriveBinaryKey(secret, nonce, secretbox.keyLength);

    const decryptedKey = secretbox.open(encryptedSecretKey, nonce, derivedKey);

    if (decryptedKey !== null) {
        checkSecretKeyLength(filename, decryptedKey);
    }

    return decryptedKey;
}

/**
 * Look for the (one and only) PersonKey object for the given owner Person ID. We only need
 * the hash and not the object itself. The hash leads to the file in the "private" storage
 * area holding the secret key encrypted using the "secret".
 * We attempt to decrypt this file using the secret given to us. We don't actually use any of
 * the public or secret keys of the owner - merely decrypting the secret key *is* the
 * authentication. That works because TweetNaCl's  encrypted box format includes authentication.
 * That means we don't need to check the decrypted result for validity any more.
 * @static
 * @async
 * @param {string|null} secret - The secret used to encrypt the secret encryption as well as the
 * secret signature keys of the owner to be able to decrypt those files
 * @param {SHA256IdHash<Person>} owner - The ID of the owner of the instance
 * @param {SHA256IdHash<Instance>} instance - The ID of the instance
 * @returns {Promise<void>}
 */
export async function authenticateOwner(
    secret: string | null,
    owner: SHA256IdHash<Person>,
    instance: SHA256IdHash<Instance>
): Promise<void> {
    const thisInstanceKeys: AvailableKeys = {
        secretEncryptionKey: null,
        publicEncryptionKey: null,
        secretSignKey: null,
        publicSignKey: null,
        secretInstanceEncryptionKey: null,
        publicInstanceEncryptionKey: null
    };

    const personKeyLink = await getAllValues(owner, true, 'Keys');

    const pubKeys = await getObjectWithType(personKeyLink[personKeyLink.length - 1].toHash, 'Keys');
    thisInstanceKeys.publicEncryptionKey = toByteArray(pubKeys.publicKey);

    if (pubKeys.publicSignKey) {
        thisInstanceKeys.publicSignKey = toByteArray(pubKeys.publicSignKey);
    }

    [thisInstanceKeys.secretEncryptionKey, thisInstanceKeys.secretSignKey] = await Promise.all([
        decryptSecretKey(secret, `${personKeyLink[personKeyLink.length - 1].toHash}.owner.encrypt`),
        decryptSecretKey(secret, `${personKeyLink[personKeyLink.length - 1].toHash}.owner.sign`)
    ]);

    if (thisInstanceKeys.secretEncryptionKey === null || thisInstanceKeys.secretSignKey === null) {
        throw createError('IN-AUTH3', {owner});
    }

    instanceKeys.set(instance, thisInstanceKeys);

    MessageBus.send('log', `Instance owner ${owner} successfully authenticated`);
}

/** Look for the InstanceKey object for the given Instance ID. We only need
 * the hash and not the object itself. The hash leads to the file in the "private" storage
 * area holding the secret key encrypted using the "secret".
 * We attempt to decrypt this file using the secret given to us. We don't actually use any of
 * the public or secret keys of the owner - merely decrypting the secret key *is* the
 * authentication. That works because TweetNaCl's  encrypted box format includes authentication.
 * That means we don't need to check the decrypted result for validity any more.
 * @static
 * @param {string|null} secret
 * @param {SHA256IdHash<Instance>} instance
 * @returns {Promise<void>}
 */
export async function loadInstanceKeys(
    secret: string | null,
    instance: SHA256IdHash<Instance>
): Promise<void> {
    const thisInstanceKeys = instanceKeys.get(instance);

    if (thisInstanceKeys === undefined) {
        throw createError('IN-KEYS');
    }

    const instanceKeyLink = await getAllValues(instance, true, 'Keys');

    // If there is no InstanceKey instance creation failed
    if (instanceKeyLink.length < 1) {
        throw createError('IN-KEYS1', {instance, nr: instanceKeyLink.length});
    }

    // instanceKeyLink can have multiple entries.
    // We need the first element because we know its the one used to initialize this local instance.
    const pubKeys = await getObjectWithType(
        instanceKeyLink[instanceKeyLink.length - 1].toHash,
        'Keys'
    );
    thisInstanceKeys.publicInstanceEncryptionKey = toByteArray(pubKeys.publicKey);

    thisInstanceKeys.secretInstanceEncryptionKey = await decryptSecretKey(
        secret,
        `${instanceKeyLink[instanceKeyLink.length - 1].toHash}.instance.encrypt`
    );

    if (thisInstanceKeys.secretInstanceEncryptionKey === null) {
        throw createError('IN-KEYS2', {instance});
    }

    instanceKeys.set(instance, thisInstanceKeys);

    MessageBus.send('log', `Instance keys ${instance} successfully loaded`);
}

/**
 * Takes the latest Keys object for the given user and overwrites the existing keys with the new
 * pair.
 * @static
 * @async
 * @param {string|null} secret - The secret used to encrypt the secret encryption as well as the
 * secret signature keys of the owner to be able to decrypt those files
 * @param {SHA256IdHash<Person>} owner - The ID of the owner of the instance
 * @param {SHA256IdHash<Instance>} instance - The ID of the instance
 * @returns {Promise<void>}
 */
export async function overwritePersonKeys(
    secret: string | null,
    owner: SHA256IdHash<Person>,
    instance: SHA256IdHash<Instance>
): Promise<void> {
    const thisInstanceKeys = instanceKeys.get(instance);

    if (thisInstanceKeys === undefined) {
        throw createError('IN-KEYS-OW');
    }

    const personKeyLink = await getAllValues(owner, true, 'Keys');
    const pubKeys = await getObjectWithType(personKeyLink[personKeyLink.length - 1].toHash, 'Keys');

    thisInstanceKeys.publicEncryptionKey = toByteArray(pubKeys.publicKey);

    if (pubKeys.publicSignKey) {
        thisInstanceKeys.publicSignKey = toByteArray(pubKeys.publicSignKey);
    }

    [thisInstanceKeys.secretEncryptionKey, thisInstanceKeys.secretSignKey] = await Promise.all([
        decryptSecretKey(secret, `${personKeyLink[personKeyLink.length - 1].toHash}.owner.encrypt`),
        decryptSecretKey(secret, `${personKeyLink[personKeyLink.length - 1].toHash}.owner.sign`)
    ]);

    if (thisInstanceKeys.secretEncryptionKey === null || thisInstanceKeys.secretSignKey === null) {
        throw createError('IN-AUTH3', {owner});
    }

    instanceKeys.set(instance, thisInstanceKeys);

    MessageBus.send('log', `Instance owner ${owner} keys successfully overwritten`);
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
 * @param {Uint8Array} receiverPublicKey
 * @param {string} messageWithNonceAsUint8Array
 * @param {Uint8Array} senderPrivateKey
 * @returns {Uint8Array}
 */
export function decryptWithPublicKey(
    receiverPublicKey: Uint8Array,
    messageWithNonceAsUint8Array: Uint8Array,
    senderPrivateKey: Uint8Array
): Uint8Array {
    const secretOrSharedKey = box.before(receiverPublicKey, senderPrivateKey);
    const nonce = messageWithNonceAsUint8Array.slice(0, box.nonceLength);
    const message = messageWithNonceAsUint8Array.slice(
        box.nonceLength,
        messageWithNonceAsUint8Array.length
    );

    const decrypted = box.open.after(message, nonce, secretOrSharedKey);

    if (!decrypted) {
        throw createError('IN-DECP1');
    }

    return decrypted;
}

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

    if (!decrypted) {
        throw createError('IN-DECS1');
    }

    return decrypted;
}

export interface CryptoAPI {
    createSignature: (msg: Uint8Array) => Uint8Array;
    getPublicEncryptionKeyAsBase64: () => string;
    getPublicSignKeyAsBase64: () => string;
    getPublicInstanceEncryptionKeyAsBase64: () => string;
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
}

/**
 * @param {SHA256IdHash<Instance>} instanceIdHash
 * @returns {CryptoAPI}
 */
export function createCryptoAPI(instanceIdHash: SHA256IdHash<Instance>): CryptoAPI {
    const thisInstanceKeys = instanceKeys.get(instanceIdHash);

    /**
     * Returns the instance's owner's public encryption key in Base64 string format.
     * @static
     * @returns {string}
     */
    function getPublicEncryptionKeyAsBase64(): string {
        if (thisInstanceKeys === undefined) {
            throw createError('IN-CRYPTO');
        }

        if (thisInstanceKeys.publicEncryptionKey === null) {
            throw createError('IN-GPEK1');
        }

        return fromByteArray(thisInstanceKeys.publicEncryptionKey);
    }

    /**
     * Returns the instance's owner's public signature key in Base64 string format.
     * @static
     * @returns {string}
     */
    function getPublicSignKeyAsBase64(): string {
        if (thisInstanceKeys === undefined) {
            throw createError('IN-CRYPTO');
        }

        if (thisInstanceKeys.publicSignKey === null) {
            throw createError('IN-GPSK1');
        }

        return fromByteArray(thisInstanceKeys.publicSignKey);
    }

    /**
     * Returns the instance's public encryption key in Base64 string format.
     * @static
     * @returns {string}
     */
    function getPublicInstanceEncryptionKeyAsBase64(): string {
        if (thisInstanceKeys === undefined) {
            throw createError('IN-CRYPTO');
        }

        if (thisInstanceKeys.publicInstanceEncryptionKey === null) {
            throw createError('IN-GPIEK1');
        }

        return fromByteArray(thisInstanceKeys.publicInstanceEncryptionKey);
    }

    /**
     * Returns the instance's owner's public encryption key as Uint8Array.
     * @static
     * @returns {Uint8Array}
     */
    function getPublicEncryptionKeyAsUint8Array(): Uint8Array {
        if (thisInstanceKeys === undefined) {
            throw createError('IN-CRYPTO');
        }

        if (thisInstanceKeys.publicEncryptionKey === null) {
            throw createError('IN-GPEK1');
        }

        return thisInstanceKeys.publicEncryptionKey;
    }

    /**
     * Encrypts a binary Uint8Array buffer with the instance owner's secret key. The message can be
     * decrypted by others using the public key of the owner.
     * @static
     * @param {ArrayBuffer} msg
     * @returns {Uint8Array} Returns a Uint8Array buffer with the nonce value and the encrypted message
     */
    function encryptBufferWithOwnerKey(msg: Uint8Array): Uint8Array {
        if (thisInstanceKeys === undefined) {
            throw createError('IN-CRYPTO');
        }

        if (thisInstanceKeys.secretEncryptionKey === null) {
            throw createError('IN-EBUF1');
        }

        const nonce = randomBytes(secretbox.nonceLength);
        const encryptedMsg = secretbox(msg, nonce, thisInstanceKeys.secretEncryptionKey);
        const encryptedNonceAndMsg = new Uint8Array(
            secretbox.nonceLength + encryptedMsg.byteLength
        );
        encryptedNonceAndMsg.set(nonce, 0);
        encryptedNonceAndMsg.set(encryptedMsg, nonce.byteLength);

        return encryptedNonceAndMsg;
    }

    /**
     * Decrypts a binary Uint8Array buffer with the instance owner's secret key. The message was
     * encrypted by others using the public key of the owner.
     * @static
     * @param {ArrayBuffer} encryptedBox
     * @returns {Uint8Array|null} Returns a Uint8Array buffer with the decrypted message, or `null`
     * if the message could not be decrypted
     */
    function decryptBufferWithOwnerKey(encryptedBox: Uint8Array): Uint8Array | null {
        if (thisInstanceKeys === undefined) {
            throw createError('IN-CRYPTO');
        }

        if (thisInstanceKeys.secretEncryptionKey === null) {
            throw createError('IN-DBUF1');
        }

        return secretbox.open(
            encryptedBox.slice(secretbox.nonceLength),
            encryptedBox.slice(0, secretbox.nonceLength),
            thisInstanceKeys.secretEncryptionKey
        );
    }

    /**
     * @param {Uint8Array} receiverPublicKey
     * @param {string} messageUint8
     * @returns {Uint8Array}
     */
    function encryptWithPersonPublicKey(
        receiverPublicKey: Uint8Array,
        messageUint8: Uint8Array
    ): Uint8Array {
        if (thisInstanceKeys === undefined) {
            throw createError('IN-CRYPTO');
        }

        if (thisInstanceKeys.secretEncryptionKey === null) {
            throw createError('IN-PEC1');
        }

        return encryptWithPublicKey(
            receiverPublicKey,
            messageUint8,
            thisInstanceKeys.secretEncryptionKey
        );
    }

    /**
     * @param {Uint8Array} receiverPublicKey
     * @param {Uint8Array} messageWithNonceAsUint8Array
     * @returns {Uint8Array}
     */
    function decryptWithPersonPublicKey(
        receiverPublicKey: Uint8Array,
        messageWithNonceAsUint8Array: Uint8Array
    ): Uint8Array {
        if (thisInstanceKeys === undefined) {
            throw createError('IN-CRYPTO');
        }

        if (thisInstanceKeys.secretEncryptionKey === null) {
            throw createError('IN-PED1');
        }

        return decryptWithPublicKey(
            receiverPublicKey,
            messageWithNonceAsUint8Array,
            thisInstanceKeys.secretEncryptionKey
        );
    }

    /**
     * @param {Uint8Array} receiverPublicKey
     * @param {string} messageUint8
     * @returns {Uint8Array}
     */
    function encryptWithInstancePublicKey(
        receiverPublicKey: Uint8Array,
        messageUint8: Uint8Array
    ): Uint8Array {
        if (thisInstanceKeys === undefined) {
            throw createError('IN-CRYPTO');
        }

        if (thisInstanceKeys.secretInstanceEncryptionKey === null) {
            throw createError('IN-IENCR1');
        }

        return encryptWithPublicKey(
            receiverPublicKey,
            messageUint8,
            thisInstanceKeys.secretInstanceEncryptionKey
        );
    }

    /**
     * @param {Uint8Array} receiverPublicKey
     * @param {string} messageWithNonceAsUint8Array
     * @returns {Uint8Array}
     */
    function decryptWithInstancePublicKey(
        receiverPublicKey: Uint8Array,
        messageWithNonceAsUint8Array: Uint8Array
    ): Uint8Array {
        if (thisInstanceKeys === undefined) {
            throw createError('IN-CRYPTO');
        }

        if (thisInstanceKeys.secretInstanceEncryptionKey === null) {
            throw createError('IN-IDECR1');
        }

        return decryptWithPublicKey(
            receiverPublicKey,
            messageWithNonceAsUint8Array,
            thisInstanceKeys.secretInstanceEncryptionKey
        );
    }

    /**
     * Encrypts a string with the instance owner's secret key, after converting the string to a
     * Uint8Array. The (binary) message can be decrypted by others using the public key of the owner.
     * @static
     * @param {string} msg
     * @returns {Uint8Array} Returns a Uint8Array buffer with the nonce value and the encrypted message
     */
    function encryptStringWithOwnerKey(msg: string): Uint8Array {
        return encryptBufferWithOwnerKey(stringToUint8Array(msg));
    }

    /**
     * Decrypts a binary Uint8Array buffer with the instance owner's secret key. The message was
     * a string (or so we presume) encrypted by others using the public key of the owner.
     * @static
     * @param {ArrayBuffer} encryptedBox
     * @returns {string|null} Returns a Uint8Array buffer with the decrypted message, or `null`
     * if the message could not be decrypted
     */
    function decryptStringWithOwnerKey(encryptedBox: Uint8Array): string | null {
        const decrypted = decryptBufferWithOwnerKey(encryptedBox);

        if (decrypted === null) {
            return decrypted;
        }

        return Uint8ArrayToString(decrypted);
    }

    /**
     * Wrapper around nacl.sign because we don't export the secret keys
     * @param {Uint8Array} msg
     * @returns {Uint8Array}
     */
    function createSignature(msg: Uint8Array): Uint8Array {
        const secretSignKey = thisInstanceKeys ? thisInstanceKeys.secretSignKey : null;

        if (secretSignKey === null) {
            throw createError('IN-SIGN');
        }

        return sign(msg, secretSignKey);
    }

    return {
        createSignature,
        getPublicEncryptionKeyAsBase64,
        getPublicSignKeyAsBase64,
        getPublicInstanceEncryptionKeyAsBase64,
        getPublicEncryptionKeyAsUint8Array,
        encryptWithPersonPublicKey,
        decryptWithPersonPublicKey,
        encryptWithInstancePublicKey,
        decryptWithInstancePublicKey,
        encryptStringWithOwnerKey,
        decryptStringWithOwnerKey
    };
}
