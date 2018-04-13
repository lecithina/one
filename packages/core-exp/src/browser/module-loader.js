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
    const file = name.replace(/^\.\//, '');

    if (window.SystemJS) {
        return window.SystemJS.import('One/' + file);
    } else {
        return require('One/lib/' + file); // eslint-disable-line global-require
    }
};
