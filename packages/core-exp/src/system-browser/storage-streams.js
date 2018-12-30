// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

// import type {MessageBusObj} from '../message-bus.js';
import type {AnyObject, Null} from '../core-types.js';
import type {FileCreation, FileCreationStatus} from '../storage.js';
import type {
    ReadStreamOnDataFn,
    SimpleReadStream,
    SimpleWriteStream
} from '../storage-base-common.js';
import type {TrackingPromiseObj} from '../util/promise.js';

// import * as Base64 from 'base64-js';
import {
    fromByteArray as fromByteArrayToBase64,
    toByteArray as toByteArrayFromBase64
} from 'base64-js';
import {createCryptoHash} from './crypto-helpers.js';
import {createTrackingPromise} from '../util/promise.js';
import {decorateAsFileNotFoundError} from '../storage-base-common.js';
import {isString} from '../util/type-checks.js';
import {getDbInstance, writeUTF8TextFile} from './storage-base.js';
// import {create as createMB} from '../message-bus.js';

// const MessageBus: MessageBusObj = createMB('browser/storage-streams');

const BLOB_STORAGE_TYPE = 'objects';

/**
 * @private
 * @param {ArrayBuffer} buf
 * @returns {Promise<SHA256Hash>}
 */
async function createSHA256ofArrayBuffer (buf: ArrayBuffer): Promise<SHA256Hash> {
    // See https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest
    // $FlowIssue - does not know "crypto" - https://github.com/facebook/flow/issues/5019
    const hashBuffer: ArrayBuffer = await crypto.subtle.digest('SHA-256', buf);

    const hashArray: Uint8Array = new Uint8Array(hashBuffer);

    // Flow type cast: The resulting string is "SHA256Hash" because the length of "hashArray" is 32
    return ((
            hashArray.reduce(
                (prev: string, curr: number): string => prev + ('0' + curr.toString(16)).slice(-2),
                ''
            ): any): SHA256Hash
    );
}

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
 * @private
 * @param {string} filename
 * @returns {Promise<string|ArrayBuffer>}
 */
function readStringOrBuffer (filename: string): Promise<string | ArrayBuffer> {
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
                reject(
                    decorateAsFileNotFoundError(
                        new Error(),
                        filename,
                        BLOB_STORAGE_TYPE
                    )
                );
            } else {
                // For a read task we can resolve from the request's success handler, no need to
                // wait for the transaction's "oncomplete" handler.
                resolve(request.result);
            }
        };
    });
}

/**
 * Platform feature detection: This flag can is queried by chum-importers sendGetBlobRequest
 * function. When it exists and is true requests can are made for base64 streams when BLOBs are
 * requested. Unlike React Native browsers can handle binary data so this flag is unused here.
 * @static
 * @type {boolean=}
 */
export const USE_BASE64 = undefined;

/**
 * @static
 * @param {SHA256Hash} hash Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {('base64'|'utf8')} [encoding] Use 'utf8' for streams of UTF-8 text files if you want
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
 * @static
 * @returns {SimpleReadStream} Returns a simple platform-independent readable stream.
 * @throws {TypeError} Throws a synchronous `TypeError` if no filename is given
 * @throws {Error} Rejects with an Error whose name property is set to `FileNotFoundError` if the
 * file cannot be found
 */
export function createFileReadStream (
    hash: SHA256Hash,
    encoding?: 'base64' | 'utf8'
): SimpleReadStream {
    // Thrown inside the promise because this could legitimately happen outside of development.
    if (hash === undefined) {
        throw new TypeError('No filename given');
    }

    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<void> = createTrackingPromise();

    // Prevent "Unhandled promise rejection" errors if the "promise" API property is not used
    streamTracker.promise.catch(ignore => undefined);

    let ondataFn: Null<ReadStreamOnDataFn> = null;

    const emitFileInSingleChunk = async (fn: (data: string | ArrayBuffer) => mixed): Promise<void> => {
        try {
            const chunk: string | ArrayBuffer = await readStringOrBuffer(hash);

            if (typeof chunk === 'string') {
                // This is a text file: it is saved inside IndexedDB as string. By convention we
                // require (UTF-8) text files to always be streamed with "utf8" encoding to
                // accommodate the various quirks of the platforms and to save on conversions
                // that are unnecessary since in ONE the requester knows the type (ONE object,
                // CLOB, BLOB).
                if (encoding !== 'utf8') {
                    streamTracker.reject(
                        new Error(
                            `Requesting UTF-8 file ${hash} with encoding="${String(encoding)}": ` +
                            'Use "utf8" encoding instead'
                        )
                    );
                }

                fn(chunk);
            } else {  // ArrayBuffer
                if (encoding === 'utf8') {
                    streamTracker.reject(
                        new Error(
                            `Requesting binary file ${hash} with encoding="utf8": ` +
                            'Use "base64" or no encoding instead'
                        )
                    );
                }

                fn(
                    encoding === 'base64' ?
                        fromByteArrayToBase64(new Uint8Array(chunk)) :
                        chunk
                );
            }

            setTimeout(streamTracker.resolve, 0);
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
                        setTimeout(emitFileInSingleChunk, 0, fn);
                    } else {
                        ondataFn = null;
                    }
                }
            }: AnyObject),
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
        }: AnyObject)
    );
}

/**
 * @private
 * @param {Array<ArrayBuffer>} buffers MUTATED: The array is emptied to allow garbage
 * collection (if the runtime wants to), so that the contents does not occupy RAM twice when all is
 * done
 * @returns {ArrayBuffer}
 */
function concatenateBuffersAndClearArray (buffers: Array<ArrayBuffer>): ArrayBuffer {
    let totalLength = 0;

    for (const buf of buffers) {
        totalLength += buf.byteLength;
    }

    const newBuffer = new Uint8Array(totalLength);
    let offset = 0;

    let buf: ArrayBuffer;

    // noinspection AssignmentResultUsedJS
    while ((buf = buffers.shift()) !== undefined) {
        newBuffer.set(new Uint8Array(buf), offset);
        offset += buf.byteLength;
    }

    return newBuffer.buffer;
}

/**
 * This method should not be called directly except for through the Plan, which wraps it to
 * intercept the result (error or success) to put it into the PlanEnd object logging the Plan's
 * file-creating actions.
 *
 * Have a look at the description of the {@link SimpleWriteStream} object returned by the method
 * for coding style information (purpose of "promise" property, for example).
 * @static
 * @param {('base64'|'utf8')} [encoding] 'utf8' for text file streams or 'base64' for base64
 * encoded string streams, `undefined` for binary streams
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
export function createFileWriteStream (encoding?: 'base64' | 'utf8'): SimpleWriteStream {
    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<FileCreation> = createTrackingPromise();

    // Since we have no underlying system stream object we have to keep track of the stream's
    // state right here on this level
    let streamEnded: boolean = false;

    // Prevent "Unhandled promise rejection" errors if the "promise" API property is not used
    streamTracker.promise.catch(ignore => undefined);

    const chunks: Array<string | ArrayBuffer> = [];

    const writeFn = (data: string | ArrayBuffer): void => {
        if (streamEnded) {
            const err: Error = new Error('Stream already ended');
            streamTracker.reject(err);
            throw err;
        }

        try {
            if (chunks.length > 0 && typeof chunks[0] !== typeof data) {
                return streamTracker.reject(
                    new Error(`First chunk was ${typeof chunks[0]} but new chunk is ${typeof data}`)
                );
            }

            if (typeof data === 'string') {
                // This is a UTF-8 text file or a base64 encoded binary chunk
                if (encoding === undefined) {
                    streamEnded = true;
                    return streamTracker.reject(
                        new Error(
                            'Received string chunk with encoding=undefined: ' +
                            'Use "utf8" encoding for UTF-8 streams and "base64" for ' +
                            'binary streams if chunks are strings'
                        )
                    );
                }

                chunks.push(
                    encoding === 'base64' ? toByteArrayFromBase64(data) : data
                );
            } else {  // ArrayBuffer
                if (encoding !== undefined) {
                    streamEnded = true;
                    return streamTracker.reject(
                        new Error(
                            `Writing to binary file with encoding="${String(encoding)}": ` +
                            'Use no encoding (undefined) if chunks are ArrayBuffers'
                        )
                    );
                }

                chunks.push(data);
            }
        } catch (err) {
            streamEnded = true;
            // The stream is over, but rethrow to also let the write() as the direct cause fail
            streamTracker.reject(err);
            throw err;
        }
    };

    const cancelFn = (): Promise<void> => {
        streamTracker.reject(new Error('Write stream was canceled'));
        streamEnded = true;
        return Promise.resolve();
    };

    const endFn = async (): Promise<FileCreation> => {
        if (streamEnded) {
            const err: Error = new Error('Stream already ended');
            streamTracker.reject(err);
            throw err;
        }

        // NOTE: Keep this check _after_ the check of streamEnded because below we clear "chunks"
        if (chunks.length === 0) {
            const err: Error = new Error('No data was received, no file was created');
            streamTracker.reject(err);
            throw err;
        }

        let hash: SHA256Hash;
        let status: FileCreationStatus;

        try {
            let totalUTF8File: Null<string>;
            let totalBinaryFile: Null<ArrayBuffer>;

            // ALLOW GC TO RECLAIM SPACE
            // "chunks" as well as the respective variable holding the concatenated file is cleared
            // to enable garbage collection, in case the stream object is kept around by the
            // calling environment preventing GC even after the stream ended. BLOBs may use
            // significant space.

            if (isString(chunks[0])) {
                totalUTF8File = chunks.join();
                chunks.length = 0;
                hash = await createCryptoHash(totalUTF8File);
                status = await writeUTF8TextFile(totalUTF8File, hash);
                totalUTF8File = null;
            } else {
                // "chunks" array is deliberately emptied in the process of concatenating the
                // buffers!
                totalBinaryFile = concatenateBuffersAndClearArray(
                    ((chunks: any): Array<ArrayBuffer>)
                );
                hash = await createSHA256ofArrayBuffer(totalBinaryFile);
                // TYPE HACK: If it weren't for the Flow types that function would not care what it
                // writes. It simply does a add() operation to add the data to the IndexedDB
                // object store.
                status = await writeUTF8TextFile((totalBinaryFile: any), hash);
                totalBinaryFile = null;
            }
        } catch (err) {
            streamEnded = true;
            // The stream is over, but rethrow to also let the write() as the direct cause fail
            streamTracker.reject(err);
            throw err;
        }

        streamEnded = true;

        const result: FileCreation = {
            hash,
            status
        };

        streamTracker.resolve(result);

        return result;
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
        }: AnyObject)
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
