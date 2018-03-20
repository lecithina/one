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
} from './object-recipes';
import type {
    FileCreation,
    FileCreationStatus,
    HashAndIdHash,
    VersionedObjectCreation,
    VersionUpdatePolicyValues
} from './storage';
import type {Void} from './type-checks';

/**
 * @typedef {function(VersionedObjectCreation)}
 */
type subscriptionsCb = (VersionedObjectCreation<*>) => void;

/**
 * @typedef {undefined | Set.<OneVersionedObjectTypeNames>}
 */
type subscriptionsTypes = Void<Set<OneVersionedObjectTypeNames>>;

const MessageBus = require('./message-bus.js').create('storage-versioned-objects');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageReferencesHandler = require('./storage-references-handler.js');
const VersionMapQuery = require('./version-map-query.js');
const VersionMapUpdater = require('./version-map-updater.js');
const ObjectHelpers = require('./object-helpers.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const ObjectRecipes = require('./object-recipes.js');
const PromiseHelpers = require('./promise-helpers.js');
const TypeChecks = require('./type-checks.js');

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
 * @type {Map.<function(VersionedObjectCreation),?Set.<OneVersionedObjectTypeNames>>}
 */
const subscriptions: Map<subscriptionsCb, subscriptionsTypes> = new Map();

/**
 * Subscribe to "new object" events. If you want to know about new versions (new version map
 * entry) for objects that already exist subscribe to {@link module:version-map|version-map's}
 * "on update" events which fire for existing objects too if there is a version map change
 * (such as making an older version the current one again).
 *
 * In the {@link VersionedObjectCreation} object given to the callback function property `status`
 * will always be "new". Property `timestamp` will always be a number since for new objects a
 * version map entry always is created.
 *
 * @param {function(VersionedObjectCreation)} onNewObject A callback function to invoke whenever
 * a new versioned object was created
 * @param {Set.<OneVersionedObjectTypeNames>} [types] An optional Set object with versioned ONE
 * object types for which you want notifications
 * @returns {undefined} Returns nothing
 * @throws {Error} Throws an error when the function already is in the map of subscribed functions
 */
module.exports.subscribeToNewObjectEvents = function (
    onNewObject: (VersionedObjectCreation<*>) => void,
    types?: Set<OneVersionedObjectTypeNames>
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
 * @param {function(VersionedObjectCreation)} onNewObject A callback function that was
 * @returns {undefined} Returns nothing
 * @throws {Error} Throws an error when the function is not in the map of subscribed functions
 */
module.exports.unsubscribeFromNewObjectEvents = function (
    onNewObject: (VersionedObjectCreation<*>) => void
): void {
    if (subscriptions.delete(onNewObject)) {
        return;
    }

    throw Error('The given function is not subscribed');
};

/**
 * @private
 * @param {OneObjectTypes} obj
 * @param {SHA256Hash} objHash
 * @param {SHA256Hash} idHash
 * @param {FileCreationStatus} status  Always "new" since we only inform about new objects
 * @param {number=} timestamp  Always a number, actually
 * @returns {undefined} Returns nothing
 */
const informSubscribers = function (
    obj: OneVersionedObjectTypes,
    objHash: SHA256Hash,
    idHash: SHA256Hash,
    status: FileCreationStatus,
    timestamp: Void<number>
): void {
    // This implementation achieves two goals: a) each subscriber can have their own list of hashes,
    // b) the list can be updated by the subscriber at any time
    for (const [fn, types]: [subscriptionsCb, subscriptionsTypes] of subscriptions.entries()) {
        if (!(types instanceof Set) || types.has(obj.type)) {
            fn({
                obj,
                objHash,
                idHash,
                status,
                timestamp
            });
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
 * @returns {Promise.<VersionedObjectCreation>} Resolves with the crypto hashes of the object
 * and of the accompanying (virtual) ID- and (real) Object object. The "status" is
 * CREATION_STATUS.NEW if this particular object is new, CREATION_STATUS.EXISTS if it
 * already exists.
 */
module.exports.storeVersionedObject = async function <T: OneVersionedObjectTypes> (
    obj: T,
    planHash: SHA256Hash,
    versionMapUpdatePolicy?: VersionUpdatePolicyValues = VERSION_UPDATES.ALWAYS
): Promise<VersionedObjectCreation<T>> {
    if (!isObject(obj)) {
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

    // Note #1: This is the ID hash of the object, not the hash of the object. They are equal if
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
    let objFileWriteResult: FileCreation;

    let timestamp: Void<number>;

    try {
        objFileWriteResult = await StorageBaseCommon.storeUTF8Clob(objMicrodata);

        // The reverse and version map update promises can be run in parallel.
        [, timestamp] = await Promise.all([
            StorageReferencesHandler.referenceObjectsHandler(
                obj, objFileWriteResult, objId
            ),

            // Attempt to update the version map. If this succeeds we know the map and therefore
            // previous version(s) of the object exist. The returned status is NEW or EXISTS
            // depending on values were added or not.
            VersionMapUpdater.createMapOrAppendEntry(
                objId,                       // map filename
                planHash,                    // key
                objFileWriteResult.objHash,  // value
                obj,                         // for version map update subscribers
                objFileWriteResult.status,   // 'NEW' or 'EXISTS'
                versionMapUpdatePolicy
            )
        ]);
    } catch (err) {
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

    if (objFileWriteResult.status === StorageBaseCommon.CREATION_STATUS.NEW) {
        informSubscribers(
            obj,
            objFileWriteResult.objHash,
            objId,
            objFileWriteResult.status,
            timestamp
        );
    }

    return {
        obj,
        idHash: objId,
        objHash: objFileWriteResult.objHash,
        status: objFileWriteResult.status,
        timestamp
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
 * @param {number} index A zero-based integer index (0, 1,...) in the version map from which the
 * object should be returned. If the index is <i>negative</i> the count starts at the end of the
 * list of versions. For example, to get the latest entry you can use an index of -1, -2 for the
 * last but one, etc. If no index is provided the latest version will be returned, equivalent to
 * an index of -1.
 * @returns {Promise.<OneVersionedObjectTypes>} The promise is rejected with
 * StorageBaseCommon.FileNotFoundError if the object does not exist, or with a TypeError if it
 * is of the wrong type.
 */
const serializedFindVersionedObjByIdHash = async function <T: OneVersionedObjectTypes> (
    idHash: SHA256Hash,
    type: OneVersionedObjectTypeNames,
    index: number
): Promise<T> {
    try {
        const objHash: SHA256Hash = await VersionMapQuery.getNthHash(idHash, index);

        // The silly-looking "await" enables the try/catch for the promise
        return await StorageUnversionedObjects.getObjectWithType(objHash, type);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Returns the latest version of the object specified by the ID hash or the version specified by
 * the optional planHash parameter, or a rejected promise if there is no such object.
 * @param {SHA256Hash} objId Hash of a ONE ID object
 * @param {OneVersionedObjectTypeNames} type Any one of the type string constant from ONE object
 * recipes for a versioned object
 * @param {number} [index=-1] An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is <i>negative</i> the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise.<OneVersionedObjectTypes>} The promise is rejected with
 * StorageBaseCommon.FileNotFoundError if the object does not exist, or with a TypeError if it
 * is of the wrong type.
 */
module.exports.getObjectByIdHash = async function <T: OneVersionedObjectTypes> (
    objId: SHA256Hash,
    type: $ElementType<T, 'type'>,
    index?: number = -1
): Promise<T> {
    // There is exactly one storage module for the app so using a static string for the
    // serialization ID works fine - we want ALL requests of the app to this function to be
    // serialized.
    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await PromiseHelpers.serializeWithType(
            'Storage.versioned-objects',
            (): Promise<T> => serializedFindVersionedObjByIdHash(objId, type, index)
        );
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
 * from which the object should be returned. If the index is <i>negative</i> the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise.<OneVersionedObjectTypes>} The promise is rejected with
 * StorageBaseCommon.FileNotFoundError if the object does not exist, or with a TypeError if it
 * is of the wrong type.
 */
module.exports.getObjectByIdObj =
    async function <T: OneVersionedObjectTypes | OneVersionedIdObjectTypes> (
        obj: T,
        index?: number = -1
    ): Promise<T> {
        const idHash: SHA256Hash = ObjectHelpers.calculateIdHashOfObj(obj);

        try {
            // The silly-looking "await" enables the try/catch for the promise
            return await getObjectByIdHash(idHash, obj.type, index);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    };

/**
 * This function does what
 * {@link module:storage-versioned-objects.getObjectByIdObj|getObjectByIdObj} does without the
 * step of actually loading the object. Instead, the intermediate steps information is returned:
 * The ID hash of the given ID object as well as the hash of the concrete object, which if no
 * <i>index</i> number is given specifying which version to pick will be the hash of the latest
 * version of the given ID object.
 * @param {OneVersionedObjectTypes} obj A versioned ONE object which is used to create its ID
 * hash. Note that it does not have to be an ID object, i.e. it can have more properties than
 * just ID properties, they will be ignored.
 * @param {number} [index=-1] An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is <i>negative</i> the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise.<HashAndIdHash>} Returns hash and ID hash. The promise is rejected with
 * StorageBaseCommon.FileNotFoundError if the object does not exist.
 */
module.exports.getHashAndIdHashByIdObj = async function (
    obj: OneVersionedObjectTypes | OneVersionedIdObjectTypes,
    index?: number = -1
): Promise<HashAndIdHash> {
    const idHash: SHA256Hash = ObjectHelpers.calculateIdHashOfObj(obj);

    try {
        const objHash: SHA256Hash = await VersionMapQuery.getNthHash(idHash, index);

        return {
            hash: objHash,
            idHash
        };
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * This is a frontend to {@link module:storage-unversioned-objects.getObject|getObject} which
 * guarantees that the returned object is a <i>versioned</i> ONE object. This is useful when a
 * type system like Flow is used.
 *
 * <b>Note:</b> If you know the concrete type of the object use {@link getObjectWithType}
 * instead! The use case for `getVersionedObjectByHash` is when you expect a versioned object
 * type in general, but not any specific type.
 * @param {SHA256Hash} hash A versioned ONE object hash
 * @returns {Promise.<OneVersionedObjectTypes>} Resolves with a <i>versioned</i> ONE object created
 * from the contents of the file referenced by "hash" - if possible. The promise is rejected with
 * StorageBaseCommon.FileNotFoundError if the object does not exist.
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
    } else {
        throw new TypeError(`Obj. of type ${obj.type} is not a versioned object`);
    }
};
