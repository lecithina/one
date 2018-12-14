// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypeNamesAndBinary, OneUnversionedObjectTypes} from '../core-types.js';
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

const fs = require('fs');
const {join} = require('path');

const CryptoHelpers = require('./crypto-helpers.js');
// const MicrodataToObject = require('../microdata-to-object.js');
// const ObjectUtils = require('../util/object.js');
// const ObjectRecipes = require('../object-recipes.js');
// const ObjectToMicrodata = require('../object-to-microdata.js');
const StorageBaseCommon = require('../storage-base-common.js');
// const StorageReferencesHandler = require('../storage-references-handler.js');
// const VersionMapUpdater = require('../version-map-updater.js');

const TypeChecks = require('../type-checks.js');
const ObjectUtils = require('../util/object.js');

const BINARY = require('../object-recipes.js').BINARY;

// Points to the sub-directories used to store data. The init() method sets the concrete values
// and prepends the parent directory received from the outside.
module.exports.STORAGE_DIR = {
    objects: '',
    tmp: '',
    'reverse-maps': '',
    'version-maps': ''
};

const STORAGE_DIR = module.exports.STORAGE_DIR;

/**
 * This function removes temporary files created when receiving streaming data: We can't
 * calculate the files SHA-256 until we have it all but we must start storing it immediately. If
 * for whatever reason the file is not renamed to the SHA-256 of its contents it should be
 * removed since we don't know what to do with it and it has no function.
 * @private
 * @returns {Promise<undefined>}
 */
const cleanTempFiles = function (): Promise<void> {
    return new Promise((resolve, reject): void => {
        fs.readdir(STORAGE_DIR.tmp, (err: ?ErrnoError, files: Array<string>): void => {
            if (err) {
                err.stack += (new Error()).stack;
                return reject(err);
            }

            let counter: number = files.length;

            if (counter === 0) {
                resolve();
            }

            // Note that regardless of error all "fs.unlink" operations will run to completion
            // (successful or not). The promise will be rejected by the first error though,
            // while it won't be resolved until the last unlink() completes and not a single
            // error was encountered.
            files.forEach((file: string): void => {
                fs.unlink(join(STORAGE_DIR.tmp, file), (err: ?ErrnoError): void => {
                    counter -= 1;

                    if (err) {
                        err.stack += (new Error()).stack;
                        reject(err);
                    } else if (counter === 0) {
                        resolve();
                    }
                });
            });
        });
    });
};

/**
 * @private
 * @param {...string} directories
 * @returns {Promise<undefined>)
 */
const mkDirs = function (...directories: Array<string>): Promise<void> {
    return new Promise((resolve, reject): void => {
        let count: number = directories.length;

        for (const directory: string of directories) {
            // $FlowIssue - Flow wrongly insists on the optional "mode" parameter
            fs.mkdir(directory, (err: ?ErrnoError): void => {
                count -= 1;

                if (err && err.code !== 'EEXIST') {
                    err.stack += (new Error()).stack;
                    return reject(err);
                }

                if (count === 0) {
                    resolve();
                }
            });
        }
    });
};

/**
 * @param {string} file The file with the full path
 * @returns {Promise<boolean>}
 */
const fileExists = function (file: string): Promise<boolean> {
    return new Promise((resolve, reject): void => {
        fs.access(
            file,
            fs.constants.F_OK,
            (err: ?ErrnoError): void => {
                if (err && err.code === 'ENOENT') {
                    resolve(false);
                } else if (err) {
                    err.stack += (new Error()).stack;
                    reject(err);
                } else {
                    resolve(true);
                }
            }
        );
    });
};

/**
 * The node.js specific storage initialization involves creation of the given directory if it
 * does not exist yet (but this is not recursive so the parent directory has to already exist).
 *
 * **Note:**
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
 * @param {string} [directory]
 * @returns {Promise<undefined>}
 * @throws {TypeError} Throws a `TypeError` if the first parameter is not a hash
 */
module.exports.init = async function (
    instanceIdHash: SHA256Hash,
    createIfMissing?: boolean = false,
    directory?: string
): Promise<void> {
    if (directory === undefined) {
        throw new TypeError('Required parameter "directory" is missing');
    }

    if (!TypeChecks.isHash(instanceIdHash)) {
        throw new TypeError('The first parameter is not an Instance ID hash');
    }

    // In case we get a slash-using path string, normalize for the current platform
    const normalizedBaseDir: string = join(...directory.split('/'));

    const instanceExists: boolean = await fileExists(join(normalizedBaseDir, instanceIdHash));

    if (!instanceExists && !createIfMissing) {
        throw new Error('Instance with ID hash ' + instanceIdHash + ' does not exist');
    }

    // Prepend the given directory to the already chosen sub-directory names. The storage space
    // for BLOBs is shared across all instances, all others are per Instance ID hash.
    // NOTE: We use the existing object already assigned to STORAGE_DIR instead of assigning a
    // new object deliberately to avoid problems with other modules' imports of that
    // object reference.
    for (const key: StorageDirTypes of Object.keys(STORAGE_DIR)) {
        STORAGE_DIR[key] = join(normalizedBaseDir, instanceIdHash, key);
    }

    try {
        // Only try to create the base directory but nothing else. The parent must exist.
        await mkDirs(normalizedBaseDir);
        await mkDirs(join(normalizedBaseDir, instanceIdHash));
        await mkDirs(...Object.keys(STORAGE_DIR).map((key: StorageDirTypes) => STORAGE_DIR[key]));
        await cleanTempFiles();
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Promisified version of node.js method fs.readFile()
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<string>} Resolves with a string. The promise is rejected if the file does
 * not exist.
 * @throws {TypeError} Rejects with a `TypeError` if no filename is given
 * @throws {Error} Rejects with an Error object whose name property is set to `FileNotFoundError`
 * if the file cannot be found
 */
module.exports.readUTF8TextFile = function (
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<string> {
    return new Promise((resolve, reject): void => {
        // Thrown inside the promise because this could legitimately happen outside of development.
        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        // By specifying an encoding we get a UTF-8 string instead of a raw buffer.
        fs.readFile(
            join(STORAGE_DIR[type], filename),
            'utf8',
            (err: ?ErrnoError, contents: string): void => {
                // Create a new error (with stacktrace - albeit a limited one), because these
                // node.js functions don't send one. Then copy (only) the error code to the new
                // error.
                if (err && err.code === 'ENOENT') {
                    reject(
                        StorageBaseCommon.decorateAsFileNotFoundError(filename, type, new Error())
                    );
                } else if (err) {
                    err.stack += (new Error()).stack;
                    reject(err);
                } else {
                    resolve(contents);
                }
            }
        );
    });
};

// const readUTF8TextFile = module.exports.readUTF8TextFile;

/**
 * **Note that existing files will NOT be overwritten!** That is because this function is
 * made for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 *
 * **This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!**
 *
 * @param {string} contents
 * @param {string} filename Plain filename relative to STORAGE_DIR
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given
 */
module.exports.writeUTF8TextFile = function (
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

        fs.writeFile(
            join(STORAGE_DIR[type], filename),
            contents,
            {flag: 'wx'},  // 'wx' - Like 'w' but fails if path exists
            (err: ?ErrnoError): void => {
                if (err && err.code === 'EEXIST') {
                    resolve(StorageBaseCommon.CREATION_STATUS.EXISTS);
                } else if (err) {
                    err.stack += (new Error()).stack;
                    reject(err);
                } else {
                    resolve(StorageBaseCommon.CREATION_STATUS.NEW);
                }
            }
        );
    });
};

const writeUTF8TextFile = module.exports.writeUTF8TextFile;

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
 *
 * @param {string} contents
 * @param {string} filename Plain filename relative to STORAGE_DIR
 * @param {('version-maps' | 'reverse-maps')} type
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
module.exports.writeUTF8SystemMapFile = function (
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

        fs.writeFile(
            join(STORAGE_DIR[type], filename),
            contents,
            {flag: 'w'},  // 'w' - Override existing file
            (err: ?ErrnoError): void => {
                if (err) {
                    err.stack += (new Error()).stack;
                    reject(err);
                } else {
                    resolve(StorageBaseCommon.CREATION_STATUS.NEW);
                }
            }
        );
    });
};

/**
 * **This function is reserved for system internal version-map and reverse-map files.** All other
 * files written by ONE are static, and apart from PlanEnd object files saved under the SHA-256
 * hash of their contents.
 * @see {@link module:system/storage-base.writeUTF8TextFile}
 * @param {string} contents
 * @param {string} filename Plain filename without directory
 * @param {('reverse-maps'|'version-maps')} type
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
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

        // Silently creates the file if it does not exist. Using fs.writeFile instead of
        // fs.appendFile since low.js at this point is missing those node.js convenience wrapper
        // for fs.writeFile with "append" flag, and since we try to keep low.js and node.js code
        // the same, and since not using fs.appendFile is trivially replaced.
        fs.writeFile(
            join(STORAGE_DIR[type], filename),
            contents,
            // Same as in node.js's fs.appendFile, see
            // https://github.com/nodejs/node/blob/v0.11.4-release/lib/fs.js#L978
            { encoding: 'utf8', mode: 438 /* =0666 */, flag: 'a' },
            (err: ?ErrnoError) => {
                if (err) {
                    err.stack += (new Error()).stack;
                    reject(err);
                } else {
                    resolve(StorageBaseCommon.CREATION_STATUS.NEW);
                }
            }
        );
    });
};

/**
 * This function supports the higher-level storage function that determines a stored files type.
 * By default the first 100 bytes are interpreted as UTF-8 characters and returned, but starting
 * position as well as the number of bytes can be adjusted.
 * @param {string} filename
 * @param {number} [position=0]
 * @param {number} [length=100]
 * @returns {Promise<string>} Returns length characters of the contents of the given file.
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 * @throws {Error} Throws an Error object whose name property is set to `FileNotFoundError` if the
 * file cannot be found
 */
module.exports.getNCharacters = function (
    filename: string,
    position?: number = 0,
    length?: number = 100
): Promise<string> {
    return new Promise((resolve, reject): void => {
        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        const onRead = (fd: number) => (err: ?ErrnoError, read: number, buf: Buffer): void => {
            fs.close(fd, (err: ?ErrnoError): void => {
                if (err) {
                    err.stack += (new Error()).stack;
                    reject(err);
                } else {
                    resolve(buf.toString('utf8'));
                }
            });
        };

        const onOpen = (err: ?ErrnoError, fd): void => {
            // Only one of "err" or "fd" is set
            if (err && err.code === 'EEXIST') {
                reject(
                    StorageBaseCommon.decorateAsFileNotFoundError(filename, 'objects', new Error())
                );
            } else if (err) {
                err.stack += (new Error()).stack;
                reject(err);
            } else {
                fs.read(
                    fd,
                    Buffer.alloc(length),
                    0,  // the offset in the buffer to start writing at
                    length,  // an integer specifying the number of bytes to read.
                    position,  // an integer specifying where to begin reading from in the file
                    onRead(fd)
                );
            }
        };

        fs.open(join(STORAGE_DIR.objects, filename), 'r', onOpen);
    });
};

const getNCharacters = module.exports.getNCharacters;

/**
 * @param {string} filename With full path
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<boolean>}
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 */
module.exports.exists = function (
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<boolean> {
    if (filename === undefined) {
        return Promise.reject(new TypeError('No filename given'));
    }

    return fileExists(
        join(STORAGE_DIR.objects, filename)
    );
};

/**
 * @returns {Promise<Array<string>>}
 */
module.exports.listAllObjectHashes = function (): Promise<Array<SHA256Hash>> {
    return new Promise((resolve, reject): void => {
        fs.readdir(STORAGE_DIR.objects, (err: ?ErrnoError, files: Array<string>): void => {
            if (err) {
                err.stack += (new Error()).stack;
                reject(err);
            } else {
                resolve(
                    // No checks: We assume the storage state to be normal.
                    ((files: any): Array<SHA256Hash>)
                );
            }
        });
    });
};

/**
 * @returns {Promise<Array<string>>}
 */
module.exports.listAllIdHashes = function (): Promise<Array<SHA256Hash>> {
    return new Promise((resolve, reject): void => {
        fs.readdir(STORAGE_DIR['version-maps'], (err: ?ErrnoError, files: Array<string>): void => {
            if (err) {
                err.stack += (new Error()).stack;
                reject(err);
            } else {
                resolve(
                    // No checks: We assume the storage state to be normal.
                    ((files: any): Array<SHA256Hash>)
                );
            }
        });
    });
};

/**
 * @returns {Promise<Array<string>>}
 */
module.exports.listAllReverseMapNames = function (): Promise<Array<string>> {
    return new Promise((resolve, reject): void => {
        fs.readdir(STORAGE_DIR['reverse-maps'], (err: ?ErrnoError, files: Array<string>): void => {
            if (err) {
                err.stack += (new Error()).stack;
                reject(err);
            } else {
                resolve(files);
            }
        });
    });
};

/**
 * Reads the first 100 characters of the given object and returns its type. If it is not a ONE
 * object it simply returns "BINARY".
 * @param {SHA256Hash} hash Hash identifying a ONE object in storage
 * @returns {Promise<OneObjectTypeNamesAndBinary>} The type string of the given object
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

    if (firstChars.startsWith(ObjectUtils.MICRODATA_START)) {
        return ObjectUtils.getTypeFromMicrodata(firstChars);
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
 * @returns {Promise<FileCreation>} A promise with the result of the object creation.
 */
module.exports.storeUTF8Clob = async function (str: string): Promise<FileCreation> {
    if (str === undefined || str.length === 0) {
        throw new TypeError('String undefined or it has zero length');
    }

    // The name for the microdata object is the crypto-hash over its text representation
    const hash: SHA256Hash = await CryptoHelpers.createCryptoHash(str);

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
};

/**
 * **TESTING ONLY**
 *
 * **No reverse map updates**
 *
 * Bulk-store a number of unversioned objects all at once and in one IndexedDB transaction.
 * @param {Array<OneUnversionedObjectTypes>} objs Unversioned ONE objects in Javascript object
 * form.
 * @returns {Promise<Array<UnversionedObjectResult>>} A promise with the result of the object
 * creation.
 */
module.exports.storeUnversionedObjects = function <T: OneUnversionedObjectTypes> (
    objs: $ReadOnlyArray<T>
): Promise<Array<UnversionedObjectResult<T>>> {
    return Promise.reject(new Error('Not implemented'));
};
