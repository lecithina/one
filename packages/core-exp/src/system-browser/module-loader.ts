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

import type {AnyObject} from '../util/object';
import {isObject} from '../util/type-checks-basic';

/**
 * If this module loader returns the exports through a promise or synchronously directly depends
 * on which particular module loading method is used: SystemJS returns a promise, for example.
 * @static
 * @param {string} name - The module to be loaded from the file system
 * @returns {*} Return with the exports of the requested module
 */
export function systemLoader(name: string): unknown | Promise<unknown> {
    const file = name.replace(/^\.\//, '');
    const fileNoJs = file.replace(/\.js$/, '');

    // We assume that we *either* run in an environment with SystemJS loaded globally
    // *or* that we run from within a webpack bundle. SystemJS is used by the mocha tests.

    if (isObject((window.self as AnyObject).SystemJS)) {
        // If we have SystemJS we use the virtual location "@one" for the modules.
        // The global SystemJS configuration is then responsible for mapping this virtual
        // location to the real location (the "lib" subdirectory of this package).
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        return (window.self as AnyObject).SystemJS.import('@one/' + file);
    }

    // If we run from within a webpack bundle webpack will add all files that
    // match the fixed part of the following "require" statement to the bundle.
    return require('@refinio/one.core/lib/' + fileNoJs + '.js'); // eslint-disable-line global-require
}
