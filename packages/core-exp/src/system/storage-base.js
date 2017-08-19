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
 * @param {string} filename
 */
module.exports.readUTF8TextFile = function (filename: string): Promise<string> {
    return Promise.reject(new Error('dummy'));
};

/**
 * <b>Unless "force" is true existing files will not be overwritten!</b> That is because this
 * function is made for our special context, where all files are stored under their SHA-256 hash
 * as name, so overwriting a file would make no sense. The "force:true" flag is for maps, which
 * are stored under the fixed SHA-256 hash of their empty version regardless of what key/value
 * entries they eventually may contain AND which are updated (PlanEnd objects are also not
 * stored with a name representing their contents, but they never change).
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
 * @param {boolean} [force=false] When 'force' is true there will be no error if the file
 * already exists. Instead, the existing file is silently overwritten.
 * @returns {Promise.<UnversionedObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists). If "force" was true the status always is "new" because an
 * existing file does not cause an "File exists" error, and we are unable to find out if a file
 * already exists.
 */
module.exports.writeUTF8TextFile = function (
    contents: string,
    filename: string,
    force: boolean = false
): Promise<UnversionedObjectCreationStatus> {
    return Promise.reject(new Error('dummy'));
};

/**
 * <b>This function is reserved for system files: VersionMap and ReverseMap</b> All other files
 * written by ONE are static, and apart from PlanEnd object files saved under the SHA-256 hash of
 * their contents.
 *
 * <b>This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!</b>
 *
 * @param {string} contents
 * @param {string} filename Plain file name without directory
 * @returns {Promise.<VersionedObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method
 */
module.exports.appendUTF8SystemFile = function (
    contents: string,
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
