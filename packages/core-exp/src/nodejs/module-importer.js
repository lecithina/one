// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {ModuleObj} from '../object-recipes';
import type {VersionedObjectCreationResult} from '../storage';

const path = require('path');
const fs = require('fs');

// $FlowFixMe Flow 0.51.1 does not know about this method
const promisify = require('util').promisify;

const readFile = promisify(fs.readFile);
const readDir = promisify(fs.readdir);

const StoragePlan = require('../storage-plan.js');

/**
 * Look at the JS files in the given directory, or under ../modules/ of none is given, and
 * import those files as modules into ONE storage. New Module objects (or new versions) are
 * created only when the JS file currently pointed to by an existing Module object differs from
 * the new one. That means when this function is run repeatedly without any code changes in the
 * JS files no new Module objects and/or entries in the version-map are created.
 * @param {string} [directory='modules']
 * @returns {Promise.<VersionedObjectCreationResult[]>}
 */
module.exports.importJsModulesFromFs = async function (
    directory: string = 'modules'
): Promise<Array<VersionedObjectCreationResult<ModuleObj>>> {
    try {
        const files = await readDir(directory);

        // The silly-looking "await" enables the try/catch for "Promise.all()"
        return await Promise.all(
            files
            .filter((filename: string): boolean => filename.endsWith('.js'))
            .map(
                async (filename: string): Promise<VersionedObjectCreationResult<ModuleObj>> => {
                    const code = await readFile(path.join(directory, filename), 'utf8');

                    // The silly-looking "await" enables the try/catch for "createSingleObject"
                    return StoragePlan.createSingleObject(
                        {
                            module: 'lib/module-importer'
                        },
                        {
                            moduleName: filename,
                            version: '1.0',
                            code
                        }
                    );
                }
            )
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};
