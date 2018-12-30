// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import type {AnyObject} from '../core-types.js';

/**
 * @static
 * @param {string} name
 * @returns {Promise<LoadModule>} The function resolves with the hashes of the ONE Module
 * objects that were loaded - the module directly named when calling this function as well as
 * all its dependencies.
 */
export function load (name: string): AnyObject | Function {
    // In react-native it is not possible to implement a dynamic require based on how the
    // packaging in react-native works.
    // That is why it's needed to statically require the ONE core modules.
    // For further information, check the following github issue.
    // https://github.com/facebook/react-native/issues/6391
    switch (name) {
        /* eslint-disable global-require */
        case './access.js': {
            return require('../access.js');
        }

        case './identity.js': {
            return require('../identity.js');
        }

        case './module-importer.js': {
            return require('../module-importer.js');
        }

        case './chum-sync.js': {
            return require('../chum-sync.js');
        }

        case './instance-updater.js': {
            return require('../instance-updater.js');
        }

        case './storage.js': {
            return require('../storage.js');
        }

        case './microdata-imploder.js': {
            return require('../microdata-imploder.js');
        }

        case './microdata-to-object.js': {
            return require('../microdata-to-object.js');
        }

        default: {
            throw new Error(`Core module with name ${name} not in switch case statment.`);
        }
    }
}
