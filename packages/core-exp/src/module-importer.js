// @flow
'use strict';

/**
 * This is a module that is used with a Plan creation function. It is used to import code
 * modules into ONE storage.
 *
 * ## Assumptions
 *
 * **Note** that it makes a few assumptions about the code. It extracts all imports from the
 * code, and this is based on these assumptions:
 *
 * - The code uses CommonJS `require(moduleName)`
 * - Core ONE library files imported by the code are located in
 *   `<PROJECT_HOME>/node_modules/One/lib/`
 * - Other modules that during runtime will be loaded from ONE storage and used by the current
 *   module being processed are either<br>
 *   a) located in the same directory, i.e their import filename is something like
 *      `'./module.js'`, or<br>
 *   b) they are addressed generically using `'@module/namespace/module.js'`, which addresses
 *      modules in ONE storage.
 * - The importer assumes forward slashes in paths.
 * - All files imported from the same directory (with `'./someModule.js'`) are going to be
 *   versioned code ONE storage modules too.
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {ModuleObj} from './object-recipes.js';
import type {
    FileCreation,
    VersionedObjectCreation,
    WriteStorageApi
} from './storage.js';
import type {Null} from './type-checks.js';

const MessageBus = require('./message-bus.js').create('module-importer');
const StorageBaseCommon = require('./storage-base-common.js');

/**
 * This function is used on modules about to be imported into ONE storage as a versioned code
 * module. It maps real paths (used during development) to fixed strings independent of the
 * implementation, but only for ONE library modules and for other ONE versioned code modules.
 *
 * We don't translate much,only two things:
 *
 * - Stripping the `node_modules` directory name for ONE library modules (loaded from filesystem)
 * - Changing a dot (current directory) for "@module" for imports of modules that during
 *   development are in the same directory (hence the dot), but during runtime will have to be
 *   loaded from ONE storage as versioned code module.
 *
 * <b>NOTE:</b> See the module description at the top for assumptions.
 * @param {string} name
 * @returns {string} Returns the translated path.
 */
module.exports.translateRealToVirtualPath = function (name: string): string {
    if (name.startsWith('One/lib/')) {
        // 'One/lib/...' is used to import core ONE files into an app that has ONE in
        // node_modules/One/. We don't use that path component, we only deal with our own relative
        // "directory space", i.e. "lib/".
        return name.replace(/^One\//, '');
    } else if (name.startsWith('./')) {
        // Used between interacting ONE storage modules during development, in the source code,
        // when they are all in directories and the IDE and static code analysis tools have to
        // be able to find the referenced modules
        return name.replace(/^\.\//, '@module/');
    }

    // Pass through unchanged - it is not a ONE module name, or it starts with "@module/",
    // pointing to a versioned code module in ONE storage, in which case we don't have to change
    // anything either.
    return name;
};

const translateRealToVirtualPath = module.exports.translateRealToVirtualPath;

/**
 * Regular expression that matches the name inside require statements. The matched string is
 * at index position 1 in the match object returned when using RegExp method exec().
 *
 * **NOTE: Be sure that the global flag ("g") is set or an infinite loop will occur with
 * `.exec(...)` in a `while` loop!**
 * @private
 * @example
 * require("mailparser") => mailparser
 * require (  "mailparser"  ) => mailparser
 * require ('mailparser').MailParser => mailparser
 * @type {RegExp}
 */
const REQUIRE_PLATFORM_REGEXP: RegExp = new RegExp(/require\s*\(\s*["']([^"']+)["']\s*\)/g);

/**
 * The paths include implementation detail and have to be translated.
 *
 * To let IDE and code checkers like Flow check the code during development in the actual
 * source the paths to the modules are the actual filesystem paths. We will translate them
 * to more generic implementation-independent strings before storing them in (immutable)
 * Module files. When using this information to load the dependencies the reverse mechanism
 * takes place in module-loader.js
 *
 * Possible module names examples (Note: we only examine JS code of modules that are to be
 * stored in ONE as dynamic modules, so the paths are all relative to their original
 * source code location):
 *
 * 1) `name`, `name.js` for node modules
 * 2) `../lib/name`, `../lib/name.js` for core ONE modules
 * 3) `./name`, `./name.js` for other dynamic modules
 * @private
 * @param {string} jsModuleCode Javascript source code for a module
 * @returns {string[]} Returns an array of strings with names of modules imported by this module
 */
const extractRequires = function (jsModuleCode: string): string[] {
    const results: string[] = [];

    let match: Null<RegExp$matchResult>;

    // noinspection AssignmentResultUsedJS
    while ((match = REQUIRE_PLATFORM_REGEXP.exec(jsModuleCode)) !== null) {
        // $FlowIssue - Flow does not recognize the null check
        results.push(translateRealToVirtualPath(match[1]));
    }

    return results;
};

/**
 * Take the code of exactly one module and some meta information for that module like name and
 * version store the code as CLOB. and then create one new ONE "Module" object pointing to the
 * code CLOB. Code stored inside ONE this way can be used 1) to create ONE objects through
 * Plan-creating functions, 2) they can be called from other modules stored thus.
 * @param {WriteStorageApi} WriteStorage Storage API object with write functions
 * @param {Object} options An object with options
 * @param {string} options.moduleName Name of the module (used by other modules and Plan creation
 * to import it). <b>It should create a namespace component path!</b>
 * @param {string} [options.version="1.0"] Version of the module
 * @param {string} options.code The entire Javascript code of the new module object (ready to run)
 * @returns {Promise.<VersionedObjectCreation>}
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApi,
    {
        moduleName,
        version = '1.0',
        code
    }: {
        moduleName: string,
        version: string,
        code: string
    }
): Promise<VersionedObjectCreation<ModuleObj>> {
    // Note: We only use the hash. The status - "new" or "exists" - is of no consequence,
    // because if the file already exists we cannot conclude that the exact same ONE module
    // also exists....
    let clobResult: FileCreation;

    try {
        clobResult = await WriteStorage.storeUTF8Clob(code);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // ...Still, if the exact same code already exists, log it, for now.
    if (clobResult.status === StorageBaseCommon.CREATION_STATUS.EXISTS) {
        MessageBus.send('log', `Code CLOB ${clobResult.objHash} already exists`);
    }

    const module: ModuleObj = {
        type: 'Module',
        // Prefix "@module/" tells the module loader to load this from ONE storage. In the
        // code use actual paths so that coding tools, especially the IDE, can check the
        // code, and the path for modules to load other modules is "./". However, for module
        // loading that is uncheckable by code tools anyway - Plan-creation and loading
        // required modules - "./" would look strange and incomprehensible since the actual
        // path is an implementation detail. So we hide the actual path in the ONE Module
        // objects.
        name: '@module/' + (
            // We standardize on not having the .js ending in the Module object name property.
            // Focus is on the name, not the type (which always is the same).
            moduleName.replace(/\.js$/, '')
        ),
        provides: [],
        requires: extractRequires(code),
        version,
        code: clobResult.objHash
    };

    // Note: Nothing is written if the object already exists and is the latest version of this
    // module (by ID hash).
    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await WriteStorage.storeVersionedObject(module);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
