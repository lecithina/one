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

/**
 * One of these fixed strings: `'objects' | 'tmp' | 'reverse-maps' | 'version-maps'`
 * @global
 * @typedef {'objects'|'tmp'|'version-maps'|'reverse-maps'} StorageDirTypes
 */
export type StorageDirTypes = 'objects' | 'tmp' | 'version-maps' | 'reverse-maps';

/**
 * `SystemReadStream` objects are created by factory function
 * {@link system/storage-streams.module:ts.createFileReadStream|system/storage-streams.createFileReadStream}.
 *
 * This type has a generic parameter for the encoding setting: `undefined` | 'utf8' | 'base64'.
 * Depending on the encoding the `ondData` function yields `string` or `ArrayBuffer` data.
 *
 * It provides a platform independent interface to streams: filesystem streams on node.js,
 * {@link https://github.com/wkh237/react-native-fetch-blob|RNFetchBlob} on React Native, and a
 * custom minimal implementation on browsers.
 *
 * The event system is modeled after the one found for IndexedDB and for WebSockets, among
 * others: You simply assign a function to the appropriately named property on the
 * `SimpleReadStream` object.
 * @global
 * @typedef {object} SimpleReadStream
 * @property {('base64'|'utf8')} [encoding] - `undefined` for ArrayBuffer based binary streams,
 * "`base64"` for string based binary streams, "`utf8"` for UTF-8 string based text streams. In
 * the ONE library context:
 * Requests for BLOBs: `undefined` (normal case) or `base64` (React Native client)
 * Requests for CLOBs and ONE objects: `utf8`
 * @property {EventSourceConsumer<string|ArrayBuffer>} onData - Event source property with its
 * public methods to subscribe to events
 * @property {function():undefined} pause - Pause the read stream; `() => void`
 * @property {function():undefined} resume - Resume the read stream; `() => void`
 * @property {function():undefined} cancel - Cancel the read stream; `() => void`
 * @property {Promise<void>} promise - A
 * {@link util/promise.module:ts.createTrackingPromise|tracking promise}
 * for 3rd parties to get the result when the stream ends (stream completed or error)
 */
export interface SimpleReadStream<
    T extends undefined | 'base64' | 'utf8' = undefined | 'base64' | 'utf8'
> {
    encoding: T;
    onData: EventSourceConsumer<T extends undefined ? ArrayBuffer : string>;
    pause: () => void;
    resume: () => void;
    cancel: () => void;
    promise: Promise<void>;
}

/**
 * `SimpleWriteStream` objects are created by factory function
 * {@link system/storage-streams.module:ts.createFileWriteStream|storage-streams.createFileWriteStream}.
 *
 * This type has a generic parameter for the encoding setting: `undefined` | 'utf8' | 'base64'.
 * Depending on the encoding the `write` function expects (only) `string` or `ArrayBuffer` data.
 *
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
 * @typedef {object} SimpleWriteStream
 * @property {function((string|ArrayBuffer))} write - `(data: string | ArrayBuffer) => void` -
 * If the write stream was created without an encoding the parameter must be an ArrayBuffer. If
 * it was created with an encoding there must be a string, either UTF-8 or a Base64 encoded binary,
 * depending on the encoding.
 * @property {function():Promise<undefined>} cancel - Cancel stream and remove temporary file(s)
 * @property {function():Promise<FileCreation>} end - Finish the stream, return final result
 * @property {Promise<FileCreation>} promise - A
 * {@link util/promise.module:ts.createTrackingPromise|tracking promise}
 * for 3rd parties to get the result when the stream ends (stream completed or error)
 */
export interface SimpleWriteStream<
    E extends undefined | 'base64' | 'utf8' = undefined | 'base64' | 'utf8'
> {
    write: (
        data: E extends undefined | 'base64' | 'utf8'
            ? string | ArrayBuffer
            : E extends undefined
            ? ArrayBuffer
            : string
    ) => void;
    cancel: () => Promise<void>;
    end: () => Promise<FileCreation>;
    promise: Promise<FileCreation>;
}

/**
 * A `FileNotFoundError` is a type of `Error` with a fixed name property string value and a
 * formatted message. They are constructed by taking any Javascript `Error` object, usually
 * `Error` itself, and changing it by setting the `name` property and adding additional properties.
 *
 * **Note that this is not a special class**, i.e. you cannot use `instanceof`. The object is
 * created by _decorating_ a given `Error` object. To check for this error check the "`name`"
 * property!
 * @global
 * @typedef {object} FileNotFoundError
 * @property {'FileNotFoundError'} name - Fixed string 'FileNotFoundError'
 * @property {string} message - An error message
 * @property {string} file - The name of the file that was not found
 * @property {StorageDirTypes} type - The storage space where the file was attempted to be found
 */
export interface FileNotFoundError extends Error {
    name: 'FileNotFoundError';
    file: string;
    type: StorageDirTypes;
}

import {FileCreation} from './storage';
import {EventSourceConsumer} from './util/event-source';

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
export function decorateAsFileNotFoundError(
    err: Error,
    file: string,
    type: StorageDirTypes
): FileNotFoundError {
    const e = err as FileNotFoundError;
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
 * @type {object}
 * @property {"new"} NEW - There was not even a previous version of this object
 * @property {"exists"} EXISTS - This exact object (identified by SHA-256) already exists
 */
export const CREATION_STATUS = {
    NEW: 'new',
    EXISTS: 'exists'
} as const;

/**
 * This structure provides meaningful names for a set of internal constants used to determine
 * the version map update policy when executing a Plan and creating versioned objects.
 * The meaning of these values is explained under
 * {@link VersionMapUpdatePolicy|`VersionMapUpdatePolicy`}.
 * **Always use the names (keys) on this structure, never use the values themselves!**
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
 * @type {object}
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
} as const;

/**
 * String constants for {@link SetAccessParam}'s `mode` parameter.
 * @static
 * @type {object}
 * @property {'replace'} REPLACE
 * @property {'add'} ADD
 */
export const SET_ACCESS_MODE = {
    REPLACE: 'replace',
    ADD: 'add'
} as const;

/**
 * Used to ensure createTempFileName() DEFINITELY creates unique names
 * @private
 * @type {number}
 */
let tempFileNameCounter = 0;

/**
 * Temporary filenames are needed for files we receive as streams, for example BLOBs received
 * during Chum exchange. We won't know the SHA-256 normally used as filename until we received it
 * completely.
 *
 * **NOTE:** This function cannot be replaced by system/crypto-helpers createRandomString. We
 * need this to be a synchronous function or we would have to return SimpleWriteStream API
 * objects asynchronously (undesirable because illogical).
 * @static
 * @returns {string} A randomly created temporary filename
 */
export function createTempFileName(): string {
    // Using only the counter is sufficient because each instance, identified by its ID hash,
    // has its own storage space and in it its own "tmp" area. One would have to run two
    // versions of the same instance at the same time to get conflicts.
    // noinspection IncrementDecrementResultUsedJS
    return `tmp-${tempFileNameCounter++}`;
}
