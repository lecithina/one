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
import type {FileCreation} from '../storage';
import type {SimpleReadStream, SimpleWriteStream} from '../storage-base-common';

const RNFetchBlob = require('react-native-fetch-blob').default;

const MessageBus = require('../message-bus.js').create('react-native/storage-raw-files');
const PromiseHelpers = require('../promise-helpers.js');
const StorageBaseCommon = require('../storage-base-common.js');
const StorageBase = require('./storage-base.js');

/**
 * <b>Note:</b> RNFB streams don't have any flow control: Once started, a new chunk of the given
 * buffer size is read every given number of milliseconds. It only stops if there is an error or
 * when the file is completely read.
 * @param {SHA256Hash} hash Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {'base64'} [encoding] 'base64' or undefined for binary (buffer based)
 * @returns {SimpleReadStream} Returns a system-dependent readable stream.
 */
module.exports.createFileReadStream = function (
    hash: SHA256Hash,
    encoding?: 'base64'
): SimpleReadStream {
    // In RNFB write stream object creation is asynchronous
    // https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API
    // RNFetchBlobReadStream
    const streamCreationPromise: Promise<*> = RNFetchBlob.fs.readStream(
        StorageBase.STORAGE_DIR.objects + '/' + hash,
        'base64',
        // Fixed reading rate formula: BufferSize * (1000 / milliseconds)
        // 256 kB * (1000/200) = 1,280 kB/s = 1,25 MB/s
        262144,  // 256 kByte chunks
        200  // Read chunk size data every ... milliseconds
    );

    // Create a passive "tracking promise" (see creation function for explanation)
    const {
        promise: streamPromise,
        resolve: streamPromiseResolve,
        reject: streamPromiseReject
    }: {
        promise: Promise<void>,
        resolve: (result: Promise<void> | void) => void,
        reject: (error: Error) => void
    } = PromiseHelpers.createTrackingPromise();

    // This is a workaround: Since RNFB creates the WriteStream API object only asynchronously
    // but our own API function to get/set onData is synchronous we cannot use the RNFB API
    // object for storage, we actually have to store a pointer to the callback ourselves, right
    // here.
    let onData: null | (data: string | Array<number>) => void = null;

    const API: SimpleReadStream = (Object.create(
        null,
        {
            // Flow issue https://github.com/facebook/flow/issues/4742 (":Object" is a workaround)
            ondata: ({
                enumerable: true,
                configurable: false,
                // See RNFB implementation of RNFetchBlobReadStream at
                // https://github.com/wkh237/react-native-fetch-blob/blob/master/class/RNFetchBlobReadStream.js
                get: () => onData,
                // This property needs a setter because having an event listener for the "data"
                // event triggers "flow mode" in node.js streams, which means the underlying
                // node.js ReadStream would send data but we don't have a callback to send the
                // data to. That is why a setting of "null" also pauses the stream.
                set: (fn: null | (data: string | Array<number>) => void) => {
                    if (typeof fn === 'function') {
                        onData = fn;

                        // Workaround for RNFB's asynchronous creation of the stream object.
                        // Since it is a stream the caller won't notice that the setting takes
                        // place asynchronously - except if there should be a runtime error, but
                        // that should not happen as part of normal runtime operations
                        streamCreationPromise
                        .then(stream => {
                            // Removes any existing listeners: The higher-level context of how we
                            // advertise "ondata" requires that there can only be one function, or
                            // null.
                            stream.onData(fn);
                            // Now that there is a data callback it is safe to start the stream
                            stream.open();
                        })
                        .catch((err: Error) => {
                            err.stack += (new Error()).stack;

                            // Tell the code actually using and controlling the stream. We expect
                            // the onerror function to NOT throw an error - if it does it won't
                            // get caught.
                            if (API.onerror) {
                                API.onerror(err);
                            }

                            MessageBus.send('error', err);
                        });
                    } else {
                        onData = null;

                        streamCreationPromise
                        .then(stream => stream.onData(null))
                        .catch(err => undefined);
                    }
                }
            }: Object),
            onerror: {
                enumerable: true,
                configurable: false,
                writable: true,
                value: null
            },
            onfinished: {
                enumerable: true,
                configurable: false,
                writable: true,
                value: null
            },
            pause: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    MessageBus.send('alert', 'pause() called - not implemented in RNFB');
                }
            },
            resume: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    MessageBus.send('alert', 'resume() called - not implemented in RNFB');
                }
            },
            close: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    MessageBus.send('alert', 'close() called - not implemented in RNFB');
                }
            },
            promise: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: streamPromise
            }
        }
    ): any);  // Flow does not understand Object.create()'s return type

    streamCreationPromise.then(stream => {
        stream.onError((err: Error) => {
            err.stack += (new Error()).stack;

            if (API.onerror) {
                API.onerror(err);
            }

            streamPromiseReject(err);
        });

        stream.onEnd(() => {
            if (API.onfinished) {
                API.onfinished();
            }

            streamPromiseResolve();
        });
    });

    return API;
};

/**
 * This method should not be called directly except for through the Plan, which wraps it to
 * intercept the result (error or success) to put it into the PlanEnd object logging the Plan's
 * file-creating actions.
 *
 * Have a look at the description of the {@link SimpleWriteStream} object returned by the method
 * for coding style information (purpose of "promise" property, for example).
 *
 * @param {'base64'} [encoding] 'base64' or undefined for binary (buffer based). If undefined
 * on this particular platform "ascii" is used, which is an extremely inefficient type
 * Array<number> that has to be constructed byte by byte. This is due to React Native not
 * supporting the transport of real buffers (areas of memory as-is) across the
 * Javascript-Android/iOS native bridge.
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
module.exports.createFileWriteStream = function (encoding?: 'base64'): SimpleWriteStream {
    // Generate a random name for the temporary file by creating a random number sequence of
    // bytes and converting it to a hex string (string length will be twice the number of
    // bytes).
    const tmpFile: string = StorageBaseCommon.createTempFileName();

    // In RNFB write stream object creation is asynchronous
    // https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API
    // RNFetchBlobReadStream
    const streamCreationPromise: Promise<*> = RNFetchBlob.fs.writeStream(
        StorageBase.STORAGE_DIR.tmp + '/' + tmpFile,
        encoding ? encoding : 'ascii'
    );

    // Create a passive "tracking promise" (see creation function for explanation)
    const {
        promise: streamPromise,
        resolve: streamPromiseResolve,
        reject: streamPromiseReject
    }: {
        promise: Promise<FileCreation>,
        resolve: (result: Promise<FileCreation> | FileCreation) => void,
        reject: (error: Error) => void
    } = PromiseHelpers.createTrackingPromise();

    // This function may look a little strange - but that is because the platform-independent
    // behavior choice for the write method, based on node.js write stream behavior, was that
    // write() should return undefined immediately and successes and errors are reported through
    // the stream as a whole. What is unique for this platform is that the only operation that
    // can create errors for that global stream error handler is this write() operation. This is
    // why API.onerror is found only here.
    const writeFn = (data: string | Array<number>): void => {
        // We have to return "undefined". We have to deal with the asynchronous errors in here.
        streamCreationPromise
        .then(stream => stream.write(data))
        .catch((err: Error) => {
            // Several catch() statements because we want the steps to run independent of
            // whether the others succeeded or not, and because we only report the primary error.
            streamCreationPromise
            .then(stream => stream.close())
            .catch(() => undefined)
            .then(() => RNFetchBlob.fs.unlink(StorageBase.STORAGE_DIR.tmp + '/' + tmpFile))
            .catch(() => undefined)
            .then(() => {
                // Send the notifications only now after cleanup

                err.stack += (new Error()).stack;

                // Tell passive parties, e.g. the Plan, that the stream failed
                streamPromiseReject(err);

                // Tell the code actually using and controlling the stream
                if (API.onerror) {
                    API.onerror(err);
                }
            })
            .catch((err: Error) => {
                // An error in the error handler? Might be the user-supplied API.onerror
                // function - in which case there is nobody left to inform except ourselves.
                err.stack += (new Error()).stack;
                MessageBus.send('error', err);
            });
        });
    };

    const cancelFn = async (): Promise<void> => {
        try {
            // Different points of view: For 3rd party listeners on the stream promise follow-up
            // errors don't matter, for them the cancellation of the stream itself is the error.
            streamPromiseReject(new Error('Write stream was canceled'));

            // In RNFB write stream object creation is asynchronous
            const stream = await streamCreationPromise;

            // Orderly end: Just finish with whatever we got thus far and then remove the temporary
            // stream file
            await stream.close();

            await RNFetchBlob.fs.unlink(StorageBase.STORAGE_DIR.tmp + '/' + tmpFile);
        } catch (err) {
            // Both the caller of the API.end() function and any subscribers to the API.promise
            // object have to be informed. If itz was just the former we could just leave out
            // the try/catch.
            err.stack += (new Error()).stack;
            streamPromiseReject(err);
            throw err;
        }
    };

    const endFn = async (): Promise<FileCreation> => {
        try {
            const stream = await streamCreationPromise;
            await stream.close();

            const hash: SHA256Hash = await RNFetchBlob.fs.hash(
                StorageBase.STORAGE_DIR.tmp + '/' + tmpFile, 'sha256'
            );

            // The RNFetchBlob.fs.mv command is unreliable as far as errors go, and since we rely
            // on being able to tell if a destination file (SHA-256 hash) already exists we add
            // this check
            const exists: boolean = await RNFetchBlob.fs.exists(
                StorageBase.STORAGE_DIR.objects + '/' + hash
            );

            if (exists) {
                await RNFetchBlob.fs.unlink(StorageBase.STORAGE_DIR.tmp + '/' + tmpFile);
            } else {
                await RNFetchBlob.fs.mv(
                    StorageBase.STORAGE_DIR.tmp + '/' + tmpFile,
                    StorageBase.STORAGE_DIR.objects + '/' + hash
                );
            }

            const result: FileCreation = {
                objHash: hash,
                status: exists ?
                    StorageBaseCommon.CREATION_STATUS.EXISTS :
                    StorageBaseCommon.CREATION_STATUS.NEW
            };

            // Tell 3rd party listeners of the stream promise
            streamPromiseResolve(result);

            // Tell caller of end()
            return result;
        } catch (err) {
            // Both the caller of the API.end() function and any subscribers to the API.promise
            // object have to be informed. If it was just the former we could just leave out
            // the try/catch.
            err.stack += (new Error()).stack;
            streamPromiseReject(err);
            throw err;
        }
    };

    const API: SimpleWriteStream = (Object.create(
        null,
        {
            onerror: {
                enumerable: true,
                configurable: false,
                writable: true,
                value: null
            },
            write: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: writeFn
            },
            cancel: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: cancelFn
            },
            end: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: endFn
            },
            promise: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: streamPromise
            }
        }
    ): any);  // Flow does not understand Object.create's return type

    return API;
};
