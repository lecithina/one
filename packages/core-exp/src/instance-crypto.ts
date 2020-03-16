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

import {
    fromByteArray as fromByteArrayToBase64,
    toByteArray as toByteArrayFromBase64
} from 'base64-js';
import {box, randomBytes, secretbox, sign} from 'tweetnacl';

import {createError} from './errors';
import {createMessageBus} from './message-bus';
import {getAllValues} from './reverse-map-query';
import {getObjectWithType} from './storage-unversioned-objects';
import {deriveBinaryKey} from './system/crypto-scrypt';
import {readUTF8TextFile} from './system/storage-base';

const MessageBus = createMessageBus('instance-crypto');

/**
 * This key should never be exposed so that PROGRAMMERS don't do something bad with it. This
 * guards against coding errors from people e.g. saving or transmitting or otherwise exposing
 * the key in code somehow - it is not meant as a runtime security feature (anyone able to read
 * RAM can get it no matter in which module or scope it is "hidden", here it is "private" at
 * least for other JS code).
 *
 * The value is set to the owner's secret key only after authenticateOwner() was able to
 * authenticate the owner by using a secret to decrypt the stored encrypted secret key.
 * @private
 * @type {null|Uint8Array}
 */
let secretEncryptionKey: null | Uint8Array = null;

let publicEncryptionKey: null | Uint8Array = null;

/**
 * Same as {@link secretEncryptionKey} but for the secret signature key.
 * @private
 * @type {null|Uint8Array}
 */
let secretSignKey: null | Uint8Array = null;

let publicSignKey: null | Uint8Array = null;

/**
 * See secretEncryptionKey
 *
 * The value is set to the instance's secret key only after loadInstanceKeys() was able to
 * load the instance keys by using a secret to decrypt the stored encrypted secret key.
 * @private
 * @type {null|Uint8Array}
 */
let secretInstanceEncryptionKey: null | Uint8Array = null;

let publicInstanceEncryptionKey: null | Uint8Array = null;

/**
 * Same as {@link secretEncryptionKey} but for the secret signature key.
 * @private
 * @type {null|Uint8Array}
 */
let secretInstanceSignKey: null | Uint8Array = null;

let publicInstanceSignKey: null | Uint8Array = null;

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
 * Returns the instance's owner's public encryption key in Base64 string format.
 * @static
 * @returns {string}
 */
export function getPublicEncryptionKeyAsBase64(): string {
    if (publicEncryptionKey === null) {
        throw createError('IN-GPEK1');
    }

    return fromByteArrayToBase64(publicEncryptionKey);
}

/**
 * Returns the instance's owner's public signature key in Base64 string format.
 * @static
 * @returns {string}
 */
export function getPublicSignKeyAsBase64(): string {
    if (publicSignKey === null) {
        throw createError('IN-GPSK1');
    }

    return fromByteArrayToBase64(publicSignKey);
}

/**
 * Returns the instance's public signature key in Base64 string format.
 * @static
 * @returns {string}
 */
export function getPublicInstanceSignKeyAsBase64(): string {
    if (publicInstanceSignKey === null) {
        throw createError('IN-GPISK1');
    }

    return fromByteArrayToBase64(publicInstanceSignKey);
}

/**
 * Returns the instance's public encryption key in Base64 string format.
 * @static
 * @returns {string}
 */
export function getPublicInstanceEncryptionKeyAsBase64(): string {
    if (publicInstanceEncryptionKey === null) {
        throw createError('IN-GPIEK1');
    }

    return fromByteArrayToBase64(publicInstanceEncryptionKey);
}

/**
 * Helper function for owner authentication to bundle handling of the decryption of both the owner's
 * encrypted secret encryption key and the encrypted secret signature key. They are stored in
 * files encrypted using a key derived from a "secret" (string).
 * @private
 * @param {string} secret
 * @param {string} filename
 * @returns {Promise<Uint8Array>}
 */
async function decryptSecretKey(secret: string, filename: string): Promise<Uint8Array | null> {
    const encryptedBase64Key = await readUTF8TextFile(filename, 'private');
    const nonceAndencryptedKey = toByteArrayFromBase64(encryptedBase64Key);

    const nonce = nonceAndencryptedKey.slice(0, secretbox.nonceLength);
    const encryptedSecretKey = nonceAndencryptedKey.slice(secretbox.nonceLength);
    const derivedKey = await deriveBinaryKey(secret, nonce, secretbox.keyLength);

    return secretbox.open(encryptedSecretKey, nonce, derivedKey);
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
 * @param {string} secret - The secret used to encrypt the secret encryption as well as the
 * secret signature keys of the owner to be able to decrypt those files
 * @param {SHA256IdHash<Person>} owner - The ID of the owner of the instance
 * @returns {Promise<void>}
 */
export async function authenticateOwner(
    secret: string,
    owner: SHA256IdHash<Person>
): Promise<void> {
    const personKeyLink = await getAllValues(owner, true, 'Keys');

    // Instance creation is the only place where a PersonKey object is created for the owner. If
    // there is none instance creation failed, if there are more somebody manually created
    // another one of managed to run instance initialization somehow. In any case, this is
    // completely unexpected and needs to be dealt with manually.
    if (personKeyLink.length !== 1) {
        throw createError('IN-AUTH1', {owner, nr: personKeyLink.length});
    }

    const pubKeys = await getObjectWithType(personKeyLink[0].toHash, 'Keys');
    publicEncryptionKey = toByteArrayFromBase64(pubKeys.publicKey);
    publicSignKey = toByteArrayFromBase64(pubKeys.publicSignKey);

    [secretEncryptionKey, secretSignKey] = await Promise.all([
        decryptSecretKey(secret, `${personKeyLink[0].toHash}.owner.encrypt`),
        decryptSecretKey(secret, `${personKeyLink[0].toHash}.owner.sign`)
    ]);

    if (secretEncryptionKey === null || secretSignKey === null) {
        throw createError('IN-AUTH2', {owner});
    }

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
 * @param {string} secret
 * @param {SHA256IdHash<Instance>} instance
 * @returns {Promise<void>}
 */
export async function loadInstanceKeys(
    secret: string,
    instance: SHA256IdHash<Instance>
): Promise<void> {
    const instanceKeyLink = await getAllValues(instance, true, 'Keys');

    // Instance creation is the only place where a InstanceKey object is created for the
    // instance, owner. If there is none instance creation failed, if there are more somebody
    // manually created another one of managed to run instance initialization somehow.
    // In any case, this is completely unexpected and needs to be dealt with manually.
    if (instanceKeyLink.length !== 1) {
        throw createError('IN-INST_KEYS1', {instance, nr: instanceKeyLink.length});
    }

    const pubKeys = await getObjectWithType(instanceKeyLink[0].toHash, 'Keys');
    publicInstanceEncryptionKey = toByteArrayFromBase64(pubKeys.publicKey);
    publicInstanceSignKey = toByteArrayFromBase64(pubKeys.publicSignKey);

    [secretInstanceEncryptionKey, secretInstanceSignKey] = await Promise.all([
        decryptSecretKey(secret, `${instanceKeyLink[0].toHash}.instance.encrypt`),
        decryptSecretKey(secret, `${instanceKeyLink[0].toHash}.instance.sign`)
    ]);

    if (secretInstanceEncryptionKey === null || secretInstanceSignKey === null) {
        throw createError('IN-INST_KEYS2', {instance});
    }

    MessageBus.send('log', `Instance keys ${instance} successfully loaded`);
}

/**
 * Encrypts a binary Uint8Array buffer with the instance owner's secret key. The message can be
 * decrypted by others using the public key of the owner.
 * @static
 * @param {ArrayBuffer} msg
 * @returns {Uint8Array} Returns a Uint8Array buffer with the nonce value and the encrypted message
 */
export function encryptBufferWithOwnerKey(msg: Uint8Array): Uint8Array {
    if (secretEncryptionKey === null) {
        throw createError('IN-EBUF1');
    }

    const nonce = randomBytes(secretbox.nonceLength);
    const encryptedMsg = secretbox(msg, nonce, secretEncryptionKey);
    const encryptedNonceAndMsg = new Uint8Array(secretbox.nonceLength + encryptedMsg.byteLength);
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
export function decryptBufferWithOwnerKey(encryptedBox: Uint8Array): Uint8Array | null {
    if (secretEncryptionKey === null) {
        throw createError('IN-DBUF1');
    }

    return secretbox.open(
        encryptedBox.slice(secretbox.nonceLength),
        encryptedBox.slice(0, secretbox.nonceLength),
        secretEncryptionKey
    );
}

/**
 * Encrypts a string with the instance owner's secret key, after converting the string to a
 * Uint8Array. The (binary) message can be decrypted by others using the public key of the owner.
 * @static
 * @param {string} msg
 * @returns {Uint8Array} Returns a Uint8Array buffer with the nonce value and the encrypted message
 */
export function encryptStringWithOwnerKey(msg: string): Uint8Array {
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
export function decryptStringWithOwnerKey(encryptedBox: Uint8Array): string | null {
    const decrypted = decryptBufferWithOwnerKey(encryptedBox);

    if (decrypted === null) {
        return decrypted;
    }

    return Uint8ArrayToString(decrypted);
}

/**
 * Returns the instance's owner's public encryption key as Uint8Array.
 * @static
 * @returns {Uint8Array}
 */
export function getPublicEncryptionKeyAsUint8Array(): Uint8Array {
    if (publicEncryptionKey === null) {
        throw createError('IN-GPEK1');
    }

    return publicEncryptionKey;
}

/**
 * @param {Uint8Array} receiverPublicKey
 * @param {string} messageUint8
 * @returns {Uint8Array}
 */
export function encryptWithPersonPublicKey(
    receiverPublicKey: Uint8Array,
    messageUint8: Uint8Array
): Uint8Array {
    if (secretEncryptionKey === null) {
        throw createError('IN-PERSON-ECRYPT');
    }

    return encryptWithPublicKey(receiverPublicKey, messageUint8, secretEncryptionKey);
}

/**
 * @param {Uint8Array} receiverPublicKey
 * @param {Uint8Array} messageWithNonceAsUint8Array
 * @returns {Uint8Array}
 */
export function decryptWithPersonPublicKey(
    receiverPublicKey: Uint8Array,
    messageWithNonceAsUint8Array: Uint8Array
): Uint8Array {
    if (secretEncryptionKey === null) {
        throw createError('IN-PERSON-DECRYPT');
    }

    return decryptWithPublicKey(
        receiverPublicKey,
        messageWithNonceAsUint8Array,
        secretEncryptionKey
    );
}

/**
 * @param {Uint8Array} receiverPublicKey
 * @param {string} messageUint8
 * @returns {Uint8Array}
 */
export function encryptWithInstancePublicKey(
    receiverPublicKey: Uint8Array,
    messageUint8: Uint8Array
): Uint8Array {
    if (secretInstanceEncryptionKey === null) {
        throw createError('IN-INSTANCE-ECRYPT');
    }

    return encryptWithPublicKey(receiverPublicKey, messageUint8, secretInstanceEncryptionKey);
}

/**
 * @param {Uint8Array} receiverPublicKey
 * @param {string} messageWithNonceAsUint8Array
 * @returns {Uint8Array}
 */
export function decryptWithInstancePublicKey(
    receiverPublicKey: Uint8Array,
    messageWithNonceAsUint8Array: Uint8Array
): Uint8Array {
    if (secretInstanceEncryptionKey === null) {
        throw createError('IN-INSTANCE-DECRYPT');
    }

    return decryptWithPublicKey(
        receiverPublicKey,
        messageWithNonceAsUint8Array,
        secretInstanceEncryptionKey
    );
}

/**
 * @param {Uint8Array} receiverPublicKey
 * @param {string} messageUint8
 * @param {Uint8Array} senderPrivateKey
 * @returns {Uint8Array}
 */
function encryptWithPublicKey(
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
function decryptWithPublicKey(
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
        throw new Error('Could not decrypt message');
    }

    return decrypted;
}

/**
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
        throw new Error('Could not decrypt message');
    }

    return decrypted;
}

/**
 * Wrapper around nacl.sign because we don't export the secret keys
 * @param {Uint8Array} msg
 * @returns {Uint8Array}
 */
export function createSignature(msg: Uint8Array): Uint8Array {
    if (secretSignKey === null) {
        throw createError('IN-SIGN');
    }

    return sign(msg, secretSignKey);
}
