/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This is a module that is used with a Plan creation function.
 * @module
 */

import {createError} from './errors';
import type {IteratorCbParam} from './object-graph-iterator';
import {createStopIteratorError, iterateGraphFromObject} from './object-graph-iterator';
import type {Access, IdAccess} from './recipes';
import type {SetAccessParam, VersionedObjectResult, WriteStorageApi} from './storage';
import {SET_ACCESS_MODE} from './storage-base-common';
import {getObjectByIdObj} from './storage-versioned-objects';
import type {SHA256Hash} from './util/type-checks';
import {isHash} from './util/type-checks';

/**
 * @private
 * @param {IteratorCbParam} object - Data of the current ONE object from the iterator
 * @returns {undefined} Returns nothing
 * @throws {Error} If the object has any ID object links  the function throws an error whose name
 * is set to "StopIteratorError"
 */
function stopIteratorIfIdLinkFound({links}: IteratorCbParam): void {
    if (links.idReferences.length > 0) {
        throw createStopIteratorError();
    }
}

/**
 * @private
 * @param {SetAccessParam} accessRequest
 * @returns {boolean} Returns `true` if the given object is a {@link SetAccessParam} object
 * @throws {Error} If there are missing oir conflicting parameters an `Error` is thrown
 */
function isSetAccessParam(accessRequest: SetAccessParam): accessRequest is SetAccessParam {
    if (
        accessRequest.mode !== SET_ACCESS_MODE.ADD &&
        accessRequest.mode !== SET_ACCESS_MODE.REPLACE
    ) {
        return false;
    }

    if (accessRequest.object === undefined && accessRequest.id === undefined) {
        return false;
    }

    if (accessRequest.object !== undefined && accessRequest.id !== undefined) {
        return false;
    }

    if (accessRequest.object !== undefined && !isHash(accessRequest.object)) {
        return false;
    }

    if (accessRequest.id !== undefined && !isHash(accessRequest.id)) {
        return false;
    }

    // NOTE: An empty array is allowed! This creates an Access objects without any grants, which
    // revokes any grants set in the previous version of the Access object. We place no
    // restriction on the `mode`, so it is possible to use mode="add" and an empty array to
    // create a new Access object that is exactly the same as the last one. Whether this writes
    // anything to storage - it would only affect the version map - depends on the Plan's
    // `versionMapPolicy`.

    if (
        accessRequest.person !== undefined &&
        (!Array.isArray(accessRequest.person) || !accessRequest.person.every(item => isHash(item)))
    ) {
        return false;
    }

    // noinspection RedundantIfStatementJS
    if (
        accessRequest.group !== undefined &&
        (!Array.isArray(accessRequest.group) || !accessRequest.group.every(item => isHash(item)))
    ) {
        return false;
    }

    return true;
}

/**
 * Helper for non-ID references which checks if the object tree whose root is the referenced
 * object contains any ID links. Such links include *future* versions of objects, making the
 * tree mutable compared to its current state.
 * @private
 * @param {SHA256Hash} hash - Hash pointing to a concrete object
 * @returns {Promise<boolean>}
 */
async function graphHasIdLinks(hash: SHA256Hash): Promise<boolean> {
    // The callback stops the iterator if it encounters any ID link, which causes it to
    // stop the iteration and return `false`. If there is no ID link in any object in the
    // graph the iterator will finish and return `true`.
    return !(await iterateGraphFromObject(hash, stopIteratorIfIdLinkFound, {
        topDown: false,
        idObjectsLatestOnly: false
    }));
}

/**
 * The function creates an Access object or an IdAccess object
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {SetAccessParam} accessRequest
 * @returns {Promise<VersionedObjectResult>}
 * @throws {Error} If there are missing oir conflicting parameters an `Error` is thrown
 */
async function setAccessForOneObject(
    WriteStorage: WriteStorageApi,
    accessRequest: SetAccessParam
): Promise<VersionedObjectResult<Access | IdAccess>> {
    if (!isSetAccessParam(accessRequest)) {
        throw createError('ACC-CP1', {accessRequest});
    }

    const accessObj =
        accessRequest.id === undefined
            ? ({
                  $type$: (await graphHasIdLinks(accessRequest.object as SHA256Hash))
                      ? 'AccessMutable'
                      : 'Access',
                  object: accessRequest.object,
                  person: accessRequest.person || [],
                  group: accessRequest.group || []
              } as Access)
            : ({
                  $type$: 'IdAccess',
                  id: accessRequest.id,
                  person: accessRequest.person || [],
                  group: accessRequest.group || []
              } as IdAccess);

    if (accessRequest.mode === SET_ACCESS_MODE.ADD) {
        try {
            const {obj: previousAccessObj} = await getObjectByIdObj(accessObj);

            accessObj.person.push(...previousAccessObj.person);
            accessObj.group.push(...previousAccessObj.group);
        } catch (err) {
            // "File not found" is okay, there may not be a previous version
            if (err.name !== 'FileNotFoundError') {
                throw err;
            }
        }
    }

    return await WriteStorage.storeVersionedObject(accessObj);
}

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
 *
 * // Set access right for two objects (Array of two SetAccessParam objects)
 * // Result: Array with two VersionedObjectResult<Access> objects
 * const access: ObjectCreation = await Storage.createManyObjectsThroughPlan(
 *     {
 *         module: '@one/access',
 *         versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
 *     },
 *     [
 *         {
 *             object: objectHash,
 *             person: [personIdHash, anotherPersonIdHash],
 *             group: [],
 *             mode: Storage.SET_ACCESS_MODE.ADD
 *         },
 *         {
 *             object: objectHash,
 *             person: personIdHash,
 *             group: [],
 *             mode: Storage.SET_ACCESS_MODE.REPLACE
 *         }
 *     ]
 * );
 *
 * @static
 * @async
 * @param {WriteStorageApi} WriteStorage - Storage API-object with write functions
 * @param {SetAccessParam[]} accessRequests - An array of object/person-references Reference
 * objects. For each object access rights are created for the corresponding Person objects.
 * @returns {Promise<VersionedObjectResult[]>} Returns the result of writing the Access
 * object.
 */
export async function createObjects(
    WriteStorage: WriteStorageApi,
    accessRequests: SetAccessParam[]
): Promise<Array<VersionedObjectResult<Access | IdAccess>>> {
    return await Promise.all(
        accessRequests.map(
            (accessRequest: SetAccessParam): Promise<VersionedObjectResult<Access | IdAccess>> =>
                setAccessForOneObject(WriteStorage, accessRequest)
        )
    );
}
