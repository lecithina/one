// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import type {OneUnversionedObjectTypes, Void} from '../core-types.js';
import type {StorageDirTypes} from '../storage-base-common.js';
import type {FileCreation, ObjectCreationStatus, UnversionedObjectResult} from '../storage.js';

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

// eslint-disable-next-line import/no-unresolved
import {File, Iterator} from 'file';

import {createCryptoHash} from './crypto-helpers.js';
import {CREATION_STATUS, decorateAsFileNotFoundError} from '../storage-base-common.js';
import {getTypeFromMicrodata} from '../util/object.js';

let STORAGE_BASE = '/spiffs/';

/**
 * @private
 * @static
 * @param {StorageDirTypes} [type='objects']
 * @returns {Array<string>} Synchronous I/O on this platform, so the return value is not a promise
 */
function readdir (type?: StorageDirTypes = 'objects'): Array<string> {
    const iterator = new Iterator(STORAGE_BASE);
    const files: Array<string> = [];
    let item;

    // noinspection JSAssignmentUsedAsCondition,AssignmentResultUsedJS
    while (item = iterator.next()) {  // eslint-disable-line no-cond-assign
        if (item.name.startsWith(type.charAt(0))) {
            files.push(item.name);
        }
    }

    return files;
}

/**
 * @private
 * @static
 * @returns {undefined} Synchronous I/O on this platform, so the return value is not a promise
 */
function wipeStorageFn (): void {
    const iterator = new Iterator(STORAGE_BASE);
    let item;

    // noinspection JSAssignmentUsedAsCondition,AssignmentResultUsedJS
    while (item = iterator.next()) {  // eslint-disable-line no-cond-assign
        if (!File.delete(STORAGE_BASE + item.name)) {
            throw new Error(`Could not delete ${STORAGE_BASE + item.name}`);
        }
    }
}

/**
 * There is nothing to initialize on the "Moddable" platform. There only is a flat SPIFFS filesystem
 * @static
 * @async
 * @param {SHA256Hash} _instanceIdHash
 * @param {boolean} [_createIfMissing] - If `true` and the instance does not yet exist it is
 * created, including all directories. If `false` and the instance does not exist the promise is
 * rejected with an error.
 * @param {boolean} [wipeStorage=false] - If `true` **all files in storage will be deleted** when
 * the instance is initialized. All files means *every single file*. Storage is wiped clean.
 * @param {string} [directory]
 * @returns {Promise<undefined>}
 */
async function initStorage (            // eslint-disable-line require-await
    _instanceIdHash: SHA256Hash,
    _createIfMissing?: boolean = false,
    wipeStorage?: boolean = false,
    directory?: string
): Promise<void> {
    if (directory !== undefined) {
        STORAGE_BASE = directory.endsWith('/') ? directory : directory + '/';
    }

    if (wipeStorage) {
        wipeStorageFn();
    }
}

/**
 * @static
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<string>} Resolves with a string. The promise is rejected if the file does
 * not exist.
 * @throws {TypeError} Rejects with a `TypeError` if no filename is given
 * @throws {Error} Rejects with an Error object whose name property is set to `FileNotFoundError`
 * if the file cannot be found
 */
function readUTF8TextFile (
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<string> {
    return new Promise((resolve, reject): void => {
        // Thrown inside the promise because this could legitimately happen outside of development.
        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        let file: Void<moddable$File>;
        let contents: string;

        try {
            file = new File(STORAGE_BASE + type.charAt(0) + filename);
            contents = file.read(String);
        } catch (err) {
            if (err.message.startsWith('File: file not found')) {
                return reject(
                    decorateAsFileNotFoundError(new Error(), filename, type)
                );
            }

            return reject(err);
        } finally {
            if (file !== undefined) {
                file.close();
            }
        }

        resolve(contents);
    });
}

/**
 * **Note that existing files will NOT be overwritten!** That is because this function is
 * made for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 *
 * **This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!**
 * @static
 * @param {string} contents
 * @param {string} filename - Plain filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given
 */
function writeUTF8TextFile (
    contents: string,
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<ObjectCreationStatus> {
    return new Promise((resolve, reject): void => {
        // Errors created inside the promise because this could legitimately happen in production.
        if (contents === undefined) {
            throw new TypeError('No contents given');
        }

        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        const path: string = STORAGE_BASE + type.charAt(0) + filename;

        if (File.exists(path)) {
            return resolve(CREATION_STATUS.EXISTS);
        }

        let file: Void<moddable$File>;

        try {
            file = new File(path, true);
            file.write(contents);
        } catch (err) {
            return reject(err);
        } finally {
            if (file !== undefined) {
                file.close();
            }
        }

        resolve(CREATION_STATUS.NEW);
    });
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
 * @param {string} filename - Plain filename
 * @param {('version-maps' | 'reverse-maps')} type
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
function writeUTF8SystemMapFile (
    contents: string,
    filename: string,
    type: 'version-maps' | 'reverse-maps'
): Promise<ObjectCreationStatus> {
    return new Promise((resolve, reject): void => {
        // Errors created inside the promise because this could legitimately happen in production.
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

        const path: string = STORAGE_BASE + type.charAt(0) + filename;

        let file: Void<moddable$File>;

        try {
            file = new File(path, true);
            // To make sure this overrides the file if it already exists.
            // Performs fseek(file, 0, SEEK_SET) on ESP32
            file.position = 0;
            file.write(contents);
        } catch (err) {
            return reject(err);
        } finally {
            if (file !== undefined) {
                file.close();
            }
        }

        resolve(CREATION_STATUS.NEW);
    });
}

/**
 * **This function is reserved for system internal version-map and reverse-map files.** All other
 * files written by ONE are static, and apart from PlanEnd object files saved under the SHA-256
 * hash of their contents.
 * @see module:system/storage-base.writeUTF8TextFile
 * @static
 * @param {string} contents
 * @param {string} filename - Plain filename without directory
 * @param {('reverse-maps'|'version-maps')} type
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
function appendUTF8SystemMapFile (
    contents: string,
    filename: string,
    type: 'reverse-maps' | 'version-maps'
): Promise<ObjectCreationStatus> {
    return new Promise((resolve, reject): void => {
        // Errors created inside the promise because this could legitimately happen in production.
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

        const path: string = STORAGE_BASE + type.charAt(0) + filename;

        let file: Void<moddable$File>;

        try {
            // Silently creates the file if it does not exist
            file = new File(path, true);
            // Performs fseek(file, length, SEEK_SET) on ESP32
            file.position = file.length;
            file.write(contents);
        } catch (err) {
            return reject(err);
        } finally {
            if (file !== undefined) {
                file.close();
            }
        }

        resolve(CREATION_STATUS.NEW);
    });
}

/**
 * This function supports the higher-level storage function that determines a stored files type.
 * By default the first 100 bytes are interpreted as UTF-8 characters and returned, but starting
 * position as well as the number of bytes can be adjusted.
 *
 * The method only works for the "objects" container, not for reverse maps, version maps or
 * temporary files. If used on a binary file it will produce garbage, but that is okay because
 * the function is used to be able to identify ONE objects.
 * @static
 * @param {string} filename - Hash of a ONE object or CLOB stored in the "objects" container.
 * @param {number} [position=0]
 * @param {number} [length=100]
 * @returns {Promise<string>} Returns length characters of the contents of the given file.
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 * @throws {Error} Throws an Error object whose name property is set to `FileNotFoundError` if the
 * file cannot be found
 */
function getNCharacters (
    filename: string,
    position?: number = 0,
    length?: number = 100
): Promise<string> {
    return new Promise((resolve, reject): void => {
        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        let file: Void<moddable$File>;
        let contents: string;

        try {
            file = new File(STORAGE_BASE + 'o' + filename);
            file.position = position;
            contents = file.read(String, length);
        } catch (err) {
            if (err.message.startsWith('File: file not found')) {
                return reject(
                    decorateAsFileNotFoundError(new Error(), filename, 'objects')
                );
            }

            return reject(err);
        } finally {
            if (file !== undefined) {
                file.close();
            }
        }

        resolve(contents);
    });
}

/**
 * @static
 * @param {string} filename - With full path
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<boolean>}
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 */
async function exists (  // eslint-disable-line require-await
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<boolean> {
    if (filename === undefined) {
        throw new TypeError('No filename given');
    }

    return File.exists(STORAGE_BASE + type.charAt(0) + filename);
}

/**
 * @static
 * @returns {Promise<Array<string>>}
 */
function listAllObjectHashes (): Promise<Array<SHA256Hash>> {
    return new Promise((resolve, _reject): void => {
        const files: Array<string> = readdir();

        resolve(
            // No checks: We assume the storage state to be normal.
            ((files: any): Array<SHA256Hash>)
        );
    });
}

/**
 * @static
 * @returns {Promise<Array<string>>}
 */
function listAllIdHashes (): Promise<Array<SHA256Hash>> {
    return new Promise((resolve, _reject): void => {
        const files: Array<string> = readdir('version-maps');

        resolve(
            // No checks: We assume the storage state to be normal.
            ((files: any): Array<SHA256Hash>)
        );
    });
}

/**
 * @static
 * @returns {Promise<Array<string>>}
 */
function listAllReverseMapNames (): Promise<Array<string>> {
    return new Promise((resolve, _reject): void => {
        const files: Array<string> = readdir('reverse-maps');

        resolve(files);
    });
}

/**
 * Reads the first 100 characters of the given object and returns its type. If it is not a ONE
 * object it simply returns "BINARY".
 * @static
 * @async
 * @param {SHA256Hash} hash - Hash identifying a ONE object in storage
 * @returns {Promise<string|'BINARY'>} The type string of the given microdata object, or 'BINARY'
 * if the given string does not look like ONE object microdata
 */
async function getFileType (
    hash: SHA256Hash
): Promise<string | 'BINARY'> {
    const firstChars: string = await getNCharacters(hash);

    return getTypeFromMicrodata(firstChars);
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
 * @async
 * @param {string} str - A UTF-8 string
 * @returns {Promise<FileCreation>} A promise with the result of the object creation.
 */
async function storeUTF8Clob (str: string): Promise<FileCreation> {
    if (str === undefined || str.length === 0) {
        throw new TypeError('String undefined or it has zero length');
    }

    // The name for the microdata object is the crypto-hash over its text representation
    const hash: SHA256Hash = await createCryptoHash(str);
    const status: ObjectCreationStatus = await writeUTF8TextFile(str, hash);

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
 * @param {Array<OneUnversionedObjectTypes>} _objs - Ignored because on this platform this
 * function has not been implemented
 * @returns {Promise<Array<UnversionedObjectResult>>} A promise with the result of the object
 * creation.
 */
function storeUnversionedObjects<T: OneUnversionedObjectTypes> (
    _objs: $ReadOnlyArray<T>
): Promise<Array<UnversionedObjectResult<T>>> {
    return Promise.reject(new Error('Not implemented'));
}

export {
    initStorage,
    readUTF8TextFile,
    writeUTF8TextFile,
    writeUTF8SystemMapFile,
    appendUTF8SystemMapFile,
    getNCharacters,
    exists,
    listAllObjectHashes,
    listAllIdHashes,
    listAllReverseMapNames,
    getFileType,
    storeUTF8Clob,
    storeUnversionedObjects
};
