// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {FileCreation} from '../storage';
import type {SimpleReadStream, SimpleWriteStream} from '../storage-base-common';
import type {TrackingPromiseObj} from '../promise-helpers';
import type {Null} from '../type-checks';

const RNFetchBlob = require('react-native-fetch-blob').default;

const MessageBus = require('../message-bus.js').create('react-native/storage-streams');
const PromiseHelpers = require('../promise-helpers.js');
const StorageBaseCommon = require('../storage-base-common.js');
const StorageBase = require('./storage-base.js');

/**
 * Platform feature detection: This flag can be queried by client code and when it exists
 * requests can be made for base64 streams. This is used by chum-importer to request base64
 * encoded binary streams from the other instance.
 * @type {boolean}
 */
module.exports.USE_BASE64 = true;

/**
 * <b>Note:</b> react-native-fetch-blob streams don't have any flow control: Once started, a new
 * chunk of the given buffer size is read every given number of milliseconds. It only stops if
 * there is an error or when the file is completely read.
 * @param {SHA256Hash} hash Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {('base64'|'utf8)} [encoding] 'utf8' for text file streams or 'base64' for base64
 * encoded string streams, `undefined` for binary streams
 * @returns {SimpleReadStream} Returns a system-dependent readable stream.
 * @throws {TypeError} Throws a synchronous `TypeError` if no filename is given
 * @throws {FileNotFoundError} Rejects with `FileNotFoundError` if the file cannot be found
 */
module.exports.createFileReadStream = function (
    hash: SHA256Hash,
    encoding?: 'base64' | 'utf8' = 'base64'  // Set a default: this platform has no binary streams
): SimpleReadStream {
    // Thrown inside the promise because this could legitimately happen outside of development.
    if (hash === undefined) {
        throw new TypeError('No filename given');
    }

    // In react-native-fetch-blob write stream object creation is asynchronous
    // https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API
    // RNFetchBlobReadStream
    const rnfbStreamCreationPromise: Promise<Object> = RNFetchBlob.fs.readStream(
        StorageBase.STORAGE_DIR.objects + '/' + hash,
        encoding,
        // Fixed reading rate formula: BufferSize * (1000 / milliseconds)
        // 256 kB * (1000/200) = 1,280 kB/s = 1,25 MB/s
        262144,  // 256 kByte chunks
        200  // Read chunk size data every ... milliseconds
    );

    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<void> = PromiseHelpers.createTrackingPromise();

    // Prevent "Unhandled promise rejection" errors if the "promise" API property is not used
    streamTracker.promise.catch(ignore => undefined);

    // If the file is not found RNFB returns a rejected promise with code "ENOENT". Here we
    // translate this to our stream's tracking promise to reject with our custom FileNotFoundError.
    rnfbStreamCreationPromise.catch((err: ErrnoError) => {
        err.stack += (new Error()).stack;

        const error: Error = err.code === 'ENOENT' ?
            new StorageBaseCommon.FileNotFoundError(hash, 'objects') :
            err;

        streamTracker.reject(error);
    });

    rnfbStreamCreationPromise.then(stream => {
        stream.onError((err: Error) => {
            err.stack += (new Error()).stack;
            streamTracker.reject(err);
        });

        stream.onEnd(() => {
            streamTracker.resolve();
        });
    });

    // This is a workaround: Since react-native-fetch-blob creates the WriteStream API object
    // only asynchronously but our own API function to get/set onData is synchronous we cannot
    // use the react-native-fetch-blob API object for storage, we actually have to store a
    // pointer to the callback ourselves, right here.
    let onData: Null<(data: string | Array<number>) => void> = null;

    return Object.create(
        null,
        ({
            encoding: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: encoding
            },
            // Flow issue https://github.com/facebook/flow/issues/4742 (":Object" is a workaround)
            ondata: ({
                enumerable: true,
                configurable: false,
                // See react-native-fetch-blob implementation of RNFetchBlobReadStream at
                // https://github.com/wkh237/react-native-fetch-blob/blob/master/class/RNFetchBlobReadStream.js
                get: () => onData,
                // This property needs a setter because having an event listener for the "data"
                // event triggers "flow mode" in node.js streams, which means the underlying
                // node.js ReadStream would send data but we don't have a callback to send the
                // data to. That is why a setting of "null" also pauses the stream.
                set: (fn: Null<(data: string | Array<number>) => void>) => {
                    if (typeof fn === 'function') {
                        onData = fn;

                        // Workaround for react-native-fetch-blob's asynchronous creation of the
                        // stream object. Since it is a stream the caller won't notice that the
                        // setting takes place asynchronously - except if there should be a
                        // runtime error, but that should not happen as part of normal runtime
                        // operations
                        rnfbStreamCreationPromise
                        .then(stream => {
                            // Removes any existing listeners: The higher-level context of how we
                            // advertise "ondata" requires that there can only be one function, or
                            // null.
                            stream.onData(fn);
                            // Now that there is a data callback it is safe to start the stream
                            stream.open();
                        })
                        // The then() created a new promise that is not handled anywhere but
                        // which rejects if its parent promise rejects, which would lead to an
                        // "unhandled promise rejection" error in the runtime
                        .catch(ignore => undefined);
                    } else {
                        onData = null;

                        rnfbStreamCreationPromise
                        .then(stream => stream.onData(null))
                        .catch(ignore => undefined);
                    }
                }
            }: Object),
            pause: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    MessageBus.send(
                        'alert',
                        'pause() called - not implemented in react-native-fetch-blob'
                    );
                }
            },
            resume: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    MessageBus.send(
                        'alert',
                        'resume() called - not implemented in react-native-fetch-blob'
                    );
                }
            },
            cancel: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    MessageBus.send(
                        'alert',
                        'close() called - not implemented in react-native-fetch-blob'
                    );
                }
            },
            promise: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: streamTracker.promise
            }
        }: Object)
    );
};

/**
 * This method should not be called directly except for through the Plan, which wraps it to
 * intercept the result (error or success) to put it into the PlanEnd object logging the Plan's
 * file-creating actions.
 *
 * Have a look at the description of the {@link SimpleWriteStream} object returned by the method
 * for coding style information (purpose of "promise" property, for example).
 *
 * @param {('base64'|'utf8)} [encoding] 'base64' or undefined for binary (buffer based), 'utf8'
 * for UTF-8 string streams. If undefined on this particular platform "ascii" is used, which is
 * an extremely inefficient type Array<number> that has to be constructed byte by byte. This is
 * due to React Native not supporting the transport of real buffers (areas of memory as-is)
 * across the Javascript-Android/iOS native bridge.
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
module.exports.createFileWriteStream = function (
    encoding?: 'base64' | 'utf8' = 'base64'  // Set a default: this platform has no binary streams
): SimpleWriteStream {
    // Generate a random name for the temporary file by creating a random number sequence of
    // bytes and converting it to a hex string (string length will be twice the number of
    // bytes).
    const tmpFile: string = StorageBaseCommon.createTempFileName();

    // In react-native-fetch-blob write stream object creation is asynchronous
    // https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API
    // RNFetchBlobReadStream
    const streamCreationPromise: Promise<Object> = RNFetchBlob.fs.writeStream(
        StorageBase.STORAGE_DIR.tmp + '/' + tmpFile,
        encoding
    );

    // Create a passive "tracking promise" (see creation function for explanation)
    const streamPromise: TrackingPromiseObj<FileCreation> = PromiseHelpers.createTrackingPromise();

    // This function may look a little strange - but that is because the platform-independent
    // behavior choice for the write method, based on node.js write stream behavior, was that
    // write() should return undefined immediately and successes and errors are reported through
    // the stream as a whole. What is unique for this platform and the react-native-fetch-blob
    // module in particular is that the only operation that can create errors for that global
    // stream error handler is this write() operation.
    const writeFn = (data: string | Array<number>): void => {
        // We have to return "undefined". We have to deal with the asynchronous errors in here.
        streamCreationPromise
        .then(stream => stream.write(data))
        .catch((err: Error) => {
            // Several catch() statements because we want the steps to run independent of
            // whether the others succeeded or not, and because we only report the primary error.
            streamCreationPromise
            .then(stream => stream.close())
            .catch(ignore => undefined)
            .then(() => RNFetchBlob.fs.unlink(StorageBase.STORAGE_DIR.tmp + '/' + tmpFile))
            .catch(ignore => undefined)
            .then(() => {
                // Send the notifications only now after cleanup
                err.stack += (new Error()).stack;
                streamPromise.reject(err);
            });
        });
    };

    const cancelFn = async (): Promise<void> => {
        // Different points of view: For 3rd party listeners on the stream promise follow-up
        // errors don't matter, for them the cancellation of the stream itself is the error.
        streamPromise.reject(new Error('Write stream was canceled'));

        try {
            // In react-native-fetch-blob write stream object creation is asynchronous
            const stream = await streamCreationPromise;

            // Orderly end: Just finish with whatever we got thus far and then remove the temporary
            // stream file
            await stream.close();

            await RNFetchBlob.fs.unlink(StorageBase.STORAGE_DIR.tmp + '/' + tmpFile);
        } catch (err) {
            err.stack += (new Error()).stack;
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
            streamPromise.resolve(result);

            // Tell caller of end()
            return result;
        } catch (err) {
            err.stack += (new Error()).stack;
            streamPromise.reject(err);
            throw err;
        }
    };

    return Object.create(
        null,
        ({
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
                value: streamPromise.promise
            }
        }: Object)
    );
};

/**
 * **This method is available on node.js**
 *
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @param {stream$Readable} readStream
 * @returns {Promise.<FileCreation>} A promise with the result of the object creation
 */
module.exports.storeNodeJSReadStream = undefined;
