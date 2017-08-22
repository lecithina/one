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
 * @param {SystemReadStream} stream
 * @returns {Promise.<FileCreationResult>}
 */
module.exports.storeReadStreamToFile = function (
    stream: SystemReadStream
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
            StorageBase.STORAGE_DIR.tmp + '/' + tmpFile, 'ascii'
        );

        stream.open();

        let lastWritePromise: Promise<void> = Promise.resolve();
        let streamCanceled: boolean = false;

        stream.onData((chunk: string[]) => {
            if (!streamCanceled) {
                lastWritePromise = lastWritePromise
                .then(() => writeStream.write(chunk))
                .catch((msg: string) => {
                    streamCanceled = true;

                    reject(new Error(msg));

                    return writeStream.close()
                    .then(() => StorageBaseDeleteFile.deleteFile(tmpFile))
                    .catch((err: Error) => MessageBus.send('error', err));
                });
            }
        });

        // Errors from react-native-fetch-blob are string messages
        stream.onError((msg: string) => {
            reject(new Error(msg));
        });

        // Now we can determine the crypto-hash name for the blob (file):
        stream.onEnd(() => {
            const hash: SHA256Hash = 'HASH';

            RNFetchBlob.fs.exists(StorageBase.STORAGE_DIR.objects + '/' + hash)
            .then((exists: boolean) =>

                // On Android react-native-fetch-blob source for "mv" in
                // https://github.com/wkh237/react-native-fetch-blob/blob/master/android/src/main/java/com/RNFetchBlob/RNFetchBlobFS.java
                // uses Java method File.renameTo(). Moving to an existing filename may or may not
                // work - the documentation at
                // https://docs.oracle.com/javase/7/docs/api/java/io/File.html#renameTo(java.io.File)
                // does not specify a fixed behavior when the destination file already exists
                // ("platform-dependent"). To be on the safe side we handle that case separately.

                // On iOS the method used is "moveItemAtURL" in
                // https://github.com/wkh237/react-native-fetch-blob/blob/master/ios/RNFetchBlob/RNFetchBlob.m
                // and according to
                // https://developer.apple.com/documentation/foundation/nsfilemanager/1414750-moveitematurl
                // it refuses to overwrite an existing item, so we have to handle that case
                // separately for that platform alone already.

                exists ?

                    StorageBaseDeleteFile.deleteFile(tmpFile)
                    .then(() =>
                        resolve({
                            objHash: hash,
                            status: 'exists'
                        })
                    )
                    .catch((err: Error) => {
                        err.stack += (new Error()).stack;
                        reject(err);
                    }) :

                    RNFetchBlob.fs.mv(tmpFile, hash)
                    .then(() =>
                        resolve({
                            objHash: hash,
                            status: 'new'
                        })
                    )
                    .catch((err: Error) => {
                        err.stack += (new Error()).stack;
                        reject(err);
                    })
            )
            .catch((err: Error) => {
                err.stack += (new Error()).stack;
                reject(err);
            });
        });
    });
};

/**
 * @param {SHA256Hash} hash Hash (and filename) of a ONE object, CLOB or BLOB
 * @returns {SystemReadStream} Returns a system-dependent readable stream.
 */
module.exports.createReadStream = function (hash: SHA256Hash): SystemReadStream {
    // https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API
    // RNFetchBlobReadStream
    return RNFetchBlob.fs.readStream(
        StorageBase.STORAGE_DIR.objects + '/' + hash,
        // Array of 0...255 values (i.e. bytes)
        'ascii',
        524288  // 512 kByte chunks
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
module.exports.cancelWriteStream = function (stream: Object): Promise<void> {
    return Promise.reject(new Error('dummy'));
};
