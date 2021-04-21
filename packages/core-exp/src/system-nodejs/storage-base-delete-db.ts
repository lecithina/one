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

import {promises} from 'fs';
import {closeInstance} from '../instance';
import {getStorageDirForFileType} from './storage-base';

const {rm} = promises;

/**
 * Removes the directory baseDir/InstanceIdHash/
 * @static
 * @async
 * @returns {Promise<void>}
 */
export async function deleteDatabase(): Promise<void> {
    closeInstance();

    // Use a trick, since we can only get a subdirectory
    // Structure is "BASE_DIR/tmp".slice(0, -4) => "BASE_DIR"
    const baseDir = getStorageDirForFileType('tmp').slice(0, -4);

    return await rm(baseDir, {
        recursive: true,
        maxRetries: 3
    }).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'ENOENT') {
            throw err;
        }
    });
}
