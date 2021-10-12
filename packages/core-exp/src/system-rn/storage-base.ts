/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2017 and Maximilian Wisgickl 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/no-unsafe-call */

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

// @ts-ignore
import {default as RNFetchBlob} from 'react-native-fetch-blob';
import {createError} from '../errors';
import {PLATFORMS} from '../platforms';

import type {CLOB, HashTypes, Instance, OneObjectTypes} from '../recipes';
import type {FileCreation, FileCreationStatus} from '../storage';
import type {StorageDirTypes} from '../storage-base-common';
import {CREATION_STATUS} from '../storage-base-common';
import {getTypeFromMicrodata} from '../util/object';
import {substrForceMemCopy} from '../util/string';
import type {SHA256Hash, SHA256IdHash} from '../util/type-checks';
import {isInteger, isString} from '../util/type-checks-basic';
import {createCryptoHash} from './crypto-helpers';

const {
    exists: fileExists,
    ls,
    mkdir,
    readFile,
    appendFile,
    createFile,
    writeFile,
    unlink
} = RNFetchBlob.fs;

/**
 * This sets the names for the sub-directories - the initStorage() method prepends the parent-level
 * storage directory.
 * @private
 * @type {object}
 */
const STORAGE_DIR: Record<string, string> = {
    objects: '',
    tmp: '',
    'reverse-maps': '',
    'version-maps': '',
    private: ''
} as const;

export const DEFAULT_STORAGE_DIRECTORY = 'OneDB';

/**
 * @static
 * @param {StorageDirTypes} type
 * @returns {StorageDirTypes} Returns the storage directory for the given storage type
 * @throws {Error} Throws an error if the database has not yet been initialized
 */
export function getStorageDirForFileType(type: StorageDirTypes): string {
    if (STORAGE_DIR.objects === '') {
        throw createError('SB-NO-INIT1');
    }

    return STORAGE_DIR[type];
}

/**
 * The reason for wrapping the existing RNFetchBlob.fs.mkdir function is to create a version
 * that filters EEXIST from the errors. That it can also create multiple directories instead of
 * taking just one parameter is the much less important reason.
 * @private
 * @static
 * @param {...string} directories
 * @returns {Promise<undefined>}
 */
async function mkDirs(...directories: string[]): Promise<void> {
    // We don't just return the promise because this is a syntactically cheap way to return
    // the promised (no pun intended) undefined (void) for success
    await Promise.all(
        directories.map(async directory => {
            try {
                await mkdir(directory);
            } catch (err) {
                if (err.code !== 'EEXIST') {
                    throw err;
                }
            }
        })
    );
}

/**
 * @private
 * @static
 * @param {...string} directories
 * @returns {Promise<undefined>}
 */
async function wipeStorageFn(...directories: string[]): Promise<void> {
    await Promise.all(
        directories.map(async directory => {
            const files: string[] = await ls(directory);
            await Promise.all(files.map(file => unlink(directory + '/' + file)));
        })
    );
}

/**
 * The react-native specific storage initialization involves creation of the given directory
 * if it does not exist yet (but this is not recursive so the parent directory has to already
 * exist).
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
 * @param {string|null} [options.secretForStorageKey] - This secret is used to derive a key to be
 * used to en- and decrypt all items in all storage spaces, or only the ones in "private",
 * depending on the value of `encryptStorage`.
 * @returns {Promise<undefined>}
 * @throws {Error} Throws an `Error` if the first parameter is not a hash
 */
export async function initStorage({
    instanceIdHash,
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
    secretForStorageKey: string | null;
}): Promise<void> {
    if (encryptStorage) {
        throw createError('SB-INIT5');
    }

    if (secretForStorageKey === null) {
        throw createError('SB-INIT6');
    }

    // Prepend the given directory to the already chosen sub-directory names. The storage space
    // for BLOBs is shared across all instances, all others are per Instance ID hash.
    // NOTE: We use the existing object already assigned to STORAGE_DIR instead of assigning a
    // new object deliberately to avoid problems with other modules' imports of that
    // object reference.
    for (const key of Object.keys(STORAGE_DIR)) {
        STORAGE_DIR[key] = name + '/' + instanceIdHash + '/' + key;
    }

    await mkDirs(name);
    await mkDirs(name + '/' + instanceIdHash);
    await mkDirs(...Object.keys(STORAGE_DIR).map(key => STORAGE_DIR[key]));

    if (wipeStorage) {
        await wipeStorageFn(...Object.keys(STORAGE_DIR).map(key => STORAGE_DIR[key]));
    }
}

export function closeStorage(): void {
    throw createError(`closeStorage() not implemented on ${PLATFORMS.REACT_NATIVE}`);
}

export async function deleteStorage(): Promise<void> {
    throw createError(`deleteStorage() not implemented on ${PLATFORMS.REACT_NATIVE}`);
}

/**
 * Interface to react-native-fetch-blob's method fs.readFile()
 * @static
 * @async
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<string>} Resolves with a string. The promise is rejected if the file does not
 * exist.
 * @throws {Error} Throws an `Error` if no filename is given
 * @throws {Error} Throws an `Error` whose name property is 'FileNotFoundError' if the file
 * cannot be found
 */
export async function readUTF8TextFile(
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<string> {
    if (filename === undefined) {
        throw createError('SB-READ1');
    }

    try {
        return await readFile(STORAGE_DIR[type] + '/' + filename, 'utf8');
    } catch (err) {
        // This string is from package react-native-fetch-blob' function readFile(), files
        // android/src/main/java/com/RNFetchBlob/RNFetchBlobFS.java and
        // ios/RNFetchBlob/RNFetchBlob.m
        if (err.code === 'ENOENT') {
            throw createError('SB-READ2', {name: 'FileNotFoundError', filename, type});
        }

        throw err;
    }
}

/**
 * Read *a section* of the given UTF-8 encoded file as string.
 * @static
 * @async
 * @param {string} filename
 * @param {number} offset - Where to start reading the UTF-8 encoded file. On this platform
 * this is a character offset, since we don't have access to their byte representation. If the
 * offset is negative it is counted backwards from the end of the file.
 * @param {number} length - How many characters to read (same as bytes assuming UTF-8 encoded
 * ASCII set characters) starting at the given offset (always forward)..
 * @returns {Promise<string>} - Returns the given string section
 * @param {StorageDirTypes} [type='objects']
 * @throws {Error} Throws an `Error` if a parameter is missing
 * @throws {Error} Throws an Error whose name property is set to `FileNotFoundError` if the file
 * cannot be found
 */
export async function readASCIITextFileSection(
    filename: string,
    offset: number,
    length: number,
    type: StorageDirTypes = 'objects'
): Promise<string> {
    if (!isString(filename) || !isInteger(offset) || !isInteger(length)) {
        throw createError('SB-RASEC1', {filename, type, offset, length});
    }

    const contents = await readUTF8TextFile(filename, type);

    if (offset < 0) {
        if (-offset < length) {
            throw createError('SB-RASEC3', {filename, type, offset, length});
        }

        if (-offset > contents.length) {
            throw createError('SB-RASEC4', {filename, type, offset, length, size: contents.length});
        }
    } else if (offset + length > contents.length) {
        throw createError('SB-RASEC5', {filename, type, offset, length, size: contents.length});
    }

    return contents.substr(offset, length);
}

/**
 * **Note that existing files will not be overwritten!** That is because this function is made
 * for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 * @static
 * @async
 * @param {string} contents
 * @param {string} filename - Plain filename relative to STORAGE_DIR
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists).
 * @throws {Error} Throws an `Error` if no filename and/or no contents is given
 */
export async function writeUTF8TextFile(
    contents: string,
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<FileCreationStatus> {
    if (contents === undefined) {
        throw createError('SB-WRITE1');
    }

    if (filename === undefined) {
        throw createError('SB-WRITE2');
    }

    try {
        // Unlike RNFB.fs.writeFile() RNFB.fs.createFile() throws an error if the file exists
        await createFile(STORAGE_DIR[type] + '/' + filename, contents, 'utf8');
    } catch (err) {
        if (err.code !== 'EEXIST') {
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
 * @static
 * @async
 * @param {string} contents
 * @param {string} filename - Plain filename relative to STORAGE_DIR
 * @param {('version-maps'|'reverse-maps')} type
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 * @throws {Error} Throws an `Error` if no filename and/or no contents is given, or if the 3rd
 * parameter is not "reverse-maps" or "version-maps"
 */
export async function writeUTF8SystemMapFile(
    contents: string,
    filename: string,
    type: 'version-maps' | 'reverse-maps'
): Promise<FileCreationStatus> {
    if (contents === undefined) {
        throw createError('SB-WRITEM1');
    }

    if (filename === undefined) {
        throw createError('SB-WRITEM2');
    }

    if (type !== 'reverse-maps' && type !== 'version-maps') {
        throw createError('SB-WRITEM3', {type});
    }

    // Unlike RNFB.fs.createFile() RNFB.fs.writeFile() silently overwrites existing files
    await writeFile(STORAGE_DIR[type] + '/' + filename, contents, 'utf8');

    return CREATION_STATUS.NEW;
}

/**
 * **This function is reserved for system internal version-map and reverse-map files.** All other
 * files written by ONE are static, and apart from Plan object files saved under the SHA-256
 * hash of their contents.
 * @static
 * @async
 * @param {string} contents
 * @param {string} filename - Plain filename without directory
 * @param {('version-maps'|'reverse-maps')} type
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method - for the purposes of ONE, a contents change indeed creates a "new file"
 * @throws {Error} Throws an `Error` if no filename and/or no contents is given, or if the 3rd
 * parameter is not "reverse-maps" or "version-maps"
 */
export async function appendUTF8SystemMapFile(
    contents: string,
    filename: string,
    type: 'version-maps' | 'reverse-maps'
): Promise<FileCreationStatus> {
    if (contents === undefined) {
        throw createError('SB-APPEND1');
    }

    if (filename === undefined) {
        throw createError('SB-APPEND2');
    }

    if (type !== 'reverse-maps' && type !== 'version-maps') {
        throw createError('SB-APPEND3', {type});
    }

    const mapExists = await fileExists(STORAGE_DIR[type] + '/' + filename);

    // Returns nr. of bytes written (ignored), and silently creates the file if it does not
    // exist
    await appendFile(STORAGE_DIR[type] + '/' + filename, contents, 'utf8');

    return mapExists ? CREATION_STATUS.EXISTS : CREATION_STATUS.NEW;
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
 * @throws {Error} Throws an `Error` if no filename is given
 * @throws {Error} Throws an `Error` whose name property is 'FileNotFoundError' if the file
 * cannot be found
 */
export async function getNCharacters(
    filename: string,
    position: number = 0,
    length: number = 256
): Promise<string> {
    const value = await readUTF8TextFile(filename);

    // Force allocation of a new string: Otherwise the runtime may keep the entire potentially
    // large original string in memory.
    return substrForceMemCopy(value, position, length);
}

/**
 * @static
 * @async
 * @param {string} filename - With full path
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<boolean>}
 * @throws {Error} Throws an `Error` if no filename is given
 */
export async function exists(
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<boolean> {
    if (filename === undefined) {
        throw createError('SB-EXISTS');
    }

    return await fileExists(STORAGE_DIR[type] + '/' + filename);
}

/**
 * @static
 * @async
 * @returns {Promise<SHA256Hash[]>}
 */
export async function listAllObjectHashes(): Promise<Array<SHA256Hash<HashTypes>>> {
    return (await ls(STORAGE_DIR.objects)) as Array<SHA256Hash<HashTypes>>;
}

/**
 * @static
 * @async
 * @returns {Promise<SHA256IdHash[]>}
 */
export async function listAllIdHashes(): Promise<SHA256IdHash[]> {
    return (await ls(STORAGE_DIR['version-maps'])) as SHA256IdHash[];
}

/**
 * @static
 * @async
 * @returns {Promise<string[]>}
 */
export async function listAllReverseMapNames(): Promise<string[]> {
    return (await ls(STORAGE_DIR['reverse-maps'])) as string[];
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
        throw createError('SB-STORE');
    }

    const hash = await createCryptoHash<T>(str);
    const status = await writeUTF8TextFile(str, hash);

    return {
        hash,
        status
    };
}

/**
 * Checks if the instance exists or not.
 * @returns {Promise<boolean>}
 */
export async function doesStorageExist(): Promise<boolean> {
    throw new Error(`Function doesStorageExist() is not implemented on ${PLATFORMS.REACT_NATIVE}`);
}
