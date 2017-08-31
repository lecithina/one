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
    // https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API
    // RNFetchBlobReadStream
    const stream = RNFetchBlob.fs.readStream(
        StorageBase.STORAGE_DIR.objects + '/' + hash,
        'base64',
        // Fixed reading rate formula: BufferSize * (1000 / milliseconds)
        // 256 kB * (1000/200) = 1,280 kB/s = 1,25 MB/s
        262144,  // 256 kByte chunks
        200  // Read chunk size data every ... milliseconds
    );

    const API: SimpleReadStream = (Object.create(
        null,
        {
            // Flow issue https://github.com/facebook/flow/issues/4742 (":Object" is a workaround)
            ondata: ({
                enumerable: true,
                configurable: false,
                // The "listeners" array has 0 or 1 entry, we don't allow more
                get: () => stream.listeners('data')[0] || null,
                // This property needs a setter because having an event listener for the "data"
                // event triggers "flow mode" in node.js streams, which means the underlying
                // node.js ReadStream would send data but we don't have a callback to send the
                // data to. That is why a setting of "null" also pauses the stream.
                set: (fn: null | (data: string | Array<number>) => void) => {
                    if (typeof fn === 'function') {
                        // Remove any existing listeners: The higher-level context of how we
                        // advertise "ondata" requires that there can only be one function, or null.
                        stream.onData(fn);
                        // Give the caller time to also attach error and finish event handlers
                        // (if they don't... well, it's their own fault).
                        // I think this is actually not necessary because stream.open() calls a
                        // native method from Javascript, and that method sends the data back to
                        // Javascript by emitting an event - surely this won't happen in the current
                        // Javascript "tick". However, taking this extra precaution doesn't hurt.
                        setImmediate(stream.open);
                    } else {
                        stream.onData(null);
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
            }
        }
    ): any);  // Flow does not understand Object.create()'s return type

    stream.onError = (err: Error) => {
        if (API.onerror) {
            err.stack += (new Error()).stack;
            API.onerror(err);
        }
    };

    stream.onEnd = () => {
        if (API.onfinished) {
            API.onfinished();
        }
    };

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

    // https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API
    // RNFetchBlobReadStream
    const stream = RNFetchBlob.fs.writeStream(
        StorageBase.STORAGE_DIR.tmp + '/' + tmpFile,
        encoding ? encoding : 'ascii'
    );

    // This object is a way for the following promise to give its internal reject/resolve functions
    // to the outside. The object  will immediately be populated just below when the newly created
    // promise synchronously executes the function it is given. Reminder: Promise creation itself
    // is synchronous - only the resolution and of course any asynchronous functions are
    // asynchronous. If we were to wait for the resolution of the promise it would not happen in
    // this "tick" of the Javascript runtime even if the promise contained no asynchronous code,
    // but the promise function itself is run synchronously in the current tick!
    // NOTE: Flow does not understand the above and would complain, but using an empty object
    // means Flow does not check _any_ property access, even if we were to make a mistake.
    const streamPromiseHooks = {};

    // TRACKING PROMISE (passive)
    // The promise is an option for code not directly involved with the stream but interested in
    // its final result (and only its result) to get the final success or failure. Accordingly,
    // since this is for passive 3rd parties, the promise does not actually control (run) any of
    // the code! Instead it is controlled by the outside, we only use it as a vehicle. Since we
    // need the promise right away AND we need it to remain in a pending state we cannot use the
    // static Promise.resolve/reject methods.
    const promise: Promise<FileCreationResult> = new Promise((resolve, reject): void => {
        streamPromiseHooks.reject = reject;
        streamPromiseHooks.resolve = resolve;
    });

    // This function may look a little strange - but that is because the platform-independent
    // behavior choice for the write method, based on node.js write stream behavior, was that
    // write() should return undefined immediately and successes and errors are reported through
    // the stream as a whole. What is unique for this platform is that the only operation that
    // can create errors for that global stream error handler is this write() operation. This is
    // why API.onerror is found only here.
    const writeFn = (data: string | Array<number>): void => {
        // We have to return "undefined". We have to deal with the asynchronous errors in here.
        stream.write(data)
        .catch((err: Error) => {
            // Several catch() statements because we want the steps to run independent of
            // whether the others succeeded or not, and because we only report the primary error.
            stream.close()
            .catch(() => undefined)
            .then(() => RNFetchBlob.fs.unlink(StorageBase.STORAGE_DIR.tmp + '/' + tmpFile))
            .catch(() => undefined)
            .then(() => {
                // Send the notifications only now after cleanup

                err.stack += (new Error()).stack;

                // Tell passive parties, e.g. the Plan, that the stream failed
                streamPromiseHooks.reject(err);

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
            streamPromiseHooks.reject(new Error('Write stream was canceled'));

            // Orderly end: Just finish with whatever we got thus far and then remove the temporary
            // stream file
            await stream.close();

            await RNFetchBlob.fs.unlink(StorageBase.STORAGE_DIR.tmp + '/' + tmpFile);
        } catch (err) {
            // Both the caller of the API.end() function and any subscribers to the API.promise
            // object have to be informed. If itz was just the former we could just leave out
            // the try/catch.
            err.stack += (new Error()).stack;
            streamPromiseHooks.reject(err);
            throw err;
        }
    };

    const endFn = async (): Promise<FileCreationResult> => {
        try {
            await RNFetchBlob.fs.close();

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

            const result: FileCreationResult = {
                objHash: hash,
                status: exists ?
                    StorageBaseCommon.CREATION_STATUS.EXISTS :
                    StorageBaseCommon.CREATION_STATUS.NEW
            };

            // Tell 3rd party listeners of the stream promise
            streamPromiseHooks.resolve(result);

            // Tell caller of end()
            return result;
        } catch (err) {
            // Both the caller of the API.end() function and any subscribers to the API.promise
            // object have to be informed. If it was just the former we could just leave out
            // the try/catch.
            err.stack += (new Error()).stack;
            streamPromiseHooks.reject(err);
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
                value: promise
            }
        }
    ): any);  // Flow does not understand Object.create's return type

    return API;
};
