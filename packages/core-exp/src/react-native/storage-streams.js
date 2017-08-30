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

const RNFetchBlob = require('react-native-fetch-blob').default;

const MessageBus = require('../message-bus.js').create('react-native/storage-raw-files');
const StorageBaseCommon = require('../storage-base-common.js');
const StorageBase = require('./storage-base.js');
const StorageBaseDeleteFile = require('./storage-base-delete-file.js');

/**
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @param {SimpleReadStream} readStream
 * @returns {Promise.<FileCreationResult>}
 */
module.exports.storeReadStream = function (
    readStream: SimpleReadStream
): Promise<FileCreationResult> {
    return new Promise((resolve, reject) => {
        // Generate a random name for the temporary file by creating a random number sequence of
        // bytes and converting it to a hex string (string length will be twice the number of
        // bytes).
        const tmpFile: string = StorageBaseCommon.createTempFileName();

        // Since we will only know the name for the blob to be stored after we have fully
        // received it and have its crypto hash we store the stream under a temporary name, to
        // be moved and renamed afterwards.
        const writeStream = RNFetchBlob.fs.writeStream(
            StorageBase.STORAGE_DIR.tmp + '/' + tmpFile, 'base64'
        );

        const onErrorFn = (err: Error) => {
            readStream.close();

            // Note: We reject with the original error - if there is another one while trying to
            // delete the temporary file we only log it, we assume it is secondary.
            writeStream.close()
            .then(() => StorageBaseDeleteFile.deleteFile(tmpFile, 'tmp'))
            .catch((err: Error) => MessageBus.send('error', err))
            .then(() => reject(err));
        };

        let lastWritePromise: Promise<void> = Promise.resolve();

        readStream.ondata = (chunk: string | ArrayBuffer) => {
            lastWritePromise = lastWritePromise
            .then(() => writeStream.write(chunk))
            .catch((msg: string) => onErrorFn(new Error(msg)));
        };

        // Errors from react-native-fetch-blob are string messages
        readStream.onerror = (err: Error) => {
            err.stack += (new Error()).stack;
            onErrorFn(err);
        };

        readStream.onfinished = () => {
            writeStream.close()
            .then(() => RNFetchBlob.fs.hash(StorageBase.STORAGE_DIR.tmp + '/' + tmpFile, 'sha256'))
            .then((hash: SHA256Hash) => RNFetchBlob.fs.mv(
                StorageBase.STORAGE_DIR.tmp + '/' + tmpFile,
                StorageBase.STORAGE_DIR.objects + '/' + hash
            ))
            .catch((err: Error) => {
                err.stack += (new Error()).stack;
                MessageBus.send('error', err);
            });
        };
    });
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
    // https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API
    // RNFetchBlobReadStream
    const stream = RNFetchBlob.fs.readStream(
        StorageBase.STORAGE_DIR.objects + '/' + hash,
        'base64',
        262144,  // 256 kByte chunks
        400  // Read chunk size data every ... milliseconds
    );

    const API: SimpleReadStream = {
        ondata: null,
        onerror: null,
        onfinished: null,
        pause: () => {
            MessageBus.send('alert', 'pause() called - not implemented in RNFB');
        },
        resume: () => {
            MessageBus.send('alert', 'resume() called - not implemented in RNFB');
        },
        close: () => stream.close()
    };

    stream.onData = API.ondata;

    stream.onError = (err: Error) => {
        err.stack += (new Error()).stack;

        if (API.onerror) {
            API.onerror(err);
        }
    };

    stream.onEnd = () => {
        if (API.onfinished) {
            // TODO
            API.onfinished();
        }
    };

    stream.open();

    return API;
};

/**
* @param {'base64'} [encoding] 'base64' or undefined for binary (buffer based)
* @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
*/
module.exports.createFileWriteStream = function (encoding?: 'base64'): SimpleWriteStream {
    throw new Error('TODO');
};
