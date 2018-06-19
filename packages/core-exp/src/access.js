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

import type {AccessObj, IdReferenceObj} from './object-recipes.js';
import type {SetAccessParam, VersionedObjectCreation, WriteStorageApi} from './storage.js';
import type {IteratorCbParam} from './object-graph-iterator.js';

const ObjectGraphIterator = require('./object-graph-iterator.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isIdReferenceObject = TypeChecks.isIdReferenceObject;

const SET_ACCESS_MODE = require('./storage-base-common.js').SET_ACCESS_MODE;

/**
 * @private
 * @param {IteratorCbParam} object Data of the current ONE object from the iterator
 * @returns {undefined} Returns nothing
 * @throws {StopIterator} Throws a {@link StopIterator} error if the object has any ID object links
 */
const hasIdLink = function ({links, obj}: IteratorCbParam): void {
    if (links.idReferences.length > 0) {
        throw new ObjectGraphIterator.StopIterator();
    }
};

/**
 * The function creates an Access object
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {SetAccessParam} accessRequest
 * @returns {Promise.<VersionedObjectCreation>}
 */
const setAccessForOneObject = async function (
    WriteStorage: WriteStorageApi,
    accessRequest: SetAccessParam
): Promise<VersionedObjectCreation<AccessObj>> {
    if (
        accessRequest.mode !== SET_ACCESS_MODE.ADD &&
        accessRequest.mode !== SET_ACCESS_MODE.REPLACE
    ) {
        throw new TypeError(
            '"mode" must be set and have value Storage.SET_ACCESS_MODE.[ADD|REPLACE]; ' +
            'Set-Access request: ' + JSON.stringify(accessRequest)
        );
    }

    // Throws an error if it is not a valid ONE Reference object
    TypeChecks.ensureReferenceObject(accessRequest.object);

    const personIdRefs: Array<IdReferenceObj> = accessRequest.person === undefined ?
        [] :
        accessRequest.person;

    const groupIdRefs: Array<IdReferenceObj> = accessRequest.group === undefined ?
        [] :
        accessRequest.group;

    // NOTE: An empty array is allowed! This creates an Access objects without any grants, which
    // revokes any grants set in the previous version of the Access object. We place no
    // restriction on the `mode`, so it is possible to use mode="add" and an empty array to
    // create a new Access object that is exactly the same as the last one. Whether this writes
    // anything to storage - it would only affect the version map - depends on the Plan's
    // `versionMapPolicy`.
    if (
        !Array.isArray(personIdRefs) ||
        !Array.isArray(groupIdRefs) ||
        ![...personIdRefs, ...groupIdRefs].every(
            (item: mixed): boolean => isIdReferenceObject(item)
        )
    ) {
        throw new TypeError(
            '"person" and "group" parameters must be arrays of ID reference objects; ' +
            'Set-Access request: ' + JSON.stringify(accessRequest)
        );
    }

    let graphHasIdLinks: boolean;

    try {
        graphHasIdLinks = accessRequest.object.hash === undefined ?

            // No hash means it is an ID Reference right in the Access object and we don't even
            // need to start the iterator.
            true :

            // The callback stops the iterator if it encounters any ID link, which causes it to
            // stop the iteration and return `false`. If there is no ID link in any object in the
            // graph the iterator will finish and return `true`.
            !(await ObjectGraphIterator.iterate(
                {
                    hash: accessRequest.object.hash,
                    // $FlowExpectedError - id can be undefined (unversioned object)
                    idHash: accessRequest.object.id
                },
                hasIdLink,
                {
                    topDown: false,
                    idObjectsLatestOnly: true
                }
            ));
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const accessObj: AccessObj = {
        type: graphHasIdLinks ? 'AccessMutable' : 'Access',
        // 'object' is the (only) ID property of 'Access' objects
        object: accessRequest.object,  // unversioned, versioned or ID reference
        person: personIdRefs,
        group: groupIdRefs
    };

    if (accessRequest.mode === SET_ACCESS_MODE.ADD) {
        try {
            const previousAccessObj: AccessObj = await StorageVersionedObjects.getObjectByIdObj(
                accessObj
            );

            // Inefficiency: Creates a new array. However, if I push(...array) to an existing
            // one it may very well create a new one internally anyway, and - although it is
            // unlikely we hit that limit - the spread syntax with push may hit the limit
            // (runtime-dependent: https://stackoverflow.com/a/22747272/544779) of possible
            // function parameters.
            accessObj.person = [...previousAccessObj.person, ...personIdRefs];
            accessObj.group = [...previousAccessObj.group, ...groupIdRefs];
        } catch (err) {
            if (err.name !== 'FileNotFoundError') {
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    }

    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await WriteStorage.storeVersionedObject(accessObj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Create one Access object for a given versioned ONE object.  Access objects have "references"
 * and not just a simple SHA-256 hash for linkage to the target object because objects should be
 * linked through reference links, but more importantly, only Reference object links trigger the
 * writing of reverse maps, which makes it possible to start from a given Person and find all
 * Access objects that reference it. For any given versioned object find all Access objects
 * referencing it (granting access to someone).
 * If the `person` or `group` array is empty an Access object without grants is created if no
 * previous Access object existed for the given object. If there already is one and `mode` is
 * `mode` is "add" (constant `Storage.SET_ACCESS_MODE.ADD`) only a new version map entry is
 * created (depending on the Plan's options), if `mode` is "replace" a new most current Access
 * object version is created without grants, thereby revoking any access rights that may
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
 *             person: [
 *                 {
 *                     type: 'Reference',
 *                     id: personIdHash
 *                 },
 *                 {
 *                     type: 'Reference',
 *                     id: anotherPersonIdHash
 *                 }
 *             ],
 *             group: [],
 *             mode: Storage.SET_ACCESS_MODE.ADD
 *         },
 *         {
 *             // Reference to a versioned object (has both "hash" and "id")
 *             object: {
 *                 type: 'Reference',
 *                 hash: objectHash,
 *                 id: objectIdHash
 *             },
 *             person: [
 *                 {
 *                     type: 'Reference',
 *                     id: personIdHash
 *                 }
 *             ],
 *             group: [],
 *             mode: Storage.SET_ACCESS_MODE.REPLACE
 *         }
 *     ]
 * );
 * @param {WriteStorageApi} WriteStorage Storage API object with write functions
 * @param {Array.<SetAccessParam>} accessRequests An array of object/person-references Reference
 * objects. For each object access rights are created for the corresponding Person objects.
 * @returns {Promise.<Array.<VersionedObjectCreation>>} Returns the result of writing the Access
 * object.
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApi,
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
