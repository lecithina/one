/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2020
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

/*
 * NOTE ABOUT ERRORS AND PROMISE STYLE (promise.catch instead of try/catch)
 *
 * Low-level functions for file-access don't throw standard Javascript errors, they throw
 * node.js SYSTEM errors. Ref.: https://nodejs.org/api/errors.html#errors_system_errors
 *
 * When calling node.js fs methods we use .catch() instead of try/catch because
 *
 * 1. Only the former manages to enable async. stack trace creation (a feature available in
 *    recent node.js/V8)
 * 2. We also need to throw a createError(err) to get the stack trace. The one we get from node.js
 *    does not have it. Our createError() method always creates a createError.
 *
 * Follow https://bugs.chromium.org/p/v8/issues/detail?id=9443
 */

import {promises} from 'fs';
import {join} from 'path';

import {createError} from '../errors';

const {lstat, readdir, rmdir, unlink} = promises;

/**
 * @static
 * @async
 * @param {string} dir
 * @param {string} file
 * @returns {Promise<undefined>}
 */
async function deleteFile(dir: string, file: string): Promise<void> {
    const filePath = join(dir, file);
    const stats = await lstat(filePath);

    if (stats.isDirectory()) {
        return deleteDirectory(filePath);
    } else {
        return unlink(filePath);
    }
}

/**
 * @static
 * @async
 * @param {string} dir
 * @returns {Promise<undefined>}
 */
export async function deleteDirectory(dir: string): Promise<void> {
    await readdir(dir)
        .then(files => Promise.all(files.map(file => deleteFile(dir, file))))
        .then(() => rmdir(dir))
        .catch((err: NodeJS.ErrnoException) => {
            if (err.code === 'ENOENT') {
                // Nothing to remove? That's okay!
                return;
            } else {
                throw createError('SB-WIPE', err);
            }
        });
}
