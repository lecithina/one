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
import type {FileCreationResult, SystemReadStream, UnversionedObjectCreationStatus} from '../storage';

const StorageBase = require('./storage-base.js');
const CryptoHelpers = require('./crypto-helpers.js');
const CRYPTO_HASH_RE = require('../storage-base-common.js').CRYPTO_HASH_RE;

/**
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @returns {Promise.<FileCreationResult>}
 */
module.exports.storeReadStreamToFile = function (
    stream: SystemReadStream
): Promise<FileCreationResult> {
    return Promise.reject(new Error('Not yet implemented'));
};

/**
 * This method provides a binary stream to access files in ONE storage. While this is a very
 * low-level function it still belongs here and not into low-level storage module. Direct access to
 * (potentially large) files is sometimes needed by apps, but the low-level storage module is for
 * "internal use" and should not be imported by apps.
 * @param {SHA256Hash} hash
 * @returns {SystemReadStream} Returns a system-dependent readable stream.
 */
module.exports.createReadStream = function (hash: SHA256Hash): Promise<SystemReadStream> {
    throw new Error('Not yet implemented');
};
