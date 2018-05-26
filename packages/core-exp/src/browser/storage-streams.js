// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {FileCreation, ObjectCreationStatus} from '../storage';
import type {SimpleReadStream, SimpleWriteStream} from '../storage-base-common';
import type {TrackingPromiseObj} from '../promise-helpers';
import type {StorageDirTypes} from '../storage-base-common.js';
import type {Null} from '../type-checks';

const CryptoHelpers = require('./crypto-helpers.js');
const MessageBus = require('../message-bus.js').create('react-native/storage-streams');
const PromiseHelpers = require('../promise-helpers.js');
const StorageBaseCommon = require('../storage-base-common.js');
const StorageBase = require('./storage-base.js');
const StorageBaseDeleteFile = require('./storage-base-delete-file.js');
const TypeChecks = require('../type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isFunction = TypeChecks.isFunction;

const BLOB_STORAGE_TYPE = 'objects';

/**
 * Same as browser/storage-base-js method readUTF8TextFile() but for objects saved as ArrayBuffer
 * @param {string} filename
 * @returns {Promise.<ArrayBuffer>}
 */
const readBinary = function (filename: string): Promise<ArrayBuffer> {
    return new Promise((resolve, reject): void => {
        if (StorageBase.db.database === null) {
            throw new Error('DB not initialized - call storage-base\'s init() first');
        }

        const transaction: IDBTransaction = StorageBase.db.database.transaction(BLOB_STORAGE_TYPE);

        transaction.onerror = (): void => reject(transaction.error);

        const objectStore: IDBObjectStore = transaction.objectStore(BLOB_STORAGE_TYPE);
        const request: IDBRequest = objectStore.get(filename);

        request.onerror = (): void => reject(request.error);

        // If "filename" does not exist:
        // See https://www.w3.org/TR/IndexedDB-2/#dom-idbobjectstore-get
        //   "This method produces the same result if a record with the given key doesn't exist
        //    as when a record exists, but has undefined as value."
        // We should not have any "undefined" values for any key in the database.
        request.onsuccess = (): void => {
            if (request.result === undefined) {
                reject(new StorageBaseCommon.FileNotFoundError(filename, BLOB_STORAGE_TYPE));
            } else if (request.result instanceof ArrayBuffer) {
                // For a read task we can resolve from the request's success handler, no need to
                // wait for the transaction's "oncomplete" handler.
                resolve(request.result);
            } else {
                reject(new Error('Requested file is not a BLOB, filename: ' + filename));
            }
        };
    });
};

/**
 * The browser is different from the other platforms because IndexedDB as storage is different
 * from a file system. Unlike on React-Native and on node.js we can use the exact same method
 * that we use to read text files because there is no encoding applied.
 * @param {string} filename
 * @returns {*}
 */
const createBinaryStream = (filename: string): Object => {
    const bufferPromise: Promise<ArrayBuffer> = readBinary(filename);

    bufferPromise
    .then((buffer: ArrayBuffer) => {

    });

    return {
        ondata: () => false,
        onerror: () => false,
        pause: () => false,
        resume: () => false
    };
};

/**
 * Platform feature detection (React-Native binary stream limitation): This flag can be queried by
 * client code and when it exists requests can be made for base64 streams. This is used by
 * chum-importer to request base64 encoded binary streams from the other instance.
 * @type {boolean=}
 */
module.exports.USE_BASE64 = undefined;

/**
 * @param {SHA256Hash} hash Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {('base64'|'utf8)} [encoding] 'utf8' for text file streams or 'base64' for base64
 * encoded string streams, `undefined` for binary streams
 * @returns {SimpleReadStream} Returns a simple platform-independent readable stream.
 * @throws {TypeError} Throws a synchronous `TypeError` if no filename is given
 * @throws {FileNotFoundError} Rejects with `FileNotFoundError` if the file cannot be found
 */
module.exports.createFileReadStream = function (
    hash: SHA256Hash,
    encoding?: 'base64' | 'utf8'
): SimpleReadStream {
    // Thrown inside the promise because this could legitimately happen outside of development.
    if (hash === undefined) {
        throw new TypeError('No filename given');
    }

    // On the browser and the IndexedDB storage this returns whatever was saved for that hash
    // and is not limited to UTF-8
    const stream: Object = createBinaryStream(hash);

    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<void> = PromiseHelpers.createTrackingPromise();

    // Prevent "Unhandled promise rejection" errors if the "promise" API property is not used
    streamTracker.promise.catch(ignore => undefined);

    const API: SimpleReadStream = Object.create(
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
                // The "listeners" array has 0 or 1 entry, we don't allow more
                get: () => stream.listeners('data')[0] || null,
                // This property needs a setter because having an event listener for the "data"
                // event triggers "flow mode" in node.js streams, which means the underlying
                // node.js ReadStream would send data but we don't have a callback to send the
                // data to. That is why a setting of "null" also pauses the stream.
                set: (fn: Null<(data: string | ArrayBuffer) => void>) => {
                    if (typeof fn === 'function') {
                        // Remove any existing listeners: The higher-level context of how we
                        // advertise "ondata" requires that there can only be one function, or null.
                        stream.removeAllListeners('data');

                        // Instead of an "if" inside the event handler we make the time-saving
                        // assumption that the "encoding" parameter allows us to make that
                        // decision only once by selecting one of two event handlers, instead of
                        // each time the data event fires within the handler.
                        if (encoding) {
                            stream.on('data', fn);
                        } else {
                            // Without the "const" declaration Flow fears "fn" might be null
                            // when invoked from the callback.
                            const FN = fn;
                            // Our normalized simple stream API promises an ArrayBuffer object
                            // https://nodejs.org/dist/latest-v8.x/docs/api/buffer.html#buffer_buf_buffer
                            stream.on('data', (data: Buffer) => {
                                if (data.length < data.buffer.byteLength) {
                                    // The last chunk does not use the full buffer size. slice()
                                    // creates a copy, that's why we only do this when necessary.
                                    FN(data.buffer.slice(0, data.length));
                                } else {
                                    FN(data.buffer);
                                }
                            });
                        }

                        stream.resume();
                    } else {
                        stream.removeAllListeners('data');
                        stream.pause();
                    }
                }
            }: Object),
            pause: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    // stream.pause();
                }
            },
            resume: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    // stream.resume();
                }
            },
            cancel: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    // stream.close();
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

    // // No need to close the underlying platform stream since "autoClose" is true by default
    // stream.on('error', (err: ErrnoError) => {
    //     err.stack += (new Error()).stack;
    //
    //     const error = err.code === 'ENOENT' ?
    //         new StorageBaseCommon.FileNotFoundError(hash, 'objects') :
    //         err;
    //
    //     streamTracker.reject(error);
    // });
    //
    // stream.on('close', () => {
    //     streamTracker.resolve();
    // });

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
 * @param {('base64'|'utf8)} [encoding] 'utf8' for text file streams or 'base64' for base64
 * encoded string streams, `undefined` for binary streams
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
module.exports.createFileWriteStream = function (encoding?: 'base64' | 'utf8'): SimpleWriteStream {
    // Generate a random name for the temporary file by creating a random number sequence of
    // bytes and converting it to a hex string (string length will be twice the number of
    // bytes).
    const tmpFile: string = StorageBaseCommon.createTempFileName();

    // By definition ONE saves everything using the crypto-hash over the entire buffer (or
    // string) as identifier. Which crypto hash function is used does not matter as long as
    // it is consistent.
    const stream = {};

    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<FileCreation> = PromiseHelpers.createTrackingPromise();

    // Prevent "Unhandled promise rejection" errors if the "promise" API property is not used
    streamTracker.promise.catch(ignore => undefined);

    const writeFn = (data: string | ArrayBuffer): void => {
        let buf: Buffer;

        if (typeof data === 'string') {
            buf = Buffer.from(data, encoding);
        } else {
            buf = Buffer.from(data);
        }

        // stream.write(buf);
    };

    const cancelFn = (): Promise<void> => {
        // Different points of view: For 3rd party listeners on the stream promise follow-up
        // errors don't matter, for them the cancellation of the stream itself is the error.
        streamTracker.reject(new Error('Write stream was canceled'));

        return new Promise((resolve, reject) => {
            // // This 'error' handler only is for the end() command. streamPromiseHooks.reject()
            // // already is called in the outer 'error' handler which remains active.
            // stream.once('error', (err: Error) => {
            //     err.stack += (new Error()).stack;
            //     reject(err);
            // });
            //
            // // Orderly end: Just finish with whatever we got thus far and then remove the
            // // temporary stream file
            // stream.end((): void => {
            //     // Remove from memory
            // });
        });
    };

    const endFn = (): Promise<FileCreation> => {
        return new Promise((resolve, reject) => {
            // // This 'error' handler only is for the stream.end() command.
            // // streamPromiseHooks.reject() already is called in the global 'error' handler which
            // // remains active.
            // stream.once('error', (err: Error): void => {
            //     err.stack += (new Error()).stack;
            //     reject(err);
            // });
            //
            // stream.once('finish', (): void => {
            //     const hash: SHA256Hash = ((cryptoHashObj.digest('hex'): any): SHA256Hash);
            //
            //     moveFromTempToObjectSpace(tmpFile, hash)
            //     .then((status: ObjectCreationStatus) => {
            //         const result: FileCreation = {
            //             objHash: hash,
            //             status
            //         };
            //
            //         // Tell 3rd party listeners of the stream promise
            //         streamTracker.resolve(result);
            //
            //         // Tell caller of end()
            //         resolve(result);
            //     })
            //     .catch((err: Error) => {
            //         err.stack += (new Error()).stack;
            //         streamTracker.reject(err);
            //         reject(err);
            //     });
            // });
            //
            // stream.end();
        });
    };

    const API: SimpleWriteStream = Object.create(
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

    // stream.once('error', (err: Error): void => {
    //     // According to node.js 8.x API docs at
    //     // https://nodejs.org/dist/latest-v8.x/docs/api/stream.html#stream_event_error
    //     // > "The stream is not closed when the 'error' event is emitted."
    //
    //     // destroy() is new since v8, and close() has been removed from the documentation. At
    //     // least right now (v8) destroy() calls close(), but we use the newer function.
    //     // Also see comment at https://github.com/nodejs/node/issues/2006#issuecomment-314070986
    //
    //     // $FlowIssue - It does not know destroy() (are you kidding me?)
    //     stream.destroy();
    //
    //     // Remove the temporary file and ignore errors occurring during that step - that error
    //     // would be secondary to the one we are already dealing with
    //     StorageBaseDeleteFile
    //     .deleteFile(tmpFile, 'tmp')
    //     .catch(ignore => undefined)
    //     .then((): void => {
    //         err.stack += (new Error()).stack;
    //         streamTracker.reject(err);
    //     });
    // });

    return API;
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
