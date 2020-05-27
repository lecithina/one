/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2020
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/no-unused-vars, jsdoc/require-returns-check,
   @typescript-eslint/require-await */

/**
 * @private
 * @module
 */

import {createError} from '../errors';

/**
 * @static
 * @async
 * @param {string} [_dir]
 * @returns {Promise<void>}
 */
export async function deleteDatabase(_dir: string = 'data'): Promise<void> {
    throw createError('DUMMY');
}
