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

import {
    OneIdObjectTypes,
    OneVersionedObjectInterfaces,
    OneVersionedObjectTypeNames,
    OneVersionedObjectTypes,
    SHA256Hash
} from '@OneCoreTypes';
import {extractIdObject} from './microdata-to-id-hash';
import {isVersionedObjectType} from './object-recipes';
import {convertObjToMicrodata} from './object-to-microdata';
import {VersionedObjectResult, VersionUpdatePolicyValues} from './storage';
import {CREATION_STATUS, VERSION_UPDATES} from './storage-base-common';
import {setIdHash} from './storage-id-hash-cache';
import {referenceObjectsHandler} from './storage-references-handler';
import {getObject, getObjectWithType} from './storage-unversioned-objects';
import {createCryptoHash} from './system/crypto-helpers';
import {storeUTF8Clob} from './system/storage-base';
import {clone} from './util/clone-object';
import {createEventSource} from './util/event-source';
import {calculateIdHashOfObj} from './util/object';
import {isObject} from './util/type-checks';
import {getNthVersionMapEntry} from './version-map-query';
import {createVersionMapOrAppendEntryAtomic} from './version-map-updater';

/**
 * Exported for plan-existing-result.js to be able to send events about previously created
 * objects. Depending on the version map update policy those may still lead to actual storage
 * state changes, and depending on the application's use of those events even no storage state
 * change, just the fact that the object was to be created (even if it already exists), may lead
 * to state application changes.
 * @private
 * @type {EventSource<VersionedObjectResult>}
 */
export const versionedObjEvent = createEventSource<VersionedObjectResult>();

/**
 * @static
 * @type {EventSourceConsumer<VersionedObjectResult>}
 */
export const onVersionedObj = versionedObjEvent.consumer;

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
 * @static
 * @async
 * @param {OneVersionedObjectTypes} obj - A versioned ONE object **which is cloned** to not be
 * affected if the calling code mutates the object later. This is especially important because
 * the (cloned) object (reference) is included in the result returned by this function. Cloning
 * ensures the hash data matches the object even if the original object is mutated.
 * @param {SHA256Hash} planHash - The hash of the Plan this object was created with.
 * @param {VersionUpdatePolicyValues} [versionMapUpdatePolicy=1]
 * @returns {Promise<VersionedObjectResult>} Resolves with the crypto hashes of the object
 * and of the accompanying (virtual) ID- and (real) Object object. The "status" is
 * CREATION_STATUS.NEW if this particular object is new, CREATION_STATUS.EXISTS if it
 * already exists.
 */
export async function storeVersionedObject<T extends OneVersionedObjectTypes>(
    obj: T,
    planHash: SHA256Hash,
    versionMapUpdatePolicy: VersionUpdatePolicyValues = VERSION_UPDATES.ALWAYS
): Promise<VersionedObjectResult<T>> {
    if (!isObject(obj)) {
        throw new TypeError(
            `Parameter must be an object but is "${typeof obj}", value: ${JSON.stringify(obj)}`
        );
    }

    if (!isVersionedObjectType(obj.type)) {
        throw new TypeError(`${obj.type} is not a versioned object type: ${JSON.stringify(obj)}`);
    }

    // Trading (mostly memory-) efficiency for correctness: Insurance against mutation
    // TODO Get rid of "obj" in the creation result object so that we can stop worrying about
    //  mutability of the object to which we only got a pointer
    const clonedObj = clone(obj);

    // We have an extra variable to keep this outside the try/catch below because this
    // synchronous method already produces a full stacktrace if/when it throws, and we don't
    // want to add anything in that case.
    const objMicrodata = convertObjToMicrodata(clonedObj);

    // This is the ID hash of the object, not the hash of the object. The version map that
    // stores the hashes of all versions of this object is stored using this hash as map name.
    const objId = await createCryptoHash(
        // This is a string: We know we have a versioned object so we will not get undefined
        extractIdObject(objMicrodata) as string
    );

    // THE MAIN STEP. If this object already exists the promise will be *rejected* with an
    // error, so subsequent "then()" steps chained to this one below are not executed. We don't
    // check for existence of the object because we subscribe to the node.js philosophy of not
    // adding a useless I/O call when we get the exact same information when we try to write to
    // it anyway. We don't tell storeUTF8Clob() to ignore EEXIST errors because when an object
    // already exists we don't want to update the version map, but we simply do nothing.
    const objFileWriteResult = await storeUTF8Clob(objMicrodata);

    // Optional, an optimization. If we don't put it into the cache and it is queried it would
    // have to be loaded from storage and calculated. We assume that there is a significant
    // probability that when we store a versioned object its ID hash will be needed very soon,
    // for example to write reverse maps when shortly hereafter another object is written
    // referencing this one.
    setIdHash(objFileWriteResult.hash, objId);

    // The reverse and version map updates are independent and can be run in parallel.
    const [, timestamp] = await Promise.all([
        referenceObjectsHandler(clonedObj, objFileWriteResult, objId),
        createVersionMapOrAppendEntryAtomic(
            objId, // map filename
            planHash, // key
            objFileWriteResult.hash, // value
            objFileWriteResult.status, // 'NEW' or 'EXISTS'
            versionMapUpdatePolicy
        )
    ]);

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

// OVERLOADED DEFINITIONS for this functions different parameter options
export function getObjectByIdHash(idHash: SHA256Hash): Promise<VersionedObjectResult>;
export function getObjectByIdHash(
    idHash: SHA256Hash,
    type: '*',
    index?: number
): Promise<VersionedObjectResult>;
export function getObjectByIdHash<K extends OneVersionedObjectTypeNames>(
    idHash: SHA256Hash,
    type: K,
    index?: number
): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[K]>>;
export function getObjectByIdHash<K extends OneVersionedObjectTypeNames>(
    idHash: SHA256Hash,
    type: K[],
    index?: number
): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[K]>>;

/**
 * Returns the latest version of the object specified by the ID hash or the version specified by
 * the optional planHash parameter, or a rejected promise if there is no such object.
 * @static
 * @async
 * @param {SHA256Hash} idHash - Hash of a ONE ID object
 * @param {OneVersionedObjectTypeNames|OneVersionedObjectTypeNames[]} [type='*'] - Any one of the
 * type string constant from ONE object recipes for a versioned object. If a type name or an
 * array of type names are provided the object must be of this type or a `TypeError` will be
 * thrown, if the parameter is left undefined or set to '*' (the default) no type check will be
 * performed.
 * @param {number} [index=-1] - An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise<VersionedObjectResult<T>>} The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with a TypeError if it
 * is of the wrong type.
 */
export async function getObjectByIdHash(
    idHash: SHA256Hash,
    type: any | any[] = '*',
    index: number = -1
): Promise<VersionedObjectResult> {
    const {timestamp, hash} = await getNthVersionMapEntry(idHash, index);

    // When checking the type TypeScript says obj is "any", but it really does find the right
    // type when this function is actually called, using the overloaded definitions for this
    // function.
    const obj = await getObjectWithType(hash, type);

    return {
        obj,
        hash,
        idHash,
        status: CREATION_STATUS.EXISTS,
        timestamp
    };
}

export async function getObjectByIdObj<T extends OneVersionedObjectTypes>(
    obj: T,
    index?: number
): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[T['type']]>>;
export async function getObjectByIdObj<T extends OneIdObjectTypes>(
    obj: T,
    index?: number
): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[T['type']]>>;

/**
 * Frontend for getObjectByIdHash() that accepts an ID object and calculates its crypto hash
 * before calling that function. Returns the latest version of the object specified by the
 * ID hash, or a rejected promise if there is no such object. A type string parameter like in
 * function {@link storage-versioned-objects.module:ts.getObjectByIdHash|getObjectByIdHash} is not
 * needed because we can use the `type` property of the given object.
 * @static
 * @async
 * @param {(OneVersionedObjectTypes|OneIdObjectTypes)} obj - A versioned ONE object of type
 * `<T>` which is used to create its ID hash. Note that it does not have to be an ID object,
 * i.e. it can have more properties than just ID properties, they will be ignored.
 * @param {number} [index=-1] - An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise<VersionedObjectResult<T>>} The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with a TypeError if it
 * is of the wrong type.
 */
export async function getObjectByIdObj<T extends OneVersionedObjectTypes | OneIdObjectTypes>(
    obj: T,
    index: number = -1
): Promise<VersionedObjectResult> {
    const idHash = await calculateIdHashOfObj(obj);
    // The "await" allows a complete async. stacktrace (in V8 at least)
    return await getObjectByIdHash(idHash, obj.type, index);
}

/**
 * This is a frontend to {@link storage-unversioned-objects.module:ts.getObject|getObject} which
 * guarantees that the returned object is a *versioned* ONE object. This is useful when a
 * type system is used.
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
export async function getVersionedObjectByHash(hash: SHA256Hash): Promise<OneVersionedObjectTypes> {
    const obj = await getObject(hash);

    if (isVersionedObjectType(obj.type)) {
        return obj as OneVersionedObjectTypes;
    }

    throw new TypeError(`Obj. of type ${obj.type} is not a versioned object`);
}
