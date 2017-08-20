// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypes, SHA256Hash} from './object-recipes';
import type {
    FileCreationResult,
    ReverseMapUpdateResult,
    UnversionedObjectCreationResult
} from './storage';

const MessageBus = require('./message-bus.js').create('storage-unversioned-objects');
const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageReferencesHandler = require('./storage-references-handler.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const MicrodataToObject = require('./microdata-to-object.js');
const ObjectRecipes = require('./object-recipes.js');

/**
 * Converts the input object to microdata (string) and then calls storeUTF8Clob()
 * @see {@link module:storage-base-common.storeUTF8Clob|storage-base-common.storeUTF8Clob}
 * @param {OneObjectTypes} obj A ONE object in Javascript object form.
 * @returns {Promise.<UnversionedObjectCreationResult>} A promise with the result of the object
 * creation.
 */
module.exports.storeUnversionedObject = async function <T: OneObjectTypes> (
    obj: T
): Promise<UnversionedObjectCreationResult<T>> {
    if (!ObjectRecipes.hasType(obj.type)) {
        throw new TypeError(`Non-existing type "${obj.type}" or invalid input`);
    }

    if (ObjectRecipes.isVersionedObjectType(obj.type)) {
        throw new TypeError(`Object type "${obj.type}" is versioned`);
    }

    // We have an extra variable to keep this outside the try/catch below because this
    // synchronous method already produces a full stacktrace if/when it throws, and we don't
    // want to add anything in that case.
    const objMicrodata: string = ObjectToMicrodata.convert(obj);

    let objFileWriteResult: FileCreationResult;

    try {
        objFileWriteResult = await StorageBaseCommon.storeUTF8Clob(objMicrodata);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    let reverseMapUpdaters: Array<ReverseMapUpdateResult>;

    try {
        reverseMapUpdaters = await StorageReferencesHandler.referenceObjectsHandler(
            obj, objFileWriteResult
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // 'StoredOneObjects' is a message bus channel which notifies apps of written objects.
    // The apps can then filter these objects, for action objects on which they want
    // to perform an action.
    // Example: a SwipeLeft action is stored to ONE and transferred via Chums. The Swipe app
    // of the Chum partner listens for SwipeLeft actions. If it detects one it checks if she
    // isn't the instance who wrote it in the first place and then executes it.
    MessageBus.send('StoredOneObjects', obj);

    return {
        obj,
        objHash: objFileWriteResult.objHash,
        status: objFileWriteResult.status,
        reverseMapUpdates: reverseMapUpdaters
    };
};

/**
 * Reads the microdata string of a ONE object from storage and converts it to a Javascript
 * representation.
 * @param {SHA256Hash} hash A filename
 * @returns {Promise.<OneObjectTypes>} Resolves with a ONE object created from the contents of the
 * file referenced by "hash" - if possible. The promise is rejected if the object does not exist.
 */
module.exports.getObjectAsObject = async function (hash: SHA256Hash): Promise<OneObjectTypes> {
    let microdata: string;

    // Only the asynchronous function is inside the try block, MicrodataToObject.convert() is
    // not because it is synchronous and if function throws it already produces a full stack
    // trace that we don't want to add anything to.
    try {
        microdata = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    return MicrodataToObject.convert(microdata);
};

/**
 * Same as {@link module:storage-unversioned-objects.getObjectAsObject|getObjectAsObject}, but
 * during loading the microdata-to-object converter checks the type. This is especially useful when
 * programming with a type checker like Flow. Unlike not statically checking types or using
 * type-casts and assuming the loaded object has the correct type using this function provides
 * both static development-time type checks (if the type checker "Flow" is used) as well as
 * runtime type checks, which catches errors when the code is wrong about what kind of ONE
 * object it expects from a given hash.
 * @see {@link module:storage-unversioned-objects.getObjectAsObject|getObjectAsObject}
 * @param {SHA256Hash} hash A filename
 * @param {OneObjectTypeNames} type Any one of the type string constant from ONE object recipes
 * for any ONE object
 * @returns {Promise.<OneObjectTypes>} Resolves with a ONE object created from the contents of the
 * file referenced by "hash" - if possible. The promise is rejected if the object does not exist
 * or is of the wrong type.
 */
module.exports.getObjectAsObjectWithType = async function <T: OneObjectTypes> (
    hash: SHA256Hash,
    type: $PropertyType<T, 'type'>
): Promise<T> {
    let microdata: string;

    // Only the asynchronous function is inside the try block, MicrodataToObject.convert() is
    // not because it is synchronous and if function throws it already produces a full stack
    // trace that we don't want to add anything to.
    try {
        microdata = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        err.message += '; Expected object of type "' + type + '"';
        throw err;
    }

    return MicrodataToObject.convert(microdata, type);
};
