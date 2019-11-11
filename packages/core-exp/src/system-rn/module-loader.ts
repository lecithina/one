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

/* eslint-disable global-require */

import {createError} from '../errors';

/**
 * @static
 * @param {string} name - The module to be loaded from the file system
 * @returns {*} Return with the exports of the requested module
 */
export function systemLoader(name: string): unknown | Promise<unknown> {
    // In react-native it is not possible to implement a dynamic require based on how the
    // packaging in react-native works.
    // That is why it's needed to statically require the ONE core modules.
    // For further information, check the following github issue.
    // https://github.com/facebook/react-native/issues/6391
    switch (name.endsWith('.js') ? name : name + '.js') {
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
            throw createError('ML-RN', {module: name});
        }
    }
}
