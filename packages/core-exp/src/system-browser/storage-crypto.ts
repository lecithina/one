/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import {randomBytes, secretbox} from 'tweetnacl';

import {createError} from '../errors';
import {isString} from '../util/type-checks-basic';
import {deriveBinaryKey} from './crypto-scrypt';
import {getDbInstance} from './storage-base';

// "private" is always encrypted
let encryptAllStorage = false;
let storageEncryptionKey: null | Uint8Array = null;
let filenameNonce: null | Uint8Array = null;

// For encryption, to translate between Uint8Array and string. No need to create a new instance
// every time.
const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();

/**
 * Returns the value of the boolean flag for storage encryption. This function allows other
 * storage modules that read or write objects to query the flag.
 * @static
 * @returns {boolean}
 */
export function getEncryptAllStorageFlag(): boolean {
    return encryptAllStorage;
}

/**
 * @static
 * @param {boolean} value
 * @returns {undefined}
 */
export function setEncryptAllStorageFlag(value: boolean): void {
    encryptAllStorage = value;
}

// Because of encryption everything is stored as ArrayBuffer inside the IndexedDB. We need to
// return the contents in the original form - strings or ArrayBuffer, so we add a flag to the
// encrypted message to know how to handle the contents after decryption. Binary contents is
// returned as-is as ArrayBuffer, if it is supposed to be a string the ArrayBuffer is UTF-8
// text-decoded and converted into a string.
const BINARY = 0;
const STRING = 1;

/**
 * @private
 * @param {string | Uint8Array} contents
 * @param {Uint8Array} [altNonce]
 * @returns {Uint8Array}
 */
export function encrypt(contents: string | ArrayBuffer, altNonce?: Uint8Array): ArrayBuffer {
    if (storageEncryptionKey === null) {
        throw createError('SC_ENC1');
    }

    const contentsBuf = isString(contents) ? ENCODER.encode(contents) : new Uint8Array(contents);

    // MINOR TRICK: Use the the one byte reserved to store the padding length completely. Since
    // padding length always is at the same position in the source buffer, if it is not
    // completely random it would take away a tiny bit from the encryption strength. So we use
    // all possible values for the byte, but we don't want to have to have the actual padding be
    // of that length. Decryption has to do the same of course.
    // [0..255] so that the number fits into one byte...
    // ...but divide by 8 (=32 max padding length) to save space
    const padding = randomBytes(Math.floor(Math.random() * 256) >>> 3);

    // 1. Padding array length 1 byte [PADDING_MIN..PADDING_MAX]
    // 2. Padding array - random length, random bytes
    // 3. Flag 1 byte: string or ArrayBuffer?
    // 4. Content - the actual content, an ArrayBuffer (BLOB) or a string (CLOB or microdata)
    const innerBox = new Uint8Array(2 + padding.byteLength + contentsBuf.byteLength);
    innerBox.set([padding.byteLength], 0);
    innerBox.set(padding, 1);
    innerBox.set([isString(contents) ? STRING : BINARY], 1 + padding.byteLength);
    innerBox.set(contentsBuf, 2 + padding.byteLength);

    const nonce = altNonce === undefined ? randomBytes(secretbox.nonceLength) : altNonce;
    const encryptedContents = secretbox(innerBox, nonce, storageEncryptionKey);

    const outerBox = new Uint8Array(nonce.byteLength + encryptedContents.byteLength);
    console.log(outerBox.byteLength + ':' + 1 + ',' + padding.byteLength);

    // 1. Nonce
    // 2. Content Box (padding length, padding, text flag, actual content)
    outerBox.set(nonce);
    outerBox.set(encryptedContents, nonce.byteLength);

    return outerBox.buffer;
}

/**
 * @private
 * @param {Uint8Array} contents
 * @returns {Uint8Array | string}
 */
export function decrypt(contents: ArrayBuffer): ArrayBuffer | string {
    if (storageEncryptionKey === null) {
        throw createError('SB_DEC1');
    }

    const outerBox = new Uint8Array(contents);
    const innerBox = secretbox.open(
        outerBox.slice(secretbox.nonceLength),
        outerBox.slice(0, secretbox.nonceLength),
        storageEncryptionKey
    );

    if (!innerBox) {
        throw createError('SC-DEC3');
    }

    const paddingLength = innerBox[0] >>> 3;
    console.log(contents.byteLength + ':' + 2 + ',' + paddingLength);
    const textFlag = innerBox[paddingLength + 1];
    console.log(
        innerBox[paddingLength - 1] +
            ',' +
            innerBox[paddingLength] +
            ',' +
            innerBox[paddingLength + 1] +
            ',' +
            innerBox[paddingLength + 2]
    );
    if (textFlag !== STRING && textFlag !== BINARY) {
        throw createError('SC-DEC2');
    }

    const message = innerBox.slice(2 + paddingLength);

    return textFlag === STRING ? DECODER.decode(message) : message.buffer;
}

// Avoid having to repeat the string constant used multiple times in readPrivate/writePrivate
const TYPE = 'private';

function readPrivate(filename: string): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
        const transaction = getDbInstance().transaction(TYPE);

        transaction.onerror = () =>
            reject(createError('SC-READ', {err: transaction.error, filename, TYPE}));

        const objectStore = transaction.objectStore(TYPE);
        const request = objectStore.get(filename);

        request.onerror = () =>
            reject(createError('SC-READ', {err: transaction.error, filename, TYPE}));

        request.onsuccess = () => {
            if (request.result === undefined) {
                reject(createError('SC-READ2', {name: 'FileNotFoundError', filename, TYPE}));
            }
            resolve(request.result);
        };
    });
}

function writePrivate(contents: ArrayBuffer, filename: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const transaction = getDbInstance().transaction(TYPE, 'readwrite');

        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(createError('SC-WRITE', transaction.error));

        const objectStore = transaction.objectStore(TYPE);
        const request = objectStore.add(contents, filename);

        request.onerror = () => reject(createError('SC-WRITE', request.error));
    });
}

async function createStorageEncryptionKey(secret: string): Promise<void> {
    // 1. Nonce to be used for all filenames (IndexedDB keys)
    // 2. Nonce for the encrypted and stored storage key, to be used with the "secret"-derived key
    // 3. Storage key (stored encrypted)

    filenameNonce = randomBytes(secretbox.nonceLength);
    await writePrivate(filenameNonce.buffer, 'FN');

    const storageKeyNonce = randomBytes(secretbox.nonceLength);
    const derivedKey = await deriveBinaryKey(secret, storageKeyNonce, secretbox.keyLength);

    storageEncryptionKey = randomBytes(secretbox.keyLength);

    const encryptedStorageKey = secretbox(storageEncryptionKey, storageKeyNonce, derivedKey);

    const storageKeyBox = new Uint8Array(
        storageKeyNonce.byteLength + encryptedStorageKey.byteLength
    );
    storageKeyBox.set(storageKeyNonce, 0);
    storageKeyBox.set(encryptedStorageKey, storageKeyNonce.byteLength);

    await writePrivate(storageKeyBox.buffer, 'SK');
}

/**
 * Loads or creates the storage encryption key. It is stored as [nonce, EncryptedKey] ArrayBuffer].
 * They key is encrypted using a key derived from the secret and the stored nonce.
 * @private
 * @static
 * @param {string} secret
 * @returns {Promise<undefined>}
 */
export async function initEncryption(secret: string): Promise<void> {
    let encryptedKeyBox: undefined | ArrayBuffer;

    try {
        encryptedKeyBox = await readPrivate('SK');
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            return await createStorageEncryptionKey(secret);
        }

        throw createError('SC-INIT1', err);
    }

    filenameNonce = new Uint8Array(await readPrivate('FN'));

    const nonce = new Uint8Array(encryptedKeyBox.slice(0, secretbox.nonceLength));
    const encryptedKey = new Uint8Array(encryptedKeyBox.slice(secretbox.nonceLength));
    const derivedKey = await deriveBinaryKey(secret, nonce, secretbox.keyLength);

    storageEncryptionKey = secretbox.open(encryptedKey, nonce, derivedKey);
}
