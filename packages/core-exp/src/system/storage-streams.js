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
import type {FileCreationResult, SystemReadStream} from '../storage';

/**
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @returns {Promise}
 */
module.exports.storeReadStreamToFile = function (
    stream: SystemReadStream
): Promise<FileCreationResult> {
    return Promise.reject(new Error('dummy'));
};

/**
 * This method provides a binary or string stream to access files in ONE storage.
 * @param {SHA256Hash} hash
 * @returns {Promise.<undefined>} Returns a promise that resolves with "undefined" when the read
 * stream ends. We use a promise because on React-Native package "react-native-fetch-blob"
 * returns a promise when a read stream is created.
 */
module.exports.createReadStream = function (
    hash: SHA256Hash
): Promise<SystemReadStream> {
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
