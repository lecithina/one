/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/no-unsafe-call */

/**
 * @private
 * @module
 */

// @ts-ignore
import {default as RNFetchBlob} from 'react-native-fetch-blob';

import {createError} from '../errors';
import type {BLOB, CLOB, HashTypes} from '../recipes';
import type {FileCreation} from '../storage';
import type {SimpleReadStream, SimpleWriteStream} from '../storage-base-common';
import {createTempFileName, CREATION_STATUS} from '../storage-base-common';
import type {AnyFunction} from '../util/function';
import {createEventSource} from '../util/one-event-source';
import {createTrackingPromise} from '../util/promise';
import type {SHA256Hash} from '../util/type-checks';
import {getStorageDirForFileType} from './storage-base';

const {exists: fileExists, hash: createHash, mv, readStream, writeStream, unlink} = RNFetchBlob.fs;

// import {createMessageBus} from '../message-bus'
// const MessageBus = createMessageBus('react-native/storage-streams');

/**
 * Platform feature detection: This flag can is queried by chum-importers sendGetBlobRequest
 * function. When it exists and is true requests can are made for base64 streams when BLOBs are
 * requested. The purpose is to save the React Native chum client, which likely is a mobile
 * system, from doing expensive conversions, which if the other side is a server is better done
 * on the sending side.
 * @static
 * @type {boolean}
 */
export const USE_BASE64 = true;

// OVERLOADS to help set the "on('data')" event data type to either "string" or "ArrayBuffer",
// depending on the value of "encoding"
export function createFileReadStream(hash: SHA256Hash<HashTypes>): SimpleReadStream<undefined>;
export function createFileReadStream(
    hash: SHA256Hash<HashTypes>,
    encoding: undefined
): SimpleReadStream<undefined>;
export function createFileReadStream(
    hash: SHA256Hash<HashTypes>,
    encoding: 'base64'
): SimpleReadStream<'base64'>;
export function createFileReadStream(
    hash: SHA256Hash<HashTypes>,
    encoding: 'utf8'
): SimpleReadStream<'utf8'>;
export function createFileReadStream(
    hash: SHA256Hash<HashTypes>,
    encoding?: undefined | 'base64' | 'utf8'
): SimpleReadStream;

/**
 * **Note:** react-native-fetch-blob streams don't have any flow control: Once started, a new
 * chunk of the given buffer size is read every given number of milliseconds. It only stops if
 * there is an error or when the file is completely read.
 * @static
 * @param {SHA256Hash} hash - Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {('base64'|'utf8')} [encoding] - Use 'utf8' for streams of UTF-8 text files if you want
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
 * @returns {SimpleReadStream} Returns a system-dependent readable stream.
 * @throws {Error} Throws a synchronous `Error` if no filename is given
 * @throws {Error} Rejects with an Error whose name property is set to `FileNotFoundError` if the
 * file cannot be found
 */
export function createFileReadStream(
    hash: SHA256Hash<HashTypes>,
    encoding?: undefined | 'base64' | 'utf8' // This platform has no true binary streams
): SimpleReadStream {
    if (hash === undefined) {
        throw createError('SST-CR1');
    }

    // The function throws an error if it gets no or a wrong encoding
    const stream: any = readStream(
        getStorageDirForFileType('objects') + '/' + hash,
        encoding,
        // Fixed reading rate formula: BufferSize * (1000 / milliseconds)
        // 64 kB * (1000/10) = 6,480 kB/s = 6,25 MB/s
        // Stream can be paused via stream.pause() if rate is too high
        65536, // 64 kByte chunks
        10 // Read chunk size data every ... milliseconds
    );

    const streamTracker = createTrackingPromise<void>();
    const onDataEvents = createEventSource<string | ArrayBuffer>();

    // Stream starts in the next event loop iteration as soon as the first (and only) event
    // handler is subscribed
    onDataEvents.onListenerChange = (_oldSize: number, newSize: number): void => {
        if (newSize !== 1) {
            stream.onData(null);
        }

        if (newSize > 1) {
            throw createError('SST-CR2');
        }

        if (newSize === 0) {
            return;
        }

        stream.onData(onDataEvents.dispatch);
        stream.open();
    };

    stream.onError((err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT') {
            createError('SST-CR3', {name: 'FileNotFoundError', filename: hash, type: 'objects'});
        } else {
            streamTracker.reject(createError('SST-CR4', err));
        }
    });

    stream.onEnd(() => {
        streamTracker.resolve();
    });

    return {
        encoding,
        onData: onDataEvents.consumer,
        pause: () => {
            stream.pause();
        },
        resume: () => {
            stream.resume();
        },
        cancel: () => {
            stream.close();
        },
        promise: streamTracker.promise
    };
}

export function createFileWriteStream(): SimpleWriteStream<undefined>;
export function createFileWriteStream(encoding: undefined): SimpleWriteStream<undefined>;
export function createFileWriteStream(encoding: 'base64'): SimpleWriteStream<'base64'>;
export function createFileWriteStream(encoding: 'utf8'): SimpleWriteStream<'utf8'>;
export function createFileWriteStream(encoding?: undefined | 'base64' | 'utf8'): SimpleWriteStream;

/**
 * This method should not be called directly except for through the Plan, which wraps it to
 * intercept the result (error or success) to put it into the PlanEnd object logging the Plan's
 * file-creating actions.
 *
 * Have a look at the description of the {@link SimpleWriteStream} object returned by the method
 * for coding style information (purpose of "promise" property, for example).
 * @static
 * @param {('base64'|'utf8')} encoding - 'base64' for binary (buffer as input), 'utf8'
 * for UTF-8 string streams. If undefined on this particular platform "ascii" is used, which is
 * an extremely inefficient type number[] that has to be constructed byte by byte. This is
 * due to React Native not supporting the transport of real buffers (areas of memory as-is)
 * across the Javascript-Android/iOS native bridge.
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
export function createFileWriteStream<E extends undefined | 'base64' | 'utf8'>(
    encoding?: E
): SimpleWriteStream<E> {
    if (encoding === undefined) {
        throw createError('encoding is undefined: ReactNative platform has no binary streams');
    }

    // Generate a random name for the temporary file by creating a random number sequence of
    // bytes and converting it to a hex string (string length will be twice the number of
    // bytes).
    const tmpFile = createTempFileName();

    // In react-native-fetch-blob write-stream object creation is asynchronous
    // https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API
    // RNFetchBlobReadStream
    const stream: typeof RNFetchBlob = writeStream(
        getStorageDirForFileType('tmp') + '/' + tmpFile,
        encoding
    );

    // Create a passive "tracking promise" (see creation function for explanation)
    const streamTracker = createTrackingPromise<FileCreation<E extends 'utf8' ? CLOB : BLOB>>();

    /**
     * This function may look a little strange - but that is because the platform-independent
     * behavior choice for the write method, based on node.js write-stream behavior, was that
     * write() should return undefined immediately and successes and errors are reported through
     * the stream as a whole. What is unique for this platform and the react-native-fetch-blob
     * module in particular is that the only operation that can create errors for that global
     * stream error handler is this write() operation.
     * @param {string|number[]} data
     * @returns {undefined}
     */
    function writeFn(data: string | number[]): void {
        // We have to return "undefined". We have to deal with the asynchronous errors in here.
        // The RNFB write() function throws an error if it gets the wrong encoding or chunk type
        stream.write(data).catch((err: Error) => {
            // Several catch() statements because we want the steps to run independent of
            // whether the others succeeded or not, and because we only report the primary error.
            stream
                .close()
                .catch((ignore: any) => undefined)
                .then(() => unlink(getStorageDirForFileType('tmp') + '/' + tmpFile))
                .catch((ignore: any) => undefined)
                .then(() => {
                    // Send the notifications only now after cleanup
                    streamTracker.reject(createError('SST-CW4', err));
                });
        });
    }

    async function cancelFn(): Promise<void> {
        // Different points of view: For 3rd party listeners on the stream promise follow-up
        // errors don't matter, for them the cancellation of the stream itself is the error.
        streamTracker.reject(createError('SST-CAN'));

        // Orderly end: Just finish with whatever we got thus far and then remove the temporary
        // stream file
        await stream.close();

        await unlink(getStorageDirForFileType('tmp') + '/' + tmpFile);
    }

    async function endFn(): Promise<FileCreation<E extends 'utf8' ? CLOB : BLOB>> {
        try {
            await stream.close();

            const hash = await createHash(
                getStorageDirForFileType('tmp') + '/' + tmpFile,
                'sha256'
            );

            // The RNFetchBlob.fs.mv command is unreliable as far as errors go, and since we rely
            // on being able to tell if a destination file (SHA-256 hash) already exists we add
            // this check
            const exists = await fileExists(getStorageDirForFileType('objects') + '/' + hash);

            if (exists) {
                await unlink(getStorageDirForFileType('tmp') + '/' + tmpFile);
            } else {
                await mv(
                    getStorageDirForFileType('tmp') + '/' + tmpFile,
                    getStorageDirForFileType('objects') + '/' + hash
                );
            }

            const result: FileCreation<E extends 'utf8' ? CLOB : BLOB> = {
                hash,
                status: exists ? CREATION_STATUS.EXISTS : CREATION_STATUS.NEW
            };

            // Tell 3rd party listeners of the stream promise
            streamTracker.resolve(result);

            // Tell caller of end()
            return result;
        } catch (err) {
            streamTracker.reject(err);
            throw err;
        }
    }

    return {
        // TODO RN platform does not support ArrayBuffer, but has number[]
        write: writeFn as AnyFunction,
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
