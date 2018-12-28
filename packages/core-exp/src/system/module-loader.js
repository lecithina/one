// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

import type {AnyFunction, AnyObject} from '../core-types.js';

/**
 * @param {string} name
 * @returns {Promise<LoadModule>} The function resolves with the hashes of the ONE Module
 * objects that were loaded - the module directly named when calling this function as well as
 * all its dependencies.
 */
export function load (
    name: string
): AnyObject | AnyFunction {
    throw new Error('dummy');
}
