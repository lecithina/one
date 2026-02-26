/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

import {digest, CryptoDigestAlgorithm} from 'expo-crypto';
import {File, Directory} from 'expo-file-system';
import {Paths} from 'expo-file-system';

import {createError} from '@refinio/one.core/lib/errors.js';
import type {BLOB, CLOB, HashTypes} from '@refinio/one.core/lib/recipes.js';
import type {
    FileCreation,
    FileCreationStatus,
    SimpleReadStream,
    SimpleWriteStream,
    StorageDirTypes
} from '@refinio/one.core/lib/storage-base-common.js';
import {createTempFileName, CREATION_STATUS, STORAGE} from '@refinio/one.core/lib/storage-base-common.js';
import {createEventSource} from '@refinio/one.core/lib/util/one-event-source.js';
import {createTrackingPromise} from '@refinio/one.core/lib/util/promise.js';
import {isString} from '@refinio/one.core/lib/util/type-checks-basic.js';
import type {SHA256Hash} from '@refinio/one.core/lib/util/type-checks.js';
import {deleteFile} from './storage-base-delete-file.js';
import {expoDirectoryFromUri, expoFileFromUri, getStorageDirForFileType, normalizeFilename} from './storage-base.js';
import {getArrayBuffer} from '@refinio/one.core/lib/util/buffer.js';
import { uint8arrayToHexString } from '@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js';

/**
 * Moves a file from temp storage to final location. This "rename" refuses to replace an
 * already existing file - which is to support higher level code in recognizing that an object
 * already exists. That prevents "new object" events, which usually lead to actions like adding
 * the new object to one or more maps, and all that work is not necessary if a file with the
 * same hash and therefore the same contents already exists.
 * @private
 * @param {string} oldName - Old filename
 * @param {string} newName - New filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type creation
 * status string (new, exists)
 */
async function moveFromTempToObjectSpace(
    oldName: string,
    newName: string,
    type: StorageDirTypes = STORAGE.OBJECTS
): Promise<FileCreationStatus> {
    if (oldName === undefined || newName === undefined) {
        throw createError('SST-MV1', {oldName, newName});
    }

    const tmpDir = getStorageDirForFileType(STORAGE.TMP);
    const targetDir = getStorageDirForFileType(type);
    
    // Create Directory objects\
    // TODO: the path already includes the cache/document prefix
    const tempDirectory = new Directory(Paths.cache, tmpDir);
    const targetDirectory = new Directory(Paths.document, targetDir);
    
    // Ensure directories exist
    if (!tempDirectory.exists) {
        tempDirectory.create();
    }
    if (!targetDirectory.exists) {
        targetDirectory.create();
    }
    
    const tempFile = new File(tempDirectory, oldName);
    const targetFile = new File(targetDirectory, newName);

    try {
        // Check if temp file exists
        if (!tempFile.exists) {
            throw createError('SST-MV2', {
                name: 'FileNotFoundError',
                filename: oldName,
                type: STORAGE.TMP
            });
        }

        // Check if target file already exists
        if (targetFile.exists) {
            // The target file already exists (and we assume it is the exact same contents)
            // Delete the temp file
            try {
                tempFile.delete();
            } catch (unlinkErr: any) {
                throw createError('SST-MV6', unlinkErr);
            }
            return CREATION_STATUS.EXISTS;
        }

        // Move temp file to target location
        try {
            tempFile.move(targetFile);            
            return CREATION_STATUS.NEW;
        } catch (moveErr: any) {
            throw createError('SST-MV4', moveErr);
        }
    } catch (err: any) {
        // If it's one of our custom errors, rethrow
        if (err.message?.includes('SST-')) {
            throw err;
        }
        throw createError('SST-MV5', err);
    }
}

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
export function createFileReadStream<E extends undefined | 'base64' | 'utf8'>(
    hash: SHA256Hash<HashTypes>,
    encoding?: E
): SimpleReadStream<E>;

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
 * For BLOBSs:
 * - undefined: binary stream (ArrayBuffer)
 * - 'base64': base64 encoded binary stream
 *
 * For ONE objects and CLOBs:
 * - 'utf8': UTF-8 string stream of UTF-8 contents
 * @returns {SimpleReadStream} Returns a simple platform-independent readable stream.
 * @throws {Error} Throws a synchronous `Error` if no filename is given
 * @throws {Error} Throws an Error whose name is `FileNotFoundError` if the version map does not
 * exist
 */
export function createFileReadStream<E extends undefined | 'base64' | 'utf8'>(
    hash: SHA256Hash<HashTypes>,
    encoding?: E
): SimpleReadStream<E> {
    if (hash === undefined) {
        throw createError('SST-CR1');
    }

    const filename = normalizeFilename(hash);
    const file = expoFileFromUri(filename);
    
    const streamTracker = createTrackingPromise<void>();
    const onDataEvents =
        createEventSource<E extends undefined ? ArrayBufferLike | Uint8Array : string>();
    
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let isPaused = false;
    let isCancelled = false;
    let isReading = false;

    const readLoop = async () => {
        if (!reader || isPaused || isCancelled) {
            return;
        }

        isReading = true;

        try {
            const {done, value} = await reader.read();

            if (done) {
                streamTracker.resolve();
                return;
            }

            if (value) {
                // Handle encoding transformations
                if (encoding === undefined) {
                    // Binary mode - emit ArrayBuffer
                    // Handle last chunk properly (may not use full buffer)
                    const buffer = value.buffer;
                    if (value.byteOffset !== 0 || value.byteLength < buffer.byteLength) {
                        onDataEvents.dispatch(
                            buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) as any
                        );
                    } else {
                        onDataEvents.dispatch(buffer as any);
                    }
                } else if (encoding === 'base64') {
                    // Convert Uint8Array to base64
                    const base64 = uint8ArrayToBase64(value);
                    onDataEvents.dispatch(base64 as any);
                } else if (encoding === 'utf8') {
                    // Convert Uint8Array to UTF-8 string
                    const decoder = new TextDecoder('utf-8');
                    const text = decoder.decode(value, {stream: true});
                    onDataEvents.dispatch(text as any);
                }
            }

            isReading = false;

            // Continue reading if not paused
            if (!isPaused && !isCancelled) {
                readLoop();
            }
        } catch (err: any) {
            isReading = false;
            
            // Check if file doesn't exist
            if (err.message?.includes('not found') || 
                err.message?.includes('does not exist') ||
                err.message?.includes('ENOENT')) {
                streamTracker.reject(
                    createError('SST-CR3', {
                        name: 'FileNotFoundError',
                        filename: hash,
                        type: STORAGE.OBJECTS
                    })
                );
            } else {
                streamTracker.reject(createError('SST-CR4', err));
            }
        }
    };

    // Stream starts in the next event loop iteration as soon as the first (and only) event
    // handler is subscribed
    onDataEvents.onListenerChange = (_oldSize: number, newSize: number) => {
        if (newSize !== 1) {
            if (reader) {
                reader.cancel();
                reader = null;
            }
            isPaused = true;
        }

        if (newSize > 1) {
            throw createError('SST-CR2');
        }

        if (newSize === 0) {
            return;
        }

        // Start the stream
        try {
            // Check if file exists first
            if (!file.exists) {
                throw createError('SST-CR3', {
                    name: 'FileNotFoundError',
                    filename: hash,
                    type: STORAGE.OBJECTS
                });
            }

            // Get ReadableStream from the file
            const webStream = file.stream();
            reader = webStream.getReader();
            isPaused = false;
            
            // Start reading
            readLoop();
        } catch (err: any) {
            if (err.message?.includes('not found') || 
                err.message?.includes('does not exist') ||
                err.message?.includes('ENOENT')) {
                streamTracker.reject(
                    createError('SST-CR3', {
                        name: 'FileNotFoundError',
                        filename: hash,
                        type: STORAGE.OBJECTS
                    })
                );
            } else {
                streamTracker.reject(createError('SST-CR4', err));
            }
        }
    };

    return {
        encoding: encoding as E,
        onData: onDataEvents.consumer,
        pause: () => {
            isPaused = true;
        },
        resume: () => {
            if (!isPaused || !reader) {
                return;
            }
            isPaused = false;
            if (!isReading && !isCancelled) {
                readLoop();
            }
        },
        cancel: () => {
            isCancelled = true;
            if (reader) {
                reader.cancel(createError('SST-CR6')).catch(() => {
                    // Ignore cancel errors
                });
                reader = null;
            }
            streamTracker.reject(createError('SST-CR6'));
        },
        promise: streamTracker.promise
    };
}

export function createFileWriteStream(): SimpleWriteStream<undefined>;
export function createFileWriteStream(encoding: undefined): SimpleWriteStream<undefined>;
export function createFileWriteStream(encoding: 'base64'): SimpleWriteStream<'base64'>;
export function createFileWriteStream(encoding: 'utf8'): SimpleWriteStream<'utf8'>;
export function createFileWriteStream(
    encoding: undefined,
    filename: string,
    type?: StorageDirTypes
): SimpleWriteStream<undefined>;
export function createFileWriteStream(
    encoding: 'base64',
    filename: string,
    type?: StorageDirTypes
): SimpleWriteStream<'base64'>;
export function createFileWriteStream(
    encoding: 'utf8',
    filename: string,
    type?: StorageDirTypes
): SimpleWriteStream<'utf8'>;
export function createFileWriteStream(encoding: undefined | 'base64' | 'utf8'): SimpleWriteStream;
export function createFileWriteStream(
    encoding: undefined | 'base64' | 'utf8',
    filename: string,
    type?: StorageDirTypes
): SimpleWriteStream;
export function createFileWriteStream<E extends undefined | 'base64' | 'utf8'>(
    encoding?: E,
    filename?: string,
    type?: StorageDirTypes
): SimpleWriteStream<E>;

/**
 * Have a look at the description of the {@link SimpleWriteStream} object returned by the method
 * for coding style information (purpose of "promise" property, for example).
 * @static
 * @param {('base64'|'utf8')} [encoding] - 'utf8' for text file streams or 'base64' for base64
 * encoded string streams, `undefined` for binary streams
 * @param {string} [filename]
 * @param {StorageDirTypes} [type='objects']
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
export function createFileWriteStream<E extends undefined | 'base64' | 'utf8'>(
    encoding?: E,
    filename?: string,
    type: StorageDirTypes = STORAGE.OBJECTS
): SimpleWriteStream<E> {
    if (isString(filename) && type === STORAGE.OBJECTS) {
        throw createError('SST-PARA1', {filename});
    }

    // Generate a random name for the temporary file
    const tmpFile = createTempFileName();
    const tmpDir = expoDirectoryFromUri(getStorageDirForFileType(STORAGE.TMP));
    
    // Ensure temp directory exists
    if (!tmpDir.exists) {
        try {
            tmpDir.create();
        } catch (err: any) {
            throw createError('SST-CW0', err);
        }
    }
    
    const file = new File(tmpDir, tmpFile);
    
    // Create the file
    try {
        file.create();
    } catch (err: any) {
        throw createError('SST-CW1', err);
    }

    const writer = file.writableStream().getWriter()

    // For computing the hash of the written data
    const dataChunks: Uint8Array[] = [];
    let isClosed = false;
    let hasError = false;

    const streamTracker = createTrackingPromise<FileCreation<E extends 'utf8' ? CLOB : BLOB>>();

    // Error handler for stream-level errors
    const handleStreamError = (err: any) => {
        if (hasError) return; // Already handling an error
        
        hasError = true;
        
        // Cleanup temp file
        try {
            if (file.exists) {
                file.delete();
            }
        } catch {
            // Ignore cleanup errors
        }
        
        streamTracker.reject(err);
    };

    function writeFn(data: string | ArrayBufferLike | Uint8Array): void {
        if (isClosed || hasError) {
            return;
        }

        try {
            let bytes: Uint8Array;

            if (isString(data)) {
                // This is a UTF-8 text file or a base64 encoded binary chunk
                if (encoding === undefined) {
                    handleStreamError(createError('SST-CW2'));
                    return;
                }

                if (encoding === 'base64') {
                    // Decode base64 to binary
                    bytes = base64ToUint8Array(data);
                } else if (encoding === 'utf8') {
                    // Encode UTF-8 string to bytes
                    const encoder = new TextEncoder();
                    bytes = encoder.encode(data);
                } else {
                    handleStreamError(createError('SST-CW2'));
                    return;
                }
            } else {
                if (encoding !== undefined) {
                    handleStreamError(createError('SST-CW3', {encoding}));
                    return;
                }

                // Convert ArrayBufferLike or Uint8Array to Uint8Array
                bytes = data instanceof Uint8Array ? data : new Uint8Array(getArrayBuffer(data));
            }

            // Store chunks for hash computation
            dataChunks.push(bytes);
            writer.write(bytes);

        } catch (err: any) {
            handleStreamError(createError('SST-CW4', err));
        }
    }

    async function cancelFn(): Promise<void> {
        if (isClosed) {
            return;
        }

        isClosed = true;
        hasError = true;

        // Different points of view: For 3rd party listeners on the stream promise follow-up
        // errors don't matter, for them the cancellation of the stream itself is the error.
        streamTracker.reject(createError('SST-CAN'));

        try {
            // Remove the temporary file
            await deleteFile(tmpFile, STORAGE.TMP);
        } catch (err: any) {
            throw createError('SST-CAN2', err);
        }
    }

    async function endFn(): Promise<FileCreation<E extends 'utf8' ? CLOB : BLOB>> {
        if (isClosed || hasError) {
            throw createError('SST-WEND', new Error('Stream already closed or has error'));
        }

        isClosed = true;

        try {
            // Compute hash of all written data
            let hash: SHA256Hash<E extends 'utf8' ? CLOB : BLOB>;
            
            if (isString(filename)) {
                hash = filename as SHA256Hash<E extends 'utf8' ? CLOB : BLOB>;
            } else {
                // Concatenate all chunks to compute hash
                const totalLength = dataChunks.reduce((sum, chunk) => sum + chunk.length, 0);
                const allData = new Uint8Array(totalLength);
                let offset = 0;
                for (const chunk of dataChunks) {
                    allData.set(chunk, offset);
                    offset += chunk.length;
                }

                const hashArray = await digest(
                    CryptoDigestAlgorithm.SHA256,
                    allData,
               );
               
               hash = uint8arrayToHexString(hashArray) as unknown as SHA256Hash<E extends 'utf8' ? CLOB : BLOB>;
            }

            // Move from temp to final location
            const status = await moveFromTempToObjectSpace(tmpFile, hash, type);

            const result: FileCreation<E extends 'utf8' ? CLOB : BLOB> = {
                hash,
                status
            };

            // Tell 3rd party listeners of the stream promise
            streamTracker.resolve(result);

            // Tell caller of end()
            return result;

        } catch (err: any) {
            hasError = true;
            const error = createError('SST-WEND', err);
            streamTracker.reject(error);
            
            // Cleanup temp file on error
            try {
                if (file.exists) {
                    file.delete();
                }
            } catch {
                // Ignore cleanup errors
            }
            
            throw error;
        }
    }

    return {
        write: writeFn,
        cancel: cancelFn,
        end: endFn,
        promise: streamTracker.promise
    };
}

// Helper function to convert Uint8Array to base64
function uint8ArrayToBase64(bytes: Uint8Array): string {
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

// Helper function to convert base64 to Uint8Array
function base64ToUint8Array(base64: string): Uint8Array {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
}
