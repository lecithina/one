/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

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

import {
    access,
    appendFile,
    close,
    constants,
    mkdir,
    open,
    read,
    readdir,
    readFile,
    unlink,
    writeFile
} from 'fs';
import {join} from 'path';

import {createError} from '../errors';
import {DEFAULT_STORAGE_DIRECTORY} from '../instance';
import {FileCreation, FileCreationStatus} from '../storage';
import {CREATION_STATUS, StorageDirTypes} from '../storage-base-common';
import {getTypeFromMicrodata} from '../util/object';
import {createCryptoHash} from './crypto-helpers';

/**
 * Points to the sub-directories used to store data. The initStorage() method sets the concrete
 * values and prepends the parent directory received from the outside.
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

/**
 * @static
 * @param {StorageDirTypes} type
 * @returns {StorageDirTypes} Returns the storage directory for the given storage type
 * @throws {Error} Throws an error if the database has not yet been initialized
 */
export function getStorageDirForFileType(type: StorageDirTypes): string {
    if (STORAGE_DIR.objects === '') {
        throw createError('Storage not initialized');
    }

    return STORAGE_DIR[type];
}

/**
 * This function removes temporary files created when receiving streaming data: We can't
 * calculate the files SHA-256 until we have it all but we must start storing it immediately. If
 * for whatever reason the file is not renamed to the SHA-256 of its contents it should be
 * removed since we don't know what to do with it and it has no function.
 * @private
 * @param {string} dir
 * @returns {Promise<undefined>}
 */
function wipeFilesFromDir(dir: string): Promise<void> {
    return new Promise((resolve, reject) => {
        readdir(dir, (err, files) => {
            if (err) {
                return reject(err);
            }

            let counter = files.length;

            if (counter === 0) {
                resolve();
            }

            // Note that regardless of error all "fs.unlink" operations will run to completion
            // (successful or not). The promise will be rejected by the first error though,
            // while it won't be resolved until the last unlink() completes and not a single
            // error was encountered.
            files.forEach(file => {
                unlink(join(STORAGE_DIR.tmp, file), unlinkErr => {
                    counter -= 1;

                    if (unlinkErr) {
                        reject(unlinkErr);
                    } else if (counter === 0) {
                        resolve();
                    }
                });
            });
        });
    });
}

/**
 * @private
 * @param {...string} directories
 * @returns {Promise<undefined>}
 */
function mkDirs(...directories: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
        let count = directories.length;

        for (const directory of directories) {
            mkdir(directory, err => {
                count -= 1;

                if (err && err.code !== 'EEXIST') {
                    return reject(err);
                }

                if (count === 0) {
                    resolve();
                }
            });
        }
    });
}

/**
 * @private
 * @param {string} file - The file with the full path
 * @returns {Promise<boolean>}
 */
function fileExists(file: string): Promise<boolean> {
    return new Promise((resolve, reject) => {
        access(file, constants.F_OK, err => {
            if (err && err.code === 'ENOENT') {
                resolve(false);
            } else if (err) {
                reject(err);
            } else {
                resolve(true);
            }
        });
    });
}

/**
 * The node.js specific storage initialization involves creation of the given directory if it
 * does not exist yet (but this is not recursive so the parent directory has to already exist).
 *
 * **Note:**
 * The `directory` parameter is declared as "optional" even though it is not because this
 * platform-specific implementation of this method is only one implementation and others don't
 * require a parameter. An application using ONE with types might get errors depending on
 * which platform specific version is in `lib/system/` so we need to keep the APIs of the
 * different platform files synchronized. That means no static typing, but there is a runtime
 * check anyway.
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
    if (encryptStorage) {
        throw createError('SB-INIT5');
    }

    // In case we get a slash-using path string, normalize for the current platform
    const normalizedBaseDir = join(name.startsWith('/') ? '/' : '', ...name.split('/'));

    // ======================================================================
    // LOW.JS PLATFORM LIMIT: 127 characters for paths
    // NO PER INSTANCE DIRECTORY ON THIS PLATFORM
    // ======================================================================

    // Prepend the given directory to the already chosen sub-directory names. The storage space
    // for BLOBs is shared across all instances, all others are per Instance ID hash.
    // NOTE: We use the existing object already assigned to STORAGE_DIR instead of assigning a
    // new object deliberately to avoid problems with other modules' imports of that
    // object reference.
    for (const key of Object.keys(STORAGE_DIR)) {
        STORAGE_DIR[key] = join(normalizedBaseDir, key);
    }

    // Only try to create the base directory but nothing else. The parent must exist.
    await mkDirs(normalizedBaseDir);
    await mkDirs(...Object.keys(STORAGE_DIR).map(key => STORAGE_DIR[key]));

    if (wipeStorage) {
        await Promise.all(
            Object.keys(STORAGE_DIR)
                .map(key => STORAGE_DIR[key])
                .map(dir => wipeFilesFromDir(dir))
        );
    }
}

/**
 * Promisified version of node.js method fs.readFile()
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
            throw createError('SB-READ1');
        }

        // By specifying an encoding we get a UTF-8 string instead of a raw buffer.
        readFile(join(STORAGE_DIR[type], filename), 'utf8', (err, contents) => {
            // Create a new error (with stacktrace - albeit a limited one), because these
            // node.js functions don't send one. Then copy (only) the error code to the new
            // error.
            if (err && err.code === 'ENOENT') {
                reject(createError('SB-READ2', {name: 'FileNotFoundError', filename, type}));
            } else if (err) {
                reject(createError('SB-READ', err));
            } else {
                resolve(contents);
            }
        });
    });
}

/**
 * **Note that existing files will NOT be overwritten!** That is because this function is
 * made for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 * @static
 * @param {string} contents
 * @param {string} filename - Plain filename relative to STORAGE_DIR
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
            throw createError('SB-WRITE1');
        }

        if (filename === undefined) {
            throw createError('SB-WRITE2');
        }

        writeFile(
            join(STORAGE_DIR[type], filename),
            contents,
            {flag: 'wx'}, // 'wx' - Like 'w' but fails if path exists
            err => {
                if (err && err.code === 'EEXIST') {
                    resolve(CREATION_STATUS.EXISTS);
                } else if (err) {
                    reject(createError('SB-WRITE', err));
                } else {
                    resolve(CREATION_STATUS.NEW);
                }
            }
        );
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
 * @param {string} filename - Plain filename relative to STORAGE_DIR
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
            throw createError('SB-WRITEM1');
        }

        if (filename === undefined) {
            throw createError('SB-WRITEM2');
        }

        if (type !== 'reverse-maps' && type !== 'version-maps') {
            throw createError('SB-WRITEM3', {type});
        }

        writeFile(
            join(STORAGE_DIR[type], filename),
            contents,
            {flag: 'w'}, // 'w' - Override existing file
            err => {
                if (err) {
                    reject(createError('SB-WRITEM', err));
                } else {
                    resolve(CREATION_STATUS.NEW);
                }
            }
        );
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
            throw createError('SB-APPEND1');
        }

        if (filename === undefined) {
            throw createError('SB-APPEND2');
        }

        if (type !== 'reverse-maps' && type !== 'version-maps') {
            throw createError('SB-APPEND3', {type});
        }

        // Silently creates the file if it does not exist
        appendFile(join(STORAGE_DIR[type], filename), contents, err => {
            if (err) {
                reject(createError('SB-APPEND', err));
            } else {
                resolve(CREATION_STATUS.NEW);
            }
        });
    });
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
 * @param {string} filename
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
            throw createError('SB-GETN1');
        }

        open(join(STORAGE_DIR.objects, filename), 'r', (openErr, fd): void => {
            // Only one of "err" or "fd" is set
            if (openErr && openErr.code === 'EEXIST') {
                return reject(createError('SB-GETN2', {name: 'FileNotFoundError', filename}));
            } else if (openErr) {
                return reject(createError('SB-GETN3', openErr));
            }

            read(
                fd,
                Buffer.alloc(length),
                0, // the offset in the buffer to start writing at
                length, // an integer specifying the number of bytes to read.
                position, // an integer specifying where to begin reading from in the file
                (readErr, _read, buf) => {
                    if (readErr) {
                        // Reject - but without "return" to execute the close() below
                        reject(createError('SB-GETN4', readErr));
                    }

                    close(fd, closeErr => {
                        if (closeErr) {
                            reject(createError('SB-GETN5', closeErr));
                        } else {
                            resolve(buf.toString('utf8'));
                        }
                    });
                }
            );
        });
    });
}

/**
 * @static
 * @param {string} filename - With full path
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<boolean>}
 * @throws {Error} Throws a `Error` if no filename is given
 */
export function exists(filename: string, type: StorageDirTypes = 'objects'): Promise<boolean> {
    if (filename === undefined) {
        return Promise.reject(createError('SB-EXISTS'));
    }

    return fileExists(join(STORAGE_DIR[type], filename));
}

/**
 * @static
 * @returns {Promise<SHA256Hash[]>}
 */
export function listAllObjectHashes(): Promise<Array<SHA256Hash<HashTypes>>> {
    return new Promise((resolve, reject) => {
        readdir(STORAGE_DIR.objects, (err, files) => {
            if (err) {
                reject(createError('SB-LH', err));
            } else {
                resolve(
                    // No checks: We assume the storage state to be normal.
                    files as Array<SHA256Hash<HashTypes>>
                );
            }
        });
    });
}

/**
 * @static
 * @returns {Promise<SHA256IdHash[]>}
 */
export function listAllIdHashes(): Promise<SHA256IdHash[]> {
    return new Promise((resolve, reject) => {
        readdir(STORAGE_DIR['version-maps'], (err, files) => {
            if (err) {
                reject(createError('SB-LIH', err));
            } else {
                resolve(
                    // No checks: We assume the storage state to be normal.
                    files as SHA256IdHash[]
                );
            }
        });
    });
}

/**
 * @static
 * @returns {Promise<string[]>}
 */
export function listAllReverseMapNames(): Promise<string[]> {
    return new Promise((resolve, reject) => {
        readdir(STORAGE_DIR['reverse-maps'], (err, files) => {
            if (err) {
                reject(createError('SB-LM', err));
            } else {
                resolve(files);
            }
        });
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
        throw createError('SB-STORE');
    }

    const hash = await createCryptoHash<T>(str);
    const status = await writeUTF8TextFile(str, hash);

    return {
        hash,
        status
    };
}
