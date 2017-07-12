// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

const SystemJS = require('systemjs');

SystemJS.config({
    baseURL: '../lib/',
    map: {
        'js-sha256': '../node_modules/js-sha256/build/sha256.min.js'
    }
});

/**
 * On the browser platform this function only handles ONE library modules.
 *
 * @param {string} name
 * @returns {Promise.<LoadModuleResult>} The function resolves with the hashes of the ONE Module
 * objects that were loaded - the module directly named when calling this function as well as
 * all its dependencies.
 */
module.exports.load = function (
    name: string
): Promise<Object | Function> {
    let file: string = name;

    if (name.startsWith('./')) {
        file = name.replace('.', '../lib');
    }

    return SystemJS.import(file);
};
