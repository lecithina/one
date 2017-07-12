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

// $FlowFixMe Flow 0.49.1 does not know about this method
const promisify = require('util').promisify;

const readFile = promisify(fs.readFile);

const StoragePlan = require('../storage-plan.js');

/**
 * @param {string} directoryWithPath
 * @returns {Promise.<string[]>} Returns an array of the names of the files in the directory
 * excluding '.' and '..'.
 */
const readDir = function (directoryWithPath: string): Promise<string[]> {
    return new Promise((resolve, reject): void => {
        fs.readdir(path.join(directoryWithPath), (err, files: string[]): void => {
            if (err === null) {
                resolve(files);
            } else {
                reject(err);
            }
        });
    });
};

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
    const files: string[] = await readDir(directory);

    return Promise.all(
        files
        .filter((filename: string): boolean => filename.endsWith('.js'))
        .map(
            async (filename: string): Promise<VersionedObjectCreationResult<ModuleObj>> => {
                const code: string = await readFile(path.join(directory, filename), 'utf8');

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
};
