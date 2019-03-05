// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * The module-loader is used internally whenever you create a Plan. The Plan creation function
 * receives a module name (string) and loads that module and its direct and indirect
 * dependencies. The plan module delegates this job to the module-loader.
 * @private
 * @module
 */

import type {AnyObject, ModuleObj, Void} from './core-types.js';
import type {MessageBusObj} from './message-bus.js';

/**
 * This is the return value of the
 * {@link module:module-loader.load|module-loader modules's load function}.
 * A hash is only returned if the module is a versioned ONE module loaded from ONE storage,
 * because system modules (e.g. node.js) or core ONE library modules we don't have a SHA-256 has
 * of their code. Required dependencies the same - they are available only for ONE modules, we
 * don't know (or care) about dependencies of system modules or core ONE library modules since
 * we won't have hashes for their code anyway and could only collect name strings.
 * @private
 * @typedef {Object} LoadModule
 * @property {string} name - The loaded module's name
 * @property {*} exports - The exports of the module
 * @property {SHA256Hash} [hash] - The loaded module's ONE object hash (and with it the code CLOB)
 * for the name, which is only possible for modules loaded from ONE storage.
 * @property {Array<SHA256Hash>} moduleDependencies - An array of all dependencies loaded from
 * versioned Module objects in ONE storage.
 * @property {Array<string>} namedDependencies - Similar as `moduleDependencies` but for code for
 * which we don't have a hash because it does not come from ONE storage.
 */
export type LoadModule = {|
    name: string,
    exports: any,
    hash?: SHA256Hash,    // the concrete Module (and with it the code CLOB code file) for the name
    moduleDependencies: Array<SHA256Hash>,
    namedDependencies: Array<string>
|};

/**
 * Object given to the wrapper function that envelopes the code of loaded modules before it is
 * compiled. The module code gets the `exports` object to attach its exported names.
 * @private
 * @typedef {Object} ModuleCreationObj
 * @property {string} id
 * @property {*} exports
 */
type ModuleCreationObj = {|
    id: string,
    exports: any
|};

import {createMessageBus} from './message-bus.js';
import {readUTF8TextFile} from './system/storage-base.js';
import {getObjectByIdObj} from './storage-versioned-objects.js';
import {serializeWithType} from './util/promise.js';
import {systemLoader} from './system/module-loader.js';
import {translateRealToVirtualPath} from './module-importer.js';

const MessageBus: MessageBusObj = createMessageBus('module-loader');

/**
 * Modules registered here may or may not have been loaded and/or initialized. All we have for
 * sure is a "promise", so at least we know that if a module is in here we don't need to start
 * loading it again but can wait for promise resolution.
 * @private
 * @type {Map<SHA256Hash,Promise<ModuleCreationObj>>}
 */
const scriptLoaderCache: Map<SHA256Hash, Promise<ModuleCreationObj>> = new Map();

/**
 * @private
 * @type {Map<string,LoadModule>}
 */
const loadedModulesCache: Map<string, LoadModule> = new Map();

/**
 * The function is given to dynamically created ONE modules (loaded from ONE storage below) to
 * be used as their require() function.
 *
 * It is also used by plan.js to get the exports of the module given to the
 * Plan-creating function so that it can call its createObjects() method.
 *
 * This is called when modules use <code>require('module-name');</code> to (synchronously) load
 * a module, using CommonJS (node.js) modules.
 * Returns the export(s) of the given module. This is a *synchronous* method because the
 * module and its dependencies were loaded and executed before this call (or this function will
 * fail, since it does not do any loading).
 *
 * **Note:** The name parameter will be from the point of view of the module files in the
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
 * @static
 * @param {string} name - The name of the module to be loaded including the path, just as in
 * CommonJs require() statements
 * @returns {*} The export(s) of the module
 */
function requireModule (name: string): any {
    const translatedPath: string = translateRealToVirtualPath(name);

    // We used the js-ending-stripped version of the name when filling the cache so we do the
    // same here - this takes care of code that loads the same module sometimes with, sometimes
    // without .js ending.
    const loaded: Void<LoadModule> = loadedModulesCache.get(translatedPath.replace(/\.js$/, ''));

    if (loaded === undefined) {
        throw new Error(`No exports for ${name} (${translatedPath}) found.`);
    }

    return loaded.exports;
}

/**
 * Load the module's code from ONE storage, then compile and run the code. Collect its exports
 * and put them into the "loadedModulesExports" cache map so that they are available
 * synchronously from that point on. The custom require function "requireModule()" is made
 * available to the modules as their (synchronous) "require()" function and provides the exports
 * to those modules from that cache.
 * @private
 * @param {SHA256Hash} moduleCodeHash - Link to a UTF-8 CLOB with Javascript code
 * @param {string} moduleName
 * @returns {Promise<ModuleCreationObj>}
 */
async function loadAndCompile (
    moduleCodeHash: SHA256Hash,
    moduleName: string
): Promise<ModuleCreationObj> {
    const code: string = await readUTF8TextFile(moduleCodeHash);

    const moduleObj: ModuleCreationObj = {
        id: moduleName,
        exports: {}
    };

    // The returned type depends on the code that is run, but in our case this always is a
    // function since we wrap the script in one.
    // The eval is wrapped in a comma expression so that IT IS CREATED IN GLOBAL SCOPE and not
    // in the scope of this function - see http://stackoverflow.com/a/9107367/544779
    const compiled: (AnyObject, (string) => any, typeof moduleObj) => void = (0, eval)(
        // No newline in front of "code" because that would shift line numbers by one. An
        // explanation of "sourceURL" can be found here:
        // https://www.html5rocks.com/en/tutorials/developertools/sourcemaps/#toc-sourceurl
        // An added "use strict" is needed to force strict mode if "code" does not already
        // supply it, because indirect calls to eval() don't inherit the strict mode of the
        // calling code.
        `(function (exports, require, module) {"use strict"; ${code}
            //# sourceURL=${moduleName}
            });`
    );

    // Run the compiled script and provide it with the parameters for the wrapper function,
    // which takes these parameters and makes them available to the compiled script while
    // providing it its own scope: (exports, require, module)
    compiled(moduleObj.exports, requireModule, moduleObj);

    MessageBus.send(
        'log',
        `Script ${moduleName} loaded, exports: ${Object.keys(moduleObj.exports).join(', ')}`
    );

    return moduleObj;
}

/**
 * This function loads a code module from ONE storage and runs it to get its exports.
 *
 * **Note:** Because we use our own mechanism this module will not be cached by the module
 * system we use (system-dependent, require() on node.js, SystemJS on the browser). This is
 * okay!
 *
 * - All module dependencies for the ONE module **are** resolved using the system-dependent
 *   system.
 * - Two two system are completely separate and never mix - we only load ONE storage modules
 *   this way and nothing else, vice versa the regular module system cannot load anything from
 *   ONE storage.
 *
 * Therefore it is not worth adding code that would ensure these modules end up in the cache of
 * the system-dependent module system. It is okay if it remains apart.
 * @private
 * @param {SHA256Hash} moduleCodeHash - Link to a UTF-8 CLOB with Javascript code
 * @param {string} moduleName
 * @returns {Promise<ModuleCreationObj>} Returns a promise that resolves with the Module object
 */
async function loadScript (
    moduleCodeHash: SHA256Hash,
    moduleName: string
): Promise<ModuleCreationObj> {
    const cached: Void<Promise<ModuleCreationObj>> = scriptLoaderCache.get(moduleCodeHash);

    if (cached instanceof Promise) {
        try {
            // The "await" enables the try/catch for this promise.
            return await cached;
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    // This MUST remain one promise - the scriptLoaderCache needs to be set right away, not
    // after an asynchronous "await"!
    const loaderPromise: Promise<ModuleCreationObj> = loadAndCompile(moduleCodeHash, moduleName);

    scriptLoaderCache.set(moduleCodeHash, loaderPromise);

    try {
        // The "await" enables the try/catch for the loader promise. It is
        // important that we wait AFTER putting the loader promise into the cache.
        return await loaderPromise;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

/**
 * ONE dynamic module (loaded from ONE storage using our own mechanism)
 * @private
 * @static
 * @param {string} name
 * @returns {Promise<ModuleCreationObj>}
 */
async function loadModuleFromOneStorage (name: string): Promise<LoadModule> {
    let moduleObj: ModuleObj;
    let moduleHash: SHA256Hash;
    let dependencies: Array<LoadModule>;

    try {
        ({obj: moduleObj, hash: moduleHash} = await getObjectByIdObj({type: 'Module', name}));

        // Before running the module to set its exports we need to make sure all its
        // dependencies are loaded, and we also need to collect the exact versions
        // (crypto-hashes) of the dependencies.
        // Recursion: All dependencies on other modules are listed in the Module object.
        dependencies = await Promise.all(
            (moduleObj.requires || []).map((dep: string) => loadModule(dep))
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Collect names and/or hashes of modules the current module depends on. Merge the
    // results, they are all requirements and we just need all the hashes in a single
    // flat array. Modules for which we have a hash are not also included in the list of
    // named dependencies.

    const moduleDependencies: Array<SHA256Hash> = dependencies.reduce(
        (
            accumulator: Array<SHA256Hash>,
            currentDep: LoadModule
        ): Array<SHA256Hash> => {
            if (currentDep.hash !== undefined && !accumulator.includes(currentDep)) {
                accumulator.push(currentDep.hash);
            }

            for (const moduleDep: SHA256Hash of currentDep.moduleDependencies) {
                if (!accumulator.includes(moduleDep)) {
                    accumulator.push(moduleDep);
                }
            }

            return accumulator;
        },
        []  // Can be empty => needs initial value
    );

    const namedDependencies: Array<string> = dependencies.reduce(
        (
            accumulator: Array<string>,
            currentDep: LoadModule
        ): Array<string> => {
            // If there is a hash don't include the "@module/..." name since the
            // hash is the much more concrete piece of data for the same module.
            if (currentDep.hash === undefined && !accumulator.includes(currentDep)) {
                accumulator.push(currentDep.name);
            }

            for (const namedDep: string of currentDep.namedDependencies) {
                if (!accumulator.includes(namedDep)) {
                    accumulator.push(namedDep);
                }
            }

            return accumulator;
        },
        []  // Can be empty => needs initial value
    );

    // This check is for Flow and must not be placed before any other asynchronously
    // "await"-ed function. Flow will assume "moduleObj" could be mutated by that
    // function so this check would be null and void for the loadScript() call below.
    if (moduleObj.code === undefined) {
        throw new Error(`"code" is undefined in Module ${JSON.stringify(moduleObj)}`);
    }

    let moduleExports;

    try {
        // The cache for exports "loadedModulesExports" is set there
        ({exports: moduleExports} = await loadScript(moduleObj.code, name));
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const result: LoadModule = {
        name,
        exports: moduleExports,
        // The concrete Module (and with it the code CLOB) for the name, which is only possible
        // for ONE modules but not for system modules. This hash is stored in the Plan object.
        hash: moduleHash,
        moduleDependencies,
        namedDependencies
    };

    MessageBus.send('log', 'Loaded module', result);

    return result;
}

/**
 * This function prepares a module for synchronous import by loading and running it to collect
 * its exports. This function does *not* return the module's exports! They are stored
 * internally in a module cache. To actually *use* a module "require" it. This function is
 * called asynchronously *before* a module is actually being used. The actual import through
 * "require" will be a synchronous step.
 * @private
 * @param {string} pathAndName - A module name **WITHOUT ".js" ENDING**
 * @returns {Promise<LoadModule>} The function resolves with the names of non-ONE-object
 * modules and hashes of the ONE Module objects that were loaded lead by the main module itself,
 * and its hash if it was a versioned ONE module.
 */
async function loadModule (pathAndName: string): Promise<LoadModule> {
    const pathAndNameWithoutJsEnding = pathAndName.replace(/\.js$/, '');

    const cached: Void<LoadModule> = loadedModulesCache.get(pathAndNameWithoutJsEnding);

    if (cached !== undefined) {
        return cached;
    }

    let result: Void<LoadModule>;
    let moduleExports: any;

    // Here still with the filename...
    const path: Array<string> = pathAndNameWithoutJsEnding.split('/');
    // ...which is taken off here. The filename is _without_ '.js' ending!
    const baseName: string = path.pop();

    switch (path[0]) {

        case '@one':
            moduleExports = await systemLoader(
                // The leading './' is needed to prevent single words like "identity", which on
                // node.js at least would not find './identity.js'.
                './' +
                // 'system' for platform-dependent modules, or 'util', 'storage', etc.
                (path[1] === undefined ? '' : path[1] + '/') +
                // Platforms like the browser, which may have to download a module via HTTP, may
                // not find the module without the ".js" ending
                baseName + '.js'
            );
            break;

        case '@module':
            result = await loadModuleFromOneStorage(pathAndNameWithoutJsEnding);
            break;

        default:
            moduleExports = await systemLoader(pathAndName);
            break;

    }

    if (result === undefined) {
        result = {
            name: pathAndNameWithoutJsEnding,
            exports: moduleExports,
            hash: undefined,
            moduleDependencies: [],
            namedDependencies: []
        };
    }

    loadedModulesCache.set(pathAndNameWithoutJsEnding, result);

    return result;
}

/**
 * This function prepares a module for synchronous import by loading and running it to collect
 * its exports. This function does *not* return the module's exports! They are stored
 * internally in a module cache. To actually *use* a module "require" it. This function is
 * called asynchronously *before* a module is actually being used. The actual import through
 * "require" will be a synchronous step.
 * @static
 * @async
 * @param {string} name - The name of the module run through the Plan
 * @returns {Promise<LoadModule>} The function resolves with the names of non-ONE-object
 * modules and hashes of the ONE Module objects that were loaded lead by the main module itself,
 * and its hash if it was a versioned ONE module.
 */
async function load (name: string): Promise<LoadModule> {
    if (typeof name !== 'string') {
        throw new TypeError('Mandatory parameter "name" must be a string');
    }

    try {
        // The "await" enables the try/catch for this promise.
        return await serializeWithType(
            'module-loader.load',
            (): Promise<LoadModule> => loadModule(name)
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

export {requireModule, load};
