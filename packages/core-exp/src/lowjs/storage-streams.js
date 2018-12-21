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

import type {FileCreation, ObjectCreationStatus} from '../storage.js';
import type {SimpleReadStream, SimpleWriteStream} from '../storage-base-common.js';
import type {TrackingPromiseObj} from '../util/promise.js';
import type {Null} from '../type-checks.js';

import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';

import * as PromiseUtils from '../util/promise.js';
import * as StorageBase from './storage-base.js';
import * as StorageBaseDeleteFile from './storage-base-delete-file.js';
import * as StorageBaseCommon from '../storage-base-common.js';

/**
 * Platform feature detection: This flag can is queried by chum-importers sendGetBlobRequest
 * function. When it exists and is true requests can are made for base64 streams when BLOBs are
 * requested. Unlike React Native node.js can handle binary data so this flag is unused here.
 * @type {boolean=}
 */
export const USE_BASE64 = undefined;

/**
 * Promisified version of node.js file rename method. This "rename" refuses to replace an
 * already existing file - which is to support higher level code in recognizing that an object
 * already exists. That prevents "new object" events, which usually lead to actions like adding
 * the new object to one or more maps, and all that work is not necessary if a file with the
 * same hash and therefore the same contents already exists.
 * @private
 * @param {string} oldName Old filename
 * @param {string} newName New filename
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type creation
 * status string (new, exists)
 */
function moveFromTempToObjectSpace (
    oldName: string,
    newName: string
): Promise<ObjectCreationStatus> {
    return new Promise((resolve, reject) => {
        // Thrown inside the promise because this could legitimately happen outside of development.
        if (oldName === undefined || newName === undefined) {
            throw new TypeError('File name is missing (old, new, or both)');
        }

        const oldWithPath: string = path.join(StorageBase.STORAGE_DIR.tmp, oldName);
        const newWithPath: string = path.join(StorageBase.STORAGE_DIR.objects, newName);

        // If renaming fails because the file already exists we delete the temporary file. The
        // context is the fact that ONE stores files under the SHA-256 of their contents, so if
        // something already exists we conclude the exact same file already exists, and there
        // is therefore no point in keeping the old one around.
        fs.stat(newWithPath, (err: ?ErrnoError, stats: fs.Stats) => {
            if (err && err.code === 'ENOENT') {
                // "No such file or directory" - perfect, go ahead.
                fs.rename(oldWithPath, newWithPath, (err: ?ErrnoError) => {
                    if (err && err.code === 'ENOENT') {
                        reject(
                            StorageBaseCommon.decorateAsFileNotFoundError(
                                new Error(),
                                oldName,
                                'tmp'
                            )
                        );
                    } else if (err) {
                        reject(err);
                    } else {
                        resolve(StorageBaseCommon.CREATION_STATUS.NEW);
                    }
                });
            } else if (err) {
                err.stack += (new Error()).stack;
                reject(err);
            } else if (stats.isFile()) {
                // The target file already exists (and we assume it is the exact same contents)
                fs.unlink(oldWithPath, (err: ?ErrnoError) => {
                    if (err && err.code === 'ENOENT') {
                        // The file we were supposed to rename no longer exists. While this is
                        // seemingly okay since the target already exists so that it seems we've
                        // got what we wanted the disappearance of the file is unexpected.
                        reject(
                            StorageBaseCommon.decorateAsFileNotFoundError(
                                new Error(),
                                oldName,
                                'tmp'
                            )
                        );
                    } else if (err) {
                        err.stack += (new Error()).stack;
                        reject(err);
                    } else {
                        resolve(StorageBaseCommon.CREATION_STATUS.EXISTS);
                    }
                });
            }
        });
    });
}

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
 * For BLOBSs:
 * - undefined: binary stream (ArrayBuffer)
 * - 'base64': base64 encoded binary stream
 *
 * For ONE objects and CLOBs:
 * - 'utf8': UTF-8 string stream of UTF-8 contents
 *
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

    // node.js default highWaterMark of 64 kb; autoClose default: true
    const stream: fs.ReadStream = fs.createReadStream(
        path.join(StorageBase.STORAGE_DIR.objects, hash),
        {encoding}
    );

    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<void> = PromiseUtils.createTrackingPromise();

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
                        // Without the "const" declaration Flow fears "fn" might be null
                        // when invoked from the callback.
                        const FN = fn;

                        // Remove any existing listeners: The higher-level context of how we
                        // advertise "ondata" requires that there can only be one function, or null.
                        stream.removeAllListeners('data');

                        // SPECIAL TREATMENT for the last chunk of binary buffer chunks is the
                        // reason for this if(), otherwise this would be a one-line statement
                        if (encoding) {
                            stream.on('data', FN);
                        } else {
                            // Our normalized simple stream API promises an ArrayBuffer object
                            // https://nodejs.org/dist/latest-v8.x/docs/api/buffer.html#buffer_buf_buffer
                            stream.on('data', (data: Buffer) => {
                                // The last chunk does not use the full buffer size. slice()
                                // creates a copy, that's why we only do this when necessary.
                                if (data.byteOffset !== 0 || data.length < data.buffer.byteLength) {
                                    FN(
                                        data.buffer.slice(
                                            data.byteOffset,
                                            data.byteOffset + data.length
                                        )
                                    );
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
                    // $FlowIssue - https://github.com/facebook/flow/issues/4999
                    stream.destroy(new Error('Cancel streams'));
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

    // No need to close the underlying platform stream since "autoClose" is true by default
    stream.on('error', (err: ErrnoError) => {
        if (err.code === 'ENOENT') {
            streamTracker.reject(
                StorageBaseCommon.decorateAsFileNotFoundError(new Error(), hash, 'objects')
            );
        } else {
            err.stack += (new Error()).stack;
            streamTracker.reject(err);
        }
    });

    stream.on('close', (): void => {
        streamTracker.reject(new Error('Stream canceled'));
    });

    stream.on('end', (): void => {
        streamTracker.resolve();
    });

    return API;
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
    // Generate a random name for the temporary file by creating a random number sequence of
    // bytes and converting it to a hex string (string length will be twice the number of
    // bytes).
    const tmpFile: string = StorageBaseCommon.createTempFileName();

    // By definition ONE saves everything using the crypto-hash over the entire buffer (or
    // string) as identifier. Which crypto hash function is used does not matter as long as
    // it is consistent.
    const cryptoHashObj: crypto$Hash = crypto.createHash('sha256');

    const stream: fs.WriteStream = fs.createWriteStream(
        path.join(StorageBase.STORAGE_DIR.tmp, tmpFile),
        {encoding}
    );

    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker: TrackingPromiseObj<FileCreation> = PromiseUtils.createTrackingPromise();

    // Prevent "Unhandled promise rejection" errors if the "promise" API property is not used
    streamTracker.promise.catch(ignore => undefined);

    const writeFn = (data: string | ArrayBuffer): void => {
        let buf: Buffer;

        if (typeof data === 'string') {
            // This is a UTF-8 text file or a base64 encoded binary chunk
            if (encoding === undefined) {
                cancelFn().catch(ignore => undefined);
                return streamTracker.reject(
                    new Error(
                        'Received string chunk with encoding=undefined: ' +
                        'Use "utf8" encoding for UTF-8 streams and "base64" for ' +
                        'binary streams if chunks are strings'
                    )
                );
            }

            buf = Buffer.from(data, encoding);
        } else {
            if (encoding !== undefined) {
                cancelFn().catch(ignore => undefined);
                return streamTracker.reject(
                    new Error(
                        `Writing to binary file with encoding="${String(encoding)}": ` +
                        'Use no encoding (undefined) if chunks are ArrayBuffers'
                    )
                );
            }

            buf = Buffer.from(data);
        }

        cryptoHashObj.update(buf);

        stream.write(buf);
    };

    const cancelFn = (): Promise<void> => {
        // Different points of view: For 3rd party listeners on the stream promise follow-up
        // errors don't matter, for them the cancellation of the stream itself is the error.
        streamTracker.reject(new Error('Write stream was canceled'));

        return new Promise((resolve, reject) => {
            // This 'error' handler only is for the end() command. streamPromiseHooks.reject()
            // already is called in the outer 'error' handler which remains active.
            stream.once('error', (err: Error) => {
                err.stack += (new Error()).stack;
                reject(err);
            });

            // Orderly end: Just finish with whatever we got thus far and then remove the
            // temporary stream file
            stream.end((): void => {
                StorageBaseDeleteFile.deleteFile(tmpFile, 'tmp')
                .then(() => resolve())
                .catch((err: Error) => {
                    err.stack += (new Error()).stack;
                    reject(err);
                });
            });
        });
    };

    const endFn = (): Promise<FileCreation> => {
        return new Promise((resolve, reject) => {
            // This 'error' handler only is for the stream.end() command.
            // streamPromiseHooks.reject() already is called in the global 'error' handler which
            // remains active.
            stream.once('error', (err: Error): void => {
                err.stack += (new Error()).stack;
                reject(err);
            });

            stream.once('finish', (): void => {
                const hash: SHA256Hash = ((cryptoHashObj.digest('hex'): any): SHA256Hash);

                moveFromTempToObjectSpace(tmpFile, hash)
                .then((status: ObjectCreationStatus) => {
                    const result: FileCreation = {
                        hash,
                        status
                    };

                    // Tell 3rd party listeners of the stream promise
                    streamTracker.resolve(result);

                    // Tell caller of end()
                    resolve(result);
                })
                .catch((err: Error) => {
                    err.stack += (new Error()).stack;
                    streamTracker.reject(err);
                    reject(err);
                });
            });

            stream.end();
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

    stream.once('error', (err: Error): void => {
        // According to node.js 8.x API docs at
        // https://nodejs.org/dist/latest-v8.x/docs/api/stream.html#stream_event_error
        // > "The stream is not closed when the 'error' event is emitted."

        // destroy() is new since v8, and close() has been removed from the documentation. At
        // least right now (v8) destroy() calls close(), but we use the newer function.
        // Also see comment at https://github.com/nodejs/node/issues/2006#issuecomment-314070986

        // $FlowIssue - It does not know destroy() (are you kidding me?)
        stream.destroy();

        // Remove the temporary file and ignore errors occurring during that step - that error
        // would be secondary to the one we are already dealing with
        StorageBaseDeleteFile
        .deleteFile(tmpFile, 'tmp')
        .catch(ignore => undefined)
        .then((): void => {
            err.stack += (new Error()).stack;
            streamTracker.reject(err);
        });
    });

    return API;
}

/**
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @static
 * @param {stream$Readable} readStream
 * @returns {Promise<FileCreation>} A promise with the result of the object creation
 */
export function storeNodeJSReadStream (
    readStream: stream$Readable
): Promise<FileCreation> {
    return new Promise((resolve, reject) => {
        // Generate a random name for the temporary file by creating a random number sequence of
        // bytes and converting it to a hex string (string length will be twice the number of
        // bytes).
        const tmpFile: string = StorageBaseCommon.createTempFileName();

        // Since we will only know the name for the blob to be stored after we have fully
        // received it and have its crypto hash we store the stream under a temporary name, to
        // be moved and renamed afterwards.
        const writeStream: fs.WriteStream = fs.createWriteStream(
            path.join(StorageBase.STORAGE_DIR.tmp, tmpFile)
        );

        // By definition ONE saves everything using the crypto-hash over the entire buffer (or
        // string) as identifier. Which crypto hash function is used does not matter as long as
        // it is consistent.
        const cryptoHashObj: crypto$Hash = crypto.createHash('sha256');

        // Each I/O operation can result in an error: the incoming stream, the write stream, and
        // at the end the renaming of the file we have just written.
        writeStream.once('error', (err: ErrnoError) => reject(err));
        // Second error possibility: the stream we read from.
        readStream.once('error', (err: ErrnoError) => reject(err));

        // Now we can determine the crypto-hash name for the blob (file):
        writeStream.once('finish', () => {
            const hash: SHA256Hash = ((cryptoHashObj.digest('hex'): any): SHA256Hash);

            // I saw EPERM errors on MS Windows when the storage area was a directory that is being
            // synced by a background process. Wrapping the operation in PromiseUtils.retry()
            // helped.
            moveFromTempToObjectSpace(tmpFile, hash)
            .then((status: ObjectCreationStatus) => resolve({
                hash,
                status
            }))
            .catch(reject);
        });

        // Create two consumers for the ReadableStream, either one switches the stream to
        // "flowing mode":

        // 1 - Calculate a crypto hash over the stream's data. I could also pipe the stream to
        // the Hash object, but then I need to listen to the 'end' event and use read() and set
        // another outer-scope variable because reading the Hash object anywhere but in the
        // 'end' event handler didn't return anything in my experiments - so overall this more
        // old-fashioned method here is simpler and safer.
        readStream.on('data', (data: Buffer) => cryptoHashObj.update(data));

        // 2 - Pipe it to be written to disk
        readStream.pipe(writeStream);
    });
}
