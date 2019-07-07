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

/*
 * NOTE ABOUT ERRORS AND PROMISE STYLE (promise.catch instead of try/catch)
 *
 * Low-level functions for file-access don't throw standard Javascript errors, they throw
 * node.js SYSTEM errors. Ref.: https://nodejs.org/api/errors.html#errors_system_errors
 *
 * When calling node.js fs methods we use .catch() instead of try/catch because
 *
 * 1. Only the former manages to enable async. stack trace creation (a feature available in
 *    recent node.js/V8)
 * 2. We also need to throw a createError(err) to get the stack trace. The one we get from node.js
 *    does not have it. Our createError() method always creates a createError.
 *
 * Follow https://bugs.chromium.org/p/v8/issues/detail?id=9443
 */

import {promises} from 'fs';
import {join} from 'path';

import {Module} from '@OneCoreTypes';
import {createError} from '../errors';
import {createSingleObjectThroughPurePlan} from '../plan';
import {VersionedObjectResult} from '../storage';

const {readdir, readFile} = promises;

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
export async function importJsModulesFromFs(
    directory: string = 'modules'
): Promise<Array<VersionedObjectResult<Module>>> {
    const files = await readdir(directory).catch((err: NodeJS.ErrnoException) => {
        throw createError('MI-IMP1', err);
    });

    // The "await" enables the try/catch for "Promise.all()"
    return await Promise.all(
        files
            .filter(filename => filename.endsWith('.js'))
            .map(async filename => {
                const code = await readFile(join(directory, filename), 'utf8').catch(
                    (err: NodeJS.ErrnoException) => {
                        throw createError('MI-IMP2', err);
                    }
                );

                // Async. error stacktrace creation is handled by the outer function
                return await createSingleObjectThroughPurePlan(
                    {
                        module: '@one/module-importer'
                    },
                    {
                        moduleName: filename,
                        version: '1.0',
                        code
                    }
                );
            })
    );
}
