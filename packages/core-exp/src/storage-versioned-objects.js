// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    OneObjectTypes,
    OneVersionedIdObjectTypes,
    OneVersionedObjectTypeNames,
    OneVersionedObjectTypes
} from './core-types.js';
import type {
    FileCreation,
    VersionedObjectResult,
    VersionMapEntry,
    VersionUpdatePolicyValues
} from './storage.js';
import type {Void} from './type-checks.js';

/**
 * This is the type of the callback function when you subscribe to "new versioned object" events
 * using {@link module:storage-versioned-object|storage-versioned-object's} function
 * `subscribeToNewObjectEvents`.
 * @typedef {function(VersionedObjectResult):?Promise<undefined>}
 */
export type NewVersionedObjectCb<T: OneVersionedObjectTypes> = ($ReadOnly<VersionedObjectResult<T>>) => Void<Promise<void>>;

/**
 * @typedef {undefined | Set<OneVersionedObjectTypeNames>}
 */
type SubscriptionsTypes = Set<OneVersionedObjectTypeNames>;

const CryptoHelpers = require('./system/crypto-helpers.js');
const MessageBus = require('./message-bus.js').create('storage-versioned-objects');
const MicrodataToIdHash = require('./microdata-to-id-hash.js');
const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageReferencesHandler = require('./storage-references-handler.js');
const ObjectUtils = require('./util/object.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const ObjectRecipes = require('./object-recipes.js');
const StorageIdHashCache = require('./storage-id-hash-cache.js');
const TypeChecks = require('./type-checks.js');
const VersionMapQuery = require('./version-map-query.js');
const VersionMapUpdater = require('./version-map-updater.js');

const clone = require('./util/clone-object.js').clone;

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isObject = TypeChecks.isObject;

/**
 * Caching this imported property saves approximately half a femtosecond each time this property is
 * accessed /s
 * @private
 * @see {@link module:storage-base-common.VERSION_UPDATES}
 * @type {VersionUpdatesEnum}
 */
const VERSION_UPDATES = StorageBaseCommon.VERSION_UPDATES;

/**
 * Each callback function comes with a different Set of ID hashes to monitor. The Sets are
 * MUTABLE, the caller can change their contents at any time.
 * @type {Map<function(VersionedObjectResult),?Set<OneVersionedObjectTypeNames>>}
 */
const subscriptions: Map<NewVersionedObjectCb<any>, SubscriptionsTypes> = new Map();

/**
 * Subscribe to "new object" events. If you want to know about new versions (new version map
 * entry) for objects that already exist subscribe to {@link module:version-map|version-map's}
 * "on update" events which fire for existing objects too if there is a version map change
 * (such as making an older version the current one again).
 *
 * In the {@link VersionedObjectResult} object given to the callback function property `status`
 * will always be "new". Property `timestamp` will always be a number since for new objects a
 * version map entry always is created.
 *
 * @param {function(VersionedObjectResult)} onNewObject A callback function to invoke whenever
 * a new versioned object was created
 * @param {Set<OneVersionedObjectTypeNames>} [types] An optional Set object with versioned ONE
 * object types for which you want notifications
 * @returns {undefined} Returns nothing
 * @throws {Error} Throws an error when the function already is in the map of subscribed functions
 */
module.exports.subscribeToNewObjectEvents = function <T: OneVersionedObjectTypes> (
    onNewObject: NewVersionedObjectCb<T>,
    types?: SubscriptionsTypes = new Set()
): void {
    // Guard against accidental overrides of an existing subscription, if you really want to you
    // have to be explicit
    if (subscriptions.has(onNewObject)) {
        throw Error('The given function is already subscribed, please unsubscribe first');
    }

    subscriptions.set(onNewObject, types);
};

/**
 * You must use the exact function that was used to subscribe in order to unsubscribe.
 * @param {function(VersionedObjectResult)} onNewObject A callback function that was
 * @returns {undefined} Returns nothing
 * @throws {Error} Throws an error when the function is not in the map of subscribed functions
 */
module.exports.unsubscribeFromNewObjectEvents = function <T: OneVersionedObjectTypes> (
    onNewObject: NewVersionedObjectCb<T>
): void {
    if (subscriptions.delete(onNewObject)) {
        return;
    }

    throw Error(
        'The given function is not subscribed for new versioned object events.' +
        ' Function: ' + onNewObject.toString()
    );
};

/**
 * @private
 * @param {VersionedObjectResult} o
 * @returns {undefined} Returns nothing
 */
const informSubscribers = function (o: VersionedObjectResult<OneVersionedObjectTypes>): void {
    // This implementation achieves two goals: a) each subscriber can have their own list of hashes,
    // b) the list can be updated by the subscriber at any time
    for (const [fn, types]: [NewVersionedObjectCb<OneVersionedObjectTypes>, SubscriptionsTypes] of subscriptions) {
        if (types.size === 0 || types.has(o.obj.type)) {
            fn(o);
        }
    }
};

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
 *
 * @param {OneVersionedObjectTypes} obj A versioned ONE object **which is cloned** to not be
 * affected if the calling code mutates the object later. This is especially important because
 * the (cloned) object (reference) is included in the result returned by this function. Cloning
 * ensures the hash data matches the object even if the original object is mutated.
 * @param {SHA256Hash} planHash The hash of the Plan this object was created with. If a Plan
 * fails we don't need the then non-existing PlanEnd object and the reverse map pointing to it
 * to be able to tell the Plan and we can roll the failed Plan back.
 * @param {VersionUpdatePolicyValues} [versionMapUpdatePolicy=1]
 * @returns {Promise<VersionedObjectResult>} Resolves with the crypto hashes of the object
 * and of the accompanying (virtual) ID- and (real) Object object. The "status" is
 * CREATION_STATUS.NEW if this particular object is new, CREATION_STATUS.EXISTS if it
 * already exists.
 */
module.exports.storeVersionedObject = async function <T: OneVersionedObjectTypes> (
    obj: T,
    planHash: SHA256Hash,
    versionMapUpdatePolicy?: VersionUpdatePolicyValues = VERSION_UPDATES.ALWAYS
): Promise<VersionedObjectResult<T>> {
    if (!isObject(obj)) {
        throw new TypeError(
            `Parameter must be an object but is "${typeof obj}", value: ${JSON.stringify(obj)}`
        );
    }

    if (!ObjectRecipes.hasRecipe(obj.type)) {
        throw new TypeError(
            `Object is not a known ONE object type: ${JSON.stringify(obj)}`
        );
    }

    if (!ObjectRecipes.isVersionedObjectType(obj.type)) {
        throw new TypeError(
            `${obj.type} is not a versioned object type: ${JSON.stringify(obj)}`
        );
    }

    // Trading (mostly memory-) efficiency for correctness: Insurance against mutation
    const clonedObj: T = clone(obj);

    // We have an extra variable to keep this outside the try/catch below because this
    // synchronous method already produces a full stacktrace if/when it throws, and we don't
    // want to add anything in that case.
    const objMicrodata: string = ObjectToMicrodata.convert(clonedObj);

    // This is the ID hash of the object, not the hash of the object. The version map that
    // stores the hashes of all versions of this object is stored using this hash as map name.
    const objId: SHA256Hash = await CryptoHelpers.createCryptoHash(
        // Flow type cast: We know we have a versioned object so we will not get undefined
        ((MicrodataToIdHash.extractIdObject(objMicrodata): any): string)
    );

    // THE MAIN STEP. If this object already exists the promise will be *rejected* with an
    // error, so subsequent "then()" steps chained to this one below are not executed. We don't
    // check for existence of the object because we subscribe to the node.js philosophy of not
    // adding a useless I/O call when we get the exact same information when we try to write to
    // it anyway. We don't tell storeUTF8Clob() to ignore EEXIST errors because when an object
    // already exists we don't want to update the version map, but we simply do nothing.
    let objFileWriteResult: FileCreation;

    try {
        objFileWriteResult = await StorageBase.storeUTF8Clob(objMicrodata);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Optional, an optimization. If we don't put it into the cache and it is queried it would
    // have to be loaded from storage and calculated. We assume that there is a significant
    // probability that when we store a versioned object its ID hash will be needed very soon,
    // for example to write reverse maps when shortly hereafter another object is written
    // referencing this one.
    StorageIdHashCache.setIdHash(objFileWriteResult.hash, objId);

    let timestamp: Void<number>;

    try {
        // The reverse and version map updates can be run in parallel.
        // noinspection JSConsecutiveCommasInArrayLiteral
        [, timestamp] = await Promise.all([
            StorageReferencesHandler.referenceObjectsHandler(clonedObj, objFileWriteResult, objId),

            // Attempt to update the version map. If this succeeds we know the map and therefore
            // previous version(s) of the object exist. The returned status is NEW or EXISTS
            // depending on values were added or not.
            VersionMapUpdater.createMapOrAppendEntry(
                objId,                       // map filename
                planHash,                    // key
                objFileWriteResult.hash,     // value
                clonedObj,                   // for version map update subscribers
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

    // 'StoredOneObjects' is a message bus channel which notifies apps of written objectResults.
    // The apps can then filter these objects, for action objects on which they want
    // to perform an action.
    // We take the objCreationResult so that the app doesn't need to recalculate the hashes if it
    // want's to use them for example as references or in getXYZ calls.
    // Example: a SwipeLeft action is stored to ONE and transferred via Chums. The Swipe app
    // of the Chum partner listens for SwipeLeft actions. If it detects one it checks if she
    // isn't the instance who wrote it in the first place and then executes it.
    MessageBus.send('StoredOneObjects', objCreationResult);

    if (objFileWriteResult.status === StorageBaseCommon.CREATION_STATUS.NEW) {
        informSubscribers(objCreationResult);
    }

    return objCreationResult;
};

/**
 * Returns the latest version of the object specified by the ID hash or the version specified by
 * the optional planHash parameter, or a rejected promise if there is no such object.
 * @param {SHA256Hash} idHash Hash of a ONE ID object
 * @param {OneVersionedObjectTypeNames} [type='*'] Optional: Any one of the type string constant
 * from ONE object recipes for a versioned object. If a type is provided the object must be of
 * this type or a `TypeError` will be thrown, if the parameter is left undefined or set to '*'
 * (the default) no type check will be performed.
 * @param {number} [index=-1] An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise<OneVersionedObjectTypes>} The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with a TypeError if it
 * is of the wrong type.
 */
module.exports.getObjectByIdHash = async function <T: OneVersionedObjectTypes> (
    idHash: SHA256Hash,
    type?: $ElementType<T, 'type'> | '*' = '*',
    index?: number = -1
): Promise<VersionedObjectResult<T>> {
    try {
        const {timestamp, hash}: VersionMapEntry = await VersionMapQuery.getNthEntry(idHash, index);

        const obj: T = await StorageUnversionedObjects.getObjectWithType(hash, type);

        return {
            obj,
            hash,
            idHash,
            status: StorageBaseCommon.CREATION_STATUS.EXISTS,
            timestamp
        };
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

const getObjectByIdHash = module.exports.getObjectByIdHash;

/**
 * Frontend for getObjectByIdHash() that accepts an ID object and calculates its crypto hash
 * before calling that function. Returns the latest version of the object specified by the
 * ID hash, or a rejected promise if there is no such object. A type string parameter like in
 * function {@link module:storage-versioned-objects.getObjectByIdHash|getObjectByIdHash} is not
 * needed because we can use the `type` property of the given object.
 * @param {OneVersionedObjectTypes} obj A versioned ONE object which is used to create its ID
 * hash. Note that it does not have to be an ID object, i.e. it can have more properties than
 * just ID properties, they will be ignored.
 * @param {number} [index=-1] An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise<VersionedObjectResult>} The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with a TypeError if it
 * is of the wrong type.
 */
module.exports.getObjectByIdObj = async function <T: OneVersionedObjectTypes> (
    obj: $ReadOnly<T | OneVersionedIdObjectTypes>,
    index?: number = -1
): Promise<VersionedObjectResult<T>> {
    const idHash: SHA256Hash = await ObjectUtils.calculateIdHashOfObj(obj);

    try {
        // The "await" enables the try/catch for the promise
        return await getObjectByIdHash(idHash, obj.type, index);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * This is a frontend to {@link module:storage-unversioned-objects.getObject|getObject} which
 * guarantees that the returned object is a *versioned* ONE object. This is useful when a
 * type system like Flow is used.
 *
 * **Note:** If you know the concrete type of the object use {@link getObjectWithType}
 * instead! The use case for `getVersionedObjectByHash` is when you expect a versioned object
 * type in general, but not any specific type.
 * @param {SHA256Hash} hash A versioned ONE object hash
 * @returns {Promise<OneVersionedObjectTypes>} Resolves with a *versioned* ONE object created
 * from the contents of the file referenced by "hash" - if possible. The promise is rejected with
 * an Error whose name property is set to "FileNotFoundError" if the object does not exist.
 */
module.exports.getVersionedObjectByHash = async function (
    hash: SHA256Hash
): Promise<OneVersionedObjectTypes> {
    let obj: OneObjectTypes;

    try {
        obj = await StorageUnversionedObjects.getObject(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (ObjectRecipes.isVersionedObjectType(obj.type)) {
        // Force a Flow type cast: We KNOW now for sure that this is a versioned ONE object
        return ((obj: any): OneVersionedObjectTypes);
    }

    throw new TypeError(`Obj. of type ${obj.type} is not a versioned object`);
};
