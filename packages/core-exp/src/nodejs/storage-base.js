// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {ObjectCreationStatus} from '../storage';
import type {StorageDirTypes} from '../storage-base-common';
import type {SHA256Hash} from '../object-recipes';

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
const path = require('path');

// CIRCULAR DEPENDENCY: s-b-c imports this module for the getFileType method
// This is unavoidable because they really are one thing - the extraction into two files is to
// separate platform-dependent parts, logically it all belongs together.
// Circular dependency means we cannot have shortcuts because during the first import phase the
// exports object will be empty. No problem if we keep the pointer to the exports object itself.
const SBC = require('../storage-base-common.js');

// Points to the sub-directories used to store data. The init() method sets the concrete values
// and prepends the parent directory received from the outside.
module.exports.STORAGE_DIR = {
    objects: '',
    tmp: '',
    ReverseMap: '',
    VersionMap: ''
};

const STORAGE_DIR = module.exports.STORAGE_DIR;

/**
 * This function removes temporary files created when receiving streaming data: We can't
 * calculate the files SHA-256 until we have it all but we must start storing it immediately. If
 * for whatever reason the file is not renamed to the SHA-256 of its contents it should be
 * removed since we don't know what to do with it and it has no function.
 * @private
 * @returns {Promise.<undefined>}
 */
const cleanTempFiles = function (): Promise<void> {
    return new Promise((resolve, reject): void => {
        fs.readdir(STORAGE_DIR.tmp, (err: ?ErrnoError, files: string[]): void => {
            if (err) {
                // A method to get a full stack trace from async. function calls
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
                fs.unlink(path.join(STORAGE_DIR.tmp, file), (err: ?ErrnoError): void => {
                    counter -= 1;

                    if (err) {
                        // A method to get a full stack trace from async. function calls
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
 * @returns {Promise.<undefined>)
 */
const mkDirs = function (...directories: string[]): Promise<void> {
    return new Promise((resolve, reject): void => {
        let count: number = directories.length;

        for (const directory: string of directories) {
            // $FlowIssue - Flow wrongly insists on the optional "mode" parameter
            fs.mkdir(directory, (err: ?ErrnoError): void => {
                count -= 1;

                if (err && err.code !== 'EEXIST') {
                    // A method to get a full stack trace from async. function calls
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
 * The node.js specific storage initialization involves creation of the given directory if it
 * does not exist yet (but this is not recursive so the parent directory has to already exist).
 *
 * <b>Note:</b>
 * The `directory` parameter is declared as "optional" even though it is not because this
 * node.js specific implementation of this method is only one implementation and others don't
 * require a parameter. An application using ONE with Flow types might get errors depending on
 * which platform specific version is in `lib/system/` so we need to keep the APIs of the
 * different platform files synchronized. That means no static typing, but there is a runtime
 * check anyway.
 * @param {string} [directory]
 * @param {boolean} [createDirectoryIfMissing]
 * @returns {Promise.<undefined>}
 */
module.exports.init = async function (
    directory?: string,
    createDirectoryIfMissing?: boolean = false
): Promise<void> {
    if (directory === undefined) {
        throw new Error('Required parameter "directory" is missing');
    }

    // In case we get a slash-using path string, normalize for the current platform
    const normalizedBaseDir: string = path.join(...directory.split('/'));

    const initialValues: {[StorageDirTypes]: string} = {
        objects: 'objects',
        tmp: 'tmp',
        ReverseMap: 'reverse-maps',
        VersionMap: 'version-maps'
    };

    // Prepend the given directory to the already chosen sub-directory names
    for (const key: StorageDirTypes of Object.keys(STORAGE_DIR)) {
        STORAGE_DIR[key] = path.join(normalizedBaseDir, initialValues[key]);
    }

    try {
        const [
            dataDirExists, tmpDirExists, reverseMapsDirExists, versionMapsDirExists
        ]: [boolean, boolean, boolean, boolean] = await Promise.all([
            exists(STORAGE_DIR.objects),
            exists(STORAGE_DIR.tmp),
            exists(STORAGE_DIR.ReverseMap),
            exists(STORAGE_DIR.VersionMap)
        ]);

        if (!(dataDirExists && tmpDirExists && reverseMapsDirExists && versionMapsDirExists)) {
            if (!createDirectoryIfMissing) {
                return Promise.reject(
                    new Error(
                        'The given storage directory ' + directory + ' or one of its ' +
                        'subdirectories (date, tmp, system) does not exist and parameter' +
                        ' "createDirectoryIfMissing" is set to false'
                    )
                );
            }

            // Only try to create the direct parent but nothing else
            await mkDirs(normalizedBaseDir);

            await mkDirs(
                STORAGE_DIR.objects,
                STORAGE_DIR.tmp,
                STORAGE_DIR.ReverseMap,
                STORAGE_DIR.VersionMap
            );
        }

        await cleanTempFiles();
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Promisified version of node.js method fs.readFile()
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise.<string>} Resolves with a string. The promise is rejected if the file does
 * not exist.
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

        // By specifying an encoding we get a UTF8 string instead of a raw buffer.
        fs.readFile(
            path.join(STORAGE_DIR[type], filename),
            'utf8',
            (err: ?ErrnoError, contents: string): void => {
                // Create a new error (with stacktrace - albeit a limited one), because these
                // node.js functions don't send one. Then copy (only) the error code to the new
                // error.
                if (err && err.code === 'ENOENT') {
                    reject(
                        new SBC.FileNotFoundError(filename, type)
                    );
                } else if (err) {
                    // A method to get a full stack trace from async. function calls
                    err.stack += (new Error()).stack;
                    reject(err);
                } else {
                    resolve(contents);
                }
            });
    });
};

/**
 * <b>Note that existing files will NOT be overwritten!</b> That is because this function is
 * made for our special context, where all files are stored under their SHA-256 hash as name, so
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
            path.join(STORAGE_DIR[type], filename),
            contents,
            {flag: 'wx'},  // 'wx' - Like 'w' but fails if path exists
            (err: ?ErrnoError): void => {
                if (err && err.code === 'EEXIST') {
                    resolve(SBC.CREATION_STATUS.EXISTS);
                } else if (err) {
                    // A method to get a full stack trace from async. function calls
                    err.stack += (new Error()).stack;
                    reject(err);
                } else {
                    resolve(SBC.CREATION_STATUS.NEW);
                }
            });
    });
};

/**
 * <b>Note that existing files will be overwritten!</b> That is because this function is made
 * for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 *
 * <b>This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!</b>
 *
 * @param {string} contents
 * @param {string} filename Plain filename relative to STORAGE_DIR
 * @param {('VersionMap' | 'ReverseMap')} type
 * @returns {Promise.<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 */
module.exports.writeUTF8SystemMapFile = function (
    contents: string,
    filename: string,
    type: 'VersionMap' | 'ReverseMap'
): Promise<ObjectCreationStatus> {
    return new Promise((resolve, reject): void => {
        // Errors created inside the promise because this could legitimately happen in production.
        if (contents === undefined) {
            throw new TypeError('No contents given');
        }

        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        if (type !== 'ReverseMap' && type !== 'VersionMap') {
            throw new TypeError(
                `Appending to files only supported for VersionMap and ReverseMap (found ${type})`
            );
        }

        fs.writeFile(
            path.join(STORAGE_DIR[type], filename),
            contents,
            {flag: 'w'},  // 'w' - Override existing file
            (err: ?ErrnoError): void => {
                if (err) {
                    // A method to get a full stack trace from async. function calls
                    err.stack += (new Error()).stack;
                    reject(err);
                } else {
                    resolve(SBC.CREATION_STATUS.NEW);
                }
            });
    });
};

/**
 * <b>This function is reserved for system internal version-map and reverse-map files.</b> All other
 * files written by ONE are static, and apart from PlanEnd object files saved under the SHA-256
 * hash of their contents.
 * @see {@link module:system/storage-base.writeUTF8TextFile}
 * @param {string} contents
 * @param {string} filename Plain filename without directory
 * @param {('ReverseMap'|'VersionMap'} type
 * @returns {Promise.<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method
 */
module.exports.appendUTF8SystemMapFile = function (
    contents: string,
    filename: string,
    type: 'ReverseMap' | 'VersionMap'
): Promise<ObjectCreationStatus> {
    return new Promise((resolve, reject): void => {
        // Errors created inside the promise because this could legitimately happen in production.
        if (contents === undefined) {
            throw new TypeError('No contents given');
        }

        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        if (type !== 'ReverseMap' && type !== 'VersionMap') {
            throw new TypeError(
                `Appending to files only supported for VersionMap and ReverseMap (found ${type})`
            );
        }

        fs.appendFile(path.join(STORAGE_DIR[type], filename), contents, (err: ?ErrnoError) => {
            if (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                reject(err);
            } else {
                resolve(SBC.CREATION_STATUS.NEW);
            }
        });
    });
};

/**
 * This function supports the higher-level storage function that determines a stored files type.
 * By default the first 100 bytes are interpreted as UTF-8 characters and returned, but starting
 * position as well as the number of bytes can be adjusted.
 * @param {string} filename
 * @param {number} [position=0]
 * @param {number} [length=100]
 * @returns {Promise.<string>} Returns length characters of the contents of the given file.
 */
module.exports.getNCharacters = function (
    filename: string,
    position?: number = 0,
    length?: number = 100
): Promise<string> {
    return new Promise((resolve, reject): void => {
        const onRead = (fd: number) => (err: ?ErrnoError, read: number, buf: Buffer): void => {
            fs.close(fd, (err: ?ErrnoError): void => {
                if (err) {
                    // A method to get a full stack trace from async. function calls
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
                reject(new SBC.FileNotFoundError(filename, 'objects'));
            } else if (err) {
                // A method to get a full stack trace from async. function calls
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

        // $FlowIssue - Flow wrongly insists on the optional "mode" parameter
        fs.open(path.join(STORAGE_DIR.objects, filename), 'r', onOpen);
    });
};

/**
 * @param {string} filename With full path
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise.<boolean>}
 */
module.exports.exists = function (
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<boolean> {
    return new Promise((resolve, reject): void => {
        // Thrown inside the promise because this could legitimately happen outside of development.
        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        fs.access(
            path.join(STORAGE_DIR.objects, filename),
            fs.constants.F_OK,
            (err: ?ErrnoError): void => {
                if (err && err.code === 'ENOENT') {
                    resolve(false);
                } else if (err) {
                    // A method to get a full stack trace from async. function calls
                    err.stack += (new Error()).stack;
                    reject(err);
                } else {
                    resolve(true);
                }
            }
        );
    });
};

const exists = module.exports.exists;

/**
 * @returns {Promise.<string[]>}
 */
module.exports.listAllObjectHashes = function (): Promise<SHA256Hash[]> {
    return new Promise((resolve, reject): void => {
        fs.readdir(STORAGE_DIR.objects, (err: ?ErrnoError, files: string[]): void => {
            if (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                reject(err);
            } else {
                resolve(files);
            }
        });
    });
};

/**
 * @returns {Promise.<string[]>}
 */
module.exports.listAllIdHashes = function (): Promise<SHA256Hash[]> {
    return new Promise((resolve, reject): void => {
        fs.readdir(STORAGE_DIR.VersionMap, (err: ?ErrnoError, files: string[]): void => {
            if (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                reject(err);
            } else {
                resolve(files);
            }
        });
    });
};

/**
 * @returns {Promise.<string[]>}
 */
module.exports.listAllReverseMapNames = function (): Promise<string[]> {
    return new Promise((resolve, reject): void => {
        fs.readdir(STORAGE_DIR.ReverseMap, (err: ?ErrnoError, files: string[]): void => {
            if (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                reject(err);
            } else {
                resolve(files);
            }
        });
    });
};
