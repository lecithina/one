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

import {
    fromByteArray as fromByteArrayToBase64,
    toByteArray as toByteArrayFromBase64
} from 'base64-js';

import {SHA256Hash} from '@OneCoreTypes';
import {FileCreation, FileCreationStatus} from '../storage';
import {getDbInstance, writeUTF8TextFile} from './storage-base';
import {
    decorateAsFileNotFoundError,
    SimpleReadStream,
    SimpleWriteStream
} from '../storage-base-common';
import {createCryptoHash} from './crypto-helpers';
import {createEventSource, EventSource} from '../util/event-source';
import {createTrackingPromise, TrackingPromiseObj} from '../util/promise';
import {isString} from '../util/type-checks';

const BLOB_STORAGE_TYPE = 'objects';

/**
 * @private
 * @param {ArrayBuffer} buf
 * @returns {Promise<SHA256Hash>}
 */
async function createSHA256ofArrayBuffer (buf: ArrayBuffer): Promise<SHA256Hash> {
    const hashBuffer: ArrayBuffer = await crypto.subtle.digest('SHA-256', buf);
    const hashArray: Uint8Array = new Uint8Array(hashBuffer);

    return hashArray.reduce(
        (prev: string, curr: number): string => prev + ('0' + curr.toString(16)).slice(-2),
        ''
    ) as SHA256Hash;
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

async function emitFileInSingleChunk (
    hash: SHA256Hash,
    encoding: undefined | 'base64' | 'utf8',
    streamTracker: TrackingPromiseObj<void>,
    dispatch: EventSource<string | ArrayBuffer>['dispatch']
): Promise<void> {
    try {
        const chunk = await readStringOrBuffer(hash);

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

            dispatch(chunk);
        } else {  // ArrayBuffer
            if (encoding === 'utf8') {
                streamTracker.reject(
                    new Error(
                        `Requesting binary file ${hash} with encoding="utf8": ` +
                        'Use "base64" or no encoding instead'
                    )
                );
            }

            dispatch(
                encoding === 'base64' ?
                    fromByteArrayToBase64(new Uint8Array(chunk)) :
                    chunk
            );
        }

        setTimeout(streamTracker.resolve, 0);
    } catch (err) {
        streamTracker.reject(err);
    }
}


// OVERLOADS to help set the "on('data')" event data type to either "string" or "ArrayBuffer",
// depending on the value of "encoding"
export function createFileReadStream (
    hash: SHA256Hash,
    encoding?: undefined
): SimpleReadStream<undefined>;
export function createFileReadStream (
    hash: SHA256Hash,
    encoding: 'base64'
): SimpleReadStream<'base64'>;
export function createFileReadStream (
    hash: SHA256Hash,
    encoding: 'utf8'
): SimpleReadStream<'utf8'>;
export function createFileReadStream (
    hash: SHA256Hash,
    encoding?: undefined | 'base64' | 'utf8'
): SimpleReadStream<undefined | 'base64' | 'utf8'>;

/**
 * @static
 * @param {SHA256Hash} hash - Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {('base64'|'utf8')} [encoding] - Use 'utf8' for streams of UTF-8 text files if you want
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
 * @throws {Error} Rejects with an Error whose name property is set to `FileNotFoundError` if the
 * file cannot be found
 */
export function createFileReadStream (
    hash: SHA256Hash,
    encoding?: undefined | 'base64' | 'utf8'
): SimpleReadStream<any> {
    // Thrown inside the promise because this could legitimately happen outside of development.
    if (hash === undefined) {
        throw new TypeError('No filename given');
    }

    const streamTracker: TrackingPromiseObj<void> = createTrackingPromise();

    const onDataEvents: EventSource<string | ArrayBuffer> = createEventSource();

    // Stream starts in the next event loop iteration as soon as the first (and only) event
    // handler is subscribed.
    onDataEvents.onListenerChange = (_oldSize: number, newSize: number): void => {
        // This platform with its single-chunk-emit does not need to stop the stream when the
        // handler is removed. Disallowing more than one handler is  especially necessary for
        // this implementation, because each time a handler is subscribed all current
        // subscribers receive the entire file, and this should definitely only happen once
        // (even if we used chunks). Sorting it out for more than one subscribers is without use
        // case at the moment.
        if (newSize > 1) {
            throw new Error('Only one event listener allowed');
        }

        setTimeout(
            emitFileInSingleChunk,
            0,
            hash,
            encoding,
            streamTracker,
            onDataEvents.dispatch
        );
    };

    return {
        encoding,
        onData: onDataEvents.consumer,
        pause: () => undefined,
        resume: () => undefined,
        cancel: () => undefined,
        promise: streamTracker.promise
    };
}

/**
 * @private
 * @param {ArrayBuffer[]} buffers - MUTATED: The array is emptied to allow garbage collection
 * (if the runtime wants to), so that the contents does not occupy RAM twice when all is done
 * @returns {ArrayBuffer}
 */
function concatenateBuffersAndClearArray (buffers: ArrayBuffer[]): ArrayBuffer {
    let totalLength = 0;

    for (const buf of buffers) {
        totalLength += buf.byteLength;
    }

    const newBuffer = new Uint8Array(totalLength);
    let offset = 0;

    let buf: undefined | ArrayBuffer;

    // noinspection AssignmentResultUsedJS
    while ((buf = buffers.shift()) !== undefined) {
        newBuffer.set(new Uint8Array(buf), offset);
        offset += buf.byteLength;
    }

    return newBuffer.buffer;
}

/**
 * This method should not be called directly except for through the Plan, which wraps it to
 * intercept the result (error or success) to put it into the Plan object logging the Plan's
 * file-creating actions.
 *
 * Have a look at the description of the {@link SimpleWriteStream} object returned by the method
 * for coding style information (purpose of "promise" property, for example).
 * @static
 * @param {('base64'|'utf8')} [encoding] - 'utf8' for text file streams or 'base64' for base64
 * encoded string streams, `undefined` for binary streams
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
export function createFileWriteStream (encoding?: undefined | 'base64' | 'utf8'): SimpleWriteStream {
    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<FileCreation> = createTrackingPromise();

    // Since we have no underlying system stream object we have to keep track of the stream's
    // state right here on this level
    let streamEnded = false;

    const chunks: Array<string | ArrayBuffer> = [];

    const writeFn = (data: string | ArrayBuffer): void => {
        if (streamEnded) {
            const err = new Error('Stream already ended');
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
            const err = new Error('Stream already ended');
            streamTracker.reject(err);
            throw err;
        }

        // NOTE: Keep this check _after_ the check of streamEnded because below we clear "chunks"
        if (chunks.length === 0) {
            const err = new Error('No data was received, no file was created');
            streamTracker.reject(err);
            throw err;
        }

        let hash: SHA256Hash;
        let status: FileCreationStatus;

        try {
            let totalUTF8File: null | string;
            let totalBinaryFile: null | ArrayBuffer;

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
                totalBinaryFile = concatenateBuffersAndClearArray(chunks as ArrayBuffer[]);

                hash = await createSHA256ofArrayBuffer(totalBinaryFile);

                // TYPE HACK: If it weren't for the static types that function would not care
                // what it writes. It simply does a add() operation to add the data to the
                // IndexedDB object store.
                status = await writeUTF8TextFile(totalBinaryFile as any, hash);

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

    return {
        write: writeFn,
        cancel: cancelFn,
        end: endFn,
        promise: streamTracker.promise
    };
}

/**
 * **This method is available on node.js only**
 *
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @static
 * @type {undefined}
 */
export const storeNodeJSReadStream = undefined;
