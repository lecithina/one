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
    ListVersionsResult,
    ReverseMapUpdateResult,
    VersionedObjectCreationResult,
    VersionedObjectCreationStatus,
    VersionedObjectResult,
    VersionUpdatePolicyValues
} from './storage';

const MessageBus = require('./message-bus.js').create('storage-versioned-objects');
const StorageRawFiles = require('./system/storage-raw-files.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageReferencesHandler = require('./storage-references-handler.js');
const SystemMapQuery = require('./version-map-query.js');
const VersionMapUpdater = require('./version-map-updater.js');
const ObjectHelpers = require('./object-helpers.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const PromiseHelpers = require('./promise-helpers.js');
const ObjectRecipes = require('./object-recipes.js');

/**
 * Caching this imported property saves approximately half a femtosecond each time this property is
 * accessed /s
 * @private
 * @see {@link module:storage-base-common.CREATION_STATUS}
 * @type {ObjectCreationStatusEnum}
 */
const CREATION_STATUS = StorageBaseCommon.CREATION_STATUS;

/**
 * Caching this imported property saves approximately half a femtosecond each time this property is
 * accessed /s
 * @private
 * @see {@link module:storage-base-common.VERSION_UPDATES}
 * @type {VersionUpdatesEnum}
 */
const VERSION_UPDATES = StorageBaseCommon.VERSION_UPDATES;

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
 * 2 Store object (obj => objHash)
 * 3 Attempt to update the version map. Its filename is fixed based on the empty version map and
 * the
 *   respective ID-object hash. If this succeeds we know the map and therefore previous
 *   version(s) of the object exist. The promise rejects when the version map does not exist.
 * IF version map does NOT exist:
 *   4 Create a new version map.
 * END
 *
 * <b>Note:</b> This function is "serialized" by its caller (Plan) createPlanResult.
 *
 * @param {OneVersionedObjectTypes} obj A versioned ONE object
 * @param {SHA256Hash} planHash The hash of the Plan this object was created with. If a Plan
 * fails we don't need the then non-existing PlanEnd object and the reverse map pointing to it
 * to be able to tell the Plan and we can roll the failed Plan back.
 * @param {VersionUpdatePolicyValues} [versionMapUpdatePolicy=1]
 * @returns {Promise.<VersionedObjectCreationResult>} Resolves with the crypto hashes of the object
 *     and of the accompanying (virtual) ID- and (real) Object object. The "status" is
 *     CREATION_STATUS.NEW if this is the first version of this object, CREATION_STATUS.EXISTS if
 *     there is a (any) previous version and it is exactly the same as the new one, and
 *     CREATION_STATUS.APPENDED if a previous version exists and the new version is different from
 *     all previous versions.
 */
module.exports.storeVersionedObject = async function <T: OneVersionedObjectTypes> (
    obj: T,
    planHash: SHA256Hash,
    versionMapUpdatePolicy?: VersionUpdatePolicyValues = VERSION_UPDATES.ALWAYS
): Promise<VersionedObjectCreationResult<T>> {
    if (typeof obj !== 'object' || obj === null) {
        throw new TypeError('Parameter must be a (ONE) object, but is a ' + typeof obj);
    }

    if (!ObjectRecipes.hasType(obj.type)) {
        throw new TypeError(
            'Parameter is not a known ONE object type: ' + JSON.stringify(obj)
        );
    }

    if (!ObjectRecipes.isVersionedObjectType(obj.type)) {
        throw new TypeError(`Object type "${obj.type}" is not versioned`);
    }

    // Note #1: This is the ID-hash of the object, not the hash of the object. They are equal if
    // the object only contains properties marked in object-recipes.js as ID properties. The
    // hash is available on the object if it was pre-computed.
    // The version map that stores the hashes of all versions of this object is stored under this
    // hash.
    const objId: SHA256Hash = ObjectHelpers.calculateIdHashOfObj(obj);

    // We have an extra variable to keep this outside the try/catch below because this
    // synchronous method already produces a full stacktrace if/when it throws, and we don't
    // want to add anything in that case.
    const objMicrodata: string = ObjectToMicrodata.convert(obj);

    // THE MAIN STEP. If this object already exists the promise will be <i>rejected</i> with an
    // error, so subsequent "then()" steps chained to this one below are not executed. We don't
    // check for existence of the object because we subscribe to the node.js philosophy of not
    // adding a useless I/O call when we get the exact same information when we try to write to
    // it anyway. We don't tell storeUTF8Clob() to ignore EEXIST errors because when an object
    // already exists we don't want to update the version map, but we simply do nothing.
    let objFileWriteResult: FileCreationResult;

    try {
        objFileWriteResult = await StorageRawFiles.storeUTF8Clob(objMicrodata);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // IMPORTANT: WE DELIBERATELY DON'T USE "await" on this promise object because we want all of
    // these to run in parallel with the version map update instead of having that operation
    // wait for the ReverseMap updates for no reasons (they are completely independent).
    const reverseMapUpdatersPromises: Promise<Array<ReverseMapUpdateResult>> = StorageReferencesHandler.referenceObjectsHandler(
        obj, objFileWriteResult
    );

    // Attempt to update the version map. If this succeeds we know the map and therefore
    // previous version(s) of the object exist.
    // NOTE: The map file can already exist even when the creation status for the object is
    // CREATION_STATUS.EXISTS - the map is for all versions of the object and
    // objResult.status only is for the one version we just created above! That is why we
    // must try to append to an existing file, at tis point we know nothing that would give
    // us a hint if the map file already exists or not. Checking for existence first would mean
    // additional unnecessary I/O.
    // The returned status is APPENDED or EXISTS depending on values were added or not, NEW if
    // the map did not exist.
    let versionMapStatus: VersionedObjectCreationStatus;

    try {
        versionMapStatus = await VersionMapUpdater.createMapOrAppendEntry(
            objId,              // map file name
            planHash,           // key
            objFileWriteResult.objHash,  // value
            // To ensure every object has at least one entry for its creation in the version map
            // (otherwise we would not be able to find it using the ID object): Overwrite the
            // version map policy and set to ALWAYS if the object is new
            objFileWriteResult.status === CREATION_STATUS.NEW ?
                VERSION_UPDATES.ALWAYS :
                versionMapUpdatePolicy
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // Now that the version map update is through we can pause to collect the results of the
    // reverse map updates
    let reverseMapUpdaters: Array<ReverseMapUpdateResult>;

    try {
        reverseMapUpdaters = await reverseMapUpdatersPromises;
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    let status: VersionedObjectCreationStatus;

    if (
        objFileWriteResult.status === CREATION_STATUS.EXISTS &&
        versionMapStatus === CREATION_STATUS.EXISTS
    ) {
        // If the exact same object exists, AND if we didn't append an entry to the map. For
        // example, this is not the case if it was not the latest version of the object (which
        // is has versions in time). Even if the object itself existed a new entry might have
        // been added to the version map to make it the latest object again. In such a case we
        // don't return "exists" but "appended".
        status = CREATION_STATUS.EXISTS;
    } else if (versionMapStatus === CREATION_STATUS.APPENDED) {
        // If not, if the version map exists:
        status = CREATION_STATUS.APPENDED;
    } else {
        // If the version map had to be created too:
        status = CREATION_STATUS.NEW;
    }

    return {
        obj,
        idHash: objId,
        objHash: objFileWriteResult.objHash,
        status,
        reverseMapUpdates: reverseMapUpdaters,
        versionMapUpdate: versionMapStatus
    };
};

/**
 * 1 The object's id hash is the name of the fixed version map hash (=> objMapHash)
 * 2 Load the version map for the object using the ID-object hash (objMap)
 *
 * IF objMap:
 *
 * 3 Use ?planHash (optional) or simply get the last object hash (objId,?planHash => objHash)
 * 4 Get the object the hash points to and return it (objHash => obj)
 *
 * ELSE:
 *
 * 5 Reject the promise with StorageBase.FileNotFoundError
 *
 * @private
 * @param {SHA256Hash} idHash Hash of a ONE ID object (and name of the version map file)
 * @param {OneVersionedObjectTypeNames} type Any one of the type string constant from ONE object
 * recipes for a versioned object
 * @param {number} [index] An optional number to select a specific version of an object
 * @returns {Promise.<VersionedObjectCreationResult>} If no object is found a rejected promise is
 * returned.
 */
const serializedFindVersionedObjByIdHash = async function <T: OneVersionedObjectTypes> (
    idHash: SHA256Hash,
    type: OneVersionedObjectTypeNames,
    index?: number
): Promise<VersionedObjectResult<T>> {
    // If no planHash is provided find the latest object. Since we only append to the Object
    // map we can just take the last entry.
    let objHash: any;

    let obj: T;

    try {
        if (index === undefined) {
            objHash = await SystemMapQuery.getMostCurrentObjHash(idHash);
        } else {
            objHash = await SystemMapQuery.getNthObjHash(idHash, index);
        }

        // Note: If the type doesn't match the actual type of the object a TypeError will be thrown.
        obj = await StorageUnversionedObjects.getObjectAsObjectWithType(objHash, type);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    MessageBus.send('debug', `Loaded ${obj.type} ID & version map hash ${idHash}`);

    return {
        obj,
        idHash,
        objHash
    };
};

/**
 * Returns the latest version of the object specified by the ID-hash or the version specified by
 * the optional planHash parameter, or a rejected promise if there is no such object.
 * @param {SHA256Hash} objId Hash of a ONE ID object
 * @param {OneVersionedObjectTypeNames} type Any one of the type string constant from ONE object
 * recipes for a versioned object
 * @param {number} [index] An optional number to select a specific version of an object
 * @returns {Promise.<VersionedObjectResult>} If no object is found a rejected promise is returned.
 */
module.exports.getObjectByIdHash = async function <T: OneVersionedObjectTypes> (
    objId: SHA256Hash,
    type: $PropertyType<T, 'type'>,
    index?: number
): Promise<VersionedObjectResult<T>> {
    try {
        // There is exactly one storage module for the app so using a static string for the
        // serialization ID works fine - we want ALL requests of the app to this function to be
        // serialized.
        // The silly-looking "await" enables the try/catch for "PromiseHelpers.serializeWithType()"
        return await PromiseHelpers.serializeWithType(
            // If a promise rejects that won't prevent others in the sequence to execute - that's
            // what the 2nd parameter "true" is for. The "type" string is the same for the write and
            // for read function for versioned objects, so that they also don't interrupt one another!
            'Storage.versioned-objects',
            (): Promise<VersionedObjectResult<T>> =>
                serializedFindVersionedObjByIdHash(objId, type, index)
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};

const getObjectByIdHash = module.exports.getObjectByIdHash;

/**
 * Frontend for getObjectByIdHash() that accepts an ID object and calculates its crypto hash
 * before calling that function. Returns the latest version of the object specified by the
 * ID-hash, or a rejected promise if there is no such object. A type string parameter like in
 * function {@link module:storage-versioned-objects.getObjectByIdHash|getObjectByIdHash} is not
 * needed because we can use the `type` property of the given object.
 * @param {OneVersionedObjectTypes} obj A versioned ONE object which is used to create its ID hash.
 * @param {number} [index] An optional number to select a specific version of an object
 * @returns {Promise.<VersionedObjectResult>} If no object is found a rejected promise is returned.
 */
module.exports.getObjectByIdObj = async function <T: OneVersionedObjectTypes> (
    obj: T,
    index?: number
): Promise<VersionedObjectResult<T>> {
    try {
        // "calculateIdHashOfObj" can throw errors, for consistency we need to make sure when it
        // happens it does so within a promise, or the calling code would need two different
        // exception handling schemes.
        // The silly-looking "await" enables the try/catch for "PromiseHelpers.serializeWithType()"
        return await getObjectByIdHash(
            ObjectHelpers.calculateIdHashOfObj(obj),
            obj.type,
            index
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * The Flow type checker only accepts "===" and switch/case as valid type checks for disjoint
 * union types. This type check ensures that a given object is a "versioned object". Is is in
 * object-recipes.js because if new versioned types are added this function has to be updated too.
 * This function is used in
 * {@link module:storage-plan~getExistingPlanResult|storage-plan~getExistingPlanResult}.
 * @private
 * @param {OneObjectTypes} obj A ONE object in Javascript object representation
 * @returns {OneVersionedObjectTypes} Returns the object if it is a versioned ONE object,
 * otherwise a TypeError is thrown
 * @throws {TypeError} An error is thrown if the given object is not a versioned ONE object
 */
const ensureVersionedObj = function (obj: OneObjectTypes): OneVersionedObjectTypes {
    if (ObjectRecipes.isVersionedObjectType(obj.type)) {
        return ((obj: any): OneVersionedObjectTypes);
    } else {
        throw new TypeError(`Obj. of type ${obj.type} is not a versioned object`);
    }
};

/**
 * This is a frontend to
 * {@link module:storage-unversioned-objects.getObjectAsObject|getObjectAsObject}
 * which guarantees that the returned object is a <i>versioned</i> ONE object.
 *
 * <b>Note:</b> This function directly returns the concrete versioned ONE object and not a
 * VersionedObjectResult structure.
 * @see {@link module:storage-unversioned-objects.getObjectAsObject|getObjectAsObject}
 * @param {SHA256Hash} hash A versioned ONE object hash
 * @returns {Promise.<OneVersionedObjectTypes>} Resolves with a <i>versioned</i> ONE object created
 * from the contents of the file referenced by "hash" - if possible. The promise is rejected if the
 * object does not exist or if it is not a versioned ONE object type.
 */
module.exports.getVersionedObjectByHash = async function (
    hash: SHA256Hash
): Promise<OneVersionedObjectTypes> {
    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await StorageUnversionedObjects
        .getObjectAsObject(hash)
        .then(ensureVersionedObj);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * This function allows to retrieve a list of available versions for a given object ID. It returns
 * an array of [SHA256Hash, SHA256Hash] pairs where the first hash is the Plan hash and the second
 * hash is the corresponding object hash.
 *
 * <b>Note:</b> Plan hashes are not unique. Even complete pairs can be duplicated if the same
 * Plan creates the same object repeatedly and the version map update policy is to record all
 * those object creations even if the object already exists. Therefore, to select a version
 * either use the object hash itself or (for example with `getObjectByIdObj`) use the index
 * position in the version map with 0 denoting the very first object version.
 * @param {SHA256Hash} idHash Hash of a ONE ID object
 * @returns {Promise.<ListVersionsResult[]>} An array of [Plan-hash,object-hash] tuples with the
 * hashes of the Plans that created the respective object. The position in the array (numeric
 * index 0, 1,...) can be used to retrieve a specific version.
 */
module.exports.listVersionsByIdHash = async function (idHash: SHA256Hash): Promise<ListVersionsResult[]> {
    try {
        // There is exactly one storage module for the app so using a static string for the
        // serialization ID works fine - we want ALL requests of the app to this function to be
        // serialized.
        // The silly-looking "await" enables the try/catch for this promise
        return await PromiseHelpers.serializeWithType(
            // The "type" string is the same for the write and for read function for versioned
            // objects, so that they also don't interrupt one another.
            'Storage.versioned-objects',
            (): Promise<ListVersionsResult[]> => SystemMapQuery.allEntries(idHash)
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};

const listVersionsByIdHash = module.exports.listVersionsByIdHash;

/**
 * Frontend for listVersionsByIdHash() that accepts an ID object and calculates its crypto hash
 * before calling that function. This function allows to retrieve a list of available versions
 * for a given object ID. It returns an array of numbers (dates in milliseconds since 1/1/1970)
 * and object hashes which can then be used to retrieve a specific version.
 * @see {@link module:storage-versioned-objects~listVersionsByIdHash|listVersionsByIdHash}
 * @param {OneVersionedObjectTypes} obj A versioned ONE object - if it is not already an ID object
 * one will be created from it
 * @returns {Promise.<ListVersionsResult[]>} A list of objects with the hashes of the Plans that
 * created them and the hash of the specific version of the object represented by the ID-hash.
 */
module.exports.listVersionsByIdObj = async function (
    obj: OneVersionedObjectTypes
): Promise<ListVersionsResult[]> {
    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await listVersionsByIdHash(
            ObjectHelpers.calculateIdHashOfObj(obj)
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};
