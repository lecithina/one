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
import type {SimpleReadStream, SimpleWriteStream} from '../storage-base-common';

// const StorageBase = require('./storage-base.js');
// const CryptoHelpers = require('./crypto-helpers.js');
// const CRYPTO_HASH_RE = require('../storage-base-common.js').CRYPTO_HASH_RE;

/**
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @returns {Promise.<FileCreationResult>}
 */
module.exports.storeReadStream = function (
    stream: SimpleReadStream
): Promise<FileCreationResult> {
    return Promise.reject(new Error('Not yet implemented'));
};

/**
 * @param {SHA256Hash} hash Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {'base64'} [encoding] 'base64' or undefined for binary (buffer based)
 * @returns {SimpleReadStream} Returns a system-dependent readable stream.
 */
module.exports.createFileReadStream = function (
    hash: SHA256Hash,
    encoding?: 'base64'
): SimpleReadStream {
    throw new Error('Not yet implemented');
};

/**
 * @param {'base64'} [encoding] 'base64' or undefined for binary (buffer based)
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
module.exports.createFileWriteStream = function (encoding?: 'base64'): SimpleWriteStream {
    throw new Error('Not yet implemented');
};
