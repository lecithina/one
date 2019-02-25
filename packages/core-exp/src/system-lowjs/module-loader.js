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

import type {AnyFunction, AnyObject} from '../core-types.js';

import {join} from 'path';

// DUMMY IMPORTS for dynamically loaded core ONE Plan modules. They are imported here so that
// the dependency tree finding build process finds and includes them in its output.
// ONE modules have to be pre-loaded if rollup or webpack are used and they do tree-shaking,
// since Plan modules have no indication in the code that they are used
import * as Access from '../access';
import * as Identity from '../identity';
import * as InstanceUpdater from '../instance-updater.js';
// import * as ChumSync from '../chum-sync';
// import * as ModuleImporter from '../module-importer';


/**
 * The node.js system-dependent loader function handles
 *
 * - node.js modules, since modules made for this platform can use node modules and not just ONE
 *   modules
 * - ONE library modules in ./lib/
 *
 * We have to provide the first option too since the code doesn't differentiate either, it's all
 * "require()" statements.
 * @static
 * @param {string} name - The module to be loaded from the file system
 * @returns {*} Return with the exports of the requested module
 */
export function systemLoader (name: string): AnyObject | AnyFunction {
    switch (name) {
        case './access.js':
            return Access;

        case './identity.js':
            return Identity;

        case './instance-updater.js':
            return InstanceUpdater;

        default: {
            // eslint-disable-next-line global-require
            return require(
                name.includes('/') ?
                    join('..', name) :  // ONE module
                    name  // node.js module
            );
        }
    }
}
