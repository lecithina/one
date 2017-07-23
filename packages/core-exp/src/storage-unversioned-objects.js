// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from './object-recipes';
import type {
    FileCreationResult,
    ReverseMapUpdateResult,
    UnversionedObjectCreationResult
} from './storage';

const StorageBase = require('./system/storage-base.js');
const StorageRawFiles = require('./system/storage-raw-files.js');
const StorageReferencesHandler = require('./storage-references-handler.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const MicrodataToObject = require('./microdata-to-object.js');
const ObjectRecipes = require('./object-recipes.js');

/**
 * Converts the input object to microdata (string) and then calls storeUTF8Clob()
 * @see {@link module:system/storage-raw-files.storeUTF8Clob|storage-raw-files.storeUTF8Clob}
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

    const objFileWriteResult: FileCreationResult = await StorageRawFiles.storeUTF8Clob(
        ObjectToMicrodata.convert(obj)
    );

    // IMPORTANT: WE DELIBERATELY DON'T USE "await" on this promise object because we want all of
    // these to run in parallel with the version map update instead of having that operation
    // wait for the ReverseMap updates for no reasons (they are completely independent).
    const reverseMapUpdaters: Promise<Array<ReverseMapUpdateResult>> = StorageReferencesHandler.referenceObjectsHandler(
        obj, objFileWriteResult
    );

    return {
        obj,
        objHash: objFileWriteResult.objHash,
        status: objFileWriteResult.status,
        reverseMapUpdates: await reverseMapUpdaters
    };
};

/**
 * Reads the microdata string of a ONE object from storage and converts it to a Javascript
 * representation.
 * @param {SHA256Hash} hash A filename
 * @returns {Promise.<OneObjectTypes>} Resolves with a ONE object created from the contents of the
 * file referenced by "hash" - if possible. The promise is rejected if the object does not exist.
 */
module.exports.getObjectAsObject = function (hash: SHA256Hash): Promise<OneObjectTypes> {
    return StorageBase.readUTF8TextFile(hash, module.id + ':getObjectAsObject')
    .then(MicrodataToObject.convert);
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
module.exports.getObjectAsObjectWithType = function <T: OneObjectTypes> (
    hash: SHA256Hash,
    type: $PropertyType<T, 'type'>
): Promise<T> {
    return StorageBase.readUTF8TextFile(hash, module.id + ':getObjectAsObjectWithType')
    .then(
        (microdata: string) => MicrodataToObject.convert(microdata, type)
    );
};
