// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    OneObjectTypeNamesAndBinary,
    OneObjectTypes,
    OneUnversionedObjectTypes,
    RecipeObj
} from '../core-types.js';
import type {FileCreation, ObjectCreationStatus, UnversionedObjectCreation} from '../storage.js';
import type {StorageDirTypes} from '../storage-base-common.js';

/**
 * Platform-specific string constant, one of 'rn' (React Native), 'browser', 'node' (node.js)
 * The value of this constant will be one of
 * {@link module:storage-base-common:PLATFORMS|storage-base-common:PLATFORMS}. Import that enum
 * and use its keys rather than string constants!
 * @type {string}
 */
module.exports.platform = undefined;

/**
 * The arguments are different depending on the concrete platform. React Native and node.js want
 * a directory (string), for example, the browser wants a name of an IndexedDB database.
 * @param {SHA256Hash} instanceIdHash
 * @param {boolean} [createIfMissing] If `true` and the instance does not yet exist it is
 * created, including all directories. If `false` and the instance does not exist the promise is
 * rejected with an error.
 * @param {...*} optionalArgs
 * @returns {Promise.<undefined>}
 * @throws {TypeError} Throws a `TypeError` if the first parameter is not a hash
 */
module.exports.init = function (
    instanceIdHash: SHA256Hash,
    createIfMissing?: boolean = false,
    ...optionalArgs: any
): Promise<void> {
    return Promise.reject(new Error('dummy'));
};

/**
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise.<string>}
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 * @throws {FileNotFoundError} Throws a `FileNotFoundError` if the file cannot be found
 */
module.exports.readUTF8TextFile = function (
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<string> {
    return Promise.reject(new Error('dummy'));
};

/**
 * <b>Note that existing files will not be overwritten!</b> That is because this function is
 * made for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 *
 * <b>This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!</b>
 *
 * @param {string} contents
 * @param {string} filename Plain filename relative to STORAGE_DIR[type]
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise.<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given
 */
module.exports.writeUTF8TextFile = function (
    contents: string,
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<ObjectCreationStatus> {
    return Promise.reject(new Error('dummy'));
};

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
 * The file is silently created if it does not exist.
 *
 * @param {string} contents
 * @param {string} filename Plain filename relative to STORAGE_DIR[type]
 * @param {('version-maps' | 'reverse-maps')} type
 * @returns {Promise.<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
module.exports.writeUTF8SystemMapFile = function (
    contents: string,
    filename: string,
    type: 'version-maps' | 'reverse-maps'
): Promise<ObjectCreationStatus> {
    return Promise.reject(new Error('dummy'));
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
 * method
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
module.exports.appendUTF8SystemMapFile = function (
    contents: string,
    filename: string,
    type: 'reverse-maps' | 'version-maps'
): Promise<ObjectCreationStatus> {
    return Promise.reject(new Error('dummy'));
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
module.exports.getNCharacters = function (
    filename: string,
    position?: number = 0,
    length?: number = 100
): Promise<string> {
    return Promise.reject(new Error('dummy'));
};

/**
 * @param {string} filename With full path
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise.<boolean>}
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 */
module.exports.exists = function (
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<boolean> {
    return Promise.reject(new Error('dummy'));
};

/**
 * @returns {Promise.<SHA256Hash[]>}
 */
module.exports.listAllObjectHashes = function (): Promise<SHA256Hash[]> {
    return Promise.reject(new Error('dummy'));
};

/**
 * @returns {Promise.<SHA256Hash[]>}
 */
module.exports.listAllIdHashes = function (): Promise<SHA256Hash[]> {
    return Promise.reject(new Error('dummy'));
};

/**
 * @returns {Promise.<string[]>}
 */
module.exports.listAllReverseMapNames = function (): Promise<string[]> {
    return Promise.reject(new Error('dummy'));
};


/**
 * Reads the first 100 characters of the given object and returns its type. If it is not a ONE
 * object it simply returns "BINARY".
 * @param {SHA256Hash} hash Hash identifying a ONE object in storage
 * @returns {Promise.<OneObjectTypeNamesAndBinary>} The type string of the given object
 * @throws {TypeError} Throw a TypeError if we detect a ONE object but the type string is not an
 * identifier for a recipe (that we know about)
 */
module.exports.getFileType = function (hash: SHA256Hash): Promise<OneObjectTypeNamesAndBinary> {
    return Promise.reject(new Error('dummy'));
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
module.exports.storeUTF8Clob = function (str: string): Promise<FileCreation> {
    return Promise.reject(new Error('dummy'));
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
    return Promise.reject(new Error('dummy'));
};
