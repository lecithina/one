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

import {VersionedObjectResult, WriteStorageApi} from './storage';
import {Instance, Module, Person, Recipe, Reference, SHA256Hash} from '@OneCoreTypes';
import {getObjectByIdHash, getObjectByIdObj} from './storage-versioned-objects';
import {concatArrays} from './util/function';
import {ensureRecipeObj} from './util/type-checks';
import {calculateIdHashOfObj} from './util/object';

/**
 * Use this module through {@link instance.module:ts.registerRecipes|instance.registerRecipes} for
 * your convenience. It provides the `instanceName` and `ownerIdHash` from the active instance
 * and registers any given {@link Recipe|Recipes} with the currently running instance, which
 * this function does not do since you could create or update an inactive instance.
 * Note that recipes are *not* added to the runtime, since you might be updating an inactive
 * Instance object.
 * @static
 * @async
 * @param {WriteStorageApi} WriteStorage - Storage API object with write functions
 * @param {string} instanceName - A name given to the instance by the user
 * @param {Person} ownerId - The ID Person object of the instance owner
 * @param {Recipe[]} [recipes=[]]
 * @param {Module[]} [modules=[]]
 * @returns {Promise<ObjectCreation[]>} Returns the result of creating the Instance
 * object and, if provided Recipe and Module objects. The Instance object creation result always
 * is in the first position.
 */
export async function createObjects(
    WriteStorage: WriteStorageApi,
    instanceName: string,
    ownerId: Person,
    recipes: ReadonlyArray<Recipe> = [],
    modules: ReadonlyArray<Module> = []
): Promise<Array<VersionedObjectResult<Instance | Module | Recipe | Person>>> {
    const ownerIdHash: SHA256Hash = await calculateIdHashOfObj(ownerId);

    // Used only if the person object for the owner does not already exist
    let personCreation: undefined | VersionedObjectResult<Person>;

    try {
        // This could be simplified to a version map query to save the seemingly useless loading
        // of the actual object, but this adds an additional type==='Person' check, and this is
        // a rare function call so cost is negligible.
        await getObjectByIdHash(ownerIdHash, 'Person');
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            throw err;
        }

        personCreation = await WriteStorage.storeVersionedObject(ownerId);
    }

    // Used as ID-object to find or reference an existing Instance object - or, if none exists,
    // the same object is used to create a minimal Instance object.
    let newInstanceObj: Instance = {
        type: 'Instance',
        name: instanceName,
        ownerId: {
            type: 'ReferenceToId',
            idHash: ownerIdHash
        },
        recipe: [],
        module: []
    };

    try {
        ({obj: newInstanceObj} = await getObjectByIdObj(newInstanceObj));
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            throw err;
        }
    }

    // These array properties are undefined if there were no values stored, because the
    // microdata format of ONE objects simply leaves out empty properties. Set them to an empty
    // array so that we don't have to check each time we access the property, for example when
    // adding a recipe or a new module.

    if (!Array.isArray(newInstanceObj.recipe)) {
        newInstanceObj.recipe = [];
    }

    if (!Array.isArray(newInstanceObj.module)) {
        newInstanceObj.module = [];
    }

    // Create caches used to remove duplicates, when newly added modules or recipes have already
    // been registered previously
    const existingRecipeObjHashes: Set<SHA256Hash> = new Set(
        newInstanceObj.recipe.map((ref: Reference): SHA256Hash => ref.hash)
    );
    const existingModuleObjHashes: Set<SHA256Hash> = new Set(
        newInstanceObj.module.map((ref: Reference): SHA256Hash => ref.hash)
    );

    const recipeCreation: Array<VersionedObjectResult<Recipe>> = await Promise.all(
        recipes.map(
            (recipe: Recipe): Promise<VersionedObjectResult<Recipe>> => {
                // This will throw an error if a Recipe object is invalid
                ensureRecipeObj(recipe);
                return WriteStorage.storeVersionedObject(recipe);
            }
        )
    );

    const moduleCreation: Array<VersionedObjectResult<Module>> = await Promise.all(
        modules.map(
            (module: Module): Promise<VersionedObjectResult<Module>> => {
                if (module.type !== 'Module') {
                    throw new Error('Expected Array of Module objects: ' + JSON.stringify(modules));
                }

                return WriteStorage.storeVersionedObject(module);
            }
        )
    );

    newInstanceObj.recipe.push(
        ...recipeCreation
            .filter(
                (result: VersionedObjectResult<Recipe>) => !existingRecipeObjHashes.has(result.hash)
            )
            .map(
                (result: VersionedObjectResult<Recipe>): Reference => ({
                    type: 'Reference',
                    hash: result.hash
                })
            )
    );

    newInstanceObj.module.push(
        ...moduleCreation
            .filter(
                (result: VersionedObjectResult<Module>) => !existingModuleObjHashes.has(result.hash)
            )
            .map(
                (result: VersionedObjectResult<Module>): Reference => ({
                    type: 'Reference',
                    hash: result.hash
                })
            )
    );

    const instanceCreation: VersionedObjectResult<
        Instance
    > = await WriteStorage.storeVersionedObject(newInstanceObj);

    // Convention: The Instance object creation result should always be in first place to make it
    // easier for the caller to locate without a search
    return concatArrays<VersionedObjectResult<Instance | Module | Recipe | Person>>(
        instanceCreation,
        personCreation,
        recipeCreation,
        moduleCreation
    );
}
