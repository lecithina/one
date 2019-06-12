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

import {FileCreation, UnversionedObjectResult} from './storage';
import {readUTF8TextFile, storeUTF8Clob} from './system/storage-base';
import {referenceObjectsHandler} from './storage-references-handler';
import {convertObjToMicrodata} from './object-to-microdata';
import {convertMicrodataToObject} from './microdata-to-object';
import {isVersionedObjectType} from './object-recipes';
import {setIdHash} from './storage-id-hash-cache';
import {clone} from './util/clone-object';
import {createEventSource, EventSource, EventSourceConsumer} from './util/event-source';
import {
    OneUnversionedObjectTypes,
    SHA256Hash,
    OneObjectTypes,
    OneObjectInterfaces
} from '@OneCoreTypes';

/**
 * Exported for plan-existing-result.js to be able to send events about previously created
 * objects. Depending on the version map update policy those may still lead to actual storage
 * state changes, and depending on the application's use of those events even no storage state
 * change, just the fact that the object was to be created (even if it already exists), may lead
 * to state application changes.
 * @private
 * @type {EventSource<UnversionedObjectResult>}
 */
export const unversionedObjEvent: EventSource<
    UnversionedObjectResult<OneUnversionedObjectTypes>
> = createEventSource();

/**
 * @static
 * @type {EventSourceConsumer<UnversionedObjectResult>}
 */
export const onUnversionedObj: EventSourceConsumer<
    UnversionedObjectResult<OneUnversionedObjectTypes>
> = unversionedObjEvent.consumer;

/**
 * Converts the input object to microdata (string) and then calls storeUTF8Clob()
 * @see {@link storage-base-common.module:ts.storeUTF8Clob|storage-base-common.storeUTF8Clob}
 * @static
 * @async
 * @param {OneObjectTypes} obj - An unversioned ONE object **which is cloned** to not be affected if
 * the calling code mutates the object later. This is especially important because the (cloned)
 * object (reference) is included in the result returned by this function. Cloning ensures the
 * hash data matches the object even if the original object is mutated.
 * @returns {Promise<UnversionedObjectResult>} A promise with the result of the object
 * creation.
 */
export async function storeUnversionedObject<T extends OneUnversionedObjectTypes>(
    obj: T
): Promise<UnversionedObjectResult<T>> {
    if (isVersionedObjectType(obj.type)) {
        throw new TypeError(`Object type "${obj.type}" is versioned`);
    }

    // Trading (mostly memory-) efficiency for correctness: Insurance against mutation. We
    // return the object in the result, and in that result the included object should match the
    // hash even if the original object is mutated by the caller.
    const clonedObj: T = clone(obj);

    // We have an extra variable to keep this outside the try/catch below because this
    // synchronous method already produces a full stacktrace if/when it throws, and we don't
    // want to add anything in that case.
    const objMicrodata: string = convertObjToMicrodata(clonedObj);
    const objFileWriteResult: FileCreation = await storeUTF8Clob(objMicrodata);

    // Optional, an optimization. Useful when the object written is referenced by another one
    // and the referenceObjectsHandler then attempts to find the ID hash because it does not
    // know it is an unversioned object. At least the Plan object written at the end of a Plan
    // has such a reference.
    setIdHash(objFileWriteResult.hash, null);

    await referenceObjectsHandler(clonedObj, objFileWriteResult);

    const objCreationResult: UnversionedObjectResult<T> = {
        obj: clonedObj,
        hash: objFileWriteResult.hash,
        status: objFileWriteResult.status
    };

    unversionedObjEvent.dispatch(objCreationResult);

    return objCreationResult;
}

/**
 * Reads the microdata string of a ONE object from storage and converts it to a Javascript
 * representation.
 * @static
 * @async
 * @param {SHA256Hash} hash - A filename
 * @returns {Promise<OneObjectTypes>} Resolves with a ONE object created from the contents of the
 * file referenced by "hash" - if possible. The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist.
 */
export async function getObject(hash: SHA256Hash): Promise<OneObjectTypes> {
    // Only the asynchronous function is inside the try block, convertObjToMicrodata() is
    // not because it is synchronous and if function throws it already produces a full stack
    // trace that we don't want to add anything to.
    const microdata: string = await readUTF8TextFile(hash);

    return convertMicrodataToObject(microdata);
}

// OVERLOADED DEFINITIONS for this functions different parameter options
export function getObjectWithType(hash: SHA256Hash): Promise<OneObjectTypes>;
export function getObjectWithType(hash: SHA256Hash, type: '*'): Promise<OneObjectTypes>;
export function getObjectWithType<K extends keyof OneObjectInterfaces>(
    hash: SHA256Hash,
    type: K
): Promise<OneObjectInterfaces[K]>;
export function getObjectWithType<K extends keyof OneObjectInterfaces>(
    hash: SHA256Hash,
    type: K[]
): Promise<OneObjectInterfaces[K]>;

/**
 * Same as {@link storage-unversioned-objects.module:ts.getObject|getObject}, but during loading
 * the microdata-to-object converter checks the type. This is especially useful when
 * programming with a type checker. Unlike not statically checking types or using type-casts and
 * assuming the loaded object has the correct type using this function provides both static
 * development-time type checks (if the type checker "TypeScript" is used) as well as runtime type
 * checks, which catches errors when the code is wrong about what kind of ONE object it expects
 * from a given hash.
 * @see {@link storage-unversioned-objects.module:ts.getObject|getObject}
 * @static
 * @async
 * @param {SHA256Hash} hash - A filename
 * @param {(OneObjectTypeNames|OneObjectTypeNames[])} type - Any one of the type string
 * constant from ONE object recipes for any ONE object, or an array of those names.
 * @returns {Promise<OneObjectTypes>} Resolves with a ONE object created from the contents of the
 * file referenced by "hash" - if possible. The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with a TypeError if it
 * is of the wrong type.
 */
export async function getObjectWithType(hash: SHA256Hash, type: any = '*'): Promise<any> {
    // Only the asynchronous function is inside the try block, microdata-to-object.js's
    // convertMicrodataToObject() is not because it is synchronous and if function throws it
    // already produces a full stack trace that we don't want to add anything to.
    const microdata: string = await readUTF8TextFile(hash);

    // UNDOCUMENTED in the interface: "type" can also be '*' for any "type". This is a trick so
    // that this function can be called by getObjectByIdHash, where the "type" parameter is
    // optional, but where we want to benefit from the type checks if one is given. This
    // does not affect the JS behavior, this function was made extra in addition to getObject
    // instead of just having an optional "type" parameter there solely to benefit from type
    // checks, and this still works, when a type is given.

    return convertMicrodataToObject(microdata, type);
}
