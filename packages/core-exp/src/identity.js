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

import type {
    OneObjectTypes,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypes
} from './object-recipes';
import type {ObjectCreation, WriteStorageApi} from './storage';

const ObjectRecipes = require('./object-recipes.js');
const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
// const isHash = TypeChecks.isHash;
const isObject = TypeChecks.isObject;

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
 * @param {WriteStorageApi} WriteStorage Storage API object with write functions
 * @param {...OneObjectType} objects One or more ONE objects
 * @returns {Promise.<Array<ObjectCreation>>}
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApi,
    ...objects: Array<OneVersionedObjectTypes>
): Promise<Array<ObjectCreation<*,*>>> {
    if (objects.length === 1 && Array.isArray(objects[0])) {
        // This happens when this is called with an array argument without spreading it. Instead
        // of silently working around the issue we throw an error - we don't know the intent. WE
        // ALSO DON'T WANT TO MAKE IT TOO EASY TO USE THIS MODULE TO CREATE OBJECTS, allowing an
        // array probably is psychologically like an invitation to create lots of objects using
        // this module.
        throw new TypeError(
            'Argument is an array but creation of multiple objects requires spreading; ' +
            'argument: ' + JSON.stringify(objects[0])
        );
    }

    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await Promise.all(
            objects.map(
                (o: OneObjectTypes): Promise<ObjectCreation<*,*>> => {
                    if (!isObject(o) || !TypeChecks.isString(o.type)) {
                        throw new Error('Not a ONE object: ' + JSON.stringify(o));
                    }

                    return ObjectRecipes.isVersionedObjectType(o.type) ?
                        // Flow does not recognize the type refinement - so we use a type cast
                        WriteStorage.storeVersionedObject(((o: any): OneVersionedObjectTypes)) :
                        WriteStorage.storeUnversionedObject(((o: any): OneUnversionedObjectTypes));
                }
            )
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
