// @flow
'use strict';

/**
 * The module-loader is used internally whenever you create a Plan. The Plan creation function
 * receives a module name (string) and loads that module and its direct and indirect
 * dependencies. The storage-plan module delegates this job to the module-loader.
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {ModuleObj, SHA256Hash} from './object-recipes';

/**
 * This is the return value of the
 * {@link module:module-loader.load|module-loader modules's load function}.
 * A hash is only returned if the module is a versioned ONE module loaded from ONE storage,
 * because system modules (e.g. node.js) or core ONE library modules we don't have a SHA-256 has
 * of their code. Required dependencies the same - they are available only for ONE modules, we
 * don't know (or care) about dependencies of system modules or core ONE library modules since
 * we won't have hashes for their code anyway and could only collect name strings.
 * @global
 * @typedef {Object} LoadModuleResult
 * @property {string} name The loaded module's name
 * @property {SHA256Hash} [hash] The loaded module's ONE object hash
 * @property {SHA256Hash} [idHash] The loaded module's ONE object ID hash
 * @property {Array.<{hash: SHA256Hash, idHash: SHA256Hash}>} moduleDependencies An array of all
 * dependencies loaded from versioned Module objects in ONE storage.
 * @property {string[]} namedDependencies Similar as `moduleDependencies` but for code for which
 * we don't have a hash because it does not come from ONE storage.
 */
export type LoadModuleResult = {|
    name: string,
    hash?: SHA256Hash,    // the concrete Module (and with it the code CLOB code file) for the name
    idHash?: SHA256Hash,  // the concrete Module's ID hash
    moduleDependencies: Array<{hash: SHA256Hash, idHash: SHA256Hash}>,
    namedDependencies: Array<string>
|};

const MessageBus = require('./message-bus.js').create('module-loader');
const StorageBase = require('./system/storage-base.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const PromiseHelpers = require('./promise-helpers.js');
const SystemModuleLoader = require('./system/module-loader.js');

const translateRealToVirtualPath = require('./module-importer.js').translateRealToVirtualPath;

// Modules registered here may or may not have been loaded and/or initialized. All we have for
// sure is a "promise", so at least we know that if a module is in here we don't need to start
// loading it again but can wait for promise resolution.
const scriptLoaderCache: Map<string, Promise<void>> = new Map();

// A map of module-name to the exports-object of each module available after running the
// module's code. Any module registered in this Map has already been loaded and run
// (initialized), so it can be used immediately (synchronously).
// This <i>second</i> cache for function "loadScript" is needed because the first one contains
// promises - but even resolved promises are asynchronous. However, we decided the module import
// in ONE modules (loaded from ONE storage) is going to be synchronous. Therefore the second
// cache holding the exports is needed.
const loadedModulesExports: Map<string, Object | Function> = new Map();

/**
 * The function is given to dynamically created ONE modules (loaded from ONE storage below) to
 * be used as their require() function.
 *
 * It is also used by storage-plan.js to get the exports of the module given to the
 * Plan-creating function so that it can call its createObjects() method.
 *
 * This is called when modules use <code>require('module-name');</code> to (synchronously) load
 * a module, using CommonJS (node.js) modules.
 * Returns the export(s) of the given module. This is a <i>synchronous</i> method because the
 * module and its dependencies were loaded and executed before this call (or this function will
 * fail, since it does not do any loading).
 *
 * <b>Note:</b> The name parameter will be from the point of view of the module files in the
 * filesystem during development! This lets the IDE and Flow perform their code checks. However,
 * the information stored in the ONE module objects should be independent of development
 * setup: Every require(...) call in the dynamic modules is stored for eternity as
 * "requirements" of that module in its Module ONE object.
 *
 * The component that parsed the JS module files, extracted the requirements and created Module
 * objects is (core) module modules-from-js-importer.js.
 *
 * The function is declared private because we don't want it in the official API documentation,
 * it is for internal use. We won't go through the trouble of completely hiding it, the entire
 * module-loader is itself not something an application would want to use.
 * @private
 * @param {string} name
 * @returns {(Object|*)} The export(s) of the module
 */
module.exports.requireModule = function (name: string): Object {
    const translatedPath: string = translateRealToVirtualPath(name);

    // The function uses the 2nd cache. We used the js-ending-stripped version of the name when
    // filling the cache so we do the same here - this takes care of code that loads the same
    // module sometimes with, sometimes without .js ending.
    const exports: ?Object = loadedModulesExports.get(translatedPath.replace(/\.js$/, ''));

    if (exports) {
        return exports;
    } else {
        throw new Error(`No exports for ${name} (${translatedPath}) found.`);
    }
};

// noinspection JSAccessibilityCheck
const requireModule = module.exports.requireModule;

/**
 * Compile and run the Javascript code of a module loaded from ONE storage. Collect its exports
 * and put them into the "loadedModulesExports" cache map so that they are available
 * synchronously from that point on. The custom require function "requireModule()" is made
 * available to the modules as their (synchronous) "require()" function and provides the exports
 * to those modules from that cache.
 * @private
 * @param {string} script
 * @param {string} moduleName
 * @returns {undefined} Returns nothing
 */
const compileModuleCode = (script: string, moduleName: string): void => {
    const moduleObj = {
        id: moduleName,
        exports: {}
    };

    // The returned type depends on the code that is run, but in our case this always is a
    // function since we wrap the script in one.
    // The eval is wrapped in a comma expression so that it is created in global scope and not
    // in the scope of this function - see http://stackoverflow.com/a/9107367/544779
    //noinspection CommaExpressionJS
    const compiled: Function = (0, eval)(
        // No newline in front of "script" because that would shift line numbers. An
        // explanation of "sourceURL" can be found here:
        // https://www.html5rocks.com/en/tutorials/developertools/sourcemaps/#toc-sourceurl
        `(function (exports, require, module) {${script}
            //# sourceURL=${moduleName}
            });`
    );

    // Run the compiled script and provide it with the parameters for the wrapper function,
    // which takes these parameters and makes them available to the compiled script while
    // providing it its own scope: (exports, require, module)
    compiled(moduleObj.exports, requireModule, moduleObj);

    MessageBus.send('log', `Script ${moduleName} loaded, exports: ${
        typeof moduleObj.exports === 'object' && moduleObj.exports !== null ?
            '{ ' + Object.keys(moduleObj.exports).map(
            (key: string): string => key + ' (' + typeof moduleObj.exports[key] + ')'
            ).join(', ') + ' }' :
            typeof moduleObj.exports
        }`);

    // Modules are pre-loaded, so at this point the exports are saved for when they are actually
    // "required" (imported).
    loadedModulesExports.set(moduleName, moduleObj.exports);
};

/**
 * This function loads a code module from ONE storage and runs it to get its exports.
 *
 * <b>Note:</b> Because we use our own mechanism this module will not be cached by the module
 * system we use (system-dependent, require() on node.js, SystemJS on the browser). This is
 * okay!
 *
 * - All module dependencies for the ONE module <b>are</b> resolved using the system-dependent
 *   system.
 * - Two two system are completely separate and never mix - we only load ONE storage modules
 *   this way and nothing else, vice versa the regular module system cannot load anything from
 *   ONE storage.
 *
 * Therefore it is not worth adding code that would ensure these modules end up in the cache of
 * the system-dependent module system. It is okay if it remains apart.
 *
 * @private
 * @param {SHA256Hash} moduleIdHash
 * @param {string} moduleName
 * @returns {Promise.<undefined>}
 */
const loadScript = async function (moduleIdHash: SHA256Hash, moduleName: string): Promise<void> {
    const cached: ?Promise<void> = scriptLoaderCache.get(moduleIdHash);

    if (cached instanceof Promise) {
        try {
            // The silly-looking "await" enables the try/catch for this promise
            return await cached;
        } catch (err) {
            // A method to get a full stack trace from async. function calls
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    // This MUST remain one promise - the scriptLoaderCache needs to be set right away, not
    // after an asynchronous "await"!
    // It remains outside the try/catch because without an "await" this is fully synchronous. Only
    // the promise is created, we get errors happening in that step with stacktrace already
    // anyway. Errors happening _inside_ the created promise will be caught by the try/catch below.
    const loaderPromise: Promise<void> = StorageBase
    .readUTF8TextFile(moduleIdHash)
    .then((code: string) => compileModuleCode(code, moduleName));

    scriptLoaderCache.set(moduleIdHash, loaderPromise);

    try {
        // The silly-looking "await" enables the try/catch for the loader promise. It is
        // important that we wait AFTER putting the loader promise into the cache.
        return await loaderPromise;
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};

// This is the cache for function (serialized)LoadModule: A map of module-name to the crypto-hashes
// of the concrete module and of all its dependencies. A module can exist in different versions
// and we keep track of which version we actually loaded - so remembering the name (which can be
// used to create a ONE Module ID object) is not sufficient.
// The value could be a Map too - but merging plain Javascript objects, an operation required
// for the recursively loaded dependencies, is a little easier than merging Map objects.
const loadedModulesHashes: Map<string, LoadModuleResult> = new Map();

/**
 * This function prepares a module for synchronous import by loading and running it to collect
 * its exports. This function does <i>not</i> return the module's exports! They are stored
 * internally in a module cache. To actually <i>use</i> a module "require" it. This function is
 * called asynchronously <i>before</i> a module is actually being used. The actual import through
 * "require" will be a synchronous step.
 * @private
 * @param {string} name A module name <b>WITHOUT ".js" ENDING</b>
 * @returns {Promise.<LoadModuleResult>} The function resolves with the names of
 * non-ONE-object modules and hashes of the ONE Module objects that were loaded lead by the main
 * module itself, and its hash if it was a versioned ONE module.
 */
const doTheWork = async function (name: string): Promise<LoadModuleResult> {
    const nameWithoutJsEnding = name.replace(/\.js$/, '');

    // Only for versioned ONE modules (name starts with "@module/")
    const cached: ?LoadModuleResult = loadedModulesHashes.get(nameWithoutJsEnding);

    if (cached instanceof Promise) {
        try {
            // The silly-looking "await" enables the try/catch for this promise
            return await cached;
        } catch (err) {
            // A method to get a full stack trace from async. function calls
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    // "name" and "hash" (if available): the current module, the two lists collect all the
    // modules it imports directly or indirectly
    const result: LoadModuleResult = {
        name: nameWithoutJsEnding,
        hash: undefined,    // the concrete Module (and with it the code CLOB) for the name
        idHash: undefined,  // the concrete Module's ID hash
        moduleDependencies: [],
        namedDependencies: []
    };

    const path: string[] = nameWithoutJsEnding.split('/');  // Here still with the name...

    const moduleName: string = path.pop();   // ...which is taken off here.

    switch (path[0]) {

        // ONE core modules (via node.js) - we are in ./lib/ already right now.
        case 'lib': {
            // "await" because on SOME platforms this is asynchronous, and it works with
            // synchronous results too
            let moduleExports;

            try {
                moduleExports = await SystemModuleLoader.load(
                    // The leading './' is needed to prevent single words like "identity", which on
                    // node.js at least would not find './identity.js'.
                    './' +
                    // 'system' for platform-dependent modules, or 'nodejs', 'browser',
                    // 'react-native'
                    (path[1] ? path[1] + '/' : '') +
                    // Platforms like the browser, which may have to download a module via HTTP, may
                    // not find the module without the ".js" ending
                    (moduleName.endsWith('.js') ? moduleName : moduleName + '.js')
                );
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }

            loadedModulesExports.set(nameWithoutJsEnding, moduleExports);

            break;
        }

        // ONE dynamic module (loaded from ONE storage using our own mechanism)
        case '@module': {
            // c) ONE application modules stored as ONE objects. Here we use the full name.

            let moduleHash: SHA256Hash;
            let moduleIdHash: SHA256Hash;
            let moduleObj: ModuleObj;
            let dependencies: LoadModuleResult[];

            try {
                [moduleHash, moduleIdHash] = await StorageVersionedObjects.getHashAndIdHashByIdObj({
                    type: 'Module',
                    name: nameWithoutJsEnding
                });

                moduleObj = await StorageUnversionedObjects.getObjectAsObjectWithType(
                    moduleHash, 'Module'
                );

                // Before running the module to set its exports we need to make sure all its
                // dependencies are loaded, and we also need to collect the exact versions
                // (crypto-hashes) of the dependencies.
                // Recursion: All dependencies on other modules are listed in the Module object.
                dependencies = await Promise.all(
                    (moduleObj.requires || []).map((name: string) => doTheWork(name))
                );
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }

            // Collect names and/or hashes of modules the current module depends on. Merge the
            // results, they are all requirements and we just need all the hashes in a single
            // flat array. Modules for which we have a hash are not also included in the list of
            // named dependencies.

            result.moduleDependencies = Array.from(
                // Remove duplicates by converting to a Set and back to an array.
                new Set(
                    dependencies.reduce(
                        (prev: Array<*>, curr: LoadModuleResult): Array<*> =>
                            curr.hash === undefined || curr.idHash === undefined ?
                                prev.concat(curr.moduleDependencies) :
                                prev.concat(
                                    {
                                        hash: curr.hash,
                                        idHash: curr.idHash
                                    },
                                    curr.moduleDependencies
                                ),
                        []
                    )
                )
            );

            result.namedDependencies = Array.from(
                // Remove duplicates by converting to a Set and back to an array.
                new Set(
                    dependencies.reduce(
                        (prev: string[], curr: LoadModuleResult): string[] =>
                            // If there is a hash don't include the "@module/..." name since the
                            // hash is the much more concrete piece of data for the same module.
                            curr.hash === undefined ?
                                prev.concat(curr.name, curr.namedDependencies) :
                                prev.concat(curr.namedDependencies),
                        []
                    )
                )
            );


            // The current module's ONE Module object's hash (will appear in the Plan object)
            result.hash = moduleHash;
            result.idHash = moduleIdHash;

            // This check is for Flow and must not be placed before any other asynchronously
            // "await"-ed function. Flow will assume "moduleObj" could be mutated by that
            // function so this check would be null and void for the loadScript() call below.
            if (moduleObj.code === undefined) {
                throw new Error(`"code" is undefined in Module ${JSON.stringify(moduleObj)}`);
            }

            try {
                // The cache for exports "loadedModulesExports" is set there
                await loadScript(moduleObj.code, nameWithoutJsEnding);
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }

            MessageBus.send('log', 'Loaded module ' + JSON.stringify(result));

            break;
        }

        // node.js and ./node_modules/ modules or whatever the respective platform can find
        default: {
            let moduleExports;

            try {
                // "await" because on SOME platforms this is asynchronous, and it works with
                // synchronous results too
                moduleExports = await SystemModuleLoader.load(moduleName);
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }

            loadedModulesExports.set(nameWithoutJsEnding, moduleExports);
        }

    }

    loadedModulesHashes.set(nameWithoutJsEnding, result);

    return result;
};

/**
 * This function prepares a module for synchronous import by loading and running it to collect
 * its exports. This function does <i>not</i> return the module's exports! They are stored
 * internally in a module cache. To actually <i>use</i> a module "require" it. This function is
 * called asynchronously <i>before</i> a module is actually being used. The actual import through
 * "require" will be a synchronous step.
 * @param {string} name The name of the module run through the Plan
 * @returns {Promise.<LoadModuleResult>} The function resolves with the names of
 * non-ONE-object modules and hashes of the ONE Module objects that were loaded lead by the main
 * module itself, and its hash if it was a versioned ONE module.
 */
module.exports.load = async function (name: string): Promise<LoadModuleResult> {
    if (typeof name !== 'string') {
        throw new TypeError('Mandatory parameter "name" must be a string');
    }

    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await PromiseHelpers.serializeWithType(
            'module-loader.load',
            (): Promise<LoadModuleResult> => doTheWork(name)
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};
