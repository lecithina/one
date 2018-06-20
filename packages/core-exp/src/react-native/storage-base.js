// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2017 and Maximilian Wisgickl 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */


import type {OneObjectTypeNamesAndBinary, OneUnversionedObjectTypes} from '../object-recipes.js';
import type {ObjectCreationStatus} from '../storage';
import type {StorageDirTypes} from '../storage-base-common';
import type {FileCreation, UnversionedObjectCreation} from '../storage.js';
import type {Null} from '../type-checks';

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

// Yes that module is not available, it's okay...
const RNFetchBlob = require('react-native-fetch-blob').default;

const CryptoHelpers = require('./crypto-helpers.js');
const ObjectHelpers = require('../object-helpers.js');
const Platforms = require('../platforms.js');
const StorageBaseCommon = require('../storage-base-common.js');
const TypeChecks = require('../type-checks.js');

const BINARY = require('../object-recipes.js').BINARY;

/**
 * Platform-specific string constant, here: storage-base-common:PLATFORMS.REACT_NATIVE
 * @type {string}
 */
module.exports.platform = Platforms.PLATFORMS.REACT_NATIVE;

// This sets the names for the sub-directories - the init() method prepends the parent-level
// storage directory.
module.exports.STORAGE_DIR = {
    objects: '',
    tmp: '',
    'reverse-maps': '',
    'version-maps': ''
};

const STORAGE_DIR = module.exports.STORAGE_DIR;

/**
 * The reason for wrapping the existing RNFetchBlob.fs.mkdir function is to create a version
 * that filters EEXIST from the errors. That it can also create multiple directories instead of
 * taking just one parameter is the much less important reason.
 * @private
 * @param {...string} directories
 * @returns {Promise.<undefined>)
 */
const mkDirs = async function (...directories: string[]): Promise<void> {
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
};

/**
 * The react-native specific storage initialization involves creation of the given directory
 * if it does not exist yet (but this is not recursive so the parent directory has to already
 * exist).
 *
 * <b>Note:</b>
 * The `directory` parameter is declared as "optional" even though it is not because this
 * platform-specific implementation of this method is only one implementation and others don't
 * require a parameter. An application using ONE with Flow types might get errors depending on
 * which platform specific version is in `lib/system/` so we need to keep the APIs of the
 * different platform files synchronized. That means no static typing, but there is a runtime
 * check anyway.
 * @param {SHA256Hash} instanceIdHash
 * @param {boolean} [createIfMissing] If `true` and the instance does not yet exist it is
 * created, including all directories. If `false` and the instance does not exist the promise is
 * rejected with an error.
 * @param {string} [directory='/storage/emulated/0/ONE/']
 * @returns {Promise.<undefined>}
 * @throws {TypeError} Throws a `TypeError` if the first parameter is not a hash
 */
module.exports.init = async function (
    instanceIdHash: SHA256Hash,
    createIfMissing?: boolean = false,
    directory?: string = '/storage/emulated/0/ONE/'
): Promise<void> {
    if (directory === undefined) {
        throw new TypeError('Required parameter "directory" is missing');
    }

    if (!TypeChecks.isHash(instanceIdHash)) {
        throw new TypeError('The first parameter is not an Instance ID hash');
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
};

/**
 * Interface to react-native-fetch-blob's method fs.readFile()
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise.<string>} Resolves with a string. The promise is rejected if the file does not
 * exist.
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 * @throws {FileNotFoundError} Throws a `FileNotFoundError` if the file cannot be found
 */
module.exports.readUTF8TextFile = async function (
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
            throw new StorageBaseCommon.FileNotFoundError(filename, type);
        } else {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    return value;
};

const readUTF8TextFile = module.exports.readUTF8TextFile;

/**
 * <b>Note that existing files will not be overwritten!</b> That is because this function is made
 * for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 *
 * <b>This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!</b>
 *
 * @param {string} contents
 * @param {string} filename Plain filename relative to STORAGE_DIR
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise.<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given
 */
module.exports.writeUTF8TextFile = async function (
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

        return StorageBaseCommon.CREATION_STATUS.EXISTS;
    }

    return StorageBaseCommon.CREATION_STATUS.NEW;
};

const writeUTF8TextFile = module.exports.writeUTF8TextFile;

/**
 * Used in version-map-updater and reverse-map-updater when removing entries from maps as part
 * of Plan rollback.
 *
 * <b>Note that existing files will be overwritten!</b> That is because this function is made
 * for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 *
 * <b>This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!</b>
 *
 * @param {string} contents
 * @param {string} filename Plain filename relative to STORAGE_DIR
 * @param {('version-maps' | 'reverse-maps')} type
 * @returns {Promise.<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
module.exports.writeUTF8SystemMapFile = async function (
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

    return StorageBaseCommon.CREATION_STATUS.NEW;
};

/**
 * <b>This function is reserved for system internal version-map and reverse-map files.</b> All other
 * files written by ONE are static, and apart from PlanEnd object files saved under the SHA-256
 * hash of their contents.
 * @param {string} contents
 * @param {string} filename Plain filename without directory
 * @param {('reverse-maps'|'version-maps')} type
 * @returns {Promise.<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method - for the purposes of ONE, a contents change indeed creates a "new file"
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
module.exports.appendUTF8SystemMapFile = async function (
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

    return StorageBaseCommon.CREATION_STATUS.NEW;
};

/**
 * This function supports the higher-level storage function that determines a stored files type.
 * By default the first 100 bytes are interpreted as UTF-8 characters and returned, but starting
 * position as well as the number of bytes can be adjusted.
 * @param {string} filename
 * @param {number} [position=0]
 * @param {number} [length=100]
 * @returns {Promise.<string>} Returns length characters of the contents of the given file.
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 * @throws {FileNotFoundError} Throws a `FileNotFoundError` if the file cannot be found
 */
module.exports.getNCharacters = async function (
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
};

const getNCharacters = module.exports.getNCharacters;

/**
 * @param {string} filename With full path
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise.<boolean>}
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 */
module.exports.exists = async function (
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<boolean> {
    if (filename === undefined) {
        throw new TypeError('No filename given');
    }

    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await RNFetchBlob.fs.exists(STORAGE_DIR[type] + '/' + filename);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @returns {Promise.<string[]>}
 */
module.exports.listAllObjectHashes = async function (): Promise<SHA256Hash[]> {
    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await RNFetchBlob.fs.ls(STORAGE_DIR.objects);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @returns {Promise.<string[]>}
 */
module.exports.listAllIdHashes = async function (): Promise<SHA256Hash[]> {
    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await RNFetchBlob.fs.ls(STORAGE_DIR['version-maps']);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @returns {Promise.<string[]>}
 */
module.exports.listAllReverseMapNames = async function (): Promise<string[]> {
    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await RNFetchBlob.fs.ls(STORAGE_DIR['reverse-maps']);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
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
        firstChars = await getNCharacters(hash);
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
 * The string will be stored under the name resulting from calculation of a crypto-hash over the
 * string.
 *
 * This function is safe to be used in multi-step asynchronous writing operations: It only
 * writes to files using their contents' SHA-256 as filename. That means even if, as part
 * of a parent function, we have a pattern of 1) read file, 2) process, 3) write file it is not
 * possible to lose anything.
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
        status = await writeUTF8TextFile(str, objHash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        objHash,
        status
    };
};

/**
 * **TESTING ONLY**
 *
 * **No reverse map updates**
 *
 * Bulk-store a number of unversioned objects all at once and in one IndexedDB transaction.
 * @param {Array.<OneUnversionedObjectTypes>} objs Unversioned ONE objects in Javascript object
 * form.
 * @returns {Promise.<Array.<UnversionedObjectCreation>>} A promise with the result of the object
 * creation.
 */
module.exports.storeUnversionedObjects = function <T: OneUnversionedObjectTypes> (
    objs: Array<T>
): Promise<Array<UnversionedObjectCreation<T>>> {
    return Promise.reject(new Error('Not implemented'));
};
