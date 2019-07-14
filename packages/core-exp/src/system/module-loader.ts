/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/no-unused-vars, jsdoc/require-returns-check */

/**
 * @private
 * @module
 */

import {AnyFunction, AnyObject} from '@OneCoreTypes';
import {createError} from '../errors';

/**
 * @static
 * @param {string} name - The module to be loaded from the file system
 * @returns {*} Return with the exports of the requested module
 */
export function systemLoader(name: string): AnyObject | AnyFunction {
    throw createError('DUMMY');
}
