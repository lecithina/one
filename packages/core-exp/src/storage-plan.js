// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {LoadModule} from './module-loader.js';
import type {
    OneObjectTypes,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypes,
    PlanEndObj,
    PlanObj,
    ObjectCreationResult,
    ReferenceObj
} from './core-types.js';
import type {
    AnyObjectCreation,
    FileCreation,
    HashAndIdHash,
    ObjectCreationStatus,
    PlanOptions,
    UnversionedObjectCreation,
    VersionedObjectCreation,
    VersionMapUpdatePolicy,
    WriteStorageApi
} from './storage.js';
import type {SimpleWriteStream} from './storage-base-common.js';
import type {Null, Void} from './type-checks.js';

/**
 * The result of a "Plan" is returned in this form from the helper methods so that the PlanEnd
 * object can be included. The public API only gets to see the VersionedObjectCreation array.
 * @private
 * @typedef {Object} PlanResult
 * @property {PlanEndObj} planEnd A PlanEnd object
 * @property {Array.<AnyObjectCreation>} results
 */
type PlanResult = {|
    planEnd: PlanEndObj,
    results: Array<AnyObjectCreation>
|};

/**
 * @private
 * @typedef {Object} WritersPromises
 * @property {Array.<Promise.<AnyObjectCreation>>} objects
 * @property {Array.<Promise.<Array.<AnyObjectCreation>>>} objectsBulk
 * @property {Array.<Promise.<FileCreation>>} clobs
 * @property {Array.<Promise.<FileCreation>>} blobs
 * @property {Array.<Promise.<PlanResult>>} subPlans
 */
type WritersPromises = {|
    objects: Array<Promise<AnyObjectCreation>>,
    objectsBulk: Array<Promise<Array<AnyObjectCreation>>>,
    clobs: Array<Promise<FileCreation>>,
    blobs: Array<Promise<FileCreation>>,
    subPlans: Array<Promise<PlanResult>>
|};

/**
 * A type used in compareTwoPlanEndResults() to build two objects with the results of the
 * previous and of the re-run plan with all arrays ordered, to be able to compare the two.
 * @private
 * @typedef {Object} OrderedPlanEndProperties
 * @params {Array.<SHA256Hash>} child
 * @params {Array.<ObjectCreationResult>} object
 * @params {Array.<FileCreation>} clob
 * @params {Array.<FileCreation>} blob
 * @params {Array.<SHA256Hash>} returns
 */
type OrderedPlanEndProperties = {|
    child: Array<SHA256Hash>,
    object: Array<ObjectCreationResult>,
    clob: Array<FileCreation>,
    blob: Array<FileCreation>,
    returns: Array<SHA256Hash>
|};

/**
 * @private
 * @typedef {Object} WritersResults
 * @property {Array.<ObjectCreationResult>} objects
 * @property {Array.<Array.<ObjectCreationResult>>} objectsBulk
 * @property {Array.<FileCreation>} clobs
 * @property {Array.<FileCreation>} blobs
 * @property {Array.<SHA256Hash>} subPlans
 */
export type WritersResults = {|
    objects: Array<ObjectCreationResult>,
    objectsBulk: Array<Array<ObjectCreationResult>>,
    clobs: Array<FileCreation>,
    blobs: Array<FileCreation>,
    subPlans: Array<SHA256Hash>
|};

const CryptoHelpers = require('./system/crypto-helpers.js');
const MessageBus = require('./message-bus.js').create('storage-plan');
const ModuleLoader = require('./module-loader.js');
const StorageBase = require('./system/storage-base.js');
const ObjectRecipes = require('./object-recipes.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const PromiseHelpers = require('./promise-helpers.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageStreams = require('./system/storage-streams.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StoragePlanRollback = require('./storage-plan-rollback.js');
const StorageReferencesHandler = require('./storage-references-handler.js');
const TypeChecks = require('./type-checks.js');
const VersionMapUpdater = require('./version-map-updater.js');

const SortedStringify = require('./sorted-stringify.js');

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

// The "unfinished Plan" detection in createObjectsWithPlan() (when there already is a Plan
// object but no PlanEnd object) cannot tell whether the Plan is still running (the same Plan
// was started more than once) or if it is an abandoned and broken Plan. By keeping track of all
// currently running Plans (which will be removed as soon as their PlanEnd object has been
// written) we can
//
// 1) Return the already existing promise if an application starts the exact same Plan again
//    while the previous one is still running,
// 2) Determine whether an unfinished Plan requires a storage cleanup.
//
// The key is a string consisting of the module name and the stringified arguments, the same
// parameters that determine the Plan object's hash. We don't have the Plan hash until after it
// is saved. Stringifying the arguments has to happen anyway so we simply do that a little sooner.
const runningPlans: Map<string, Promise<PlanResult>> = new Map();

/**
 * PlanEnd objects, which are unversioned internal helper objects that mark the successful end of
 * "Plan" transactions, are stored under a fixed hash that only depends on the hash of the Plan
 * object. This is so that we can find it when we know the hash of the Plan object, but without
 * knowing the data stored inside the PlanEnd object. Since it marks the end of the Plan
 * transaction we cannot link to it from the Plan object - after all, for the transaction to
 * work the Plan object must be written before the transaction starts, and PlanEnd after
 * the transaction is over.
 * @param {SHA256Hash} planHash Hash of the Plan that the PlanEnd object belongs to.
 * @returns {Promise.<SHA256Hash>} Hash under which a PlanEnd object is stored
 */
module.exports.calculatePlanEndHash = function (planHash: SHA256Hash): Promise<SHA256Hash> {
    return CryptoHelpers.createCryptoHash(
        /*eslint-disable indent*/ // @formatter:off
        '<span itemscope itemtype="http://gecko.io/PlanEnd">' +
            '<span itemprop="plan">' + planHash + '</span>' +
        '</span>'
        /*eslint-enabled indent*/ // @formatter:on
    );
};

const calculatePlanEndHash = module.exports.calculatePlanEndHash;

/**
 * From the previous results of a Plan stored in the PlanEnd object this function recreates the
 * original {@link UnversionedObjectCreation} object originally returned by the Plan
 * function ran for this Plan as part of an array of returned (versioned an/or unversioned)
 * object creation results.
 * @private
 * @param {ObjectCreationResult} previousResult The previous result with a reference to
 * the object instead of the object itself
 * @returns {Promise.<UnversionedObjectCreation>}
 */
const createPreviousUnversionedObjectCreation = async (
    previousResult: ObjectCreationResult
): Promise<UnversionedObjectCreation<OneUnversionedObjectTypes>> => {
    let obj: OneUnversionedObjectTypes;

    try {
        // FLow type cast: We presume without check that this is an unversioned object, because
        // we got the hash from the list of unversioned results in the PlanEnd object
        obj = (
            ((
                await StorageUnversionedObjects.getObject(previousResult.reference.hash)
            ): any): OneUnversionedObjectTypes
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        obj,
        objHash: previousResult.reference.hash,
        // DIFFERENT: The object (obviously) already exists this time around
        status: StorageBaseCommon.CREATION_STATUS.EXISTS
    };
};

/**
 * From the previous results of a Plan stored in the PlanEnd object this function recreates the
 * original {@link VersionedObjectCreation} object originally returned by the Plan
 * function ran for this Plan as part of an array of returned (versioned an/or unversioned)
 * object creation results.
 * This function does that for versioned objects. Since versioned objects have a version map and
 * since running a previous Plan should probably have consequences for "versions in time",
 * usually to make the respective object the most current version, here we also update the
 * {@link VersionMapObj|VersionMap}.
 * @private
 * @param {ObjectCreationResult} previousResult The previous result with a reference to
 * the object instead of the object itself
 * @param {PlanEndObj} planEndObj
 * @param {VersionMapUpdatePolicy} versionMapPolicy
 * @returns {Promise.<VersionedObjectCreation>}
 */
const createPreviousVersionedObjectCreation = async (
    previousResult: ObjectCreationResult,
    planEndObj: PlanEndObj,
    versionMapPolicy: VersionMapUpdatePolicy
): Promise<VersionedObjectCreation<OneVersionedObjectTypes>> => {
    if (previousResult.idHash === undefined) {
        throw new Error(
            'Expecting a versioned object result, but there is no ID hash in previous ' +
            'Plan result' + JSON.stringify(previousResult)
        );
    }

    // For Flow, which assumes the "previousResult" object could be mutated by the functions we
    // call below
    const prevIdHash: SHA256Hash = previousResult.idHash;

    let obj: OneVersionedObjectTypes;

    let timestamp: Void<number> = previousResult.timestamp;

    try {
        // FLow type cast: We presume without check that this is an unversioned object, because
        // we got the hash from the list of unversioned results in the PlanEnd object
        obj = (
            ((
                await StorageVersionedObjects.getVersionedObjectByHash(previousResult.reference.hash)
            ): any): OneVersionedObjectTypes
        );

        // Returning previous Plan results should still update the version map - depending on
        // the given version map policy (default is to always update it).
        const newTimestamp: Void<number> = await VersionMapUpdater.createMapOrAppendEntry(
            prevIdHash,
            planEndObj.plan,
            previousResult.reference.hash,
            obj,   // for version map update subscribers
            StorageBaseCommon.CREATION_STATUS.EXISTS,
            (
                versionMapPolicy[ObjectRecipes.ensureVersionedObjectTypeName(previousResult.type)] ||
                versionMapPolicy['*'] ||
                VERSION_UPDATES.ALWAYS
            )
        );

        // Depending on the versionMapPolicy there may not be a new version map entry, in that
        // case we use the previous timestamp. If we add a new version map entry we use the new
        // timestamp though and don't use the stored value from the original object creation.
        timestamp = newTimestamp === undefined ?
            timestamp :
            newTimestamp;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        obj,
        objHash: previousResult.reference.hash,
        idHash: prevIdHash,
        // DIFFERENT: The object (obviously) already exists this time around
        status: StorageBaseCommon.CREATION_STATUS.EXISTS,
        timestamp
    };
};

/**
 * WE ALREADY HAVE THIS PLAN'S RESULT(S):
 * This function is used by createObjectsWithPlan() when it is found the same Plan has already been
 * executed at some point and we already have its results. It retrieves objects from storage
 * based on concrete object hashes (and not ID-object hashes), and since objects don't change
 * once written this does not need to be serialized, meaning it does not matter if write
 * operations occur in the middle of that function (it contains several asynchronous steps).
 *
 * The ONE object creation results returned to the caller by the previous Plan are stored in a
 * different format and have to be transformed back into object creation result objects.
 * @private
 * @param {PlanOptions} planOptions
 * @param {PlanEndObj} previousPlanEndObj
 * @returns {Promise.<PlanResult>} Resolves with the results of the Plan as an array of
 * VersionedObjectCreation objects plus the PlanEnd object.
 */
const getExistingPlanResult = async function (
    {
        module: moduleName,
        versionMapPolicy = {}
    }: PlanOptions,
    previousPlanEndObj: PlanEndObj
): Promise<PlanResult> {
    let results: Array<AnyObjectCreation>;

    const previousResults: Array<ObjectCreationResult> = previousPlanEndObj.object;

    try {
        results = await Promise.all(
            previousPlanEndObj.returns.map(
                (hash: SHA256Hash): Promise<AnyObjectCreation> => {
                    const previousResult: Void<ObjectCreationResult> = previousResults.find(
                        (r: ObjectCreationResult) => r.reference.hash === hash
                    );

                    if (previousResult) {
                        // Transform stored previous result into the appropriate format
                        return ObjectRecipes.isVersionedObjectType(previousResult.type) ?
                            // The 2nd and 3rd parameter are used to also update the version map
                            // if the policy says that it should be updated.
                            createPreviousVersionedObjectCreation(
                                previousResult, previousPlanEndObj, versionMapPolicy
                            ) :
                            createPreviousUnversionedObjectCreation(previousResult);
                    }

                    throw new Error(
                        `While recreating the result of Plan ${previousPlanEndObj.plan}: ` +
                        `Hash ${hash} not found in the results of the previous PlanEnd object`
                    );
                }
            )
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        planEnd: previousPlanEndObj,
        results
    };
};

/**
 * Helper function for createPlanResult() that creates a per-Plan write-storage API object for
 * ONE object creating modules to use.
 * @private
 * @param {PlanOptions} planOptions
 * @param {WritersPromises} writers
 * @param {SHA256Hash} planHash The hash of the Plan creating the objects
 * @returns {WriteStorageApi} A write storage API object with functions to write ONE objects
 * as part of a Plan
 */
const createPlanStorageApiObj = function (
    {
        versionMapPolicy = {}
    }: PlanOptions,
    writers: WritersPromises,
    planHash: SHA256Hash
): WriteStorageApi {
    const storeUnversionedObject = async function <T: OneUnversionedObjectTypes> (
        obj: T
    ): Promise<UnversionedObjectCreation<T>> {
        // Note: storeUnversionedObject() ensures the object is unversioned. Also, this
        // outside-facing API method does NOT allow the specification of a filename! This
        // is a feature reserved for writing certain internal ONE objects like system maps
        // or PlanEnd objects that are stored under a fixed hash different from the one of
        // their actual content.
        const writerPromise: Promise<UnversionedObjectCreation<T>> =
            StorageUnversionedObjects.storeUnversionedObject(obj);

        writers.objects.push(writerPromise);

        try {
            // The "await" enables the try/catch for this promise.
            return await writerPromise;
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    };

    const storeUnversionedObjects = async function <T: OneUnversionedObjectTypes> (
        objs: $ReadOnlyArray<T>
    ): Promise<Array<UnversionedObjectCreation<T>>> {
        // Note: storeUnversionedObject() ensures the object is unversioned. Also, this
        // outside-facing API method does NOT allow the specification of a filename! This
        // is a feature reserved for writing certain internal ONE objects like system maps
        // or PlanEnd objects that are stored under a fixed hash different from the one of
        // their actual content.
        const writerPromise: Promise<Array<UnversionedObjectCreation<T>>> =
            StorageBase.storeUnversionedObjects(objs);

        writers.objectsBulk.push(((writerPromise: any): Promise<Array<AnyObjectCreation>>));

        try {
            // The "await" enables the try/catch for this promise.
            return await writerPromise;
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    };

    const storeVersionedObject = async function <T: OneVersionedObjectTypes> (
        obj: T
    ): Promise<VersionedObjectCreation<T>> {
        const writerPromise: Promise<VersionedObjectCreation<T>> = StorageVersionedObjects.storeVersionedObject(
            obj,
            planHash,
            // If undefined defaults to always updating the version map
            versionMapPolicy[obj.type] || versionMapPolicy['*']
        );

        writers.objects.push(writerPromise);

        try {
            // The "await" enables the try/catch for this promise.
            return await writerPromise;
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    };

    return {
        storeUTF8Clob: async function (str: string): Promise<FileCreation> {
            const writerPromise: Promise<FileCreation> = StorageBase.storeUTF8Clob(str);

            writers.clobs.push(writerPromise);

            try {
                // The "await" enables the try/catch for this promise.
                return await writerPromise;
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }
        },
        createFileWriteStream: function (encoding?: 'base64' | 'utf8'): SimpleWriteStream {
            const stream: SimpleWriteStream = StorageStreams.createFileWriteStream(encoding);

            writers.blobs.push(stream.promise);

            return stream;
        },
        storeNodeJSReadStream: typeof StorageStreams.storeNodeJSReadStream === 'function' ?
            function (readStream: Object): Promise<FileCreation> {
                // $FlowIssue - Flow ignores the type check because it is outside this function
                const stream: Promise<FileCreation> = StorageStreams.storeNodeJSReadStream(
                    readStream
                );

                writers.blobs.push(stream);

                return stream;
            } :
            undefined,
        storeUnversionedObject,
        storeUnversionedObjects,
        storeVersionedObject,
        storeObject: function <T: OneObjectTypes> (obj: T): Promise<AnyObjectCreation> {
            return ObjectRecipes.isVersionedObjectType(obj.type) ?
                storeVersionedObject((obj: any)) :
                storeUnversionedObject((obj: any));
        },
        createSingleObjectThroughSubPlan: async function (
            planOptions: PlanOptions,
            ...args: $ReadOnlyArray<any>
        ): Promise<any> {
            const plan: Promise<PlanResult> = callPlan(planOptions, args);

            writers.subPlans.push(plan);

            let planResult: PlanResult;

            try {
                planResult = await plan;
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }

            if (planResult.results.length === 1) {
                return planResult.results[0];
            } else {
                throw Error(
                    `The Plan returned ${planResult.results.length} objects instead of 1`
                );
            }
        },
        createManyObjectsThroughSubPlan: async function (
            planOptions: PlanOptions,
            ...args: $ReadOnlyArray<any>
        ): Promise<Array<any>> {
            const plan: Promise<PlanResult> = callPlan(planOptions, args);

            writers.subPlans.push(plan);

            let planResult: PlanResult;

            try {
                planResult = await plan;
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }

            return planResult.results;
        }
    };
};

/**
 * Callback function for use with `Array.prototype.sort()`:
 *
 * 1. Return greater than 0 if a is greater than b
 * 2. Return 0 if a equals b
 * 3. Return less than 0 if a is less than b
 *
 * The array of Reference objects that points to the versioned objects created by the Plan needs
 * to be put into a predictable order. _How_ we sort does not matter as long as the result is
 * consistent. We simply create one big string from the properties. Property "idHash" of
 * {@link ObjectCreationResult} can be left out because it depends on "hash" anyway.
 * @private
 * @param {ObjectCreationResult} resA
 * @param {ObjectCreationResult} resB
 * @returns {number}
 */
const objectCreationResultCompare = function (
    resA: ObjectCreationResult,
    resB: ObjectCreationResult
): number {
    return (
        resA.reference.hash +
        resA.type +
        resA.status +
        (resA.timestamp === undefined ? '' : resA.timestamp)
    )
    .localeCompare(
        resB.reference.hash +
        resB.type +
        resB.status +
        (resB.timestamp === undefined ? '' : resB.timestamp)
    );
};

/**
 * Same as {@link objectCreationResultCompare} but for {@link PlanEnd} object properties `clob`
 * and `blob`, which are {@link FileCreation} objects.
 * @private
 * @param {FileCreation} resA
 * @param {FileCreation} resB
 * @returns {number}
 */
const fileCreationResultCompare = function (
    resA: FileCreation,
    resB: FileCreation
): number {
    return (resA.objHash + resA.status).localeCompare(resB.objHash + resB.status);
};

/**
 * Compare the Plan results stored in two PlanEnd objects and throw an Error if there is a
 * discrepancy. If the results match do nothing. This function is called when a Plan that
 * already has a PlanEnd object is forced to be run again and to produce a new result.
 *
 * **NOTE:** If this function throws an Error we have an uncertain storage state. The new
 * results were written to storage but so were the previous ones. The PlanEnd object for the
 * Plan still is the old one, the new one is prevented from being saved by the error.
 *
 * @param {PlanEndObj} prevObj The existing PlanEnd object
 * @param {PlanEndObj} newObj The newly created (and not yet stored) PlanEnd object
 * @throws {Error} Throws an error if the Plan results stored in the two PlanEnd objects differ
 */
const compareTwoPlanEndResults = function (prevObj: PlanEndObj, newObj: PlanEndObj): void {
    // To be able to compare the previous and the new results we need both sets of results to be
    // in a predictable order. All these arrays may be in a random order determined by asynchronous
    // timing.The only exception is "returns" which we assume to be an ordered array. All other
    // arrays in PlanEnd hat record which Objects were created are intended only for logging so
    // there is no need to assume any particular order. The Plan intercepts the asynchronous
    // object creation calls in the order they are made, which may be arbitrary depending on the
    // code executed by the Plan if an object creation is itself the consequence of asynchronous
    // operations.

    // Note: Array.from() clones the array, sort() then sorts in-place (mutating the cloned array)

    const prevPropsOrdered: OrderedPlanEndProperties = {
        // "child" can be simplified because there only is a single property "hash"
        child: Array.from(prevObj.child).map((ref: ReferenceObj): SHA256Hash => ref.hash).sort(),
        object: Array.from(prevObj.object).sort(objectCreationResultCompare),
        clob: Array.from(prevObj.clob).sort(fileCreationResultCompare),
        blob: Array.from(prevObj.blob).sort(fileCreationResultCompare),
        returns: prevObj.returns  // No sorting - we use the Plan module's order
    };

    const newPropsOrdered: OrderedPlanEndProperties = {
        child: Array.from(newObj.child).map((ref: ReferenceObj): SHA256Hash => ref.hash).sort(),
        object: Array.from(newObj.object).sort(objectCreationResultCompare),
        clob: Array.from(newObj.clob).sort(fileCreationResultCompare),
        blob: Array.from(newObj.blob).sort(fileCreationResultCompare),
        returns: newObj.returns  // No sorting - we use the Plan module's order
    };

    const throwError = (msg: string): void => {
        throw new Error(
            `Previous PlanEnd object different from new results for Plan ${prevObj.plan}\n\n` +
            msg +
            `\n\nOld: ${JSON.stringify(prevObj, null, 4)},` +
            `\n\nNew: ${JSON.stringify(newObj, null, 4)}`
        );
    };

    // Array length check
    ['child', 'object', 'clob', 'blob', 'returns']
    .forEach((prop: string): void => {
        if (newPropsOrdered[prop].length !== prevPropsOrdered[prop].length) {
            throwError(`Nr. of items in "${prop}" differs`);
        }
    });

    // Compare the actual values. Except for "returns" which we assume to be ordered the arrays may
    // or may not be (ordered) and that's okay. We have to order them in order to be able to
    // compare them.

    prevPropsOrdered.child.forEach(
        (hash: SHA256Hash, index: number): void => {
            if (hash !== newPropsOrdered.child[index]) {
                throwError(
                    '"[object]" item differs\n' +
                    'Previous: ' + JSON.stringify(hash, null, 4) + '\n' +
                    'New: ' + JSON.stringify(newPropsOrdered.child[index], null, 4)
                );
            }
        }
    );

    prevPropsOrdered.object.forEach(
        (prevObjCreationResult: ObjectCreationResult, index: number): void => {
            if (
                // ref.object.hash !== newPropsOrdered[prop][index].object.hash ||
                // ref.objType !== newPropsOrdered[prop][index].objType ||
                // // "id" undefined would actually be okay for this purpose but not for Flow
                // (ref.object.id || '') !== (newPropsOrdered[prop][index].object.id || '')
                prevObjCreationResult.reference.hash !== newPropsOrdered.object[index].reference.hash ||
                prevObjCreationResult.type !== newPropsOrdered.object[index].type ||
                prevObjCreationResult.idHash !== newPropsOrdered.object[index].idHash
            ) {
                throwError(
                    '"[object]" item differs\n' +
                    'Previous: ' + JSON.stringify(prevObjCreationResult, null, 4) + '\n' +
                    'New: ' + JSON.stringify(newPropsOrdered.child[index], null, 4)
                );
            }
        }
    );

    // Simple and direct: these properties are SHA-256 hashes
    ['clob', 'blob'].forEach(
        (prop: string) => {
            prevPropsOrdered[prop].forEach(
                (prevFileCreation: FileCreation, index: number): void => {
                    if (
                        (prevFileCreation.objHash !== newObj[prop].objHash) ||
                        (prevFileCreation.status !== newObj[prop].status)
                    ) {
                        throwError(
                            `"${prop}" differs\n` +
                            'Previous: ' + prevObj[prop] + '\n' +
                            'New: ' + newObj[prop]
                        );
                    }
                }
            );
        }
    );

    // This array is assumed to be ordered!
    // The returned values from the return - VersionedObjectCreation structures - are stored as
    // an array of VersionedObjectCreation objects
    prevObj.returns.forEach(
        (returnedHash: SHA256Hash, index: number): void => {
            if (returnedHash !== newObj.returns[index]) {
                throwError('"returns" differs\n' +
                    'Previous: ' + JSON.stringify(prevObj.returns) + '\n' +
                    'New: ' + JSON.stringify(newObj.returns)
                );
            }
        }
    );
};

/**
 * The promises of the various types of storage write functions intercepted by the Plan and
 * started by the Plan module/function need to be awaited and transformed into the ONE objects
 * used to store those results in the PlanEnd object.
 *
 * There are two places where this is needed:
 *
 * - when a Plan is aborted and needs to be rolled back right away, and
 * - when a Plan finished and the PlanEnd object is created.
 *
 * @private
 * @param {WritersPromises} writers
 * @returns {WritersResults}
 */
const collectWriterResults = async function (writers: WritersPromises): Promise<WritersResults> {
    try {
        // NOTE #1: The map().filter() combination is for Flow, which can only understand
        // filter(Boolean) as an existence check but nothing else
        // See Flow issue https://github.com/facebook/flow/issues/1414

        // NOTE #2: Since we don't handle the errors (we are a 3rd party only listening in to the
        // object creation) we can turn them into null (Flow won't even allow "false")
        return {

            objects: (await PromiseHelpers.settleParallel(writers.objects))
            .map((o: Error | AnyObjectCreation): Null<ObjectCreationResult> =>
                o instanceof Error ?
                    null :
                    {
                        // We want a "Reference" ONE object in here so that reverse maps from the
                        // referenced objects back to the referencing PlanEnd object (where these
                        // values are used) is created. This makes it easy to answer the question
                        // for any given versioned ONE object "Which Plan(s) created this object?"
                        reference: {
                            type: 'Reference',
                            hash: o.objHash
                        },
                        type: o.obj.type,
                        status: o.status,
                        idHash: o.idHash,
                        timestamp: o.timestamp
                    }
            )
            .filter(Boolean),

            objectsBulk: (await PromiseHelpers.settleParallel(writers.objectsBulk))
            .map((o: Error | Array<AnyObjectCreation>): Null<Array<ObjectCreationResult>> =>
                o instanceof Error ?
                    null :
                    o.map((s) => ({
                        // We want a "Reference" ONE object in here so that reverse maps from the
                        // referenced objects back to the referencing PlanEnd object (where these
                        // values are used) is created. This makes it easy to answer the question
                        // for any given versioned ONE object "Which Plan(s) created this object?"
                        reference: {
                            type: 'Reference',
                            hash: s.objHash
                        },
                        type: s.obj.type,
                        status: s.status,
                        idHash: s.idHash,
                        timestamp: s.timestamp
                    }))
            )
            .filter(Boolean),

            clobs: (await PromiseHelpers.settleParallel(writers.clobs))
            .map((o: Error | FileCreation): Null<FileCreation> => o instanceof Error ? null : o)
            .filter(Boolean),

            blobs: (await PromiseHelpers.settleParallel(writers.blobs))
            .map((o: Error | FileCreation): Null<FileCreation> => o instanceof Error ? null : o)
            .filter(Boolean),

            // If their promise didn't reject those Plans are finished and they have a PlanEnd
            // object with the collected results in storage. That's why all we need is the Plan
            // hash, anything else can be obtained from the Plan and PlanEnd object of the
            // respective sub-Plan. Plan-rollback can simply use recursion.
            subPlans: (await PromiseHelpers.settleParallel(writers.subPlans))
            .map((o: Error | PlanResult): Null<SHA256Hash> => o instanceof Error ? null : o.planEnd.plan)
            .filter(Boolean)
        };
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Inner function used by createObjectsWithPlan() when it is found the same Plan has already been
 * executed at some point and we already have its results. The called module may be asynchronous
 * and return a promise, or synchronous and return an array of objects right away. The return type
 * allows for the possibility of *not* letting the entire promise reject if there is an error,
 * but instead to resolve normally and return any errors individually. It is up to the module
 * called to create the objects what to implement: It can reject or it can return Error objects (to
 * its parent too). The use case for returning Error objects is when there are lots of results,
 * instead of doing nothing if one or some of them fail you can still continue to work with the
 * ones that worked. An example is when you try to synchronize files or emails stored on an IMAP
 * server and only some of thousands of files fail. In such a case you probably don't want to just
 * throw away thousands of successful sync results and instead use what you've got, and next time
 * get only the files that failed.
 * @private
 * @param {PlanOptions} planOptions
 * @param {SHA256Hash} planHash The SHA-256 of the Plan object for this Plan.
 * @param {number} planStartTime The (millisecond) timestamp the Plan was started.
 * @param {Array.<*>} args Arguments for the object-creation function of the given module.
 * @param {PlanEndObj} [previousPlanEndObj] If this is a forced re-run of the Plan we get the
 * previous PlanEnd object to compare the new results with. If there is a discrepancy between
 * previous and new results an error is thrown: Storage may now be in an inconsistent state as
 * far as the PlanEnd object containing all hashes of all objects created by the Plan is concerned.
 * The previous PlanEnd object has been replaced but the new one's results differ, but the old
 * results are still in storage, there version map key entries pointing to the Plan.
 * @returns {Promise.<PlanResult>} Resolves with the results of the Plan as an array of
 * VersionedObjectCreation objects plus the PlanEnd object.
 */
const createPlanResult = async function (
    planOptions: PlanOptions,
    planHash: SHA256Hash,
    planStartTime: number,
    args: $ReadOnlyArray<any>,
    previousPlanEndObj?: PlanEndObj
): Promise<PlanResult> {
    // Containers to collect all promises for the respective object type writers created by the
    // module. To be used when creating the PlanEnd object at the end of the Plan.
    const writers: WritersPromises = {
        objects: [],
        objectsBulk: [],
        clobs: [],
        blobs: [],
        subPlans: []
    };

    // Function given to the module which it can use to store objects. It lets us keep track of all
    // object creation actions of the module.
    const writeStorageApi: WriteStorageApi = createPlanStorageApiObj(
        planOptions, writers, planHash
    );

    // Synchronous, modules are be pre-loaded. This happened below at the beginning of
    // createObjectsWithPlan().
    const moduleExports: Object = ModuleLoader.requireModule(planOptions.module);

    if (typeof moduleExports.createObjects !== 'function') {
        throw new Error(`Module ${planOptions.module} has no createObjects() function`);
    }

    // THE MAIN WORK-FUNCTION - This is where the actual work of creating one or more ONE
    // objects occurs. NOTE: The createObjects function may return a promise or a value.
    // The function may create more objects (including versioned ones) than it returns! Example:
    // When creating Email objects you may also want to create missing Person objects, but only
    // the Email objects matter to the function that called the Email-objects creating Plan and
    // it would have to filter the results in an extra step.
    // Note: Duplicates are allowed, we only check that all returns are versioned ONE objects.
    const objectCreatingPromise: Promise<Array<AnyObjectCreation>> = moduleExports.createObjects(
        writeStorageApi, ...args
    );

    let returnedObjResults: Array<AnyObjectCreation>;

    // This returns the promise if there is no timeout
    // NOTE: A timeout does not cancel the object creating function! It merely returns the
    // rejection from the timeout instead of waiting for the result of the original promise.
    try {
        returnedObjResults = await PromiseHelpers.timeout(
            planOptions.timeout,
            objectCreatingPromise,
            `Plan ${planHash} (module ${planOptions.module}) timed out`
        );
    } catch (err) {
        // PLAN ABORTED (either timeout or a rejected Plan promise)

        // Rollback the Plan by removing everything it wrote (incl. the Plan object). If this
        // was a timeout the rollback needs to wait for the object creating function to fulfill
        // or reject its promise - the timeout did not cancel that function!

        // That's why we have to make sure the object creating function is finished: If there
        // was a timeout the function is still running! We cannot cancel running (or scheduled
        // to run through an event) functions from other functions. When this is over we know
        // the writers will all have finished and we don't miss anything that needs to be
        // considered in the rolling back of the Plan.

        // The await only is for synchronization, right here we don't care about the result
        try {
            await objectCreatingPromise;
        } catch (ignore) {
            // ...
        }

        await StoragePlanRollback.rollback(
            planHash,
            await collectWriterResults(writers)
        );

        err.stack += (new Error()).stack;
        throw err;
    }

    returnedObjResults = Array.isArray(returnedObjResults) ?
        returnedObjResults :
        [returnedObjResults];

    // A quick and _incomplete_ check for presence of the key properties should suffice. This is
    // not meant to protect against malice, but against errors of module developers. We don't
    // even check the hashes with type-checks.js's isHash function because all we check is if it is
    // there, if this looks like a(n) (Un)VersionedObjectCreation return type.
    const everyResultIsOkay: boolean = returnedObjResults.every(
        (result: AnyObjectCreation): boolean =>
            typeof result === 'object' && result !== null &&
            typeof result.obj === 'object' && result.obj !== null &&
            typeof result.objHash === 'string' &&
            typeof result.status === 'string'
    );

    if (!everyResultIsOkay) {
        throw new TypeError(
            `Result of Plan ${planHash} not of type Array<AnyObjectCreation>, ` +
            'Plan result: ' + JSON.stringify(returnedObjResults, null, 4)
        );
    }

    let writerResults: WritersResults;

    try {
        writerResults = await collectWriterResults(writers);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const planEndObj: PlanEndObj = {
        type: 'PlanEnd',
        plan: planHash,
        startTime: planStartTime,
        endTime: Date.now(),
        // NOTE: The order of asynchronously created results may vary. These arrays are all
        // unsorted, the ONE to-microdata converter will sort the resulting subset of microdata
        // <span> tags for the given property, which may differ from the order here in the
        // arrays (which we cannot rely on).
        child: writerResults.subPlans.map((child: SHA256Hash): ReferenceObj => ({
            type: 'Reference',
            hash: child
        })),
        object: writerResults.objects,
        clob: writerResults.clobs,
        blob: writerResults.blobs,
        // This is a set less or equal than the objHashes of "object" above - but the Plan
        // module does not have to return all object creation results of all objects it
        // creates. It may just return a top level "root" object and not child objects
        // underneath, for example.
        // We save the actual results in order to be able to recreate what the Plan module
        // originally returned. We only needs to remember the hashes because it lets us find the
        // full returned object creation result from the "object" array" which lists _all_
        // object creations performed by the Plan module.
        // NOTE: We assume that unlike the collected results above the order of the results
        // actually returned by the object-creating function matters. This property has
        // "list:'orderedByApp'" set in the PlanEnd recipe (i.e. it is ordered).
        returns: returnedObjResults.map(
            (o: AnyObjectCreation): SHA256Hash => o.objHash
        )
    };

    // This happens when "force:true" is set and a Plan that already has a PlanEnd object is
    // forced to execute its code again.
    if (previousPlanEndObj !== undefined) {
        // Throws an Error if the results stored in the two PlanEnd objects differ (checks
        // the number of items in each category and the hash values).
        // SEQUENCE MATTERS (for the error messages): PREVIOUS OBJECT FIRST
        // NOTE that if an Error is thrown it prevents the new PlanEnd object from being saved
        // (What would we do with the old one? There is no good answer, the developer messed up
        // and has to sort this out, code can't.)
        compareTwoPlanEndResults(previousPlanEndObj, planEndObj);
    }

    // Keep this synchronous call out of the try/catch for the asynchronous function calls
    const planEndObjMicrodata: string = ObjectToMicrodata.convert(planEndObj);

    try {
        // PlanEnd objects are stored under a fixed hash depending only on the Plan hash
        const planEndHash: SHA256Hash = await calculatePlanEndHash(planHash);

        // Create the PlanEnd object to mark the end of the Plan (transaction). We already have the
        // object and we don't need the details of the result of storing it apart from if it
        // succeeded or not, which we get for free because in case of failure an error is thrown.
        // The PlanEnd object is stored under a fixed hash that only depends on the Plan hash but
        // not the contents.
        const status: ObjectCreationStatus = await StorageBase.writeUTF8TextFile(
            planEndObjMicrodata, planEndHash
        );

        // Since the PlanEnd object contains Reference objects we need to call the handler that
        // writes or updates the reverse maps for the target objects to point to the PlanEnd object,
        // something the regular object storing functions for both versioned and unversioned objects
        // does too but not the low-level storage function that we used above.
        await StorageReferencesHandler.referenceObjectsHandler(
            planEndObj,
            {
                objHash: planEndHash,
                status
            }
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        planEnd: planEndObj,
        results: returnedObjResults
    };
};

/**
 * Internal Plan creation function that returns the PlanEnd object and the results of only the
 * versioned objects that were created. There are two public API Plan-creating functions that
 * extract exactly one or many (array) VersionedObjectCreation objects from the PlanEnd object
 * and return it. Internally we can use the full PlanEnd object's multitude of details about the
 * Plan.
 * @private
 * @param {PlanOptions} planOptions
 * @param {string} sArgs sorted-stringified version of the arguments
 * @param {Array.<*>} args
 * @returns {Promise.<PlanResult>} Resolves with the results of the Plan as an array of
 * VersionedObjectCreation objects plus the PlanEnd object.
 */
const createObjectsWithPlan = async function (
    planOptions: PlanOptions,
    sArgs: string,
    args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectCreation". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<PlanResult> {
    // Make a note of the time Plan execution starts. If a new Plan is created this will be
    // written into the PlanEnd object.
    const planStartTime: number = Date.now();

    let moduleLoader: LoadModule;

    try {
        // The module-loading is "serialized" just in case - unsure if it's actually necessary, but
        // it does not hurt. The result of this first phase is the Plan object and it's hash.
        moduleLoader = await ModuleLoader.load(planOptions.module);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const planObj: PlanObj = {
        type: 'Plan',
        // The native JSON.stringify()" results for unordered types like Object depends
        // on insertion order, so the same object can result in different strings. It
        // doesn't even convert Map and Set objects at all, they would just end up as '{}'.
        // Therefore we need a different method, which a) is deterministic (creates the
        // exact same JSON for similar objects that only differ in property insertion
        // order), and b) also handles Map and Set objects.
        parameters: sArgs,
        // Modules loaded from ONE storage will have both name and hash, system modules and
        // core ONE library modules will only have a name and no code hash.
        moduleName: moduleLoader.name,
        // The hash points to a Module object that points to the source code. There is a
        // separate entry for the main module so that we know what the entry point was.
        // THIS IS ONLY SET if the Plan-module is a versioned ONE module. Core ONE library
        // modules like "lib/identity.js" don't have a hash because they are not in ONE storage.
        moduleHash: moduleLoader.hash !== undefined && moduleLoader.idHash !== undefined ?
            {
                type: 'Reference',
                hash: moduleLoader.hash
            } :
            undefined,
        // The dependencies need to be saved for two reasons: A) To include *all*
        // code in the Plan(-hash), not just the main module, and B) to be able to
        // replay the Plan using the exact same code, since code modules could have been
        // updated. When this is turned into microdata "dependency" entries are
        // automatically sorted after having been turned into microdata sub-strings, since
        // this property is declared with "list:'orderedByONE'". This ensures that a random change
        // in sequence still leads to the same crypto-hash of the Plan object. So there is no
        // need to sort here.
        // A) Versioned code modules in ONE storage: these are hashes pointing to "Module"
        // objects which point to code identified by a hash.
        moduleDependency: moduleLoader.moduleDependencies.map(
            (o: HashAndIdHash) => ({
                type: 'Reference',
                hash: o.hash
            })
        ),
        // B) All other dependencies for which we only have a name, which may be a 3rd party
        // npm package but also a ONE core library module.
        namedDependency: moduleLoader.namedDependencies
    };

    let storePlan: UnversionedObjectCreation<PlanObj>;

    try {
        // If the Plan object already exists the "status" property of the creation result will be
        // StorageUnversionedObjects.CREATION_STATUS.EXISTS, meaning the exact same Plan already
        // ran.
        storePlan = await StorageUnversionedObjects.storeUnversionedObject(planObj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (storePlan.status === StorageBaseCommon.CREATION_STATUS.EXISTS) {
        // At this point the exact same Plan either
        //  - Already ran and we can simply return the previous results (unless `force` is true),
        //  - Already ran but didn't finish successfully.
        // We find out if it finished by trying to load the Plan's matching PlanEnd object.

        const planEndHash: SHA256Hash = await calculatePlanEndHash(storePlan.objHash);

        let planEndObj: PlanEndObj;

        try {
            // This is (a) - If the promise resolves with a PlanEnd object this Plan was already
            // ran and is finished.
            planEndObj = await StorageUnversionedObjects.getObjectWithType(
                planEndHash, 'PlanEnd'
            );
        } catch (err) {
            if (err.name === 'FileNotFoundError') {
                // Plans that are still running don't end up here, they are prevented by the
                // code in callPlan() which returns the promise of the already running Plan to
                // the caller.
                throw new Error(
                    `Found aborted Plan ${storePlan.objHash} (no corresponding PlanEnd object)`
                );
            } else {
                err.stack += (new Error()).stack;
                throw err;
            }
        }

        // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
        MessageBus.send(
            'debug',
            planOptions.force === true ?
                'Force-Run Plan [' :
                'Get existing Plan from [' +
                planOptions.module + '] ' + sArgs.substr(0, 420)
        );

        // We found a PlanEnd object, because if not an Error would be thrown; "force:true" is
        // useless if a Plan has no previous PlanEnd object.

        try {
            // The "await" statements enable the try/catch for these promises
            return planOptions.force === true ?

                // We already have previous results but force=true tells us to re-run the Plan.
                // Including the PlanEnd object as last parameter tells the function to compare
                // the new PlanEnd object with the previous one before saving it. It will throw
                // an error if there is any difference.
                await createPlanResult(
                    planOptions, storePlan.objHash, planStartTime, args, planEndObj
                ) :

                await getExistingPlanResult(planOptions, planEndObj);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    } else {
        MessageBus.send(
            'debug',
            'Run Plan [' + planOptions.module + '] ' + sArgs.substr(0, 420)
        );

        // status is StorageUnversionedObjects.CREATION_STATUS.NEW - This particular Plan does not
        // exist yet and needs to be run.
        try {
            // The "await" enables the try/catch for this promise.
            return await createPlanResult(
                planOptions, storePlan.objHash, planStartTime, args
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    }
};

/**
 * @private
 * @param {PlanOptions} planOptions
 * @param {*} args Arguments for the createObjects() function of the module.
 * @returns {Promise.<PlanResult>} Resolves with the results of the Plan and the PlanEnd object
 */
const callPlan = async function (
    planOptions: PlanOptions,
    args: $ReadOnlyArray<any>
): Promise<PlanResult> {
    if (!isObject(planOptions)) {
        throw new TypeError('Mandatory paremeter "planOptions" (object) is missing');
    }

    // If there is a version map policy it must be an object. The keys must be valid (known) ONE
    // object types or '*' for a default policy.
    if (
        planOptions.versionMapPolicy !== undefined &&
        (
            !isObject(planOptions.versionMapPolicy) ||
            Object.keys(planOptions.versionMapPolicy).some(
                (key: string) => key !== '*' && !ObjectRecipes.hasRecipe(key)
            )
        )
    ) {
        throw new TypeError(
            'Invalid version map policy ' + JSON.stringify(planOptions.versionMapPolicy) + '.\n' +
            'The version map policy parameter must be an object. The keys must be valid (known)' +
            'ONE object types or "*" for a default policy.'
        );
    }

    // This is for the "parameters" property of the Plan object. Since we won't have the Plan
    // hash until it was written we simply use the two variables that fully determine the Plan
    // hash by themselves: the name of the module and the sorted-stringified parameters. In
    // order to avoid stringifying the arguments twice we simply pass them through to the actual
    // Plan-creating function.
    const sArgs: string = SortedStringify.stringify(args);

    // This does not consider different versions of modules. It does not need to since this is
    // about Plans running right now. They will all get the same modules, and if module version
    // information becomes part of the Plan creation we only need to add the parameter, not the
    // actual versions (hashes of code modules) because again all Plan creations running in
    // parallel will get the same modules if they provide the same arguments. This would only
    // change over time, for example if module version is "Latest" and modules get updated.
    const stringPlanId = `[${planOptions.module}](${sArgs})`;

    const running: Void<Promise<PlanResult>> = runningPlans.get(stringPlanId);

    if (running instanceof Promise) {
        MessageBus.send(
            'alert',
            'Same Plan is in progress: [' + planOptions.module + '](' + sArgs.substr(0, 420) + ']'
        );

        return running;
    }

    const planPromise: Promise<PlanResult> = createObjectsWithPlan(planOptions, sArgs, args);

    runningPlans.set(stringPlanId, planPromise);

    let planResult: PlanResult;

    try {
        // NOTE: NO "return" FROM THE try/catch because of the "finally"
        planResult = await planPromise;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    } finally {
        runningPlans.delete(stringPlanId);
    }

    return planResult;
};

/**
 * Plan does not exist:
 *   - Execute the code which saves objects using the Storage Write API provided by the Plan, and
 *     + Object does not exist: Create the object (which may be a completely new object or a new
 *       version of an existing one) and return the object
 *     + Object already exists: return the existing object.
 *
 * Plan, PlanEnd (and the objects it created) already exist:
 *   - Return the existing objects
 *
 * Plan exists but PlanEnd does not (object status unknown):
 *   - The Plan either is still being executed, in which case the promise for this currently
 *     running Plan is returned, or it was aborted before finishing, in which case we
 *     + Return a rejected promise with an Error.
 *
 * **Important:** If the code might create different objects even for the exact same arguments
 * because it is not a "pure function", meaning its return value depends on more than just its
 * arguments, additional "dummy" parameters must be added, even if they remain unused. This is
 * to ensure a different Plan object is created. For example, if the code and the arguments say
 * "retrieve all new messages from an IMAP server" one could include a timestamp dummy
 * parameter. Without it the exact same Plan object as the last time this was run is created -
 * which would lead ONE to deliver the result from last time and not even run the code. ONE does
 * not know about implicit dependencies that are not made visible in the interface (the
 * arguments to the object creation function).
 *
 * @param {PlanOptions} planOptions
 * @param {...*} args Arguments for the createObjects() function of the module. NOTE: The arguments
 * are JSON.stringified, and the string identifies the Plan object. This has two implications:
 * For one, only structures that can be stringified can be used in the parameter list, so the ES
 * 2016 types Map and Set are out, and so are objects with cycles. Second, since Javascript
 * iterates - and therefore stringifies - unordered objects like those of type Object in
 * insertion order, two actually equal objects' JSON representation may differ if the properties
 * where inserted in a different order, which would lead to the creation of a new Plan object
 * instead of finding a previous one. Another thing to keep in mind is that Plan creation
 * assumes "pure functions", meaning the same input always produces the same output (the same
 * ONE object). If the object created by the code depends on parameters not reflected in the
 * parameter list the same Plan object may be created when it should be different ones. This
 * leads to subsequent Plans not being run, because if a Plan already exists and has a result
 * that result is returned without running the code. If object creation depends on external
 * state include dummy parameters, a timestamp for example. Even if they are not used by the
 * code, since they are included in the Plan object they will lead to creation of a new Plan.
 * @returns {Promise.<Array.<AnyObjectCreation>>} Resolves with the results of the Plan as an array
 * of {@link VersionedObjectCreation} or {@link UnversionedObjectCreation} objects.
 */
module.exports.createManyObjects = async function (
    planOptions: PlanOptions,
    ...args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectCreation". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<Array<any>> {
    let planResult: PlanResult;

    try {
        planResult = await callPlan(planOptions, args);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Throw away the PlanEnd object which is there for internal uses.
    return planResult.results;
};

/**
 * This function is a frontend for
 * {@link module:storage-plan.createManyObjects|createManyObjects}
 * which checks that there really is exactly one {@link VersionedObjectCreation} and returns
 * that object. For a full description
 * @see {@link module:storage-plan.createManyObjects|createManyObjects}
 * @param {PlanOptions} planOptions
 * @param {...*} args Arguments for the createObjects() function of the module. NOTE: The arguments
 * are JSON.stringified, and the string identifies the Plan object. This has two implications:
 * For one, only structures that can be stringified can be used in the parameter list, so the ES
 * 2016 types Map and Set are out, and so are objects with cycles. Second, since Javascript
 * iterates - and therefore stringifies - unordered objects like those of type Object in
 * insertion order, two actually equal objects' JSON representation may differ if the properties
 * where inserted in a different order, which would lead to the creation of a new Plan object
 * instead of finding a previous one. Another thing to keep in mind is that Plan creation
 * assumes "pure functions", meaning the same input always produces the same output (the same
 * ONE object). If the object created by the code depends on parameters not reflected in the
 * parameter list the same Plan object may be created when it should be different ones. This
 * leads to subsequent Plans not being run, because if a Plan already exists and has a result
 * that result is returned without running the code. If object creation depends on external
 * state include dummy parameters, a timestamp for example. Even if they are not used by the
 * code, since they are included in the Plan object they will lead to creation of a new Plan.
 * @returns {Promise.<AnyObjectCreation>} Resolves with the results of the Plan as a single
 * {@link VersionedObjectCreation} or {@link UnversionedObjectCreation} object.
 */
module.exports.createSingleObject = async function (
    planOptions: PlanOptions,
    ...args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectCreation". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type.
): Promise<any> {
    let planResult: PlanResult;

    try {
        planResult = await callPlan(planOptions, args);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (planResult.results.length === 1) {
        // Throw away the PlanEnd object which is there for internal uses.
        return planResult.results[0];
    } else {
        throw Error(
            `The Plan returned ${planResult.results.length} objects instead of exactly one.`
        );
    }
};
