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

import type {AnyObject} from '../core-types.js';

import {join} from 'path';

/**
 * The node.js system-dependent loader function handles
 *
 * - node.js modules, since modules made for this platform can use node modules and not just ONE
 *   modules
 * - ONE library modules in ./lib/
 *
 * We have to provide the first option too since the code doesn't differentiate either, it's all
 * "require()" statements.
 *
 * @static
 * @param {string} name
 * @returns {Promise<LoadModule>} The function resolves with the hashes of the ONE Module
 * objects that were loaded - the module directly named when calling this function as well as
 * all its dependencies.
 */
export function load (name: string): AnyObject | Function {
    // eslint-disable-next-line global-require
    return require(
        name.includes('/') ?
            join('..', name) :  // ONE module
            name  // node.js module
    );
}
