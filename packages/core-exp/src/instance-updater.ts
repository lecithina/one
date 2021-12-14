/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * **This is a module that is used with a Plan creation function.**
 * @private
 * @module
 */

/**
 * Options object for the Plan module "@one/instance-updater", which updates the currently
 * active instance.
 * @global
 * @typedef {object} InstanceUpdateOptions
 * @property {Recipe[]} [recipes=[]]
 * @property {Module[]} [modules=[]]
 */
export interface InstanceUpdaterOptions {
    recipes: InstanceOptions['initialRecipes'];
    modules: readonly Module[];
}

import {generateCrdtMetaRecipe, isCrdtObjectRecipe} from './crdt-recipes';
import {createError} from './errors';
import type {InstanceOptions} from './instance';
import {getInstanceIdHash} from './instance';
import {addRecipeToRuntime, hasRecipe} from './object-recipes';
import type {Instance, Module} from './recipes';
import type {VersionedObjectResult, WriteStorageApi} from './storage';
import {getObjectByIdHash} from './storage-versioned-objects';
import {ensureRecipeObj} from './util/recipe-checks';

/**
 * Use this module through {@link instance.module:ts.registerRecipes|instance.registerRecipes} for
 * your convenience. It provides the `name` and `owner` from the active instance
 * and registers any given {@link Recipe|Recipes} with the currently running instance, which
 * this function does not do since you could create or update an inactive instance.
 * Note that recipes are *not* added to the runtime, since you might be updating an inactive
 * Instance object.
 * @static
 * @async
 * @param {WriteStorageApi} WriteStorage - Storage API-object with write functions
 * @param {InstanceUpdaterOptions} options
 * @returns {Promise<ObjectCreation[]>} Returns the result of creating the Instance object and,
 * if provided Recipe and Module objects. The Instance object creation result always is in the
 * first position and always exists. The {@link Person} object creation result is in second
 * place, but it only exist if the Person object had to be created. {@link Recipe} and
 * {@link Module} creation results only exist if any recipes or modules were provided.
 */
export async function createObjects(
    WriteStorage: WriteStorageApi,
    {recipes = [], modules = []}: InstanceUpdaterOptions
): Promise<VersionedObjectResult<Instance>> {
    const instanceIdHash = getInstanceIdHash();

    if (instanceIdHash === undefined) {
        throw createError('INU-CRO');
    }

    const {obj: instanceObj} = await getObjectByIdHash(instanceIdHash, 'Instance');

    // Create caches used to remove duplicates, when newly added modules or recipes have already
    // been registered previously
    const existingRecipeObjHashes = new Set(instanceObj.recipe);
    const existingModuleObjHashes = new Set(instanceObj.module);

    const recipeResultPromises = [];

    // When CRDT recipes are added on instance creation we
    for (const recipe of recipes) {
        if (isCrdtObjectRecipe(recipe)) {
            if (!hasRecipe(recipe.name)) {
                addRecipeToRuntime(recipe);
            }

            const metaRecipe = generateCrdtMetaRecipe(recipe);
            addRecipeToRuntime(metaRecipe);

            recipeResultPromises.push(
                WriteStorage.storeVersionedObject(ensureRecipeObj(recipe)),
                WriteStorage.storeVersionedObject(ensureRecipeObj(metaRecipe))
            );
        } else {
            recipeResultPromises.push(WriteStorage.storeVersionedObject(ensureRecipeObj(recipe)));
        }
    }

    const recipeResults = await Promise.all(recipeResultPromises);

    const moduleCreation = await Promise.all(
        modules.map(module => {
            // Unlike recipes (just above) which have a lot of rules that go beyond what is checked
            // by the regular ONE object to/from microdata conversion code modules are much more
            // simple. It is sufficient to test the "type" For the rest the built-in checks
            // using the "Module" recipe, applied when storing the object just below,are enough.
            if (module.$type$ !== 'Module') {
                throw createError('INU-CRO1', {modules});
            }

            return WriteStorage.storeVersionedObject(module);
        })
    );

    instanceObj.recipe.push(
        ...recipeResults
            .filter(result => !existingRecipeObjHashes.has(result.hash))
            .map(result => result.hash)
    );

    instanceObj.module.push(
        ...moduleCreation
            .filter(result => !existingModuleObjHashes.has(result.hash))
            .map(result => result.hash)
    );

    return await WriteStorage.storeVersionedObject(instanceObj);
}
