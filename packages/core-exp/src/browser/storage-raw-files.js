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

const StorageBase = require('./storage-base.js');
const CryptoHelpers = require('./crypto-helpers.js');
const CRYPTO_HASH_RE = require('../storage-base-common.js').CRYPTO_HASH_RE;

/**
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @returns {Promise}
 */
module.exports.storeStream = function (): Promise<FileCreationResult> {
    return Promise.reject(new Error('Not yet implemented'));
};

/**
 * This method provides a binary stream to access files in ONE storage. While this is a very
 * low-level function it still belongs here and not into low-level storage module. Direct access to
 * (potentially large) files is sometimes needed by apps, but the low-level storage module is for
 * "internal use" and should not be imported by apps.
 * @param {SHA256Hash} hash
 * @returns {(Readable|EventEmitter)} Returns a readable stream.
 */
module.exports.getReadStream = function (hash: SHA256Hash): void {
    throw new Error('Not yet implemented');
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
    const objHash: SHA256Hash = hash === undefined ?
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
