/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/no-unused-vars, require-await */

/**
 * @module
 */

import {OneUnversionedObjectTypes, SHA256Hash, SHA256IdHash} from '@OneCoreTypes';
import {createError} from '../errors';
import {FileCreation, FileCreationStatus, UnversionedObjectResult} from '../storage';
import {StorageDirTypes} from '../storage-base-common';

/**
 * The arguments are different depending on the concrete platform. React Native and node.js want
 * a directory (string), for example, the browser wants a name of an IndexedDB database.
 * @static
 * @async
 * @param {SHA256IdHash} instanceIdHash
 * @param {boolean} [createIfMissing] - If `true` and the instance does not yet exist it is
 * created, including all directories. If `false` and the instance does not exist the promise is
 * rejected with an error.
 * @param {boolean} [wipeStorage=false] - If `true` **all files in storage will be deleted** when
 * the instance is initialized. All files means *every single file*. Storage is wiped clean.
 * @param {string} [directory] - Platform dependent optional identifier of the storage location.
 * One platform where the file system is used, such as node.js, this is a directory. In browsers
 * this is the name component of the IndexedDB database (the other component is the instance ID
 * hash).
 * If this is a directory, **independent of the platform always use "/" as path component
 * separator here.** *(We have to be flexible handling paths we get from the system, but we have
 * to standardize the paths we use in our cross-platform code.)*
 * @returns {Promise<undefined>}
 * @throws {Error} Throws a `Error` if the first parameter is not a hash
 */
export async function initStorage(
    instanceIdHash: SHA256IdHash,
    createIfMissing: boolean = false,
    wipeStorage: boolean = false,
    directory?: string
): Promise<void> {
    throw createError('DUMMY');
}

/**
 * Read the given file as UTF-8 string.
 * @static
 * @async
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<string>}
 * @throws {Error} Throws a `Error` if no filename is given
 * @throws {Error} Throws an Error whose name property is set to `FileNotFoundError` if the file
 * cannot be found
 */
export async function readUTF8TextFile(
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<string> {
    throw createError('DUMMY');
}

/**
 * **Note that existing files will not be overwritten!** That is because this function is
 * made for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 * @static
 * @async
 * @param {string} contents
 * @param {string} filename - Plain filename relative to STORAGE_DIR[type]
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists).
 * @throws {Error} Throws a `Error` if no filename and/or no contents is given
 */
export async function writeUTF8TextFile(
    contents: string,
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<FileCreationStatus> {
    throw createError('DUMMY');
}

/**
 * Used in version-map-updater and reverse-map-updater when removing entries from maps as part
 * of Plan rollback.
 *
 * **Note that existing files will be overwritten!** That is because this function is made
 * for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 *
 * The file is silently created if it does not exist.
 * @static
 * @async
 * @param {string} contents
 * @param {string} filename - Plain filename relative to STORAGE_DIR[type]
 * @param {('version-maps' | 'reverse-maps')} type
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 * @throws {Error} Throws a `Error` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
export async function writeUTF8SystemMapFile(
    contents: string,
    filename: string,
    type: 'version-maps' | 'reverse-maps'
): Promise<FileCreationStatus> {
    throw createError('DUMMY');
}

/**
 * **This function is reserved for system internal version-map and reverse-map files.** All other
 * files written by ONE are static, and apart from Plan object files saved under the SHA-256
 * hash of their contents.
 * **Note:** This function silently creates the file if it does not exist.
 * @static
 * @async
 * @param {string} contents
 * @param {string} filename - Plain filename without directory
 * @param {('reverse-maps'|'version-maps')} type
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method
 * @throws {Error} Throws a `Error` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
export async function appendUTF8SystemMapFile(
    contents: string,
    filename: string,
    type: 'reverse-maps' | 'version-maps'
): Promise<FileCreationStatus> {
    throw createError('DUMMY');
}

/**
 * This function supports the higher-level storage function that determines a stored files type.
 * By default the first 100 bytes are interpreted as UTF-8 characters and returned, but starting
 * position as well as the number of bytes can be adjusted.
 * If the function reads less than `length` characters it just returns what it was able to get
 * without raising an exception. If the file was shorter so be it, in the context of our main use
 * case, which is to get the beginning of the microdata string of a ONE object in storage to
 * determine the type, this is not an error condition.
 * @static
 * @async
 * @param {string} filename
 * @param {number} [position=0]
 * @param {number} [length=100]
 * @returns {Promise<string>} Returns length characters of the contents of the given file.
 * @throws {Error} Throws a `Error` if no filename is given
 * @throws {Error} Throws an Error whose name property is set to `FileNotFoundError` if the file
 * cannot be found
 */
export async function getNCharacters(
    filename: string,
    position: number = 0,
    length: number = 100
): Promise<string> {
    throw createError('DUMMY');
}

/**
 * @static
 * @async
 * @param {string} filename - With full path
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<boolean>}
 * @throws {Error} Throws a `Error` if no filename is given
 */
export async function exists(
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<boolean> {
    throw createError('DUMMY');
}

/**
 * @static
 * @async
 * @returns {Promise<SHA256Hash[]>}
 */
export async function listAllObjectHashes(): Promise<SHA256Hash[]> {
    throw createError('DUMMY');
}

/**
 * @static
 * @async
 * @returns {Promise<SHA256IdHash[]>}
 */
export async function listAllIdHashes(): Promise<SHA256IdHash[]> {
    throw createError('DUMMY');
}

/**
 * @static
 * @async
 * @returns {Promise<string[]>}
 */
export async function listAllReverseMapNames(): Promise<string[]> {
    throw createError('DUMMY');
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
export async function getFileType(hash: SHA256Hash): Promise<string | 'BINARY'> {
    throw createError('DUMMY');
}

/**
 * The string will be stored under the name resulting from calculation of a crypto-hash over the
 * string.
 *
 * This function is safe to be used in multi-step asynchronous writing operations: It only
 * writes to files using their contents' SHA-256 as filename. That means even if, as part
 * of a parent function, we have a pattern of 1) read file, 2) process, 3) write file it is not
 * possible to lose anything.
 *
 * **This function is not atomic.** Its two steps of creating the SHA-256 hash and of storing
 * the string are independent "await"-ed asynchronous operations, another store operation could
 * take place in between, if scheduled.
 * @static
 * @async
 * @param {string} str - A UTF-8 string
 * @returns {Promise<FileCreation>} A promise with the result of the object creation.
 */
export async function storeUTF8Clob(str: string): Promise<FileCreation> {
    throw createError('DUMMY');
}

/**
 * **TESTING ONLY** (that's why it is declared as private by JSDoc tag)
 *
 * **No reverse map updates**
 *
 * Bulk-store a number of unversioned objects all at once and in one IndexedDB transaction.
 * @private
 * @static
 * @async
 * @param {OneUnversionedObjectTypes[]} objs - Unversioned ONE objects in Javascript object
 * form.
 * @returns {Promise<UnversionedObjectResult[]>} A promise with the result of the object
 * creation.
 */
export async function storeUnversionedObjects<T extends OneUnversionedObjectTypes>(
    objs: ReadonlyArray<T>
): Promise<Array<UnversionedObjectResult<T>>> {
    throw createError('DUMMY');
}
