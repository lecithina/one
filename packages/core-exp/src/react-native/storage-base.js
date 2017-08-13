// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author <a href="wisgicklma@gmail.com">Maximilian Wisgickl</a>
 * @copyright REFINIO GmbH 2017 and Maximilian Wisgickl 2017
 * @license https://opensource.org/licenses/MIT
 * Copyright (c) 2017 Michael Hasenstein and Maximilian Wisgickl
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND FileNONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 * @version 0.0.1
 */


import type {UnversionedObjectCreationStatus} from '../storage';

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

const SBC = require('../storage-base-common.js');

// Initialize with a default value - will be overwritten by instance.js method init()
module.exports.STORAGE_DIR = '';

let STORAGE_DIR: string = module.exports.STORAGE_DIR;

/**
 * @private
 * @param {string} directory
 * @returns {Promise.<undefined>} Resolves with the name of the directory.
 */
const mkDir = async function (
    directory: string
): Promise<void> {
    if (directory === undefined) {
        throw new TypeError('"First parameter directory" is missing');
    }

    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await RNFetchBlob.fs.mkdir(directory);
    } catch (err) {
        // This string is from package react-native-fetch-blob' function mkdir(), files
        // android/src/main/java/com/RNFetchBlob/RNFetchBlobFS.java and
        // ios/RNFetchBlob/RNFetchBlob.m
        if (err.code !== 'EEXIST') {
            // A method to get a full stack trace from async. function calls (add each step)
            err.stack += (new Error()).stack;
            throw err;
        }
    }
};

/**
 * The react-native specific storage initialization involves creation of the given directory
 * if it does not exist yet (but this is not recursive so the parent directory has to already
 * exist).
 * @param {string} [directory='/storage/emulated/0/ONE/']
 * @returns {Promise.<undefined>}
 */
module.exports.init = async function (
    directory: string = '/storage/emulated/0/ONE/'
): Promise<void> {
    module.exports.STORAGE_DIR = directory;

    STORAGE_DIR = directory;

    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await mkDir(directory);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Interface to react-native-fetch-blob's method fs.readFile()
 * @param {string} filename
 * @returns {Promise.<(string|Buffer)>} Resolves with a string if an encoding is given, or a
 * Buffer object if not. The promise is rejected if the file does not exist.
 */
module.exports.readUTF8TextFile = async function (filename: string): Promise<string> {
    if (filename === undefined) {
        throw new TypeError('No file name given');
    }

    let value: ?string = null;

    try {
        value = await RNFetchBlob.fs.readFile(STORAGE_DIR + filename, 'utf8');
    } catch (err) {
        // This string is from package react-native-fetch-blob' function readFile(), files
        // android/src/main/java/com/RNFetchBlob/RNFetchBlobFS.java and
        // ios/RNFetchBlob/RNFetchBlob.m
        if (err.code === 'ENOENT') {
            throw new SBC.FileNotFoundError(filename);
        } else {
            // A method to get a full stack trace from async. function calls
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    return value;
};

const readUTF8TextFile = module.exports.readUTF8TextFile;

/**
 * Interface to react-native-fetch-blob's method writeFile()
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
 * @param {string} contents
 * @param {string} filename Plain file name relative to STORAGE_DIR
 * @param {boolean} [force=false] When 'force' is true there will be no error if the file
 * already exists. Instead, the existing file is silently overwritten.
 * @returns {Promise.<UnversionedObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists). If "force" was true the status always is "new" because an
 * existing file does not cause an "File exists" error, and we are unable to find out if a file
 * already exists.
 */
module.exports.writeUTF8TextFile = async function (
    contents: string,
    filename: string,
    force: boolean = false
): Promise<UnversionedObjectCreationStatus> {
    if (filename === undefined) {
        throw new TypeError('No file name given');
    }

    if (contents === undefined) {
        throw new TypeError('No contents given');
    }

    if (
        force &&
        !contents.startsWith('<span itemscope itemtype="http://gecko.io/VersionMap">') &&
        !contents.startsWith('<span itemscope itemtype="http://gecko.io/ReverseMap">')
    ) {
        throw new TypeError(
            'Only ReverseMap and VersionMap files can be written using force=true'
        );
    }

    // Whether "force" is true or false, trying to create a new file is a good starting point -
    // better than an extra I/O operation that checks for existence (we want to write in any
    // case).
    try {
        await RNFetchBlob.fs.createFile(STORAGE_DIR + filename, contents, 'utf8');
    } catch (err) {
        // This code is from package react-native-fetch-blob's (>0.10.9) function createFile(),
        // files android/src/main/java/com/RNFetchBlob/RNFetchBlobFS.java and
        // ios/RNFetchBlob/RNFetchBlob.m
        if (err.code === 'EEXIST') {
            if (!force) {
                return SBC.CREATION_STATUS.EXISTS;
            }

            // Creating a new file did not work because there already is a file. When "force" is
            // true this is a ReverseMap or VersionMap file and we overwrite the old contents
            // when appendFile is not available or when an entry is removed (e.g. Plan rollback).
            try {
                await RNFetchBlob.fs.writeFile(STORAGE_DIR + filename, contents, 'utf8');
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }
        } else {
            // A method to get a full stack trace from async. function calls
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    return SBC.CREATION_STATUS.NEW;
};

/**
 * Interface to react-native-fetch-blob method `appendFile()`, which synchronously appends data to
 * a fileThis function is only used to append entries to system maps (ReverseMap or VersionMap).
 *
 * <b>This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!</b>
 *
 * @see {@link https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API#appendfilepathstring-contentstring--array-encodingstringpromise}
 * @param {(string|Buffer)} contents
 * @param {string} filename Plain file name without directory
 * @returns {Promise.<VersionedObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method
 */
module.exports.appendUTF8TextFile = async function (
    contents: string,
    filename: string
): Promise<UnversionedObjectCreationStatus> {
    if (filename === undefined) {
        throw new TypeError('No file name given');
    }

    if (contents === undefined) {
        throw new TypeError('No contents given');
    }

    try {
        // We have to check for existence because the append method will
        const exists: boolean = await RNFetchBlob.fs.exists(STORAGE_DIR + filename);

        if (!exists) {
            // The caller can now create a file - which is a ReverseMap or VersionMap.
            return Promise.reject(new SBC.FileNotFoundError(filename));
        }

        // Returns nr. of Bytes written
        await RNFetchBlob.fs.appendFile(
            STORAGE_DIR + filename, contents, 'utf8'
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    return SBC.CREATION_STATUS.NEW;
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
module.exports.getNCharacters = async function (
    filename: string,
    position?: number = 0,
    length?: number = 100
): Promise<string> {
    let value: string;

    try {
        value = await readUTF8TextFile(filename);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    return value.substr(position, length);
};

/**
 * @param {string} filename With full path
 * @returns {Promise.<boolean>}
 */
module.exports.exists = async function (filename: string): Promise<boolean> {
    if (filename === undefined) {
        throw new TypeError('No file name given');
    }

    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await RNFetchBlob.fs.exists(STORAGE_DIR + filename);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @returns {Promise.<string[]>}
 */
module.exports.listAllHashes = async function (): Promise<string[]> {
    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await RNFetchBlob.fs.ls(STORAGE_DIR);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};
