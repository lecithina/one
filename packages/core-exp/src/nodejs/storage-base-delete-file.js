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

// WARNING: NO DIRECT IMPORT!!!
// We want STORAGE_DIR which is only set during runtime. During module import it is not yet set!
const SB = require('./storage-base');

/**
 * This method removes a file from storage. If the file does not exist nothing happens, no error
 * is thrown.
 * @param {string} filename The name of the file to be deleted
 * @param {('objects'|'blobs'|'tmp'|'reverse-maps'|'version-maps')} [type='objects')]
 * @returns {Promise.<undefined>} Returns a promise that resolves with `undefined`.
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 */
module.exports.deleteFile = function (
    filename: string,
    type: 'objects' | 'blobs' | 'tmp' | 'reverse-maps' | 'version-maps' = 'objects'
): Promise<void> {
    return new Promise((resolve, reject) => {
        // Thrown inside the promise because this could legitimately happen outside of development.
        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        const fileWithPath = path.join(SB.STORAGE_DIR[type], filename);

        fs.unlink(fileWithPath, (err: ?ErrnoError) => {
            if (err && err.code === 'ENOENT') {
                resolve();
            } else if (err) {
                reject(err);
            } else {
                resolve();
            }
        });
    });
};
