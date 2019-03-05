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
    OneUnversionedObjectTypes
} from './core-types.js';
import type {FileCreation, UnversionedObjectResult} from './storage.js';
import type {EventSource, EventSourceConsumer} from './util/event-source.js';

import {readUTF8TextFile, storeUTF8Clob} from './system/storage-base.js';
import {referenceObjectsHandler} from './storage-references-handler.js';
import {convertObjToMicrodata} from './object-to-microdata.js';
import {convertMicrodataToObject} from './microdata-to-object.js';
import {hasRecipe, isVersionedObjectType} from './object-recipes.js';
import {clone} from './util/clone-object.js';
import {createEventSource} from './util/event-source.js';

/**
 * Exported for plan-existing-result.js to be able to send events about previously created
 * objects. Depending on the version map update policy those may still lead to actual storage
 * state changes, and depending on the application's use of those events even no storage state
 * change, just the fact that the object was to be created (even if it already exists), may lead
 * to state application changes.
 * @private
 * @type {EventSource<UnversionedObjectResult>}
 */
const unversionedObjEvent: EventSource<UnversionedObjectResult<OneUnversionedObjectTypes>> = createEventSource();

/**
 * @static
 * @type {EventSourceConsumer<UnversionedObjectResult>}
 */
const onUnversionedObj: EventSourceConsumer<UnversionedObjectResult<OneUnversionedObjectTypes>> = unversionedObjEvent.consumer;

/**
 * Converts the input object to microdata (string) and then calls storeUTF8Clob()
 * @see {@link module:storage-base-common.storeUTF8Clob|storage-base-common.storeUTF8Clob}
 * @static
 * @async
 * @param {OneObjectTypes} obj - An unversioned ONE object **which is cloned** to not be affected if
 * the calling code mutates the object later. This is especially important because the (cloned)
 * object (reference) is included in the result returned by this function. Cloning ensures the
 * hash data matches the object even if the original object is mutated.
 * @returns {Promise<UnversionedObjectResult>} A promise with the result of the object
 * creation.
 */
async function storeUnversionedObject<T: OneUnversionedObjectTypes> (
    obj: T
): Promise<UnversionedObjectResult<T>> {
    if (!hasRecipe(obj.type)) {
        throw new TypeError(`Non-existing object type "${obj.type}"`);
    }

    if (isVersionedObjectType(obj.type)) {
        throw new TypeError(`Object type "${obj.type}" is versioned`);
    }

    // Trading (mostly memory-) efficiency for correctness: Insurance against mutation
    const clonedObj: T = clone(obj);

    // We have an extra variable to keep this outside the try/catch below because this
    // synchronous method already produces a full stacktrace if/when it throws, and we don't
    // want to add anything in that case.
    const objMicrodata: string = convertObjToMicrodata(clonedObj);

    let objFileWriteResult: FileCreation;

    try {
        objFileWriteResult = await storeUTF8Clob(objMicrodata);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    try {
        await referenceObjectsHandler(clonedObj, objFileWriteResult);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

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
async function getObject (hash: SHA256Hash): Promise<OneObjectTypes> {
    let microdata: string;

    // Only the asynchronous function is inside the try block, convertObjToMicrodata() is
    // not because it is synchronous and if function throws it already produces a full stack
    // trace that we don't want to add anything to.
    try {
        microdata = await readUTF8TextFile(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return convertMicrodataToObject(microdata);
}

/**
 * Same as {@link module:storage-unversioned-objects.getObject|getObject}, but during loading
 * the microdata-to-object converter checks the type. This is especially useful when
 * programming with a type checker like Flow. Unlike not statically checking types or using
 * type-casts and assuming the loaded object has the correct type using this function provides
 * both static development-time type checks (if the type checker "Flow" is used) as well as
 * runtime type checks, which catches errors when the code is wrong about what kind of ONE
 * object it expects from a given hash.
 * @see {@link module:storage-unversioned-objects.getObject|getObject}
 * @static
 * @async
 * @param {SHA256Hash} hash - A filename
 * @param {(OneObjectTypeNames|Array<OneObjectTypeNames>)} type - Any one of the type string
 * constant from ONE object recipes for any ONE object, or an array of those names.
 * @returns {Promise<OneObjectTypes>} Resolves with a ONE object created from the contents of the
 * file referenced by "hash" - if possible. The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with a TypeError if it
 * is of the wrong type.
 */
async function getObjectWithType<T: OneObjectTypes> (
    hash: SHA256Hash,
    type: $ElementType<T, 'type'> | '*' | Array<$ElementType<T, 'type'>>
): Promise<T> {
    let microdata: string;

    // Only the asynchronous function is inside the try block, microdata-to-object.js's
    // convertMicrodataToObject() is not because it is synchronous and if function throws it
    // already produces a full stack trace that we don't want to add anything to.
    try {
        microdata = await readUTF8TextFile(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // UNDOCUMENTED in the interface: "type" can also be '*' for any "type". This is a trick so
    // that this function can be called by getObjectByIdHash, where the "type" parameter is
    // optional, but where we want to benefit from the Flow type checks if one is given. This
    // does not affect the JS behavior, this function was made extra in addition to getObject
    // instead of just having an optional "type" parameter there solely to benefit from Flow
    // type checks, and this still works, when a type is given.

    return convertMicrodataToObject(microdata, type);
}

export {
    unversionedObjEvent,
    onUnversionedObj,
    storeUnversionedObject,
    getObject,
    getObjectWithType
};
