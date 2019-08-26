/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/require-await */

/**
 * ONE does not normally delete anything from its storage. Plan rollbacks, "garbage collection"
 * that scans the entire storage for abandoned files (e.g. BLOBs or CLOBs not linked to from any
 * ONE object) and utility functions not part of the core ONE library may delete files.
 *
 * The delete function is in its own module to underline the exceptional nature of removing
 * files from ONE.
 * @private
 * @module
 */

/*
 * NOTE: Low-level functions for file-access don't throw standard Javascript errors, they throw
 * SYSTEM errors: see https://nodejs.org/api/errors.html#errors_system_errors for details. This
 * is the reason why in the code below we create a createError object when a system call returns
 * an error - system errors have no stack trace. Stack traces created *after* an error occurred
 * in an asynchronous operation are of limited use (they start at the location the error is
 * created, the stack upon start of the operation is unavailable at that later point), but it
 * still is better than none at all.
 */

// eslint-disable-next-line @typescript-eslint/ban-ts-ignore
// @ts-ignore
import {File} from 'file';
import {StorageDirTypes} from '../storage-base-common';

/* eslint-disable require-await */

/**
 * This method removes a file from storage. If the file does not exist nothing happens, no error
 * is thrown.
 * @static
 * @param {string} file - The name of the file to be deleted
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`.
 * @throws {Error} Throws a `Error` if no filename is given
 */
export async function deleteFile(file: string, type: StorageDirTypes = 'objects'): Promise<void> {
    // Synchronous operation on this platform
    File.delete(type.charAt(0) + file);
}
