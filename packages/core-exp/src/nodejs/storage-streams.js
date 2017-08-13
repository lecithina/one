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
import type {
    FileCreationResult,
    SystemReadStream,
    UnversionedObjectCreationStatus
} from '../storage';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const StorageBase = require('./storage-base.js');
const StorageBaseCommon = require('../storage-base-common.js');

/**
 * Promisified version of node.js file rename method. This "rename" refuses to replace an
 * already existing file - which is to support higher level code in recognizing that an object
 * already exists. That prevents "new object" events, which usually lead to actions like adding
 * the new object to one or more maps, and all that work is not necessary if a file with the
 * same hash and therefore the same contents already exists.
 * @private
 * @param {string} oldName Old filename
 * @param {string} newName New filename
 * @returns {Promise.<VersionedObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists)
 */
const renameFile = function (
    oldName: string,
    newName: string
): Promise<UnversionedObjectCreationStatus> {
    return new Promise((resolve, reject) => {
        // Thrown inside the promise because this could legitimately happen outside of development.
        if (oldName === undefined || newName === undefined) {
            throw new TypeError('File name is missing (old, new, or both)');
        }

        const oldWithPath: string = path.join(StorageBase.STORAGE_DIR, oldName);
        const newWithPath: string = path.join(StorageBase.STORAGE_DIR, newName);

        // If renaming fails because the file already exists we delete the temporary file. If it
        // fails for any other reason we keep it - "BUSINESS DECISION"! - in case the user wants
        // to manually recover the file.
        fs.stat(newWithPath, (err: ?ErrnoError, stats: Object) => {
            if (err && err.code === 'ENOENT') {
                // "No such file or directory" - perfect, go ahead.
                fs.rename(oldWithPath, newWithPath, (err: ?ErrnoError) => {
                    // Create a new error (with stacktrace - albeit a limited one), because these
                    // node.js functions don't send one. Then copy (only) the error code to the new
                    // error.
                    if (err && err.code === 'ENOENT') {
                        reject(new StorageBaseCommon.FileNotFoundError(err, oldName));
                    } else if (err) {
                        reject(err);
                    } else {
                        resolve(StorageBaseCommon.CREATION_STATUS.NEW);
                    }
                });
            } else if (stats.isFile()) {
                fs.unlink(path.join(StorageBase.STORAGE_DIR, oldName), (err: ?ErrnoError) => {
                    if (err && err.code === 'ENOENT') {
                        // The file we were supposed to rename no longer exists. While this is
                        // seemingly okay since the target already exists so that it seems we've
                        // got what we wanted the disappearance of the file is unexpected.
                        reject(new StorageBaseCommon.FileNotFoundError(err, oldName));
                    } else if (err) {
                        reject(err);
                    } else {
                        resolve(StorageBaseCommon.CREATION_STATUS.EXISTS);
                    }
                });
            } else {
                // Re-throw to get stack trace - only for these node.js functions
                reject(err);
            }
        });
    });
};

/**
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @param {(Readable|EventEmitter)} stream
 * @returns {Promise.<FileCreationResult>} A promise with the result of the object creation
 */
module.exports.storeReadStreamToFile = function (
    stream: SystemReadStream
): Promise<FileCreationResult> {
    return new Promise((resolve, reject) => {
        // By definition ONE saves everything using the crypto-hash over the entire buffer (or
        // string) as identifier. Which crypto hash function is used does not matter as long as
        // it is consistent.
        const cryptoHashObj: crypto$Hash = crypto.createHash('sha256');

        // Generate a random name for the temporary file by creating a random number sequence of
        // bytes and converting it to a hex string (string length will be twice the number of
        // bytes).
        const tmpFile: string = StorageBaseCommon.createTempFileName();

        // Since we will only know the name for the blob to be stored after we have fully
        // received it and have its crypto hash we store the stream under a temporary name, to
        // be moved and renamed afterwards.
        const writeStream: WriteStream = fs.createWriteStream(
            path.join(StorageBase.STORAGE_DIR, tmpFile)
        );

        // Each I/O operation can result in an error: the incoming stream, the write stream, and
        // at the end the renaming of the file we have just written.
        writeStream.once('error', (err: ErrnoError) => {
            // Re-throw to get stack trace - only for these node.js functions
            reject(err);
        });

        // Now we can determine the crypto-hash name for the blob (file):
        writeStream.once('finish', () => {
            const hash: SHA256Hash = cryptoHashObj.digest('hex');

            // I saw EPERM errors on MS Windows when the storage area was a directory that is being
            // synced by a background process. Wrapping the operation in PromiseHelpers.retry()
            // helped.
            renameFile(tmpFile, hash)
            .then((status: UnversionedObjectCreationStatus) => resolve({
                objHash: hash,
                status
            }));
        });

        // Second error possibility: the stream we read from.
        stream.once('error', (err: ErrnoError) => {
            reject(err);
        });

        // Create two consumers for the ReadableStream, either one switches the stream to
        // "flowing mode":

        // 1 - Calculate a crypto hash over the stream's data. I could also pipe the stream to
        // the Hash object, but then I need to listen to the 'end' event and use read() and set
        // another outer-scope variable because reading the Hash object anywhere but in the
        // 'end' event handler didn't return anything in my experiments - so overall this more
        // old-fashioned method here is simpler and safer.
        stream.on('data', (data: Buffer) => {
            cryptoHashObj.update(data);
        });

        // 2 - Pipe it to be written to disk
        stream.pipe(writeStream);
    });
};

/**
 * This method provides a binary stream to access files in ONE storage. While this is a very
 * low-level function it still belongs here and not into low-level storage module. Direct access to
 * (potentially large) files is sometimes needed by apps, but the low-level storage module is for
 * "internal use" and should not be imported by apps.
 * @param {SHA256Hash} hash
 * @returns {Promise.<undefined>} Returns a promise that resolves with "undefined" when the read
 * stream ends
 */
module.exports.createReadStream = function (
    hash: SHA256Hash
): Promise<SystemReadStream> {
    return Promise.resolve(
        fs.createReadStream(
            path.join(StorageBase.STORAGE_DIR, hash)
        )
    );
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
    return new Promise((resolve, reject) => {
        stream.end(() => {
            fs.unlink(path.join(stream.path), (err: ?ErrnoError) => {
                if (err && err.code === 'ENOENT') {
                    resolve();
                } else if (err) {
                    reject(err);
                } else {
                    resolve();
                }
            });
        });
    });
};
