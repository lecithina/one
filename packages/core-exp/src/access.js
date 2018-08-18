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
    AccessObj,
    IdAccessObj,
    ReferenceObj,
    ReferenceToIdObj
} from './core-types.js';
import type {SetAccessParam, VersionedObjectCreation, WriteStorageApi} from './storage.js';
import type {IteratorCbParam} from './object-graph-iterator.js';
import type {Void} from './type-checks.js';

/**
 * Pair of arrays of ID object references `[Array<ReferenceToIdObj>, Array<ReferenceToIdObj>]`
 * @typedef {Array.<Array<ReferenceToIdObj>>} PersonAndGroupIdRefs
 */
type PersonAndGroupIdRefs = [Array<ReferenceToIdObj>, Array<ReferenceToIdObj>];

const ObjectGraphIterator = require('./object-graph-iterator.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isReferenceToIdObject: (mixed) => boolean = TypeChecks.isReferenceToIdObject;

const SET_ACCESS_MODE = require('./storage-base-common.js').SET_ACCESS_MODE;

/**
 * @private
 * @param {IteratorCbParam} object Data of the current ONE object from the iterator
 * @returns {undefined} Returns nothing
 * @throws {StopIterator} Throws a {@link StopIterator} error if the object has any ID object links
 */
const stopIteratorIfIdLinkFound = function ({links, obj}: IteratorCbParam): void {
    if (links.idReferences.length > 0) {
        throw new ObjectGraphIterator.StopIterator();
    }
};

/**
 * @private
 * @param accessRequest
 * @returns {Array.<Array.<ReferenceToIdObj>>>} Returns a pair of Array<ReferenceToIdObj> for
 * person and group, defaulting to an empty array if they are missing from the given input
 * parameters
 * @throws {TypeError} If there are missing oir conflicting parameters a `TypeError` is thrown
 */
const checkParams = function (accessRequest: SetAccessParam): PersonAndGroupIdRefs {
    if (
        accessRequest.mode !== SET_ACCESS_MODE.ADD &&
        accessRequest.mode !== SET_ACCESS_MODE.REPLACE
    ) {
        throw new TypeError(
            '"mode" must be set and have value Storage.SET_ACCESS_MODE.[ADD|REPLACE]; ' +
            'Set-Access request: ' + JSON.stringify(accessRequest)
        );
    }

    if (accessRequest.object === undefined && accessRequest.id === undefined) {
        throw new TypeError('No object or ID reference is provided');
    }

    if (accessRequest.object !== undefined && accessRequest.id !== undefined) {
        throw new TypeError('Only one of object or ID reference can be provided');
    }

    if (accessRequest.object !== undefined) {
        TypeChecks.ensureReferenceObject(accessRequest.object);
    }

    if (accessRequest.id !== undefined) {
        TypeChecks.ensureReferenceToIdObject(accessRequest.id);
    }

    const personIdRefs: Array<ReferenceToIdObj> = accessRequest.person === undefined ?
        [] :
        accessRequest.person;

    const groupIdRefs: Array<ReferenceToIdObj> = accessRequest.group === undefined ?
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
            (item: mixed): boolean => isReferenceToIdObject(item)
        )
    ) {
        throw new TypeError(
            '"person" and "group" parameters must be arrays of ID reference objects; ' +
            'Set-Access request: ' + JSON.stringify(accessRequest)
        );
    }

    return [personIdRefs, groupIdRefs];
};

/**
 * Helper for non-ID references which checks if the object tree whose root is the referenced
 * object contains any ID links. Such links include *future* versions of objects, making the
 * tree mutable compared to its current state.
 * @private
 * @param {ReferenceObj} object
 * @returns {Promise.<boolean>}
 */
const graphHasIdLinks = async function (object: ReferenceObj): Promise<boolean> {
    try {
        // The callback stops the iterator if it encounters any ID link, which causes it to
        // stop the iteration and return `false`. If there is no ID link in any object in the
        // graph the iterator will finish and return `true`.
        // The silly-looking "await" enables the try/catch for this promise
        return await !(await ObjectGraphIterator.iterate(
            {
                hash: object.hash,
                // $FlowExpectedError - id can be undefined (unversioned object)
                idHash: object.id
            },
            stopIteratorIfIdLinkFound,
            {
                topDown: false,
                idObjectsLatestOnly: false
            }
        ));
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * The function creates an Access object or an IdAccess object
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {SetAccessParam} accessRequest
 * @returns {Promise.<VersionedObjectCreation>}
 * @throws {TypeError} If there are missing oir conflicting parameters a `TypeError` is thrown
 */
const setAccessForOneObject = async function (
    WriteStorage: WriteStorageApi,
    accessRequest: SetAccessParam
): Promise<VersionedObjectCreation<AccessObj | IdAccessObj>> {
    const [personIdRefs, groupIdRefs]: PersonAndGroupIdRefs = checkParams(accessRequest);

    // For Flow, which assumes the property could change during the asynchronous call
    const obj: Void<ReferenceObj> = accessRequest.object;

    // noinspection NestedConditionalExpressionJS
    const accessObj: AccessObj | IdAccessObj = obj === undefined ?
        {
            type: 'IdAccess',
            // $FlowExpectedError - checkParams ensures that "id" is set if we get here
            id: accessRequest.id,
            person: personIdRefs,
            group: groupIdRefs
        } :
        {
            type: (await graphHasIdLinks(obj)) ? 'AccessMutable' : 'Access',
            object: obj,
            person: personIdRefs,
            group: groupIdRefs
        };

    if (accessRequest.mode === SET_ACCESS_MODE.ADD) {
        try {
            const previousAccessObj: AccessObj | IdAccessObj = await StorageVersionedObjects.getObjectByIdObj(
                accessObj
            );

            accessObj.person.push(...previousAccessObj.person);
            accessObj.group.push(...previousAccessObj.group);
        } catch (err) {
            // "File not found" is okay, there may not be a previous version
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
 *                     type: 'ReferenceToId',
 *                     id: personIdHash
 *                 },
 *                 {
 *                     type: 'ReferenceToId',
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
 *                     type: 'ReferenceToId',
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
): Promise<Array<VersionedObjectCreation<AccessObj | IdAccessObj>>> {
    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await Promise.all(
            accessRequests.map(
                (accessRequest: SetAccessParam): Promise<VersionedObjectCreation<AccessObj | IdAccessObj>> =>
                    setAccessForOneObject(WriteStorage, accessRequest)
            )
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
