// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from '../object-recipes';
import type {FileCreationResult, UnversionedObjectCreationStatus} from '../storage';

// Yes that module is not available, it's okay...
// noinspection NpmUsedModulesInstalled $FlowFixMe
const RNFetchBlob = require('react-native-fetch-blob').default;

const StorageBase = require('./storage-base.js');
// const StorageBaseCommon = require('../storage-base-common.js');
const CryptoHelpers = require('./crypto-helpers.js');

const SBC = require('../storage-base-common.js');

const CRYPTO_HASH_RE = require('../storage-base-common.js').CRYPTO_HASH_RE;

/**
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @returns {Promise}
 */
module.exports.storeStream = function (stream: ReadStream): Promise<FileCreationResult> {
    return Promise.reject(new Error('dummy'));
};

/**
 * This method provides a binary stream to access files in ONE storage. While this is a very
 * low-level function it still belongs here and not into low-level storage module. Direct access to
 * (potentially large) files is sometimes needed by apps, but the low-level storage module is for
 * "internal use" and should not be imported by apps.
 * @param {SHA256Hash} hash
 * @param {Function} onData `(data: Buffer | ArrayBuffer | string) => void` The format of the
 * data will be a Buffer or a string on node.js, an ArrayBuffer or a string on the browser, or a
 * string on react-native (using react-native-fetch-blob package)
 * @returns {Promise.<undefined>} Returns a promise that resolves with "undefined" when the read
 * stream ends
 */
module.exports.getReadStream = function (
    hash: SHA256Hash,
    onData: (data: Buffer | ArrayBuffer | string) => void
): Promise<void> {
    // We need a new outer promise because we resolve at a very different point than the inner one
    return new Promise((resolve, reject) => {
        let stream;

        try {
            stream = RNFetchBlob.fs.readStream(StorageBase.STORAGE_DIR + hash, 'utf8');
        } catch (err) {
            if (err.code === 'ReadFile Error') {
                const newError = new SBC.FileNotFoundError('File not found: ' + hash, hash);
                // A method to get a full stack trace from async. function calls
                newError.stack = err.stack + newError.stack;
                throw newError;
            } else {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }
        }

        stream.open();

        stream.onData((chunk: string) => {
            onData(chunk);
        });

        stream.onEnd(() => {
            resolve();
        });

        stream.catch(err => reject(err));
    });
};

/**
 * Sometimes a write stream has to be canceled because it cannot be completed. For example, the
 * network connection feeding into the stream is gone, or the source for the stream in general.
 * This function calls end() on the stream and when it is closed deletes the (incomplete) file
 * created by the stream.
 * @param {WriteStream} stream
 * @returns {Promise.<undefined>} Returns a promise that resolves when the stream has ended and
 * the file has been removed.
 */
module.exports.cancelWriteStream = function (stream: WriteStream): Promise<void> {
    return Promise.reject(new Error('dummy'));
};

/**
 * The string will be stored under the name resulting from calculation of a crypto-hash over the
 * string, unless a hash is given (for map files stored under a fixed hash/name).
 * <b>NOTE: Unless a hash is given to store the file under existing files will never be
 * overwritten!</b> That is because this function is made for our special context, where all
 * files are stored under their SHA-256 hash as name, so overwriting a file would make no sense.
 * Instead, if no hash (filename) is given if a file exists a status of CREATION_STATUS.EXISTS
 * is returned and we simply assume the already existing file has the exact same content.
 * @param {string} str A UTF-8 string
 * @param {SHA256Hash} [hash] System objects like system Map objects are stored under a fixed
 * (hash) name derived from when they are empty.
 * @returns {Promise.<FileCreationResult>} A promise with the result of the object
 * creation.
 */
module.exports.storeUTF8Clob = async function (
    str: string,
    hash?: SHA256Hash
): Promise<FileCreationResult> {
    if (str === undefined || str.length === 0) {
        throw new TypeError('String undefined or it has zero length');
    }

    // If we are given a hash it means that we are writing a system file with a filename that
    // does not necessarily reflect its contents. This means that we want to overwrite whatever
    // contents the file now has.

    if (typeof hash === 'string' && !CRYPTO_HASH_RE.test(hash)) {
        throw new TypeError(`Invalid hash string "${hash}"`);
    }

    // The name for the microdata object is the crypto-hash over its text representation
    const objHash: SHA256Hash = (hash === undefined) ?
        CryptoHelpers.createCryptoHash(str) :
        hash;

    let status: UnversionedObjectCreationStatus;

    try {
        status = await StorageBase.writeUTF8TextFile(
            str,
            objHash,
            {force: hash !== undefined}
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        objHash,
        status
    };
};
