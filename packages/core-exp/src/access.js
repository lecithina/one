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

import type {AccessObj, GrantObj, IdReferenceObj, UnversionedReferenceObj} from './object-recipes';
import type {
    SetAccessParam,
    UnversionedObjectCreation,
    VersionedObjectCreation,
    WriteStorageApiObj
} from './storage';

const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StorageAccess = require('./storage-access.js');

const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isReferenceObject = TypeChecks.isReferenceObject;

/**
 * The function creates an Access object
 * @private
 * @param {WriteStorageApiObj} WriteStorage
 * @param {SetAccessParam} accessRequest
 * @returns {Promise.<void>}
 */
const setAccessForOneObject = async function (
    WriteStorage: WriteStorageApiObj,
    accessRequest: SetAccessParam
): Promise<VersionedObjectCreation<AccessObj>> {
    if (
        accessRequest.mode !== StorageAccess.SET_ACCESS_MODE.ADD &&
        accessRequest.mode !== StorageAccess.SET_ACCESS_MODE.REPLACE
    ) {
        throw new TypeError(
            '"mode" parameter must be set and have value Storage.SET_ACCESS_MODE.[ADD|REPLACE]; ' +
            'Set-Access request: ' + JSON.stringify(accessRequest)
        );
    }

    // NOTE: An empty array is allowed! This creates an Access objects without any grants, which
    // revokes any grants set in the previous version of the Access object. We place no
    // restriction on the `mode`, so it is possible to use mode="add" and an empty array to
    // create a new Access object that is exactly the same as the last one. Whether this writes
    // anything to storage - it would only affect the version map - depends on the Plan's
    // `versionMapPolicy`.
    if (
        !Array.isArray(accessRequest.personOrGroup) ||
        !accessRequest.personOrGroup.every(
            // $FlowExpectedError - "item.hash" is okay because of the prior isReferenceObject(item)
            (item: mixed): boolean => isReferenceObject(item) && item.hash === undefined
        )
    ) {
        throw new TypeError(
            '"personOrGroup" parameter must be an array of ID reference objects; ' +
            'Set-Access request: ' + JSON.stringify(accessRequest)
        );
    }

    try {
        // One Grant object per Person
        const grantObjectResults: Array<UnversionedObjectCreation<GrantObj>> =
            await Promise.all(
                accessRequest.personOrGroup.map(
                    ({id}: IdReferenceObj): Promise<UnversionedObjectCreation<GrantObj>> =>
                        WriteStorage.storeUnversionedObject({
                            type: 'Grant',
                            accessIsGrantedTo: {
                                type: 'Reference',
                                id: id
                            }
                        })
                )
            );

        const accessObj: AccessObj = {
            type: 'Access',
            // 'object' is the ID property of 'Access' objects, i.e. "grant" varies between versions
            object: accessRequest.object,  // unversioned, versioned or ID reference
            grant: grantObjectResults.map(
                (grantObjResult: UnversionedObjectCreation<GrantObj>): UnversionedReferenceObj => ({
                    type: 'Reference',
                    hash: grantObjResult.objHash
                })
            )
        };

        if (accessRequest.mode === StorageAccess.SET_ACCESS_MODE.ADD) {
            const previousAccessObj: AccessObj = await StorageVersionedObjects.getObjectByIdObj(
                accessObj
            );

            // $FlowExpectedError - In this place "grant" always is an array, never undefined
            accessObj.grant = [...previousAccessObj.grant, ...accessObj.grant];
        }

        // The silly-looking "await" enables the try/catch for this promise
        return await WriteStorage.storeVersionedObject(accessObj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Create one or more Grant objects and one Access object for a given versioned ONE object. Both
 * Grant and Access objects have "references" and not just a simple SHA-256 hash for linkage to
 * the target object because objects should be linked through reference links, but more
 * importantly, only Reference object links trigger the writing of reverse maps, which makes it
 * possible to start from a given Person and find all Grant objects that reference it, and for a
 * given Grant object all Access objects referencing it, or for any given versioned object find
 * all Access objects referencing it (granting access to someone).
 * If the `personOrGroup` array is empty an Access object without grants is created if no
 * previous if no previous Access object existed for the given object, if there already is one
 * and `mode` is `mode` is "add" (constant `Storage.SET_ACCESS_MODE.ADD`) only a new version
 * map entry is created (depending on the Plan's options), if `mode` is "replace" a new most current
 * Access object version is created without grants, thereby revoking any access rights that may
 * previously have existed.
 *
 * @example
 * // Set access right for two objects (Array of two SetAccessParam objects)
 * // Result: Array with two VersionedObjectCreation<AccessObj> objects
 * const access: ObjectCreation = await Storage.createManyObjectsThroughPlan(
 *     {
 *         module: 'lib/access',
 *         versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
 *     },
 *     [
 *         {
 *             // Reference to an unversioned object (no "id" property)
 *             object: {
 *                 type: 'Reference',
 *                 hash: objectHash
 *             },
 *             personOrGroup: [
 *                 {
 *                     type: 'Reference',
 *                     id: personObjectIdHash
 *                 },
 *                 {
 *                     type: 'Reference',
 *                     id: anotherPersonObjectIdHash
 *                 }
 *             ],
 *             mode: Storage.SET_ACCESS_MODE.ADD
 *         },
 *         {
 *             // Reference to a versioned object (has both "hash" and "id")
 *             object: {
 *                 type: 'Reference',
 *                 hash: objectHash,
 *                 id: objectIdHash
 *             },
 *             personOrGroup: [
 *                 {
 *                     type: 'Reference',
 *                     id: personObjectIdHash
 *                 }
 *             ],
 *             mode: Storage.SET_ACCESS_MODE.REPLACE
 *         }
 *     ]
 * );
 * @param {WriteStorageApiObj} WriteStorage Storage API object with write functions
 * @param {Array.<SetAccessParam>} accessRequests An array of object/person-references Reference
 * objects. For each object access rights are created for the corresponding Person objects.
 * @returns {Promise.<Array.<VersionedObjectCreation>>} Returns the result of writing the Access
 * object. Note: The results of the Grant objects are not included since a) they are secondary,
 * b) they are indirectly included through the references in the Access objects.
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApiObj,
    accessRequests: Array<SetAccessParam>
): Promise<Array<VersionedObjectCreation<AccessObj>>> {
    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await Promise.all(
            accessRequests.map(
                (accessRequest: SetAccessParam) =>
                    setAccessForOneObject(WriteStorage, accessRequest)
            )
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
