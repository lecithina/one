// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module contains functions and definitions for the base storage module functions that are
 * shared across all platforms.
 * @module
 */

import type {Null, Void} from './core-types.js';
import type {FileCreation} from './storage.js';

/**
 * One of these fixed strings:
 * `'objects' | 'tmp' | 'reverse-maps' | 'version-maps'`
 *
 * The storage space for "blobs" is shared across instances, all others belong to a specific
 * Instance ID.
 * @global
 * @typedef {'objects'|'tmp'|'version-maps'|'reverse-maps'} StorageDirTypes
 */
export type StorageDirTypes = 'objects' | 'tmp' | 'version-maps' | 'reverse-maps';

/**
 * The type for the callback function for {@link SimpleReadStream} for data events
 * @global
 * @typedef {Function} ReadStreamOnDataFn
 * @param {(string|ArrayBuffer)} data
 * @returns {undefined}
 */
export type ReadStreamOnDataFn = (data: string | ArrayBuffer) => void;

/**
 * `SystemReadStream` objects are created by factory function
 * {@link module:storage-streams:createFileReadStream|storage-streams:createFileReadStream}.
 * It provides a platform independent interface to streams: filesystem streams on node.js,
 * {@link https://github.com/wkh237/react-native-fetch-blob|RNFetchBlob} on React Native, and a
 * custom minimal implementation on browsers.
 * The event system is modeled after the one found for IndexedDB and for WebSockets, among
 * others: You simply assign a function to the appropriately named property on the
 * `SimpleReadStream` object.
 * @global
 * @typedef {Object} SimpleReadStream
 * @property {('base64'|'utf8')} [encoding] - `undefined` for ArrayBuffer based binary streams,
 * "`base64"` for string based binary streams, "`utf8"` for UTF-8 string based text streams. In
 * the ONE library context:
 * Requests for BLOBs: `undefined` (normal case) or `base64` (React Native client)
 * Requests for CLOBs and ONE objects: `utf8`
 * @property {null|function((string|ArrayBuffer))} ondata - WRITABLE &mdash; Assign your
 * event handler function, or `null` (default value). The stream starts when a handler function
 * is set, and it is paused when it is removed (set to `null`).
 * @property {function():undefined} pause - Pause the read stream
 * @property {function():undefined} resume - Resume the read stream
 * @property {function():undefined} cancel - Cancel the read stream
 * @property {Promise<void>} promise - A tracking promise for 3rd parties to get the result when
 * the stream ends (stream completed or error)
 */
export type SimpleReadStream = {|
    encoding: Void<'base64' | 'utf8'>,
    ondata: Null<ReadStreamOnDataFn>,
    pause: () => void,
    resume: () => void,
    cancel: () => void,
    promise: Promise<void>
|};

/**
 * `SystemWriteStream` objects are created by factory function
 * {@link module:storage-streams:createFileWriteStream|storage-streams:createFileWriteStream}.
 * It provides a platform independent interface to streams: filesystem streams on node.js,
 * {@link https://github.com/wkh237/react-native-fetch-blob|RNFetchBlob} on React Native, and a
 * custom minimal implementation on browsers.
 *
 * Instead of events for "error" and "finish" there is a `promise`, which allows for easier
 * integration with promise based code in general and async/await based code in particular.
 *
 * ## Style
 *
 * This write stream object assumes two different kinds of clients:
 *
 * - A single instance of code that actually uses and manages the stream
 *
 * - An arbitrary number of instances of code not involved with the stream but interested in its
 *   final result. An example is the Plan that provides an object-creating module write-access
 *   functions to create files in ONE storage: It is not involved with the object creation but
 *   it wants to know the results, so that successes can be logged in the PlanEnd ONE object
 *   written at the end of a Plan.
 *
 * The active code gets event handler hooks according to the schema established by the
 * standards bodies for DOM event handlers that nevertheless are used in not DOM-related
 * implementations like WebSockets or IndexedDB, see
 * {@link https://developer.mozilla.org/en-US/docs/Web/Guide/Events/Event_handlers} and
 * stream-controlling functions.
 *
 * Passively involved code gets a promise that will resolve or reject when the final result of
 * the stream becomes available. That promise does not control any of the code used to run the
 * stream, it is only used to communicate the official result.
 *
 * The code actually using the stream would have no use for a promise though: Streams and
 * promises are fundamentally different in their aims. The code that *does* end up using the
 * promise, however, a promise is the perfect abstraction - it only wants to know the final result.
 *
 * The reason we don't just use a generalized event interface (with `stream.on('event', callback)`)
 * is a) a bit of going with the herd - after all, the `onEvent = callback` style seems to have
 * been adopted more and more in official Javascript APIs and in areas far from the DOM, b) The
 * separation laid out above between the active and passive code (regarding the stream) seems to
 * be nicely represented by this dual arrangement.
 *
 * @global
 * @typedef {Object} SystemWriteStream
 * @property {function((string|ArrayBuffer))} write - `(data: string | ArrayBuffer) => void`
 * @property {function():Promise<undefined>} cancel - Cancel stream and remove temporary file(s)
 * @property {function():Promise<FileCreation>} end - Finish the stream, return final result
 * @property {Promise<FileCreation>} promise - A promise for 3rd parties to get the result
 */
export type SimpleWriteStream = {|
    write: (data: string | ArrayBuffer) => void,
    cancel: () => Promise<void>,
    end: () => Promise<FileCreation>,
    promise: Promise<FileCreation>
|};

/**
 * A `FileNotFoundError` is a type of `Error` with a fixed name property string value and a
 * formatted message. They are constructed by taking any Javascript `Error` object, usually
 * `Error` itself, and changing it by setting the `name` property and adding additional properties.
 * @global
 * @typedef {Object} FileNotFoundError
 * @augments {Error}
 * @property {'FileNotFoundError'} name - Fixed string 'FileNotFoundError'
 * @property {string} file - The name of the file that was not found
 * @property {StorageDirTypes} type - The storage space where the file was attempted to be found
 */
export type FileNotFoundError = Error & {
    ...Error,
    name: 'FileNotFoundError',
    file: string,
    type: StorageDirTypes
};

/**
 * IMPURE FUNCTION
 * Receives an `Error` object, sets its `name` property to a fixed string, sets the `message`
 * property and then returns the same now modified `Error` object.
 *
 * ## Normalized errors
 *
 * This error is *normalized* and made platform-independent because it is an error that is
 * occasionally *expected* in higher level code. This error is created fresh, all other errors
 * that the higher-level code doesn't expect are just passed through from the low-level storage
 * module. This means that they are likely to be different depending on the platform.
 *
 * ## Catching this error
 *
 * **Use the `name` property  and do a string comparison when you expect this error** and want
 * to catch and handle it specifically. **Do NOT use `instanceof FileNotFoundError`** since this
 * is a regular `Error` object, only the name is what identifies it.
 *
 * ## Example (Catching it)
 *
 * ```javascript
 * try {
 *     result: OneVersionedObjectTypes = Storage.getObjectByIdHash(hash);
 * } catch (err) {
 *     if (err.name === 'FileNotFoundError') {
 *         // Deal with it, maybe create it
 *     }
 * }
 * ```
 * @static
 * @param {Error} err - MUTATED An `Error` object to be modified
 * @param {string} file - The filename, without path, just the file itself
 * @param {StorageDirTypes} type - The storage compartment the file was supposed to be in
 * @returns {FileNotFoundError} Returns the error object received as input after modifying it to
 * be a FileNotFoundError
 */
export function decorateAsFileNotFoundError (
    err: Error,
    file: string,
    type: StorageDirTypes
): FileNotFoundError {
    // For Flow: A new pointer to the Error object
    const e: FileNotFoundError = (err: any);
    e.message = 'File not found: ' + file + ' [' + type + ']';
    e.name = 'FileNotFoundError';
    e.file = file;
    e.type = type;
    return e;
}

/**
 * These static strings describe object creation. If an object did not exist yet - for versioned
 * objects that includes any previous versions based on the ID-object - the status is "new". If
 * an object that is to be created already exists (which is recognized because the names of all
 * files are based on the SHA256 crypto hash of its contents) the status is "exists". For
 * versioned objects this means the exact object already exists, not just a previous version
 * (base don ID-object). The last state is used for versioned objects only. When a previous
 * version of the object exists, based on the ID-object, but the exact version of the object
 * does not, the object is created and added as a new version of the existing ID-object.
 * *Note:* This is defined here and not in storage-unversioned-objects.js because then we
 * would have to import that file here, but since we already do it the other way around it's
 * easier to avoid a cyclic reference for such a minor thing, even though it works. **Always
 * use the names (keys) on this structure, never use the values themselves!**
 * @static
 * @type {Object}
 * @property {"new"} NEW - There was not even a previous version of this object
 * @property {"exists"} EXISTS - This exact object (identified by SHA-256) already exists
 */
export const CREATION_STATUS = {
    NEW: 'new',
    EXISTS: 'exists'
};

/**
 * This structure provides meaningful names for a set of internal constants used to determine
 * the version map update policy when executing a Plan and creating versioned objects.
 * The meaning of these values {@link VersionMapUpdatePolicy|is explained under
 * `VersionMapUpdatePolicy`}. **Always use the names (keys) on this structure, never use the
 * values themselves!**
 *
 * Enum-symbols for internally used numbers that indicate the desired version map policy for
 * version map updates after object creation or Plan rerun.
 *
 * **Never use the numeric values,** always use the symbol, i.e. the key in `VERSION_UPDATES`
 * exported from here.
 *
 * ```
 * {
 *   ALWAYS: 1,
 *   NONE: 2,
 *   NONE_IF_LATEST: 3,
 *   NONE_IF_CREATED_BY_PLAN: 4,
 *   NONE_IF_LATEST_AND_CREATED_BY_PLAN: 5
 * }
 * ```
 * @static
 * @type {Object}
 * @property {1} ALWAYS
 * @property {2} NONE
 * @property {3} NONE_IF_LATEST
 * @property {4} NONE_IF_CREATED_BY_PLAN
 * @property {5} NONE_IF_LATEST_AND_CREATED_BY_PLAN
 */
export const VERSION_UPDATES = {
    ALWAYS: 1,
    NONE: 2,
    NONE_IF_LATEST: 3,
    NONE_IF_CREATED_BY_PLAN: 4,
    NONE_IF_LATEST_AND_CREATED_BY_PLAN: 5
};

/**
 * String constants for {@link SetAccessParam}'s `mode` parameter.
 * @static
 * @type {Object}
 * @property {'replace'} REPLACE
 * @property {'add'} ADD
 */
export const SET_ACCESS_MODE = {
    REPLACE: 'replace',
    ADD: 'add'
};

// Used to ensure createTempFileName() DEFINITELY creates unique names
let tempFileNameCounter: number = 0;

/**
 * Temporary filenames are needed for files we receive as streams, for example BLOBs received
 * during Chum exchange. We won't know the SHA-256 normally used as filename until we received it
 * completely.
 * @static
 * @returns {string} A randomly created temporary filename
 */
export function createTempFileName (): string {
    // If we assume 1000 requests to create temporary files per second there will be duplicate and
    // non-integer-based string generated about every 285,616 years:
    // Number.MAX_SAFE_INTEGER / (1000 * 60 * 60 * 24 * 365)
    // We hope Javascript will have 128bit integers by then, shifting the problem to future
    // universes...
    tempFileNameCounter += 1;

    // ...but just to be save we add the timestamp too.
    return 'tmp-' + Date.now() + '-' + tempFileNameCounter.toString();
}
