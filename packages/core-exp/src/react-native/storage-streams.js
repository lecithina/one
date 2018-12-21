// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import type {FileCreation} from '../storage';
import type {SimpleReadStream, SimpleWriteStream} from '../storage-base-common';
import type {TrackingPromiseObj} from '../util/promise';
import type {Null} from '../type-checks';

import {default as RNFetchBlob} from 'react-native-fetch-blob';
import * as PromiseUtils from '../util/promise.js';
import * as StorageBaseCommon from '../storage-base-common.js';
import * as StorageBase from './storage-base.js';

// import {create as createMB} from '../message-bus.js'
// const MessageBus: MessageBusObj = createMB('react-native/storage-streams');

/**
 * Platform feature detection: This flag can is queried by chum-importers sendGetBlobRequest
 * function. When it exists and is true requests can are made for base64 streams when BLOBs are
 * requested. The purpose is to save the React Native chum client, which likely is a mobile
 * system, from doing expensive conversions, which if the other side is a server is better done
 * on the sending side.
 * @type {boolean}
 */
export const USE_BASE64 = true;

/**
 * **Note:** react-native-fetch-blob streams don't have any flow control: Once started, a new
 * chunk of the given buffer size is read every given number of milliseconds. It only stops if
 * there is an error or when the file is completely read.
 * @static
 * @param {SHA256Hash} hash Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {('base64'|'utf8')} [encoding] Use 'utf8' for streams of UTF-8 text files if you want
 * them streamed as UTF-8 (otherwise they are just treated as binary streams). Everything else is
 * treated as "binary" and can be streamed as pure binary stream (ArrayBuffer, leave this
 * parameter undefined), or as base64 encoded binary stream (the React Native platform does not
 * support getting binary data across the native-to-Javascript bridge and requires all binary
 * data to be base64 encoded).
 *
 * For BLOBSs:
 * - 'base64': base64 encoded binary stream
 * Actual binary data (buffers) are not supported by React Native's native-to-Javascript bridge.
 *
 * For ONE objects and CLOBs:
 * - 'utf8': UTF-8 string stream of UTF-8 contents
 * @static
 * @returns {SimpleReadStream} Returns a system-dependent readable stream.
 * @throws {TypeError} Throws a synchronous `TypeError` if no filename is given
 * @throws {Error} Rejects with an Error whose name property is set to `FileNotFoundError` if the
 * file cannot be found
 */
export function createFileReadStream (
    hash: SHA256Hash,
    encoding?: 'base64' | 'utf8'  // This platform has no true binary streams
): SimpleReadStream {
    // Thrown inside the promise because this could legitimately happen outside of development.
    if (hash === undefined) {
        throw new TypeError('No filename given');
    }

    // The function throws an error if it gets no or a wrong encoding
    const stream: typeof RNFetchBlob = RNFetchBlob.fs.readStream(
        StorageBase.STORAGE_DIR.objects + '/' + hash,
        encoding,
        // Fixed reading rate formula: BufferSize * (1000 / milliseconds)
        // 64 kB * (1000/10) = 6,480 kB/s = 6,25 MB/s
        // Stream can be paused via stream.pause() if rate is too high
        65536,  // 64 kByte chunks
        10      // Read chunk size data every ... milliseconds
    );

    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<void> = PromiseUtils.createTrackingPromise();

    // Prevent "Unhandled promise rejection" errors if the "promise" API property is not used
    streamTracker.promise.catch(ignore => undefined);

    stream.onError((err: ErrnoError) => {
        if (err.code === 'ENOENT') {
            streamTracker.reject(
                StorageBaseCommon.decorateAsFileNotFoundError(new Error(), hash, 'objects')
            );
        } else {
            err.stack += (new Error()).stack;
            streamTracker.reject(err);
        }
    });

    stream.onEnd(() => {
        streamTracker.resolve();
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

                        // Removes any existing listeners: The higher-level context of how we
                        // advertise "ondata" requires that there can only be one function, or
                        // null.
                        stream.onData(fn);
                        // Now that there is a data callback it is safe to start the stream
                        stream.open();
                    } else {
                        onData = null;
                        stream.onData(null);
                    }
                }
            }: Object),
            pause: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    stream.pause();
                }
            },
            resume: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    stream.resume();
                }
            },
            cancel: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    stream.close();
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
}

/**
 * This method should not be called directly except for through the Plan, which wraps it to
 * intercept the result (error or success) to put it into the PlanEnd object logging the Plan's
 * file-creating actions.
 *
 * Have a look at the description of the {@link SimpleWriteStream} object returned by the method
 * for coding style information (purpose of "promise" property, for example).
 * @static
 * @param {('base64'|'utf8')} encoding 'base64' for binary (buffer as input), 'utf8'
 * for UTF-8 string streams. If undefined on this particular platform "ascii" is used, which is
 * an extremely inefficient type Array<number> that has to be constructed byte by byte. This is
 * due to React Native not supporting the transport of real buffers (areas of memory as-is)
 * across the Javascript-Android/iOS native bridge.
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
export function createFileWriteStream (
    encoding?: 'base64' | 'utf8'  // This platform has no true binary streams
): SimpleWriteStream {
    // Generate a random name for the temporary file by creating a random number sequence of
    // bytes and converting it to a hex string (string length will be twice the number of
    // bytes).
    const tmpFile: string = StorageBaseCommon.createTempFileName();

    // In react-native-fetch-blob write stream object creation is asynchronous
    // https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API
    // RNFetchBlobReadStream
    const stream: typeof RNFetchBlob = RNFetchBlob.fs.writeStream(
        StorageBase.STORAGE_DIR.tmp + '/' + tmpFile,
        encoding
    );

    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<FileCreation> = PromiseUtils.createTrackingPromise();

    // This function may look a little strange - but that is because the platform-independent
    // behavior choice for the write method, based on node.js write stream behavior, was that
    // write() should return undefined immediately and successes and errors are reported through
    // the stream as a whole. What is unique for this platform and the react-native-fetch-blob
    // module in particular is that the only operation that can create errors for that global
    // stream error handler is this write() operation.
    const writeFn = (data: string | Array<number>): void => {
        // We have to return "undefined". We have to deal with the asynchronous errors in here.
        // The RNFB write() function throws an error if it gets the wrong encoding or chunk type
        stream.write(data)
        .catch((err: Error) => {
            // Several catch() statements because we want the steps to run independent of
            // whether the others succeeded or not, and because we only report the primary error.
            stream.close()
            .catch(ignore => undefined)
            .then(() => RNFetchBlob.fs.unlink(StorageBase.STORAGE_DIR.tmp + '/' + tmpFile))
            .catch(ignore => undefined)
            .then(() => {
                // Send the notifications only now after cleanup
                err.stack += (new Error()).stack;
                streamTracker.reject(err);
            });
        });
    };

    const cancelFn = async (): Promise<void> => {
        // Different points of view: For 3rd party listeners on the stream promise follow-up
        // errors don't matter, for them the cancellation of the stream itself is the error.
        streamTracker.reject(new Error('Write stream was canceled'));

        try {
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
                hash,
                status: exists ?
                    StorageBaseCommon.CREATION_STATUS.EXISTS :
                    StorageBaseCommon.CREATION_STATUS.NEW
            };

            // Tell 3rd party listeners of the stream promise
            streamTracker.resolve(result);

            // Tell caller of end()
            return result;
        } catch (err) {
            err.stack += (new Error()).stack;
            streamTracker.reject(err);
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
                value: streamTracker.promise
            }
        }: Object)
    );
}

/**
 * **This method is available on node.js only**
 *
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @static
 * @param {stream$Readable} readStream
 * @returns {Promise<FileCreation>} A promise with the result of the object creation
 */
export const storeNodeJSReadStream = undefined;
