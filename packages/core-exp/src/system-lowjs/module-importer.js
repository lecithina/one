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

import type {ModuleObj} from '../core-types.js';
import type {VersionedObjectResult} from '../storage.js';

import {join} from 'path';
import {readFile as fsReadFile, readdir as fsReaddir} from 'fs';
import {promisify} from 'util';

import {createSingleObjectThroughPurePlan} from '../plan.js';

const readFile = promisify(fsReadFile);
const readDir = promisify(fsReaddir);

/**
 * Look at the JS files in the given directory, or under ../modules/ of none is given, and
 * import those files as modules into ONE storage. New Module objects (or new versions) are
 * created only when the JS file currently pointed to by an existing Module object differs from
 * the new one. That means when this function is run repeatedly without any code changes in the
 * JS files no new Module objects and/or entries in the version-map are created.
 * @static
 * @async
 * @param {string} [directory='modules']
 * @returns {Promise<VersionedObjectResult[]>}
 */
export async function importJsModulesFromFs (
    directory: string = 'modules'
): Promise<Array<VersionedObjectResult<ModuleObj>>> {
    try {
        const files = await readDir(directory);

        // The "await" enables the try/catch for "Promise.all()"
        return await Promise.all(
            files
            .filter((filename: string): boolean => filename.endsWith('.js'))
            .map(
                async (filename: string): Promise<VersionedObjectResult<ModuleObj>> => {
                    const code = await readFile(join(directory, filename), 'utf8');

                    // Async. error stacktrace creation is handled by the outer function
                    return createSingleObjectThroughPurePlan(
                        {
                            module: '@one/module-importer'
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
        err.stack += (new Error()).stack;
        throw err;
    }
}
