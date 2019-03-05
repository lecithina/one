// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import type {
    OneObjectTypes,
    OneVersionedIdObjectTypes,
    OneVersionedObjectTypes,
    Void
} from './core-types.js';
import type {
    FileCreation,
    VersionMapEntry,
    VersionUpdatePolicyValues,
    VersionedObjectResult
} from './storage.js';
import type {EventSource, EventSourceConsumer} from './util/event-source.js';

import {createCryptoHash} from './system/crypto-helpers.js';
import {extractIdObject} from './microdata-to-id-hash.js';
import {storeUTF8Clob} from './system/storage-base.js';
import {CREATION_STATUS, VERSION_UPDATES} from './storage-base-common.js';
import {getObject, getObjectWithType} from './storage-unversioned-objects.js';
import {referenceObjectsHandler} from './storage-references-handler.js';
import {calculateIdHashOfObj} from './util/object.js';
import {convertObjToMicrodata} from './object-to-microdata.js';
import {hasRecipe, isVersionedObjectType} from './object-recipes.js';
import {setIdHash} from './storage-id-hash-cache.js';
import {isObject} from './util/type-checks.js';
import {getNthVersionMapEntry} from './version-map-query.js';
import {createVersionMapOrAppendEntry} from './version-map-updater.js';
import {clone} from './util/clone-object.js';
import {createEventSource} from './util/event-source.js';

/**
 * Exported for plan-existing-result.js to be able to send events about previously created
 * objects. Depending on the version map update policy those may still lead to actual storage
 * state changes, and depending on the application's use of those events even no storage state
 * change, just the fact that the object was to be created (even if it already exists), may lead
 * to state application changes.
 * @private
 * @type {EventSource<VersionedObjectResult>}
 */
const versionedObjEvent: EventSource<VersionedObjectResult<OneVersionedObjectTypes>> = createEventSource();

/**
 * @static
 * @type {EventSourceConsumer<VersionedObjectResult>}
 */
const onVersionedObj: EventSourceConsumer<VersionedObjectResult<OneVersionedObjectTypes>> = versionedObjEvent.consumer;

/**
 * Object writing policy:
 * a) If the exact same object already exists do nothing, just return the hash of the object.
 * b) If a version of the object exists (based on ID-object) but not exactly the same, create
 *    a new Object. Update the version map.
 * c) If there is no such object yet (based on ID-object), create a new object and its
 *    accompanying Object-map.
 * In any case, always return both hashes for the object and the id-object.
 *
 * 1 Calculate object-ID (hash) from object (obj => objID)
 *   The object's id hash also is the name of the version map hash
 * 2 Store object (obj => hash)
 * 3 Attempt to update the version map. Its filename is fixed based on the empty version map and
 * the
 *   respective ID-object hash. If this succeeds we know the map and therefore previous
 *   version(s) of the object exist. The promise rejects when the version map does not exist.
 * IF version map does NOT exist:
 *   4 Create a new version map.
 * END
 *
 * **Note:** This function is "serialized" by its caller (Plan) createPlanResult.
 * @static
 * @async
 * @param {OneVersionedObjectTypes} obj - A versioned ONE object **which is cloned** to not be
 * affected if the calling code mutates the object later. This is especially important because
 * the (cloned) object (reference) is included in the result returned by this function. Cloning
 * ensures the hash data matches the object even if the original object is mutated.
 * @param {SHA256Hash} planHash - The hash of the Plan this object was created with. If a Plan
 * fails we don't need the then non-existing PlanEnd object and the reverse map pointing to it
 * to be able to tell the Plan and we can roll the failed Plan back.
 * @param {VersionUpdatePolicyValues} [versionMapUpdatePolicy=1]
 * @returns {Promise<VersionedObjectResult>} Resolves with the crypto hashes of the object
 * and of the accompanying (virtual) ID- and (real) Object object. The "status" is
 * CREATION_STATUS.NEW if this particular object is new, CREATION_STATUS.EXISTS if it
 * already exists.
 */
async function storeVersionedObject<T: OneVersionedObjectTypes> (
    obj: T,
    planHash: SHA256Hash,
    versionMapUpdatePolicy?: VersionUpdatePolicyValues = VERSION_UPDATES.ALWAYS
): Promise<VersionedObjectResult<T>> {
    if (!isObject(obj)) {
        throw new TypeError(
            `Parameter must be an object but is "${typeof obj}", value: ${JSON.stringify(obj)}`
        );
    }

    if (!hasRecipe(obj.type)) {
        throw new TypeError(
            `Object is not a known ONE object type: ${JSON.stringify(obj)}`
        );
    }

    if (!isVersionedObjectType(obj.type)) {
        throw new TypeError(
            `${obj.type} is not a versioned object type: ${JSON.stringify(obj)}`
        );
    }

    // Trading (mostly memory-) efficiency for correctness: Insurance against mutation
    const clonedObj: T = clone(obj);

    // We have an extra variable to keep this outside the try/catch below because this
    // synchronous method already produces a full stacktrace if/when it throws, and we don't
    // want to add anything in that case.
    const objMicrodata: string = convertObjToMicrodata(clonedObj);

    // This is the ID hash of the object, not the hash of the object. The version map that
    // stores the hashes of all versions of this object is stored using this hash as map name.
    const objId: SHA256Hash = await createCryptoHash(
        // Flow type cast: We know we have a versioned object so we will not get undefined
        ((extractIdObject(objMicrodata): any): string)
    );

    // THE MAIN STEP. If this object already exists the promise will be *rejected* with an
    // error, so subsequent "then()" steps chained to this one below are not executed. We don't
    // check for existence of the object because we subscribe to the node.js philosophy of not
    // adding a useless I/O call when we get the exact same information when we try to write to
    // it anyway. We don't tell storeUTF8Clob() to ignore EEXIST errors because when an object
    // already exists we don't want to update the version map, but we simply do nothing.
    let objFileWriteResult: FileCreation;

    try {
        objFileWriteResult = await storeUTF8Clob(objMicrodata);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Optional, an optimization. If we don't put it into the cache and it is queried it would
    // have to be loaded from storage and calculated. We assume that there is a significant
    // probability that when we store a versioned object its ID hash will be needed very soon,
    // for example to write reverse maps when shortly hereafter another object is written
    // referencing this one.
    setIdHash(objFileWriteResult.hash, objId);

    let timestamp: Void<number>;

    try {
        // The reverse and version map updates can be run in parallel.
        // noinspection JSConsecutiveCommasInArrayLiteral
        [, timestamp] = await Promise.all([
            referenceObjectsHandler(clonedObj, objFileWriteResult, objId),

            // Attempt to update the version map. If this succeeds we know the map and therefore
            // previous version(s) of the object exist. The returned status is NEW or EXISTS
            // depending on values were added or not.
            createVersionMapOrAppendEntry(
                objId,                       // map filename
                planHash,                    // key
                objFileWriteResult.hash,     // value
                objFileWriteResult.status,   // 'NEW' or 'EXISTS'
                versionMapUpdatePolicy
            )
        ]);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const objCreationResult: VersionedObjectResult<T> = {
        obj: clonedObj,
        hash: objFileWriteResult.hash,
        idHash: objId,
        status: objFileWriteResult.status,
        timestamp
    };

    versionedObjEvent.dispatch(objCreationResult);

    return objCreationResult;
}

/**
 * Returns the latest version of the object specified by the ID hash or the version specified by
 * the optional planHash parameter, or a rejected promise if there is no such object.
 * @static
 * @async
 * @param {SHA256Hash} idHash - Hash of a ONE ID object
 * @param {OneVersionedObjectTypeNames} [type='*'] - Any one of the type string constant from
 * ONE object recipes for a versioned object. If a type is provided the object must be of
 * this type or a `TypeError` will be thrown, if the parameter is left undefined or set to '*'
 * (the default) no type check will be performed.
 * @param {number} [index=-1] - An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise<VersionedObjectResult<T>>} The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with a TypeError if it
 * is of the wrong type.
 */
async function getObjectByIdHash<T: OneVersionedObjectTypes> (
    idHash: SHA256Hash,
    type?: $ElementType<T, 'type'> | '*' = '*',
    index?: number = -1
): Promise<VersionedObjectResult<T>> {
    try {
        const {timestamp, hash}: VersionMapEntry = await getNthVersionMapEntry(idHash, index);

        const obj: T = await getObjectWithType(hash, type);

        return {
            obj,
            hash,
            idHash,
            status: CREATION_STATUS.EXISTS,
            timestamp
        };
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

/**
 * Frontend for getObjectByIdHash() that accepts an ID object and calculates its crypto hash
 * before calling that function. Returns the latest version of the object specified by the
 * ID hash, or a rejected promise if there is no such object. A type string parameter like in
 * function {@link module:storage-versioned-objects.getObjectByIdHash|getObjectByIdHash} is not
 * needed because we can use the `type` property of the given object.
 * @static
 * @async
 * @param {OneVersionedObjectTypes} obj - A versioned ONE object of type `<T>` which is used to
 * create its ID hash. Note that it does not have to be an ID object, i.e. it can have more
 * properties than just ID properties, they will be ignored.
 * @param {number} [index=-1] - An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise<VersionedObjectResult<T>>} The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with a TypeError if it
 * is of the wrong type.
 */
async function getObjectByIdObj<T: OneVersionedObjectTypes> (
    obj: $ReadOnly<T | OneVersionedIdObjectTypes>,
    index?: number = -1
): Promise<VersionedObjectResult<T>> {
    const idHash: SHA256Hash = await calculateIdHashOfObj(obj);

    try {
        // The "await" enables the try/catch for the promise
        return await getObjectByIdHash(idHash, obj.type, index);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

/**
 * This is a frontend to {@link module:storage-unversioned-objects.getObject|getObject} which
 * guarantees that the returned object is a *versioned* ONE object. This is useful when a
 * type system like Flow is used.
 *
 * **Note:** If you know the concrete type of the object use {@link getObjectWithType}
 * instead! The use case for `getVersionedObjectByHash` is when you expect a versioned object
 * type in general, but not any specific type.
 * @static
 * @async
 * @param {SHA256Hash} hash - A versioned ONE object hash
 * @returns {Promise<OneVersionedObjectTypes>} Resolves with a *versioned* ONE object created
 * from the contents of the file referenced by "hash" - if possible. The promise is rejected with
 * an Error whose name property is set to "FileNotFoundError" if the object does not exist.
 */
async function getVersionedObjectByHash (
    hash: SHA256Hash
): Promise<OneVersionedObjectTypes> {
    let obj: OneObjectTypes;

    try {
        obj = await getObject(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (isVersionedObjectType(obj.type)) {
        // Force a Flow type cast: We KNOW now for sure that this is a versioned ONE object
        return ((obj: any): OneVersionedObjectTypes);
    }

    throw new TypeError(`Obj. of type ${obj.type} is not a versioned object`);
}

export {
    versionedObjEvent,
    onVersionedObj,
    storeVersionedObject,
    getObjectByIdHash,
    getObjectByIdObj,
    getVersionedObjectByHash
};
