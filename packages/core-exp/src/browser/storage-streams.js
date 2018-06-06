// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {FileCreation} from '../storage.js';
import type {
    ReadStreamOnDataFn,
    SimpleReadStream,
    SimpleWriteStream
} from '../storage-base-common.js';
import type {TrackingPromiseObj} from '../promise-helpers.js';
import type {Null} from '../type-checks.js';

const base64js = require('base64-js');

const CryptoHelpers = require('./crypto-helpers.js');
// const MessageBus = require('../message-bus.js').create('browser/storage-streams');
const PromiseHelpers = require('../promise-helpers.js');
const StorageBaseCommon = require('../storage-base-common.js');
const StorageBase = require('./storage-base.js');
const TypeChecks = require('../type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isString = TypeChecks.isString;

const getDbInstance = require('./storage-base.js').getDbInstance;

const BLOB_STORAGE_TYPE = 'objects';

/**
 * @param {ArrayBuffer} buf
 * @returns {Promise<SHA256Hash>}
 */
const createSHA256ofArrayBuffer = async function (buf: ArrayBuffer): Promise<SHA256Hash> {
    // See https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest
    // $FlowIssue - does not know "crypto" - https://github.com/facebook/flow/issues/5019
    const hashBuffer: ArrayBuffer = await crypto.subtle.digest('SHA-256', buf);

    const hashArray: Uint8Array = new Uint8Array(hashBuffer);

    // Flow type cast: The resulting string is "SHA256Hash" because the length of "hashArray" is 32
    return (
        (
            hashArray.reduce(
                (prev: string, curr: number): string => prev + ('0' + curr.toString(16)).slice(-2),
                ''
            ): any
        ): SHA256Hash
    );
};

/**
 * Same as browser/storage-base-js method readUTF8TextFile() but for objects saved as ArrayBuffer.
 * Other platforms use real streams, from IndexedDB we can only get the entire object all at once.
 *
 * NOTE: This is the same as the readUTF8TextFile() function in storage-base, except that that
 * function was given a string type check. This is to avoid surprise when that function suddenly
 * returns an ArrayBuffer, and to keep the behavior of that function in line with how it behaves
 * on the other platforms.
 *
 * On the other platforms any UTF-8 file can also be streamed, and any file is a "binary file"
 * including UTF-8 encoded text files. To recreate that behavior we have to work around the fact
 * that we have two types of stored objects, and that one cannot be read as if it where the
 * other even by accident.
 *
 * @param {string} filename
 * @returns {Promise.<string|ArrayBuffer>}
 */
const readStringOrBuffer = function (filename: string): Promise<string | ArrayBuffer> {
    return new Promise((resolve, reject): void => {
        const transaction: IDBTransaction = getDbInstance().transaction(BLOB_STORAGE_TYPE);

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
            } else {
                // For a read task we can resolve from the request's success handler, no need to
                // wait for the transaction's "oncomplete" handler.
                resolve(request.result);
            }
        };
    });
};

/**
 * Base64 encode a UTF8 string. This function is not for binary data encoded as base64!
 * {@link https://developer.mozilla.org/en-US/docs/Web/API/WindowBase64/Base64_encoding_and_decoding#The_Unicode_Problem}
 * @param {string} str UTF8 string
 * @returns {string}
 */
const b64EncodeUnicode = function (str: string): string {
    // First we use encodeURIComponent to get percent-encoded UTF-8,
    // then we convert the percent encodings into raw bytes which
    // can be fed into btoa.
    return btoa(
        encodeURIComponent(str).replace(
            /%([0-9A-F]{2})/g,
            (match: string, p1: string): string => String.fromCharCode(parseInt(p1, 16))
        )
    );
};

/**
 * Base64 decode to get back the original UTF8 string. This function is not for binary data
 * encoded as base64!
 * {@link https://developer.mozilla.org/en-US/docs/Web/API/WindowBase64/Base64_encoding_and_decoding#The_Unicode_Problem}
 * @param {string} str Base64 encoded string representing a UTF8 string
 * @returns {string}
 */
const b64DecodeUnicode = function (str: string): string {
    // Going backwards: from byte-stream, to percent-encoding, to original string.
    return decodeURIComponent(
        atob(str)
        .split('')
        .map((c: string): string => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
};

/**
 * Platform feature detection: This flag can is queried by chum-importers sendGetBlobRequest
 * function. When it exists and is true requests can are made for base64 streams when BLOBs are
 * requested. Unlike React Native browsers can handle binary data so this flag is unused here.
 * @type {boolean=}
 */
module.exports.USE_BASE64 = undefined;

/**
 * @param {SHA256Hash} hash Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {('base64'|'utf8)} [encoding] Use 'utf8' for streams of UTF-8 text files if you want
 * them streamed as UTF-8 (otherwise they are just treated as binary streams). Everything else is
 * treated as "binary" and can be streamed as pure binary stream (ArrayBuffer, leave this
 * parameter undefined), or as base64 encoded binary stream (the React Native platform does not
 * support getting binary data across the native-to-Javascript bridge and requires all binary
 * data to be base64 encoded).
 *
 * For BLOBs, files saved as `ArrayBuffer`:
 * - undefined: binary stream (ArrayBuffer)
 * - 'base64': base64 encoded binary stream (string, JSON)
 *
 * For ONE objects and CLOBs, files saved as `string`:
 * - 'utf8': UTF-8 string stream of UTF-8 contents
 *
 * Special on the browser platform: The files are stored as `string` or `ArrayBuffer` respectively
 * instead of as files. That means the chosen encoding has to match the file format!
 *
 * ENCODING ERROR CONDITIONS: This is why this platform has unique error conditions. On node.js
 * you could deliver a UTF-8 file as binary (buffer), on React Native as base64 encoded binary.
 * On the browser we insist they are only sent with "utf8" encoding to avoid conversions.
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

    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<void> = PromiseHelpers.createTrackingPromise();

    // Prevent "Unhandled promise rejection" errors if the "promise" API property is not used
    streamTracker.promise.catch(ignore => undefined);

    let ondataFn: Null<ReadStreamOnDataFn> = null;

    const emitChunk = async (fn: (data: string | ArrayBuffer) => mixed): Promise<void> => {
        try {
            const chunk: string | ArrayBuffer = await readStringOrBuffer(hash);

            if (typeof chunk === 'string') {
                if (encoding === undefined)
                fn(encoding === 'base64' ? b64EncodeUnicode(chunk) : chunk);
            } else {  // ArrayBuffer
                fn(encoding === 'base64' ? base64js.fromByteArray(chunk) : chunk);
            }

            streamTracker.resolve();
        } catch (err) {
            streamTracker.reject(err);
        }
    };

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
                // The "listeners" array has 0 or 1 entry, we don't allow more
                get: () => ondataFn,
                // This property needs a setter because having an event listener for the "data"
                // event triggers "flow mode" in node.js streams, which means the underlying
                // node.js ReadStream would send data but we don't have a callback to send the
                // data to. That is why a setting of "null" also pauses the stream.
                set: (fn: Null<(data: string | ArrayBuffer) => void>) => {
                    if (typeof fn === 'function') {
                        ondataFn = fn;
                        // DECOUPLE
                        setTimeout(emitChunk, 0, fn);
                    } else {
                        ondataFn = null;
                    }
                }
            }: Object),
            pause: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => undefined
            },
            resume: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => undefined
            },
            cancel: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => undefined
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
 * @param {Array.<ArrayBuffer>} buffers
 * @returns {ArrayBuffer}
 */
const concatenateBuffers = function (...buffers: Array<ArrayBuffer>): ArrayBuffer {
    let totalLength = 0;

    for (const arr of buffers) {
        totalLength += arr.byteLength;
    }

    const newBuffer = new Uint8Array(totalLength);
    let offset = 0;

    for (const arr of buffers) {
        newBuffer.set(new Uint8Array(arr), offset);
        offset += arr.byteLength;
    }

    return newBuffer.buffer;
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
    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<FileCreation> = PromiseHelpers.createTrackingPromise();

    // Prevent "Unhandled promise rejection" errors if the "promise" API property is not used
    streamTracker.promise.catch(ignore => undefined);

    const chunks: Array<string | ArrayBuffer> = [];

    const writeFn = (data: string | ArrayBuffer): void => {
        if (chunks.length > 0 && typeof chunks[0] !== typeof data) {
            throw new Error(`First chunk was ${typeof chunks[0]} but new chunk is ${typeof data}`);
        }

        if (isString(data)) {
            chunks.push(
                encoding === 'utf8' ? data : base64js.toByteArray(data)
            );
        }

    };

    const cancelFn = (): Promise<void> => {
        streamTracker.reject(new Error('Write stream was canceled'));
        return Promise.resolve();
    };

    const endFn = (): Promise<FileCreation> => {
        if (chunks.length === 0) {
            throw new Error('No data was received, no file was created');
        }

        // hash => write => return FileCreation
        (
            isString(chunks[0]) ?
                CryptoHelpers.createCryptoHash(tmpFileContents) :
                createSHA256ofArrayBuffer(tmpFileContents)
        )
        .then(
            // TYPE HACK: IndexedDB's add() method does not care about the type so we use the
            // UTF8 function for storing ArrayBuffer content
            (hash: SHA256Hash) => StorageBase.writeUTF8TextFile((tmpFileContents: any), hash)
        );

        // tmpFileContents = null;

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
