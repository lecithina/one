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
import {join} from 'path';
import {closeInstance} from '../instance';

const {rmdir} = promises;

/**
 * @static
 * @async
 * @param {string} [dir='data']
 * @returns {Promise<void>}
 */
export async function deleteDatabase(dir: string = 'data'): Promise<void> {
    closeInstance();

    // In case we get a slash-using path string, normalize for the current platform
    const normalizedBaseDir = join(dir.startsWith('/') ? '/' : '', ...dir.split('/'));

    return await rmdir(normalizedBaseDir, {recursive: true, maxRetries: 3}).catch(
        (err: NodeJS.ErrnoException) => {
            if (err.code !== 'ENOENT') {
                throw err;
            }
        }
    );
}
