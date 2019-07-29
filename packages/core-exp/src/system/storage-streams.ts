/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/no-unused-vars, jsdoc/require-returns-check */

/**
 * @module
 */

import {HashTypeNames, SHA256Hash} from '@OneCoreTypes';
import {createError} from '../errors';
import {SimpleReadStream, SimpleWriteStream} from '../storage-base-common';

/**
 * Platform feature detection: This flag can is queried by chum-importers sendGetBlobRequest
 * function. When it exists and is true requests can are made for base64 streams when BLOBs are
 * requested. This flag is `true` on React Native and not set (i.e. undefined) on all other
 * platforms.
 * @static
 * @type {boolean|undefined}
 */
export const USE_BASE64 = undefined;

// OVERLOADS to help set the "on('data')" event data type to either "string" or "ArrayBuffer",
// depending on the value of "encoding"
export function createFileReadStream(hash: SHA256Hash<HashTypeNames>): SimpleReadStream<undefined>;
export function createFileReadStream(
    hash: SHA256Hash<HashTypeNames>,
    encoding: undefined
): SimpleReadStream<undefined>;
export function createFileReadStream(
    hash: SHA256Hash<HashTypeNames>,
    encoding: 'base64'
): SimpleReadStream<'base64'>;
export function createFileReadStream(
    hash: SHA256Hash<HashTypeNames>,
    encoding: 'utf8'
): SimpleReadStream<'utf8'>;
export function createFileReadStream(
    hash: SHA256Hash<HashTypeNames>,
    encoding?: undefined | 'base64' | 'utf8'
): SimpleReadStream<undefined | 'base64' | 'utf8'>;

/**
 * The stream starts automatically as soon as the data event handler function has been added.
 * You can get the positive or negative (error) result from the stream promise at any later time.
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
 * - undefined: binary stream (ArrayBuffer) (not available on React Native)
 * - 'base64': base64 encoded binary stream
 *
 * For ONE objects and CLOBs:
 * - 'utf8': UTF-8 string stream of UTF-8 contents
 * @throws {Error} Throws a synchronous `Error` if no filename is given
 * @throws {Error} Rejects with an Error whose name property is set to `FileNotFoundError` if the
 * file cannot be found
 * @returns {SimpleReadStream} Returns a system-dependent readable stream.
 */
export function createFileReadStream(
    hash: SHA256Hash<HashTypeNames>,
    encoding?: undefined | 'base64' | 'utf8'
): SimpleReadStream<undefined | 'base64' | 'utf8'> {
    throw createError('DUMMY');
}

export function createFileWriteStream(): SimpleWriteStream<undefined>;
export function createFileWriteStream(encoding: undefined): SimpleWriteStream<undefined>;
export function createFileWriteStream(encoding: 'base64'): SimpleWriteStream<'base64'>;
export function createFileWriteStream(encoding: 'utf8'): SimpleWriteStream<'utf8'>;
export function createFileWriteStream(
    encoding?: undefined | 'base64' | 'utf8'
): SimpleWriteStream<undefined | 'base64' | 'utf8'>;

/**
 * This method should not be called directly except for through the Plan, which wraps it to
 * intercept the result (error or success) to put it into the final Plan object logging the Plan's
 * file-creating actions.
 *
 * Have a look at the description of the {@link SimpleWriteStream} object returned by the method.
 * @static
 * @param {('base64'|'utf8')} [encoding] - 'utf8' for text file streams or 'base64' for base64
 * encoded string streams, `undefined` for binary streams
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
export function createFileWriteStream<E extends 'base64' | 'utf8'>(
    encoding?: E
): SimpleWriteStream<E> {
    // Generate a random name for the temporary file by creating a random number sequence of
    throw createError('DUMMY');
}

/**
 * **This method is available on node.js**
 *
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @static
 * @type {undefined}
 */
export const storeNodeJSReadStream = undefined;
