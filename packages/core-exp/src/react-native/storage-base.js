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
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 * @version 0.0.1
 */


import type {UnversionedObjectCreationStatus} from '../storage';

// Yes that module is not available, it's okay...
// noinspection NpmUsedModulesInstalled $FlowFixMe
const RNFetchBlob = require('react-native-fetch-blob').default;

// TODO: support fileStreams

const SBC = require('../storage-base-common.js');

// Initialize with a default value - will be overwritten by instance.js method init()
module.exports.STORAGE_DIR = '';

let STORAGE_DIR: string = module.exports.STORAGE_DIR;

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
): Promise<any> {
    if (directory === undefined) {
        return Promise.reject(new TypeError('No file name given'));
    }

    return RNFetchBlob.fs.mkdir(directory).catch(err => {
        if (err) {
            if (options.force && err.message.includes('exists')) {
                return directory;
            } else {
                // A method to get a full stack trace from async. function calls (add each step)
                err.stack += (new Error()).stack;
                return Promise.reject(err);
            }
        } else {
            return directory;
        }
    });
};

/**
 * The react-native specific storage initialization involves creation of the given directory
 * if it does not exist yet (but this is not recursive so the parent directory has to already
 * exist).
 * @param {string} [directory='/storage/emulated/0/ONE/']
 * @returns {Promise.<undefined>}
 */
module.exports.init = async function (directory: string = '/storage/emulated/0/ONE/'): Promise<void> {
    module.exports.STORAGE_DIR = directory;

    STORAGE_DIR = directory;

    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await mkDir(directory, {force: true});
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
        if (err.code === 'ReadFile Error') {
            const newError = new SBC.FileNotFoundError('File not found: ' + filename, filename);
            // A method to get a full stack trace from async. function calls
            newError.stack = err.stack + newError.stack;
            throw newError;
        } else {
            // A method to get a full stack trace from async. function calls
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    if (value === null) {
        throw new SBC.FileNotFoundError('File not found', filename);
    } else {
        return value;
    }
};

const readUTF8TextFile = module.exports.readUTF8TextFile;

/**
 * Interface to react-native-fetch-blob's method writeFile()
 * <b>NOTE: Unless "force" is true existing files will not be overwritten!</b> That is because this
 * function is made for our special context, where all files are stored under their SHA-256 hash
 * as name, so overwriting a file would make no sense. The "force:true" flag is for maps, which
 * are stored under the fixed SHA-256 hash of their empty version regardless of what key/value
 * entries they eventually may contain.
 * @param {(string|Buffer)} contents
 * @param {string} filename Plain file name without directory
 * @param {{force:boolean}} [options={force:false}] When 'force' is true there will be no error
 * if the file already exists. Instead, the existing file is silently overwritten.
 * @returns {Promise.<UnversionedObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists). If "force" was true the status always is "new" because an
 * existing file does not cause an EEXIST error.
 */
module.exports.writeUTF8TextFile = async function (
    contents: string | Buffer,
    filename: string,
    options: {force: boolean} = {force: false}
): Promise<UnversionedObjectCreationStatus> {
    if (filename === undefined) {
        throw new TypeError('No file name given');
    }

    if (contents === undefined) {
        throw new TypeError('No contents given');
    }

    // TODO serialize write operation to file - there could be another one in between try and catch!

    let exists: boolean;

    try {
        exists = await RNFetchBlob.fs.exists(filename);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    if (exists && !options.force) {
        // "force=true" is set for files like system maps that are stored under one and the same
        // hash (the hash of their empty version) and adding entries does not change their name
        // (hash). If force is false we can assume if a file exists the new context would be
        // exactly the same as the one that we already have, so that we can skip the write.
        return SBC.CREATION_STATUS.EXISTS;
    }

    try {
        await RNFetchBlob.fs.createFile(STORAGE_DIR + filename, contents, 'utf8');
    } catch (err) {
        if (String(err).includes('create file error')) {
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
 * a file, creating the file if it does not yet exist. This function is only used to append entries
 * to system maps.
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

    let exists: boolean;

    try {
        exists = await RNFetchBlob.fs.exists(STORAGE_DIR + filename);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    if (!exists) {
        throw new SBC.FileNotFoundError(
            `Cannot append to ${filename}: File does not exist`, filename
        );
    }

    try {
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
        // The silly-looking "await" enables the try/catch for "RNFetchBlob.fs.exists()"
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
        // The silly-looking "await" enables the try/catch for "RNFetchBlob.fs.ls()"
        return await RNFetchBlob.fs.ls(STORAGE_DIR);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};
