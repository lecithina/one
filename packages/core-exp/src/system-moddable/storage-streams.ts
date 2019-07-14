/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2019
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable jsdoc/require-returns-check */

/**
 * @private
 * @module
 */

import {SHA256Hash} from '@OneCoreTypes';
import {createError} from '../errors';
import {SimpleReadStream, SimpleWriteStream} from '../storage-base-common';

/**
 * Platform feature detection: This flag can is queried by chum-importers sendGetBlobRequest
 * function. When it exists and is true requests can are made for base64 streams when BLOBs are
 * requested. Unlike React Native node.js can handle binary data so this flag is unused here.
 * @static
 * @type {(boolean|undefined)}
 */
export const USE_BASE64 = undefined;

// OVERLOADS to help set the "on('data')" event data type to either "string" or "ArrayBuffer",
// depending on the value of "encoding"
export function createFileReadStream(
    _hash: SHA256Hash,
    _encoding?: undefined
): SimpleReadStream<undefined>;
export function createFileReadStream(
    _hash: SHA256Hash,
    _encoding: 'base64'
): SimpleReadStream<'base64'>;
export function createFileReadStream(
    _hash: SHA256Hash,
    _encoding: 'utf8'
): SimpleReadStream<'utf8'>;
export function createFileReadStream(
    _hash: SHA256Hash,
    _encoding?: undefined | 'base64' | 'utf8'
): SimpleReadStream<undefined | 'base64' | 'utf8'>;

/**
 * @static
 * @param {SHA256Hash} _hash
 * @param {('base64'|'utf8')} [_encoding]
 * @returns {SimpleReadStream} Returns a simple platform-independent readable stream.
 * @throws {Error} Throws a synchronous `Error` if no filename is given
 * @throws {Error} Throws an Error whose name is `FileNotFoundError` if the version map does not
 * exist
 */
export function createFileReadStream(
    _hash: SHA256Hash,
    _encoding?: undefined | 'base64' | 'utf8'
): SimpleReadStream<any> {
    throw createError('Unsupported on the "moddable" platform');
}

/**
 * @static
 * @param {('base64'|'utf8')} [_encoding]
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
export function createFileWriteStream(
    _encoding?: undefined | 'base64' | 'utf8'
): SimpleWriteStream {
    throw createError('Unsupported on the "moddable" platform');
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
