// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @param {string} name
 * @returns {Promise.<LoadModule>} The function resolves with the hashes of the ONE Module
 * objects that were loaded - the module directly named when calling this function as well as
 * all its dependencies.
 */
module.exports.load = function (name: string): Object | Function {
    // This is copied from ../react-native/module-loader.js to unblock react based
    // projects. React uses webpack for bundling which refuses to load SystemJS.
    // This is a temporary workaround until we decide on a module loading solution
    // that works on all supported platforms.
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

        case './clone-object.js': {
            return require('../clone-object.js');
        }

        case './object-helpers.js': {
            return require('../object-helpers.js');
        }

        case './system/crypto-helpers.js': {
            return require('../system/crypto-helpers.js');
        }

        default: {
            throw new Error(`Core module with name ${name} not in switch case statment.`);
        }
    }
};
