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

import {AnyFunction, AnyObject} from '../core-types.js';
import {isObject} from '../util/type-checks.js';

/**
 * @static
 * @param {string} name - The module to be loaded from the file system
 * @returns {*} Return with the exports of the requested module
 */
export function systemLoader (name: string): AnyObject | AnyFunction {
    const file = name.replace(/^\.\//, '');

    // We assume that we *either* run in an environment with SystemJS loaded globally
    // *or* that we run from within a webpack bundle. SystemJS is used by the mocha tests.

    // @ts-ignore
    if (isObject(window.SystemJS)) {
        // If we have SystemJS we use the virtual location "@one" for the modules.
        // The global SystemJS configuration is then responsible for mapping this virtual
        // location to the real location (the "lib" subdirectory of this package).
        // @ts-ignore
        return window.SystemJS.import('@one/' + file);
    }

    // If we run from within a webpack bundle webpack will add all files that
    // match the fixed part of the following "require" statement to the bundle.
    return require('one.core/lib/' + file); // eslint-disable-line global-require
}
