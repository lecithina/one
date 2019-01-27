// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

/* eslint-disable no-unused-vars */

import type {AnyFunction, AnyObject} from '../core-types.js';

/**
 * @static
 * @param {string} name - The module to be loaded from the file system
 * @returns {*} Return with the exports of the requested module
 */
export function systemLoader (name: string): AnyObject | AnyFunction {
    throw new Error('dummy');
}
