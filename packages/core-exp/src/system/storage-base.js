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

/**
 * @returns {Promise.<undefined>}
 */
module.exports.init = function (...optionalArgs: any): Promise<void> {
    return Promise.reject(new Error('dummy'));
};

/**
 * Promisified version of node.js method fs.readFile()
 * @param {string} filename
 * @param {string} caller Debug string: Errors in asynchronous methods don't have stacktrace
 * information showing the function that called them. For some errors like "File not found" that
 * are not as rare as others we improve "debuggability" by sending the caller to the function to
 * include in error messages.
 */
module.exports.readUTF8TextFile = function (
    filename: string,
    caller: string
): Promise<string> {
    return Promise.reject(new Error('dummy'));
};

/**
 * Promisified version of node.js method fs.writeFile()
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
module.exports.writeUTF8TextFile = function (
    contents: string | Buffer,
    filename: string,
    options: {force: boolean} = {force: false}
): Promise<UnversionedObjectCreationStatus> {
    return Promise.reject(new Error('dummy'));
};

/**
 * This function is not available on this platform.
 * @type {undefined}
 */
module.exports.appendUTF8TextFile = function (
    contents: string | Buffer,
    filename: string
): Promise<UnversionedObjectCreationStatus> {
    return Promise.reject(new Error('dummy'));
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
    return Promise.reject(new Error('dummy'));
};

/**
 * @param {string} filename With full path
 * @returns {Promise.<boolean>}
 */
module.exports.exists = function (filename: string): Promise<boolean> {
    return Promise.reject(new Error('dummy'));
};

/**
 * @returns {Promise.<SHA256Hash[]>}
 */
module.exports.listAllHashes = function (): Promise<SHA256Hash[]> {
    return Promise.reject(new Error('dummy'));
};
