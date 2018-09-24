// @flow
'use strict';

/**
 * This is a module that is used with a Plan creation function.
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {VersionedObjectCreation, WriteStorageApi} from './storage.js';
import type {
    InstanceObj,
    ModuleObj,
    PersonObj,
    RecipeObj,
    ReferenceObj
} from './core-types.js';

const StorageVersionedObjects = require('./storage-versioned-objects.js');
const ObjectUtils = require('./util/object.js');
const TypeChecks = require('./type-checks.js');

/**
 * Use this module through {@link module:instance.registerRecipes|instance.registerRecipes} for
 * your convenience. It provides the `instanceName` and `ownerIdHash` from the active instance
 * and registers any given {@link RecipeObj|Recipes} with the currently running instance, which
 * this function does not do since you could create or update an inactive instance.
 * Note that recipes are *not* added to the runtime, since you might be updating an inactive
 * Instance object.
 * @param {WriteStorageApi} WriteStorage Storage API object with write functions
 * @param {string} instanceName A name given to the instance by the user
 * @param {PersonObj} ownerId The ID Person object of the instance owner
 * @param {Array<RecipeObj>} [recipes=[]]
 * @param {Array<ModuleObj>} [modules=[]]
 * @returns {Promise<Array<ObjectCreation>>} Returns the result of creating the Instance
 * object and, if provided Recipe and Module objects. The Instance object creation result always
 * is in the first position.
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApi,
    instanceName: string,
    ownerId: PersonObj,
    recipes: $ReadOnlyArray<RecipeObj> = [],
    modules: $ReadOnlyArray<ModuleObj> = []
): Promise<Array<VersionedObjectCreation<InstanceObj | ModuleObj | RecipeObj | PersonObj>>> {
    const ownerIdHash: SHA256Hash = await ObjectUtils.calculateIdHashOfObj(ownerId);

    // This is an array for convenience at the end, there will be zero or one elements and it
    // will be much easier to have an empty array than no value
    const personCreation: Array<VersionedObjectCreation<PersonObj>> = [];

    try {
        // This could be simplified to a version map query to save the seemingly useless loading
        // of the actual object, but this adds an additional type==='Person' check, and this is
        // a rare function call so cost is negligible.
        await StorageVersionedObjects.getObjectByIdHash(ownerIdHash, 'Person');
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            try {
                personCreation.push(
                    await WriteStorage.storeVersionedObject(ownerId)
                );
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }
        } else {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    // Used as ID-object to find or reference an existing Instance object - or, if none exists,
    // the same object is used to create a minimal Instance object.
    let newInstanceObj: InstanceObj = {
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
        ({obj: newInstanceObj} = await StorageVersionedObjects.getObjectByIdObj(newInstanceObj));
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            err.stack += (new Error()).stack;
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

    // For FLow, which assumes the object could be changed by any function that is called
    const recipeConstRef: Array<ReferenceObj> = newInstanceObj.recipe;
    const moduleConstRef: Array<ReferenceObj> = newInstanceObj.module;

    // Create caches used to remove duplicates, when newly added modules or recipes have already
    // been registered previously
    const existingRecipeObjHashes: Set<SHA256Hash> = new Set(
        recipeConstRef.map((ref: ReferenceObj): SHA256Hash => ref.hash)
    );
    const existingModuleObjHashes: Set<SHA256Hash> = new Set(
        moduleConstRef.map((ref: ReferenceObj): SHA256Hash => ref.hash)
    );

    let recipeCreation: Array<VersionedObjectCreation<RecipeObj>>;
    let moduleCreation: Array<VersionedObjectCreation<ModuleObj>>;

    try {
        recipeCreation = await Promise.all(
            recipes.map((recipe: RecipeObj): Promise<VersionedObjectCreation<RecipeObj>> => {
                // This will throw an error if a Recipe object is invalid
                TypeChecks.ensureRecipeObj(recipe);
                return WriteStorage.storeVersionedObject(recipe);
            })
        );

        moduleCreation = await Promise.all(
            modules.map((module: ModuleObj): Promise<VersionedObjectCreation<ModuleObj>> => {
                if (module.type !== 'Module') {
                    throw new Error(
                        'Expected Array of Module objects: ' + JSON.stringify(modules)
                    );
                }

                return WriteStorage.storeVersionedObject(module);
            })
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    recipeConstRef.push(
        ...recipeCreation
        .filter((result: VersionedObjectCreation<RecipeObj>) =>
            !existingRecipeObjHashes.has(result.hash)
        )
        .map((result: VersionedObjectCreation<RecipeObj>) => ({
            type: 'Reference',
            hash: result.hash
        }))
    );

    moduleConstRef.push(
        ...moduleCreation
        .filter((result: VersionedObjectCreation<ModuleObj>) =>
            !existingModuleObjHashes.has(result.hash)
        )
        .map((result: VersionedObjectCreation<ModuleObj>) => ({
            type: 'Reference',
            hash: result.hash
        }))
    );

    let instanceCreation: VersionedObjectCreation<InstanceObj>;

    try {
        instanceCreation = await WriteStorage.storeVersionedObject(newInstanceObj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Convention: The Instance object creation result should always be in first place to make it
    // easier for the caller to locate without a search
    return [
        instanceCreation,
        ...personCreation,  // May be empty - in that case nothing is inserted
        ...recipeCreation,
        ...moduleCreation
    ];
};
