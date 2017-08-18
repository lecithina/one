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

import type {OneVersionedObjectTypes} from './object-recipes';
import type {
    UnversionedObjectCreationResult,
    VersionedObjectCreationResult,
    WriteStorageApiObj
} from './storage';

const ObjectRecipes = require('./object-recipes.js');

/**
 * This function merely saves its argument object(s) (which should be one or more ONE objects).
 * The purpose of this trivial module is to "just create (an) object(s)" when you don't have a
 * module creating it, which is required to call a Plan. Objects can <i>only</i> be created
 * through a Plan!
 *
 * <b>Note:</b> This should be exceptional. An example is the storage initialization code: It
 * cannot itself be a module (we can't access storage before that function is done), and
 * creating the initial owner (Person) and instance objects is done in that module itself, there
 * is no other module to call. However, createObjectsWithPlan() requires a module. Adding this
 * identity module instead of adding extra code for handling this (rare) edge case seems to be
 * the much easier and smoother way. Applications should always have a module that can be called
 * through a Plan-creating function.
 *
 * @example
 * // This example shows a function that creates a single Person object.
 * // Afterwards (at least) these ONE objects will have been created:
 * // Plan, PlanEnd, Person, VersionMap "Plan => Object".
 * function justCreatePersonObj () {
 *     const personObj = {
 *         type: 'Person',
 *         email: 'foo@bar.com',
 *         name: 'Foo Bar'
 *     };
 *     return Storage.createSingleObjectThroughPlan(
 *         {module: 'lib/identity'},
 *         personObj
 *     );
 * }
 * @param {WriteStorageApiObj} WriteStorage Storage API object with write functions
 * @param {...OneObjectType} objects One or more ONE objects
 * @returns {Promise.<VersionedObjectCreationResult[]>}
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApiObj,
    ...objects: Array<OneVersionedObjectTypes>
): Promise<Array<UnversionedObjectCreationResult<*> | VersionedObjectCreationResult<OneVersionedObjectTypes>>> {
    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await Promise.all(
            objects.map(
                (o: OneVersionedObjectTypes): Promise<UnversionedObjectCreationResult<*> | VersionedObjectCreationResult<*>> =>
                    ObjectRecipes.isVersionedObjectType(o.type) ?
                        WriteStorage.storeVersionedObject(o) :
                        WriteStorage.storeUnversionedObject(o)
            )
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};
