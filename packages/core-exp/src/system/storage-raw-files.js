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
import type {FileCreationResult} from '../storage';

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
 * This method provides a binary or string stream to access files in ONE storage.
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
    throw new Error('dummy');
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
module.exports.storeUTF8Clob = function (
    str: string,
    hash?: SHA256Hash
): Promise<FileCreationResult> {
    return Promise.reject(new Error('dummy'));
};
