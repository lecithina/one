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
import type {FileCreationResult, ObjectCreationStatus} from '../storage';
import type {SimpleReadStream, SimpleWriteStream} from '../storage-base-common';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const StorageBase = require('./storage-base.js');
const StorageBaseDeleteFile = require('./storage-base-delete-file.js');
const StorageBaseCommon = require('../storage-base-common.js');

/**
 * Promisified version of node.js file rename method. This "rename" refuses to replace an
 * already existing file - which is to support higher level code in recognizing that an object
 * already exists. That prevents "new object" events, which usually lead to actions like adding
 * the new object to one or more maps, and all that work is not necessary if a file with the
 * same hash and therefore the same contents already exists.
 * @private
 * @param {string} oldName Old filename
 * @param {string} newName New filename
 * @returns {Promise.<ObjectCreationStatus>} A promise resolving with the enum-type creation
 * status string (new, exists)
 */
const moveFromTempToObjectSpace = function (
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
                        reject(new StorageBaseCommon.FileNotFoundError(oldName, 'tmp'));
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
                        reject(new StorageBaseCommon.FileNotFoundError(oldName, 'tmp'));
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
};

/**
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @param {stream$Readable} readStream
 * @returns {Promise.<FileCreationResult>} A promise with the result of the object creation
 */
module.exports.storeNodeJSReadStream = function (
    readStream: stream$Readable
): Promise<FileCreationResult> {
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
            const hash: SHA256Hash = cryptoHashObj.digest('hex');

            // I saw EPERM errors on MS Windows when the storage area was a directory that is being
            // synced by a background process. Wrapping the operation in PromiseHelpers.retry()
            // helped.
            moveFromTempToObjectSpace(tmpFile, hash)
            .then((status: ObjectCreationStatus) => resolve({
                objHash: hash,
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
};

/**
 * @param {SHA256Hash} hash Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {'base64'} [encoding] 'base64' or undefined for binary (buffer based)
 * @returns {SimpleReadStream} Returns a simple platform-independent readable stream.
 */
module.exports.createFileReadStream = function (
    hash: SHA256Hash,
    encoding?: 'base64'
): SimpleReadStream {
    const stream: fs.ReadStream = fs.createReadStream(
        path.join(StorageBase.STORAGE_DIR.objects, hash),
        {encoding}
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
                set: (fn: null | (data: string | ArrayBuffer) => void) => {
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
            close: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    stream.close();
                }
            }
        }
    ): any);  // Flow does not understand Object.create()'s return type

    stream.on('error', (err: Error) => {
        // No need to close since "autoClose" is true by default
        if (API.onerror) {
            err.stack += (new Error()).stack;
            API.onerror(err);
        }
    });

    stream.on('close', () => {
        if (API.onfinished) {
            API.onfinished();
        }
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
 * @param {'base64'} [encoding] 'base64' or undefined for binary (buffer based)
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
module.exports.createFileWriteStream = function (encoding?: 'base64'): SimpleWriteStream {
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

    const writeFn = (data: string | ArrayBuffer): void => {
        let buf: Buffer;

        if (typeof data === 'string') {
            buf = Buffer.from(data, encoding);
        } else {
            buf = Buffer.from(data);
        }

        cryptoHashObj.update(buf);

        stream.write(buf);
    };

    const cancelFn = (): Promise<void> => {
        // Different points of view: For 3rd party listeners on the stream promise follow-up
        // errors don't matter, for them the cancellation of the stream itself is the error.
        streamPromiseHooks.reject(new Error('Write stream was canceled'));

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

    const endFn = (): Promise<FileCreationResult> => {
        return new Promise((resolve, reject) => {
            // This 'error' handler only is for the stream.end() command.
            // streamPromiseHooks.reject() already is called in the global 'error' handler which
            // remains active.
            stream.once('error', (err: Error): void => {
                err.stack += (new Error()).stack;
                reject(err);
            });

            stream.once('finish', (): void => {
                const hash: SHA256Hash = cryptoHashObj.digest('hex');

                moveFromTempToObjectSpace(tmpFile, hash)
                .then((status: ObjectCreationStatus) => {
                    const result: FileCreationResult = {
                        objHash: hash,
                        status
                    };

                    // Tell 3rd party listeners of the stream promise
                    streamPromiseHooks.resolve(result);

                    // Tell caller of end()
                    resolve(result);
                })
                .catch((err: Error) => {
                    err.stack += (new Error()).stack;
                    streamPromiseHooks.reject(err);
                    reject(err);
                });
            });

            stream.end();
        });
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
        .catch(() => undefined)
        .then((): void => {
            err.stack += (new Error()).stack;

            // Tell passive parties, e.g. the Plan, that the stream failed
            streamPromiseHooks.reject(err);

            // Tell the code actually using and controlling the stream
            if (API.onerror) {
                API.onerror(err);
            }
        });
    });

    return API;
};
