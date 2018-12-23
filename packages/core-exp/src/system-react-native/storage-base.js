// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2017 and Maximilian Wisgickl 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import type {OneObjectTypeNamesAndBinary, OneUnversionedObjectTypes} from '../core-types.js';
import type {StorageDirTypes} from '../storage-base-common.js';
import type {FileCreation, ObjectCreationStatus, UnversionedObjectResult} from '../storage.js';
import type {Null} from '../util/type-checks.js';

/*
 * NOTE ABOUT ERRORS
 *
 * Low-level functions for file-access don't throw standard Javascript errors, they throw SYSTEM
 * errors: see https://nodejs.org/api/errors.html#errors_system_errors for details.
 *
 * General errors are just passed through as-is with the current function added to the stacktrace.
 * Some errors, at this point FileNotFoundError, are "normalized" - created new and they will be
 * platform-independent.
 */

import {default as RNFetchBlob} from 'react-native-fetch-blob';

import {createCryptoHash} from './crypto-helpers.js';
import {getTypeFromMicrodata, MICRODATA_START} from '../util/object.js';
import {CREATION_STATUS, decorateAsFileNotFoundError} from '../storage-base-common.js';
import {isHash} from '../util/type-checks.js';
import {BINARY} from '../object-recipes.js';

/**
 * This sets the names for the sub-directories - the init() method prepends the parent-level
 * storage directory.
 * @private
 * @type {Object}
 */
const STORAGE_DIR = {
    objects: '',
    tmp: '',
    'reverse-maps': '',
    'version-maps': ''
};

/**
 * @static
 * @returns {StorageDirTypes} Returns the storage directory for the given storage type
 * @throws {Error} Throws an error if the database has not yet been initialized
 */
export function getStorageDirs (type: StorageDirTypes): string {
    if (STORAGE_DIR.objects === '') {
        throw new Error('DB not initialized');
    }

    return STORAGE_DIR[type];
}

/**
 * The reason for wrapping the existing RNFetchBlob.fs.mkdir function is to create a version
 * that filters EEXIST from the errors. That it can also create multiple directories instead of
 * taking just one parameter is the much less important reason.
 * @private
 * @param {...string} directories
 * @returns {Promise<undefined>)
 */
async function mkDirs (...directories: Array<string>): Promise<void> {
    // We don't just return the promise because this is a syntactically cheap way to return
    // the promised (no pun intended) undefined (void) for success
    await Promise.all(
        directories.map(async (directory: string) => {
            // try/catch instead of using normal promise.catch(err => ...) because it creates
            // the better stack trace in case of failure, plus overall Javascript development
            // seems to go in a direction where the original promise syntax will be used less
            try {
                // In case of success this function's promise resolves with boolean "true", which
                // we can ignore
                await RNFetchBlob.fs.mkdir(directory);
            } catch (err) {
                if (err && err.code !== 'EEXIST') {
                    err.stack += (new Error()).stack;
                    throw err;
                }
            }
        })
    );
}

/**
 * The react-native specific storage initialization involves creation of the given directory
 * if it does not exist yet (but this is not recursive so the parent directory has to already
 * exist).
 *
 * **Note:**
 * The `directory` parameter is declared as "optional" even though it is not because this
 * platform-specific implementation of this method is only one implementation and others don't
 * require a parameter. An application using ONE with Flow types might get errors depending on
 * which platform specific version is in `lib/system/` so we need to keep the APIs of the
 * different platform files synchronized. That means no static typing, but there is a runtime
 * check anyway.
 * @static
 * @param {SHA256Hash} instanceIdHash
 * @param {boolean} [createIfMissing] If `true` and the instance does not yet exist it is
 * created, including all directories. If `false` and the instance does not exist the promise is
 * rejected with an error.
 * @param {string} [directory='/storage/emulated/0/ONE/']
 * @returns {Promise<undefined>}
 * @throws {TypeError} Throws a `TypeError` if the first parameter is not a hash
 */
export async function init (
    instanceIdHash: SHA256Hash,
    createIfMissing?: boolean = false,
    directory?: string = '/storage/emulated/0/ONE/'
): Promise<void> {
    if (directory === undefined) {
        throw new TypeError('Required parameter "directory" is missing');
    }

    if (!isHash(instanceIdHash)) {
        throw new TypeError('The first parameter is not a hash');
    }

    const instanceExists: boolean = await RNFetchBlob.fs.exists(directory + '/' + instanceIdHash);

    if (!instanceExists && !createIfMissing) {
        throw new Error('Instance with ID hash ' + instanceIdHash + ' does not exist');
    }

    // Prepend the given directory to the already chosen sub-directory names. The storage space
    // for BLOBs is shared across all instances, all others are per Instance ID hash.
    // NOTE: We use the existing object already assigned to STORAGE_DIR instead of assigning a
    // new object deliberately to avoid problems with other modules' imports of that
    // object reference.
    for (const key: StorageDirTypes of Object.keys(STORAGE_DIR)) {
        STORAGE_DIR[key] = directory + '/' + instanceIdHash + '/' + key;
    }

    try {
        await mkDirs(directory);
        await mkDirs(directory + '/' + instanceIdHash);
        await mkDirs(...Object.keys(STORAGE_DIR).map((key: StorageDirTypes) => STORAGE_DIR[key]));
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

/**
 * Interface to react-native-fetch-blob's method fs.readFile()
 * @static
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<string>} Resolves with a string. The promise is rejected if the file does not
 * exist.
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 * @throws {FileNotFoundError} Throws a `FileNotFoundError` if the file cannot be found
 */
export async function readUTF8TextFile (
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<string> {
    if (filename === undefined) {
        throw new TypeError('No filename given');
    }

    let value: Null<string> = null;

    try {
        value = await RNFetchBlob.fs.readFile(STORAGE_DIR[type] + '/' + filename, 'utf8');
    } catch (err) {
        // This string is from package react-native-fetch-blob' function readFile(), files
        // android/src/main/java/com/RNFetchBlob/RNFetchBlobFS.java and
        // ios/RNFetchBlob/RNFetchBlob.m
        if (err.code === 'ENOENT') {
            throw decorateAsFileNotFoundError(new Error(), filename, type);
        }

        err.stack += (new Error()).stack;
        throw err;
    }

    return value;
}

/**
 * **Note that existing files will not be overwritten!** That is because this function is made
 * for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 *
 * **This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!**
 * @static
 * @param {string} contents
 * @param {string} filename Plain filename relative to STORAGE_DIR
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given
 */
export async function writeUTF8TextFile (
    contents: string,
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<ObjectCreationStatus> {
    if (filename === undefined) {
        throw new TypeError('No filename given');
    }

    if (contents === undefined) {
        throw new TypeError('No contents given');
    }

    try {
        // Unlike RNFB.fs.writeFile() RNFB.fs.createFile() throws an error if the file exists
        await RNFetchBlob.fs.createFile(STORAGE_DIR[type] + '/' + filename, contents, 'utf8');
    } catch (err) {
        if (err.code !== 'EEXIST') {
            err.stack += (new Error()).stack;
            throw err;
        }

        return CREATION_STATUS.EXISTS;
    }

    return CREATION_STATUS.NEW;
}

/**
 * Used in version-map-updater and reverse-map-updater when removing entries from maps as part
 * of Plan rollback.
 *
 * **Note that existing files will be overwritten!** That is because this function is made
 * for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 *
 * **This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!**
 * @static
 * @param {string} contents
 * @param {string} filename Plain filename relative to STORAGE_DIR
 * @param {('version-maps' | 'reverse-maps')} type
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
export async function writeUTF8SystemMapFile (
    contents: string,
    filename: string,
    type: 'version-maps' | 'reverse-maps'
): Promise<ObjectCreationStatus> {
    if (filename === undefined) {
        throw new TypeError('No filename given');
    }

    if (contents === undefined) {
        throw new TypeError('No contents given');
    }

    if (type !== 'reverse-maps' && type !== 'version-maps') {
        throw new TypeError(
            `Appending to files only supported for VersionMap and ReverseMap (found ${type})`
        );
    }

    try {
        // Unlike RNFB.fs.createFile() RNFB.fs.writeFile() silently overwrites existing files
        await RNFetchBlob.fs.writeFile(STORAGE_DIR[type] + '/' + filename, contents, 'utf8');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return CREATION_STATUS.NEW;
}

/**
 * **This function is reserved for system internal version-map and reverse-map files.** All other
 * files written by ONE are static, and apart from PlanEnd object files saved under the SHA-256
 * hash of their contents.
 * @static
 * @param {string} contents
 * @param {string} filename Plain filename without directory
 * @param {('reverse-maps'|'version-maps')} type
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method - for the purposes of ONE, a contents change indeed creates a "new file"
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
export async function appendUTF8SystemMapFile (
    contents: string,
    filename: string,
    type: 'reverse-maps' | 'version-maps'
): Promise<ObjectCreationStatus> {
    if (contents === undefined) {
        throw new TypeError('No contents given');
    }

    if (filename === undefined) {
        throw new TypeError('No filename given');
    }

    if (type !== 'reverse-maps' && type !== 'version-maps') {
        throw new TypeError(
            `Appending to files only supported for VersionMap and ReverseMap (found ${type})`
        );
    }

    try {
        // Returns nr. of bytes written (ignored), and silently creates the file if it does not
        // exist
        await RNFetchBlob.fs.appendFile(STORAGE_DIR[type] + '/' + filename, contents, 'utf8');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return CREATION_STATUS.NEW;
}

/**
 * This function supports the higher-level storage function that determines a stored files type.
 * By default the first 100 bytes are interpreted as UTF-8 characters and returned, but starting
 * position as well as the number of bytes can be adjusted.
 * @static
 * @param {string} filename
 * @param {number} [position=0]
 * @param {number} [length=100]
 * @returns {Promise<string>} Returns length characters of the contents of the given file.
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 * @throws {FileNotFoundError} Throws a `FileNotFoundError` if the file cannot be found
 */
export async function getNCharacters (
    filename: string,
    position?: number = 0,
    length?: number = 100
): Promise<string> {
    let value: string;

    try {
        value = await readUTF8TextFile(filename);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return value.substr(position, length);
}

/**
 * @static
 * @param {string} filename With full path
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<boolean>}
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 */
export async function exists (
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<boolean> {
    if (filename === undefined) {
        throw new TypeError('No filename given');
    }

    try {
        // The "await" enables the try/catch for the promise
        return await RNFetchBlob.fs.exists(STORAGE_DIR[type] + '/' + filename);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

/**
 * @static
 * @returns {Promise<Array<string>>}
 */
export async function listAllObjectHashes (): Promise<SHA256Hash[]> {
    try {
        // The "await" enables the try/catch for the promise
        return await RNFetchBlob.fs.ls(STORAGE_DIR.objects);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

/**
 * @static
 * @returns {Promise<Array<string>>}
 */
export async function listAllIdHashes (): Promise<SHA256Hash[]> {
    try {
        // The "await" enables the try/catch for the promise
        return await RNFetchBlob.fs.ls(STORAGE_DIR['version-maps']);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

/**
 * @static
 * @returns {Promise<Array<string>>}
 */
export async function listAllReverseMapNames (): Promise<Array<string>> {
    try {
        // The "await" enables the try/catch for the promise
        return await RNFetchBlob.fs.ls(STORAGE_DIR['reverse-maps']);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

/**
 * Reads the first 100 characters of the given object and returns its type. If it is not a ONE
 * object it simply returns "BINARY".
 * @static
 * @param {SHA256Hash} hash Hash identifying a ONE object in storage
 * @returns {Promise<OneObjectTypeNamesAndBinary>} The type string of the given object
 * @throws {TypeError} Throw a TypeError if we detect a ONE object but the type string is not an
 * identifier for a recipe (that we know about)
 */
export async function getFileType (
    hash: SHA256Hash
): Promise<OneObjectTypeNamesAndBinary> {
    let firstChars: string;

    try {
        firstChars = await getNCharacters(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (firstChars.startsWith(MICRODATA_START)) {
        return getTypeFromMicrodata(firstChars);
    }

    return BINARY;
}

/**
 * The string will be stored under the name resulting from calculation of a crypto-hash over the
 * string.
 *
 * This function is safe to be used in multi-step asynchronous writing operations: It only
 * writes to files using their contents' SHA-256 as filename. That means even if, as part
 * of a parent function, we have a pattern of 1) read file, 2) process, 3) write file it is not
 * possible to lose anything.
 * @static
 * @param {string} str A UTF-8 string
 * @returns {Promise<FileCreation>} A promise with the result of the object creation.
 */
export async function storeUTF8Clob (str: string): Promise<FileCreation> {
    if (str === undefined || str.length === 0) {
        throw new TypeError('String undefined or it has zero length');
    }

    // The name for the microdata object is the crypto-hash over its text representation
    const hash: SHA256Hash = await createCryptoHash(str);

    let status: ObjectCreationStatus;

    try {
        status = await writeUTF8TextFile(str, hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        hash,
        status
    };
}

/**
 * **TESTING ONLY**
 *
 * **No reverse map updates**
 *
 * Bulk-store a number of unversioned objects all at once and in one IndexedDB transaction.
 * @static
 * @param {Array<OneUnversionedObjectTypes>} objs Unversioned ONE objects in Javascript object
 * form.
 * @returns {Promise<Array<UnversionedObjectResult>>} A promise with the result of the object
 * creation.
 */
export function storeUnversionedObjects <T: OneUnversionedObjectTypes> (
    objs: $ReadOnlyArray<T>
): Promise<Array<UnversionedObjectResult<T>>> {
    return Promise.reject(new Error('Not implemented'));
}
