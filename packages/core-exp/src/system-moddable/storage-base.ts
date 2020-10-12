/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/require-await,@typescript-eslint/no-unsafe-call */

/**
 * @private
 * @module
 */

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

import {CLOB, HashTypes, Instance, OneObjectTypes, SHA256Hash, SHA256IdHash} from '@OneCoreTypes';
// @ts-ignore
import {File, Iterator} from 'file';
import {createError} from '../errors';
import {DEFAULT_STORAGE_DIRECTORY} from '../instance';

import {FileCreation, FileCreationStatus} from '../storage';
import {CREATION_STATUS, StorageDirTypes} from '../storage-base-common';
import {getTypeFromMicrodata} from '../util/object';
import {createCryptoHash} from './crypto-helpers';

let STORAGE_BASE = '/spiffs/';

/**
 * @private
 * @static
 * @param {(undefined|'o'|'v'|'r')} [typeChar='o'] - The first letter of the `StorageDirTypes` type
 * @returns {string[]} Synchronous I/O on this platform, so the return value is not a promise
 */
function readdir(typeChar: string = 'o'): string[] {
    const iterator = new Iterator(STORAGE_BASE);
    const files: string[] = [];
    let item;

    // noinspection JSAssignmentUsedAsCondition,AssignmentResultUsedJS
    while ((item = iterator.next())) {
        // eslint-disable-line no-cond-assign
        if (item.name.startsWith(typeChar)) {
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
function wipeStorageFn(): void {
    const iterator = new Iterator(STORAGE_BASE);
    let item;

    // noinspection JSAssignmentUsedAsCondition,AssignmentResultUsedJS
    while ((item = iterator.next())) {
        // eslint-disable-line no-cond-assign
        if (!File.delete(STORAGE_BASE + item.name)) {
            throw createError(`Could not delete ${STORAGE_BASE + item.name}`);
        }
    }
}

/**
 * There is nothing to initialize on the "Moddable" platform. There only is a flat SPIFFS filesystem
 * @static
 * @async
 * @param {object} options
 * @param {SHA256IdHash} options.instanceIdHash
 * @param {boolean} [options.wipeStorage=false] - If `true` **all files in storage will be
 * deleted** when the instance is initialized. All files means *every single file*. Storage is
 * wiped clean.
 * @param {string} [options.name] - Platform dependent optional identifier of the storage location.
 * One platform where the file system is used, such as node.js, this is a directory. In browsers
 * this is the name component of the IndexedDB database (the other component is the instance ID
 * hash).
 * If this is a directory, **independent of the platform always use "/" as path component
 * separator here.** *(We have to be flexible handling paths we get from the system, but we have
 * to standardize the paths we use in our cross-platform code.)*
 * @param {number} [options.nHashCharsForSubDirs=0] - In "object" storage, the first `n`
 * characters of o files name - a hexadecimal SHA-256 hash string - are used to locate the file in
 * a subdirectory of that name. For example, if a file name (hash) starts with "0fe123...." and
 * n=2, then the file will be located not in directory `objects/` but in directory
 * `objects/0f/`. This hierarchical storage option is only offered on *some* platforms. When
 * this option has a number higher than 0 on a platform that does not support it an error is thrown.
 * @param {boolean} [options.encryptStorage=false] - **Only if the platform supports it.**
 * If set to `true` all items in all storage spaces are encrypted. Storage space "private" is
 * always encrypted.
 * @param {string} [options.secretForStorageKey] - This secret is used to derive a key to be
 * used to en- and decrypt all items in all storage spaces, or only the ones in "private",
 * depending on the value of `encryptStorage`.
 * @returns {Promise<undefined>}
 * @throws {Error} Throws a `Error` if the first parameter is not a hash
 */
export async function initStorage({
    instanceIdHash, // eslint-disable-line @typescript-eslint/no-unused-vars
    wipeStorage = false,
    name = DEFAULT_STORAGE_DIRECTORY,
    nHashCharsForSubDirs = 0, // eslint-disable-line @typescript-eslint/no-unused-vars
    encryptStorage = false,
    secretForStorageKey // eslint-disable-line @typescript-eslint/no-unused-vars
}: {
    instanceIdHash: SHA256IdHash<Instance>;
    wipeStorage: boolean;
    name: string;
    nHashCharsForSubDirs: number;
    encryptStorage: boolean;
    secretForStorageKey: string;
}): Promise<void> {
    STORAGE_BASE = name.endsWith('/') ? name : name + '/';

    if (encryptStorage) {
        throw createError('SB-INIT5');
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
 * @throws {Error} Rejects with a `Error` if no filename is given
 * @throws {Error} Rejects with an Error object whose name property is set to `FileNotFoundError`
 * if the file cannot be found
 */
export function readUTF8TextFile(
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<string> {
    return new Promise((resolve, reject) => {
        if (filename === undefined) {
            throw createError('No filename given');
        }

        let file;
        let contents;

        try {
            file = new File(STORAGE_BASE + type.charAt(0) + filename);
            contents = file.read(String);
        } catch (err) {
            if (err.message.startsWith('File: file not found')) {
                // TODO
                return reject(createError('', {name: 'FileNotFoundError', filename, type}));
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
 * @static
 * @param {string} contents
 * @param {string} filename - Plain filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists).
 * @throws {Error} Throws a `Error` if no filename and/or no contents is given
 */
export function writeUTF8TextFile(
    contents: string,
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<FileCreationStatus> {
    return new Promise((resolve, reject) => {
        if (contents === undefined) {
            throw createError('No contents given');
        }

        if (filename === undefined) {
            throw createError('No filename given');
        }

        const path = STORAGE_BASE + type.charAt(0) + filename;

        if (File.exists(path)) {
            return resolve(CREATION_STATUS.EXISTS);
        }

        let file;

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
 * @static
 * @param {string} contents
 * @param {string} filename - Plain filename
 * @param {('version-maps' | 'reverse-maps')} type
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 * @throws {Error} Throws a `Error` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
export function writeUTF8SystemMapFile(
    contents: string,
    filename: string,
    type: 'version-maps' | 'reverse-maps'
): Promise<FileCreationStatus> {
    return new Promise((resolve, reject) => {
        if (contents === undefined) {
            throw createError('No contents given');
        }

        if (filename === undefined) {
            throw createError('No filename given');
        }

        if (type !== 'reverse-maps' && type !== 'version-maps') {
            throw createError(
                `Appending to files only supported for VersionMap and ReverseMap (found ${type})`
            );
        }

        const path = STORAGE_BASE + type.charAt(0) + filename;

        let file;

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
 * files written by ONE are static, and apart from Plan object files saved under the SHA-256
 * hash of their contents.
 * @see
 * {@link system/storage-base.module:ts.writeUTF8TextFile|system/storage-base.writeUTF8TextFile}
 * @static
 * @param {string} contents
 * @param {string} filename - Plain filename without directory
 * @param {('reverse-maps'|'version-maps')} type
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method
 * @throws {Error} Throws a `Error` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
export function appendUTF8SystemMapFile(
    contents: string,
    filename: string,
    type: 'reverse-maps' | 'version-maps'
): Promise<FileCreationStatus> {
    return new Promise((resolve, reject) => {
        if (contents === undefined) {
            throw createError('No contents given');
        }

        if (filename === undefined) {
            throw createError('No filename given');
        }

        if (type !== 'reverse-maps' && type !== 'version-maps') {
            throw createError(
                `Appending to files only supported for VersionMap and ReverseMap (found ${type})`
            );
        }

        const path = STORAGE_BASE + type.charAt(0) + filename;

        let file;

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
 *
 * If the function reads less than `length` characters it just returns what it was able to get
 * without raising an exception. If the file was shorter so be it, in the context of our main use
 * case, which is to get the beginning of the microdata string of a ONE object in storage to
 * determine the type, this is not an error condition.
 * @static
 * @param {string} filename - Hash of a ONE object or CLOB stored in the "objects" container.
 * @param {number} [position=0]
 * @param {number} [length=100]
 * @returns {Promise<string>} Returns length characters of the contents of the given file.
 * @throws {Error} Throws a `Error` if no filename is given
 * @throws {Error} Throws an Error object whose name property is set to `FileNotFoundError` if the
 * file cannot be found
 */
export function getNCharacters(
    filename: string,
    position: number = 0,
    length: number = 100
): Promise<string> {
    return new Promise((resolve, reject) => {
        if (filename === undefined) {
            throw createError('No filename given');
        }

        let file;
        let contents;

        try {
            file = new File(STORAGE_BASE + 'o' + filename);
            file.position = position;
            contents = file.read(String, length);
        } catch (err) {
            if (err.message.startsWith('File: file not found')) {
                // TODO
                return reject(createError('', {name: 'FileNotFoundError', filename}));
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
 * @throws {Error} Throws a `Error` if no filename is given
 */
export async function exists(
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<boolean> {
    if (filename === undefined) {
        throw createError('No filename given');
    }

    return File.exists(STORAGE_BASE + type.charAt(0) + filename);
}

/**
 * @static
 * @returns {Promise<SHA256Hash[]>}
 */
export function listAllObjectHashes(): Promise<Array<SHA256Hash<HashTypes>>> {
    return new Promise((resolve, _reject) => {
        resolve(readdir() as Array<SHA256Hash<HashTypes>>);
    });
}

/**
 * @static
 * @returns {Promise<SHA256IdHash[]>}
 */
export function listAllIdHashes(): Promise<SHA256IdHash[]> {
    return new Promise((resolve, _reject) => {
        resolve(readdir('v') as SHA256IdHash[]);
    });
}

/**
 * @static
 * @returns {Promise<string[]>}
 */
export function listAllReverseMapNames(): Promise<string[]> {
    return new Promise((resolve, _reject) => {
        resolve(readdir('r'));
    });
}

/**
 * Reads the first 100 characters of the given object and returns its type. If it is not a ONE
 * object it simply returns "BLOB".
 * @static
 * @async
 * @param {SHA256Hash} hash - Hash identifying a ONE object in storage
 * @returns {Promise<string|'BLOB'>} The type string of the given microdata object, or 'BLOB'
 * if the given string does not look like ONE object microdata
 */
export async function getFileType(hash: SHA256Hash<HashTypes>): Promise<string | 'BLOB'> {
    const firstChars = await getNCharacters(hash);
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
export async function storeUTF8Clob<T extends OneObjectTypes | CLOB = CLOB>(
    str: string
): Promise<FileCreation<T>> {
    if (str === undefined || str.length === 0) {
        throw createError('String undefined or it has zero length');
    }

    const hash = await createCryptoHash<T>(str);
    const status = await writeUTF8TextFile(str, hash);

    return {
        hash,
        status
    };
}
