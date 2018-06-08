// @flow
'use strict';

/**
 * This module contains functions and definitions for the base storage module functions that are
 * shared across all platforms.
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypeNamesAndBinary} from './object-recipes';
import type {FileCreation, ObjectCreationStatus} from './storage';
import type {Null, Void} from './type-checks';

/**
 * One of these fixed strings:
 * `'objects' | 'tmp' | 'reverse-maps' | 'version-maps'`
 *
 * The storage space for "blobs" is shared across instances, all others belong to a specific
 * Instance ID.
 * @typedef {'objects'|'tmp'|'version-maps'|'reverse-maps'} StorageDirTypes
 */
export type StorageDirTypes = 'objects' | 'tmp' | 'version-maps' | 'reverse-maps';

/**
 * The type for the callback function for {@link SimpleReadStream} for data events
 * @typedef {function(string|ArrayBuffer)} ReadStreamOnDataFn
 */
export type ReadStreamOnDataFn = (data: string | ArrayBuffer) => mixed;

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
 * @property {('base64'|'utf8')} [encoding] `undefined` for ArrayBuffer based binary streams,
 * "`base64"` for string based binary streams, "`utf8"` for UTF-8 string based text streams. In
 * the ONE library context:
 * Requests for BLOBs: `undefined` (normal case) or `base64` (React Native client)
 * Requests for CLOBs and ONE objects: `utf8`
 * @property {function((string|ArrayBuffer)):undefined} ondata <b>Assign your event handler</b>
 * @property {function():undefined} pause Pause the read stream
 * @property {function():undefined} resume Resume the read stream
 * @property {function():undefined} cancel Cancel the read stream
 * @property {Promise.<void>} promise A tracking promise for 3rd parties to get the result when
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
 * promises are fundamentally different in their aims. The code that <i>does</i> end up using the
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
 * @property {function((string|ArrayBuffer))} write `(data: string | ArrayBuffer) => void`
 * @property {function():Promise<undefined>} cancel Cancel stream and remove temporary file(s)
 * @property {function():Promise<FileCreation>} end Finish the stream, return final result
 * @property {Promise.<FileCreation>} promise A promise for 3rd parties to get the result
 */
export type SimpleWriteStream = {|
    write: (data: string | ArrayBuffer) => void,
    cancel: () => Promise<void>,
    end: () => Promise<FileCreation>,
    promise: Promise<FileCreation>
|};

const CryptoHelpers = require('./system/crypto-helpers.js');
const ObjectHelpers = require('./object-helpers.js');

// CIRCULAR DEPENDENCY: storage-base imports this module for CREATION_STATUS and Error class(es)
// This is unavoidable because they really are one thing - the extraction into two files is to
// separate platform-dependent parts, logically it all belongs together.
// Circular dependency means we cannot have shortcuts because during the first import phase the
// exports object will be empty. No problem if we keep the pointer to the exports object itself.
const StorageBase = require('./system/storage-base.js');

const BINARY = require('./object-recipes.js').BINARY;

/**
 * These constants are used in `[system]/storage-base.js` to provide easy runtime platform
 * detection without code. Import `platform` from `system/storage-base.js`, it will be one of
 * these constants. The actual strings may change, but if you use this enum they keys will
 * remain constant. The enum also helps to avoid duplicating string constants across different
 * code modules. A type checker can check the enum keys used here, but not string constants.
 * @type {{NODE_JS:'node', REACT_NATIVE:'rn', BROWSER:'browser'}}
 */
module.exports.PLATFORMS = {
    NODE_JS: 'node',
    REACT_NATIVE: 'rn',
    BROWSER: 'browser'
};

/**
 * ONE storage has different sections for different kinds of data.
 * @type {Array.<StorageDirTypes>}
 */
module.exports.STORAGE_TYPES = ['objects', 'tmp', 'version-maps', 'reverse-maps'];

/**
 * A regular expression that can be used to verify that a given string looks like a
 * cryptographic hash string used to represent ONE objects. For SHA-256 it tests if there
 * are 64 characters and that each one of them is between 0-9 or a-f.
 * @type {RegExp}
 */
module.exports.CRYPTO_HASH_RE = new RegExp(`^[0-9a-f]{${64}}$`);

/**
 * @see {@link module:storage.CREATION_STATUS}
 */
module.exports.CREATION_STATUS = {
    NEW: 'new',
    EXISTS: 'exists'
};

const CREATION_STATUS = module.exports.CREATION_STATUS;

/**
 * Used to check request results. Values "new" and "exists".
 * @type {Set.<string>}
 */
const FILE_CREATION_STATUS_VALUES: Set<string> = (
    // Flow type cast for bug https://github.com/facebook/flow/issues/6428
    (new Set(Object.values(CREATION_STATUS)): any): Set<string>
);

module.exports.FILE_CREATION_STATUS_VALUES = FILE_CREATION_STATUS_VALUES;

/**
 * @see {@link module:storage.VERSION_UPDATES}
 */
module.exports.VERSION_UPDATES = {
    ALWAYS: 1,
    NONE: 2,
    NONE_IF_LATEST: 3,
    NONE_IF_CREATED_BY_PLAN: 4,
    NONE_IF_LATEST_AND_CREATED_BY_PLAN: 5
};

/**
 * Creates a new FileNotFoundError based on an Error object received from a system-dependent
 * storage-base I/O performing function.
 *
 * ## Normalized errors
 *
 * This error is <i>normalized</i> and made platform-independent because it is an error that is
 * occasionally <i>expected</i> in higher level code. This error is created fresh, all other errors
 * that the higher-level code doesn't expect are just passed through from the low-level storage
 * module. This means that they are likely to be different depending on the platform.
 *
 * ## Catching this error
 *
 * <b>Use the `name` property  and do a string comparison when you expect this error</b> and want
 * to catch and handle it specifically. <b>DO NOT</b> use `instanceof FileNotFoundError` - we
 * may change this to an error factory function that returns `Error` objects, since the `name`
 * actually is all we need, and we can add any additional properties just as fine, no need for a
 * "class".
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
 *
 * @extends Error
 * @property {"FileNotFoundError"} name "FileNotFoundError"
 * @property {string} file The name of the file that could not be found
 * @property {string} message Fixed: 'File not found: ' + filename
 */
class FileNotFoundError extends Error {
    // "name" (which we override) and "message" are (string) properties of the superclass
    file: string;
    type: StorageDirTypes;

    constructor (file: string, type: StorageDirTypes) {
        super('File not found: ' + file + ', type "' + type + '"');
        this.name = 'FileNotFoundError';
        this.file = file;
        this.type = type;
    }
}

module.exports.FileNotFoundError = FileNotFoundError;

/**
 * String constants for {@link SetAccessParam}'s `mode` parameter.
 * @type {{REPLACE: 'replace', ADD: 'add'}}
 */
module.exports.SET_ACCESS_MODE = {
    REPLACE: 'replace',
    ADD: 'add'
};

// Used to ensure createTempFileName() DEFINITELY creates unique names
let tempFileNameCounter: number = 0;

/**
 * Temporary filenames are needed for files we receive as streams, for example BLOBs received
 * during Chum exchange. We won't know the SHA-256 normally used as filename until we received it
 * completely.
 * @returns {string} A randomly created temporary filename
 */
module.exports.createTempFileName = function (): string {
    // If we assume 1000 requests to create temporary files per second there will be duplicate and
    // non-integer-based string generated about every 285,616 years:
    // Number.MAX_SAFE_INTEGER / (1000 * 60 * 60 * 24 * 365)
    // We hope Javascript will have 128bit integers by then, shifting the problem to future
    // universes.
    tempFileNameCounter += 1;

    return 'tmp-' + tempFileNameCounter.toString();
};

/**
 * Reads the first 100 characters of the given object and returns its type. If it is not a ONE
 * object it simply returns "BINARY".
 * @param {SHA256Hash} hash Hash identifying a ONE object in storage
 * @returns {Promise.<OneObjectTypeNamesAndBinary>} The type string of the given object
 * @throws {TypeError} Throw a TypeError if we detect a ONE object but the type string is not an
 * identifier for a recipe (that we know about)
 */
module.exports.getFileType = async function (
    hash: SHA256Hash
): Promise<OneObjectTypeNamesAndBinary> {
    let firstChars: string;

    try {
        firstChars = await StorageBase.getNCharacters(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (firstChars.startsWith(ObjectHelpers.MICRODATA_START)) {
        return ObjectHelpers.getTypeFromMicrodata(firstChars);
    }

    return BINARY;
};

/**
 * <b>Function is safe to be used in multi-step asynchronous writing operations:</b> This function
 * only writes to files using their contents' SHA-256 as filename. That means even if, as part
 * of a parent function, we have a pattern of 1) read file, 2) process, 3) write file it is not
 * possible to lose anything.
 *
 * The string will be stored under the name resulting from calculation of a crypto-hash over the
 * string, unless a hash is given (for map files stored under a fixed hash/name).
 * <b>NOTE: Unless a hash is given to store the file under existing files will never be
 * overwritten!</b> That is because this function is made for our special context, where all
 * files are stored under their SHA-256 hash as name, so overwriting a file would make no sense.
 * Instead, if no hash (filename) is given if a file exists a status of CREATION_STATUS.EXISTS
 * is returned and we simply assume the already existing file has the exact same content.
 * @param {string} str A UTF-8 string
 * @returns {Promise.<FileCreation>} A promise with the result of the object creation.
 */
module.exports.storeUTF8Clob = async function (str: string): Promise<FileCreation> {
    if (str === undefined || str.length === 0) {
        throw new TypeError('String undefined or it has zero length');
    }

    // The name for the microdata object is the crypto-hash over its text representation
    const objHash: SHA256Hash = await CryptoHelpers.createCryptoHash(str);

    let status: ObjectCreationStatus;

    try {
        status = await StorageBase.writeUTF8TextFile(str, objHash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        objHash,
        status
    };
};
