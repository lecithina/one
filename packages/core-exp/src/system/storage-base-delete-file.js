// @flow
'use strict';

/**
 * ONE does not normally delete anything from its storage. Plan rollbacks, "garbage collection"
 * that scans the entire storage for abandoned files (e.g. BLOBs or CLOBs not linked to from any
 * ONE object) and utility functions not part of the core ONE library may delete files.
 *
 * The delete function is in its own module to underline the exceptional nature of removing
 * files from ONE.
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This method removes an entry from storage. If the key does not exist nothing happens, no
 * error is thrown.
 *
 * <b>Note:</b> There will be no error if the file to be deleted does not exist to begin with.
 *
 * @param {string} filename The filename to be deleted
 * @param {('objects'|'blobs'|'tmp'|'reverse-maps'|'version-maps')} [type='objects')]
 * @returns {Promise.<undefined>} Returns a promise that resolves with `undefined`.
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 */
module.exports.deleteFile = function (
    filename: string,
    type: 'objects' | 'blobs' | 'tmp' | 'reverse-maps' | 'version-maps' = 'objects'
): Promise<void> {
    return Promise.reject(new Error('dummy'));
};
