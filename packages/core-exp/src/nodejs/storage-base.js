// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {UnversionedObjectCreationStatus} from '../storage';
import type {SHA256Hash} from '../object-recipes';

/*
 * NOTE: Low-level functions for file-access don't throw standard Javascript errors, they throw
 * SYSTEM errors: see https://nodejs.org/api/errors.html#errors_system_errors for details. This
 * is the reason why in the code below we create a new Error object when a system call returns
 * an error - system errors have no stack trace. Stack traces created *after* an error occurred
 * in an asynchronous operation are of limited use (they start at the location the error is
 * created, the stack upon start of the operation is unavailable at that later point), but it
 * still is better than none at all.
 */

const fs = require('fs');
const path = require('path');

// CIRCULAR DEPENDENCY: s-b-c imports this module for the getFileType method
// This is unavoidable because they really are one thing - the extraction into two files is to
// separate platform-dependent parts, logically it all belongs together.
// Circular dependency means we cannot have shortcuts because during the first import phase the
// exports object will be empty. No problem if we keep the pointer to the exports object itself.
const SBC = require('../storage-base-common.js');

// Initialize with a default value - can/will be overwritten by instance.js method init()
module.exports.STORAGE_DIR = path.join(__dirname, '..', 'one');

let STORAGE_DIR: string = module.exports.STORAGE_DIR;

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
        fs.readdir(STORAGE_DIR, (err: ?ErrnoError, files: string[]): void => {
            if (err && err.code === 'ENOENT') {
                reject(new SBC.FileNotFoundError(err, STORAGE_DIR));
            } else if (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                reject(err);
            } else {
                // Temp. file names start with "tmp-", see
                // storage-base-common#createTempFileName()
                const tempFiles: string[] = files.filter(f => f.startsWith('tmp-'));

                let counter: number = tempFiles.length;

                if (counter === 0) {
                    resolve();
                }

                tempFiles.forEach((file: string): void => {
                    fs.unlink(path.join(STORAGE_DIR, file), (err: ?ErrnoError): void => {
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
            }
        });
    });
};

/**
 * @private
 * @param {string} directory
 * @param {{force:boolean}} [options={force:false}] When 'force' is true EEXIST error codes are
 * ignored - this can be set when all yo care about is that the directory exists after this
 * function resolves, not if the directory has actually (just) been created
 * @returns {Promise.<string>} Resolves with the name of the directory.
 */
const mkDir = function (
    directory: string,
    options: {force: boolean} = {force: false}
): Promise<string> {
    return new Promise((resolve, reject): void => {
        // Thrown inside the promise because this could legitimately happen outside of development.
        if (directory === undefined) {
            throw new TypeError('No file name given');
        }

        // $FlowFixMe Flow wrongly insists on the optional "mode" parameter
        fs.mkdir(directory, (err: ?ErrnoError): void => {
            if (err) {
                if (options.force && err.code === 'EEXIST') {
                    resolve(directory);
                } else {
                    // A method to get a full stack trace from async. function calls
                    err.stack += (new Error()).stack;
                    reject(err);
                }
            } else {
                resolve(directory);
            }
        });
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

    module.exports.STORAGE_DIR = directory;

    STORAGE_DIR = directory;

    let directoryExists: boolean;

    try {
        directoryExists = await exists('');
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    if (!directoryExists && createDirectoryIfMissing) {
        // No try/catch for these two async. functions because it should be clear who called those
        // functions even without a full stacktrace
        await mkDir(directory, {force: true});
        return cleanTempFiles();
    }

    if (!directoryExists) {
        throw new Error('The given storage directory ' + directory + ' does not exist!');
    }
};

/**
 * Promisified version of node.js method fs.readFile()
 * @param {string} filename
 * @returns {Promise.<(string|Buffer)>} Resolves with a string if an encoding is given, or a
 * Buffer object if not. The promise is rejected if the file does not exist.
 */
module.exports.readUTF8TextFile = function (filename: string): Promise<string> {
    return new Promise((resolve, reject): void => {
        // Thrown inside the promise because this could legitimately happen outside of development.
        if (filename === undefined) {
            throw new TypeError('No file name given');
        }

        // By specifying an encoding I get a UTF8 string instead of a raw buffer.
        fs.readFile(
            path.join(STORAGE_DIR, filename),
            'utf8',
            (err: ?ErrnoError, contents: string): void => {
                // Create a new error (with stacktrace - albeit a limited one), because these
                // node.js functions don't send one. Then copy (only) the error code to the new
                // error.
                if (err && err.code === 'ENOENT') {
                    reject(
                        new SBC.FileNotFoundError('File not found: ' + filename, filename)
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
 * Promisified version of node.js method fs.writeFile()
 * <b>NOTE: Unless "force" is true existing files will not be overwritten!</b> That is because this
 * function is made for our special context, where all files are stored under their SHA-256 hash
 * as name, so overwriting a file would make no sense. The "force:true" flag is for maps, which
 * are stored under the fixed SHA-256 hash of their empty version regardless of what key/value
 * entries they eventually may contain.
 *
 * <b>IMPORTANT:</b> If parameter `force` is `true` this function is <i>unsafe</i> to use in
 * multi-step asynchronous operations without serialization (for the given filename). For example,
 * a pattern of 1) read file "X", 2) process, 3) write file "X" could lead to data loss!
 *
 * <b>This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!</b>
 *
 * @param {(string|Buffer)} contents
 * @param {string} filename Plain file name relative to STORAGE_DIR
 * @param {{force:boolean}} [options={force:false}] When 'force' is true there will be no error
 * if the file already exists. Instead, the existing file is silently overwritten.
 * @returns {Promise.<UnversionedObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists). If "force" was true the status always is "new" because
 * in that case an existing file does not cause an EEXIST error, and we are unable to find out if
 * a file already exists.
 */
module.exports.writeUTF8TextFile = function (
    contents: string,
    filename: string,
    options: {force: boolean} = {force: false}
): Promise<UnversionedObjectCreationStatus> {
    return new Promise((resolve, reject): void => {
        // Errors created inside the promise because this could legitimately happen in production.
        if (filename === undefined) {
            throw new TypeError('No file name given');
        }

        if (contents === undefined) {
            throw new TypeError('No contents given');
        }

        /**
         * 'w' - Open file for writing. The file is created (if it does not exist) or truncated
         *       (if it exists).
         * 'wx' - Like 'w' but fails if path exists.
         * @type {string}
         */
        const flag = options.force ?
            'w' :
            'wx';

        fs.writeFile(
            path.join(STORAGE_DIR, filename),
            contents,
            {flag},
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
 * The node.js method fs.append silently creates the file if it does not exist. This is
 * undesirable for our use case, therefore this function implements an append method that throws
 * a `FileNotFoundError` if the file does not already exist.
 *
 * <b>This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!</b>
 *
 * @see {@link module:system/storage-base.writeUTF8TextFile}
 * @param {string} contents
 * @param {string} filename Plain file name without directory
 * @returns {Promise.<VersionedObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method
 */
module.exports.appendUTF8TextFile = function (
    contents: string,
    filename: string
): Promise<UnversionedObjectCreationStatus> {
    return new Promise((resolve, reject): void => {
        // Errors created inside the promise because this could legitimately happen in production.
        if (filename === undefined) {
            throw new TypeError('No file name given');
        }

        if (contents === undefined) {
            throw new TypeError('No contents given');
        }

        const onWritten = (fd: number) => (err: ?ErrnoError): void => {
            fs.close(fd, (err: ?ErrnoError): void => {
                if (err) {
                    // A method to get a full stack trace from async. function calls
                    err.stack += (new Error()).stack;
                    reject(err);
                } else {
                    resolve(SBC.CREATION_STATUS.NEW);
                }
            });
        };

        const onOpen = (err: ?ErrnoError, fd: number): void => {
            // Only one of "err" or "fd" is set
            if (err && err.code === 'ENOENT') {
                reject(new SBC.FileNotFoundError(err, filename));
            } else if (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                reject(err);
            } else {
                // $FlowFixMe
                fs.write(fd, contents, null, 'utf8', onWritten(fd));
            }
        };

        // noinspection NonShortCircuitBooleanExpressionJS
        fs.open(
            path.join(STORAGE_DIR, filename),
            // Throw an error if file does not exist, see
            // https://nodejs.org/dist/latest-v8.x/docs/api/fs.html#fs_file_open_constants
            fs.constants.O_WRONLY | fs.constants.O_APPEND,
            // $FlowFixMe Flow wrongly insists on the optional "mode" parameter
            onOpen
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
                reject(new SBC.FileNotFoundError(err, filename));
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

        // $FlowFixMe Flow wrongly insists on the optional "mode" parameter
        fs.open(path.join(STORAGE_DIR, filename), 'r', onOpen);
    });
};

/**
 * @param {string} filename With full path
 * @returns {Promise.<boolean>}
 */
module.exports.exists = function (filename: string): Promise<boolean> {
    return new Promise((resolve, reject): void => {
        // Thrown inside the promise because this could legitimately happen outside of development.
        if (filename === undefined) {
            throw new TypeError('No file name given');
        }

        fs.access(
            path.join(STORAGE_DIR, filename),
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
module.exports.listAllHashes = function (): Promise<SHA256Hash[]> {
    return new Promise((resolve, reject): void => {
        fs.readdir(STORAGE_DIR, (err: ?ErrnoError, files: string[]): void => {
            if (err && err.code === 'ENOENT') {
                reject(new SBC.FileNotFoundError(err, STORAGE_DIR));
            } else if (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                reject(err);
            } else {
                resolve(files);
            }
        });
    });
};
