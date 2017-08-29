// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {LoadModuleResult} from './module-loader';
import type {
    BlobCreationResultObj,
    ClobCreationResultObj,
    OneObjectTypes,
    OneVersionedObjectTypes,
    PlanEndObj,
    PlanObj,
    SHA256Hash,
    UnversionedCreationResultObj,
    VersionedCreationResultObj
} from './object-recipes';
import type {
    FileCreationResult,
    ObjectCreationStatus,
    PlanOptions,
    UnversionedObjectCreationResult,
    VersionedObjectCreationResult,
    VersionMapUpdatePolicy,
    WriteStorageApiObj
} from './storage';
import type {WritersResults} from './storage-plan-rollback';
import type {SimpleWriteStream} from './storage-base-common';

/**
 * The result of a "Plan" is returned in this form from the helper methods so that the PlanEnd
 * object can be included. The public API only gets to see the VersionedObjectCreationResult array.
 * @private
 * @typedef {Object} PlanResult
 * @property {PlanEndObj} planEnd A PlanEnd object
 * @property {Array.<UnversionedObjectCreationResult|VersionedObjectCreationResult>} results
 */
type PlanResult = {|
    planEnd: PlanEndObj,
    results: Array<UnversionedObjectCreationResult<any> | VersionedObjectCreationResult<any>>
|};

/**
 * @private
 * @typedef {Object} WritersPromises
 * @property {Array.<Promise.<VersionedObjectCreationResult>>} versionedObjs
 * @property {Array.<Promise.<UnversionedObjectCreationResult>>} unversionedObjs
 * @property {Array.<Promise.<FileCreationResult>>} clobs
 * @property {Array.<Promise.<FileCreationResult>>} blobs
 * @property {Array.<Promise.<PlanResult>>} subPlans
 */
type WritersPromises = {|
    versionedObjs: Array<Promise<VersionedObjectCreationResult<any>>>,
    unversionedObjs: Array<Promise<UnversionedObjectCreationResult<any>>>,
    clobs: Array<Promise<FileCreationResult>>,
    blobs: Array<Promise<FileCreationResult>>,
    subPlans: Array<Promise<PlanResult>>
|};

const MessageBus = require('./message-bus.js').create('storage-plan');
const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageStreams = require('./system/storage-streams.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StoragePlanRollback = require('./storage-plan-rollback.js');
const StorageReferencesHandler = require('./storage-references-handler.js');
const VersionMapUpdater = require('./version-map-updater.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const PromiseHelpers = require('./promise-helpers.js');
const ModuleLoader = require('./module-loader.js');
const ObjectRecipes = require('./object-recipes.js');
const ObjectToMicrodata = require('./object-to-microdata.js');

const sortedStringify = require('./sorted-stringify.js').stringify;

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
 * @returns {SHA256Hash} Hash under which a PlanEnd object is stored
 */
module.exports.calculatePlanEndHash = function (planHash: SHA256Hash): SHA256Hash {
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
 * original {@link UnversionedObjectCreationResult} object originally returned by the Plan
 * function ran for this Plan as part of an array of returned (versioned an/or unversioned)
 * object creation results.
 * @private
 * @param {UnversionedCreationResultObj} previousResult The previous result with a reference to
 * the object instead of the object itself
 * @returns {Promise.<UnversionedObjectCreationResult>}
 */
const createPreviousUnversionedObjectCreationResult = async (
    previousResult: UnversionedCreationResultObj
): Promise<UnversionedObjectCreationResult<*>> => {
    let obj: OneObjectTypes;

    try {
        obj = await StorageUnversionedObjects.getObjectAsObject(previousResult.object.hash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        obj,
        objHash: previousResult.object.hash,
        // DIFFERENT: The object (obviously) already exists this time around
        status: StorageBaseCommon.CREATION_STATUS.EXISTS,
        // DIFFERENT: No reverse map updates - those happened when the object was created. That
        // means that this time no reverse maps needed to be updated.
        reverseMapUpdates: []
    };
};

/**
 * From the previous results of a Plan stored in the PlanEnd object this function recreates the
 * original {@link VersionedObjectCreationResult} object originally returned by the Plan
 * function ran for this Plan as part of an array of returned (versioned an/or unversioned)
 * object creation results.
 * This function does that for versioned objects. Since versioned objects have a version map and
 * since running a previous Plan should probably have consequences for "versions in time",
 * usually to make the respective object the most current version, here we also update the
 * {@link VersionMapObj|VersionMap}.
 * @private
 * @param {VersionedCreationResultObj} previousResult The previous result with a reference to
 * the object instead of the object itself
 * @param {PlanEndObj} planEndObj
 * @param {VersionMapUpdatePolicy} versionMapPolicy
 * @returns {Promise.<VersionedObjectCreationResult>}
 */
const createPreviousVersionedObjectCreationResult = async (
    previousResult: VersionedCreationResultObj,
    planEndObj: PlanEndObj,
    versionMapPolicy: VersionMapUpdatePolicy
): Promise<VersionedObjectCreationResult<*>> => {
    let versionMapUpdateResult: ObjectCreationStatus;
    let obj: OneVersionedObjectTypes;

    try {
        // Returning previous Plan results should still update the version map - depending on
        // the given version map policy (default is to always update it).
        versionMapUpdateResult = await VersionMapUpdater.createMapOrAppendEntry(
            previousResult.object.id,
            planEndObj.plan,
            previousResult.object.hash,
            (
                versionMapPolicy[previousResult.objType] ||
                versionMapPolicy['*'] ||
                VERSION_UPDATES.ALWAYS
            )
        );

        obj = await StorageVersionedObjects.getVersionedObjectByHash(previousResult.object.hash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        obj,
        objHash: previousResult.object.hash,
        idHash: previousResult.object.id,
        // DIFFERENT: The object (obviously) already exists this time around
        status: StorageBaseCommon.CREATION_STATUS.EXISTS,
        // DIFFERENT: No reverse map updates - those happened when the object was created. That
        // means that this time no reverse maps needed to be updated.
        reverseMapUpdates: [],
        // DIFFERENT: Return latest version map update result, not the previous one
        versionMapUpdate: versionMapUpdateResult
    };
};

/**
 * WE ALREADY HAVE THIS PLAN'S RESULT(S):
 * This function is used by createObjectsWithPlan() when it is found the same Plan has already been
 * executed at some point and we already have its results. It retrieves objects from storage
 * based on concrete object hashes (and not ID-object hashes), and since objects don't change
 * once written this does not need to be serialized, meaning it does not matter if write
 * operations occur in the middle of that function (it contains several asynchronous steps).
 * @private
 * @param {PlanOptions} planOptions
 * @param {PlanEndObj} planEndObj
 * @returns {Promise.<PlanResult>} Resolves with the results of the Plan as an array of
 * VersionedObjectCreationResult objects plus the PlanEnd object.
 */
const getExistingPlanResult = async function (
    {
        module: moduleName,
        versionMapPolicy = {}
    }: PlanOptions,
    planEndObj: PlanEndObj
): Promise<PlanResult> {
    let results: Array<UnversionedObjectCreationResult<*> | VersionedObjectCreationResult<*>>;

    const versionedResults: Array<VersionedCreationResultObj> = planEndObj.objectVersioned;
    const unversionedResults: Array<UnversionedCreationResultObj> = planEndObj.objectUnversioned;

    try {
        results = await Promise.all(
            planEndObj.returns.map(
                (hash: SHA256Hash) => {
                    // MULTIPLE RETURN POINTS
                    // The hashes in "returns" can be of versioned or of unversioned objects. Since
                    // we kept separate records for those types we may have to look in two places.

                    // POSSIBILITY #1 - versioned object

                    const versionedResult: ?VersionedCreationResultObj = versionedResults.find(
                        (r: VersionedCreationResultObj) => r.object.hash === hash
                    );

                    if (versionedResult) {
                        // The additional two parameters are used to update the version map
                        return createPreviousVersionedObjectCreationResult(
                            versionedResult, planEndObj, versionMapPolicy
                        );
                    }

                    // POSSIBILITY #2 - unversioned object

                    const unversionedResult: ?UnversionedCreationResultObj = unversionedResults.find(
                        (r: UnversionedCreationResultObj) => r.object.hash === hash
                    );

                    if (unversionedResult) {
                        return createPreviousUnversionedObjectCreationResult(
                            unversionedResult);
                    }

                    // POSSIBILITY #3

                    throw new Error(
                        `While recreating Plan result ${planEndObj.plan}: ` +
                        `hash ${hash} not found in ONE object results of the PlanEnd object`
                    );
                }
            )
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        planEnd: planEndObj,
        // The silly-looking "await" enables the try/catch for this promise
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
 * @returns {WriteStorageApiObj} A write storage API object with functions to write ONE objects
 * as part of a Plan
 */
const createPlanStorageApiObj = function (
    {
        versionMapPolicy = {}
    }: PlanOptions,
    writers: WritersPromises,
    planHash: SHA256Hash
): WriteStorageApiObj {
    return {
        storeUTF8Clob: async function (
            str: string
        ): Promise<FileCreationResult> {
            const writerPromise: Promise<FileCreationResult> = StorageBaseCommon.storeUTF8Clob(str);

            writers.clobs.push(writerPromise);

            try {
                // The silly-looking "await" enables the try/catch for this promise
                return await writerPromise;
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }
        },
        createFileWriteStream: function (encoding?: 'base64'): SimpleWriteStream {
            const stream: SimpleWriteStream = StorageStreams.createFileWriteStream(encoding);

            writers.blobs.push(stream.promise);

            return stream;
        },
        storeUnversionedObject: async function <T: OneObjectTypes> (
            obj: T
        ): Promise<UnversionedObjectCreationResult<T>> {
            // Note: storeUnversionedObject() ensures the object is unversioned. Also, this
            // outside-facing API method does NOT allow the specification of a filename! This
            // is a feature reserved for writing certain internal ONE objects like system maps
            // or PlanEnd objects that are stored under a fixed hash different from the one of
            // their actual content.
            const writerPromise: Promise<UnversionedObjectCreationResult<T>> =
                StorageUnversionedObjects.storeUnversionedObject(obj);

            writers.unversionedObjs.push(writerPromise);

            try {
                // The silly-looking "await" enables the try/catch for this promise
                return await writerPromise;
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }
        },
        storeVersionedObject: async function <T: OneVersionedObjectTypes> (
            obj: T
        ): Promise<VersionedObjectCreationResult<T>> {
            // Note on SERIALIZATION: There is exactly one storage module for the app for
            // versioned objects, therefore using a static string for the serialization ID works
            // fine. We want ALL requests of the app to this function to be serialized. The
            // serialization for the Plan-creating function is not sufficient since it is "per
            // Plan", but for the actual store-function it should be global. The string is the
            // same for the write and for read functions so that they don't interrupt one
            // another either. This is necessary because reading and writing versioned objects
            // is a process consisting of multiple asynchronous steps.
            const writerPromise: Promise<VersionedObjectCreationResult<T>> = PromiseHelpers.serializeWithType(
                'Storage.versioned-objects',
                (): Promise<VersionedObjectCreationResult<T>> =>
                    StorageVersionedObjects.storeVersionedObject(
                        obj,
                        planHash,
                        // If undefined defaults to always updating the version map
                        versionMapPolicy[obj.type] || versionMapPolicy['*']
                    )
            );

            writers.versionedObjs.push(writerPromise);

            try {
                // The silly-looking "await" enables the try/catch for this promise
                return await writerPromise;
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }
        },
        createSingleObjectThroughSubPlan: async function (
            planOptions: PlanOptions,
            ...args: Array<any>
        ): Promise<any> {
            const plan: Promise<PlanResult> = callPlan(planOptions, args);

            writers.subPlans.push(plan);

            let planResult: PlanResult;

            try {
                planResult = await plan;
            } catch (err) {
                // A method to get a full stack trace from async. function calls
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
            ...args: Array<any>
        ): Promise<Array<any>> {
            const plan: Promise<PlanResult> = callPlan(planOptions, args);

            writers.subPlans.push(plan);

            let planResult: PlanResult;

            try {
                planResult = await plan;
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }

            return planResult.results;
        }
    };
};

/**
 * Compare the Plan results stored in two PlanEnd objects and throw an Error if there is a
 * discrepancy. If the results match do nothing. This function is called when a Plan that
 * already has a PlanEnd object is forced to be run again and to produce a new result.
 *
 * <b>NOTE:</b> If this function throws an Error we have an uncertain storage state. The new
 * results were written to storage but so were the previous ones. The PlanEnd object for the
 * Plan still is the old one, the new one is prevented from being saved by the error.
 *
 * @param {PlanEndObj} prevObj The existing PlanEnd object
 * @param {PlanEndObj} newObj The newly created (and not yet stored) PlanEnd object
 * @throws {Error} Throws an error if the Plan results stored in the two PlanEnd objects differ
 */
const compareTwoPlanEndResults = function (prevObj: PlanEndObj, newObj: PlanEndObj): void {
    // The array of Reference objects that points to thee versioned objects created by the Plan
    // needs to be put into a predictable order. HOW we sort does not matter as long as the
    // result is consistent. We simply create one big string from the three properties.
    const refObjArraySortFn = (
        resA: UnversionedCreationResultObj | VersionedCreationResultObj,
        resB: UnversionedCreationResultObj | VersionedCreationResultObj
    ): number =>
        (
            resA.objType + resA.object.hash + (resA.object.id || '')
        )
        .localeCompare(
            resB.objType + resB.object.hash + (resB.object.id || '')
        );

    // To be able to compare the previous and the new results we need both sets of results to be
    // in a predictable order. All these arrays may be in a random order determined by asynchronous
    // timing.The only exception is "returns" which we assume to be an ordered array. All other
    // arrays in PlanEnd hat record which Objects were created are intended only for logging so
    // there is no need to assume any particular order. The Plan intercepts the asynchronous
    // object creation calls in the order they are made, which may be arbitrary depending on the
    // code executed by the Plan if an object creation is itself the consequence of asynchronous
    // operations.

    // Note: Array.from() clones the array, sort() then sorts in-place (mutating the cloned array)

    const prevPropsOrdered = {
        // "child" is UnversionedReferenceObj[] {type:'Reference',hash...}
        child: Array.from(prevObj.child || []).map(ref => ref.hash).sort(),
        objectVersioned: Array.from(prevObj.objectVersioned).sort(refObjArraySortFn),
        objectUnversioned: Array.from(prevObj.objectUnversioned || []).sort(refObjArraySortFn),
        clob: Array.from(prevObj.clob || []).sort(),
        blob: Array.from(prevObj.blob || []).sort(),
        returns: prevObj.returns  // This should already be ordered
    };

    const newPropsOrdered = {
        child: Array.from(newObj.child || []).map(ref => ref.hash).sort(),
        objectVersioned: Array.from(newObj.objectVersioned).sort(refObjArraySortFn),
        objectUnversioned: Array.from(newObj.objectUnversioned || []).sort(refObjArraySortFn),
        clob: Array.from(newObj.clob || []).sort(),
        blob: Array.from(newObj.blob || []).sort(),
        returns: newObj.returns  // This should already be ordered
    };

    const throwError = (msg: string): void => {
        throw new Error(
            `Previous PlanEnd object different from new results for Plan ${prevObj.plan}\n\n` +
            msg +
            `\n\nOld: ${JSON.stringify(prevObj, null, 4)},` +
            `\n\n New: ${JSON.stringify(newObj, null, 4)}`
        );
    };

    // Array length check
    ['child', 'objectVersioned', 'objectUnversioned', 'clob', 'blob', 'returns']
    .forEach((prop: string) => {
        if (newPropsOrdered[prop].length !== prevPropsOrdered[prop].length) {
            throwError(`Nr. of items in "${prop}" differs`);
        }
    });

    // Compare the actual values. Except for "returns" which we assume to be ordered the arrays may
    // or may not be (ordered) and that's okay. We have to order them in order to be able to
    // compare them.

    // Versioned objects are stored as an array of Reference objects
    ['objectVersioned', 'objectUnversioned', 'child'].forEach((prop: string) => {
        prevPropsOrdered[prop].forEach(
            (ref: UnversionedCreationResultObj | VersionedCreationResultObj, index: number) => {
                if (
                    ref.object.hash !== newPropsOrdered[prop][index].object.hash ||
                    ref.objType !== newPropsOrdered[prop][index].objType ||
                    // "id" undefined would actually be okay for this purpose but not for Flow
                    (ref.object.id || '') !== (newPropsOrdered[prop][index].object.id || '')
                ) {
                    throwError(
                        '"[' + prop + ']" item differs\n' +
                        'Previous: ' + JSON.stringify(ref, null, 4) + '\n' +
                        'New: ' + JSON.stringify(newPropsOrdered[prop][index], null, 4)
                    );
                }
            });
    });

    // Simple and direct: these properties are SHA-256 hashes
    ['clob', 'blob'].forEach((prop: string) => {
        prevPropsOrdered[prop].forEach((hash: SHA256Hash, index: number) => {
            if (prevObj[prop] !== newObj[prop]) {
                throwError(
                    `"${prop}" differs\n` +
                    'Previous: ' + prevObj[prop] + '\n' +
                    'New: ' + newObj[prop]
                );
            }
        });
    });

    // This array is assumed to be ordered!
    // The returned values from the return - VersionedObjectCreationResult structures - are
    // stored as an array of VersionedObjectCreationResult objects
    (prevObj.returns || []).forEach((returnedHash: SHA256Hash, index: number) => {
        if (returnedHash !== newObj.returns[index]) {
            throwError('"returns" differs\n' +
                'Previous: ' + JSON.stringify(prevObj.returns) + '\n' +
                'New: ' + JSON.stringify(newObj.returns)
            );
        }
    });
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
        // NOTE: The map().filter() combination is for Flow, which can only understand
        // filter(Boolean) as an existence check but nothing else
        // See Flow issue https://github.com/facebook/flow/issues/1414
        // Since we don't handle the errors (we are a 3rd party only listening in to the object
        // creation) we can turn them into null (Flow won't even allow "false")
        return {
            versionedObjs: (await PromiseHelpers.settleParallel(writers.versionedObjs))
            .map(o => o instanceof Error ? null : o)
            .filter(Boolean)
            .map(
                (o: VersionedObjectCreationResult<*>): VersionedCreationResultObj =>
                    ({
                        type: 'VersionedCreationResult',
                        // We want a "Reference" ONE object in here so that reverse maps from the
                        // referenced objects back to the referencing PlanEnd object (where these
                        // values are used) is created. This makes it easy to answer the question
                        // for any given versioned ONE object "Which Plan(s) created this object?"
                        object: {
                            type: 'Reference',
                            hash: o.objHash,
                            id: o.idHash
                        },
                        objType: o.obj.type,
                        status: o.status
                    })
            ),
            unversionedObjs: (await PromiseHelpers.settleParallel(writers.unversionedObjs))
            .map(o => o instanceof Error ? null : o)
            .filter(Boolean)
            .map(
                (o: UnversionedObjectCreationResult<*>): UnversionedCreationResultObj => ({
                    type: 'UnversionedCreationResult',
                    object: {
                        type: 'Reference',
                        hash: o.objHash
                    },
                    objType: o.obj.type,
                    status: o.status
                })
            ),
            clobs: (await PromiseHelpers.settleParallel(writers.clobs))
            .map(o => o instanceof Error ? null : o)
            .filter(Boolean)
            .map(
                (o: FileCreationResult): ClobCreationResultObj => ({
                    type: 'ClobCreationResult',
                    objHash: o.objHash,
                    status: o.status
                })
            ),
            blobs: (await PromiseHelpers.settleParallel(writers.blobs))
            .map(o => o instanceof Error ? null : o)
            .filter(Boolean)
            .map(
                (o: FileCreationResult): BlobCreationResultObj => ({
                    type: 'BlobCreationResult',
                    objHash: o.objHash,
                    status: o.status
                })
            ),
            // If their promise didn't reject those Plans are finished and they have a PlanEnd
            // object with the collected results in storage. That's why all we need is the Plan
            // hash, anything else can be obtained from the Plan and PlanEnd object of the
            // respective sub-Plan. Plan-rollback can simply use recursion.
            subPlans: (await PromiseHelpers.settleParallel(writers.subPlans))
            .map(o => o instanceof Error ? null : o)
            .filter(Boolean)
            .map(
                (o: PlanResult): SHA256Hash => o.planEnd.plan
            )
        };
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Inner function used by createObjectsWithPlan() when it is found the same Plan has already been
 * executed at some point and we already have its results. The called module may be asynchronous
 * and return a promise, or synchronous and return an array of objects right away. The return type
 * allows for the possibility of <i>not</i> letting the entire promise reject if there is an error,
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
 * VersionedObjectCreationResult objects plus the PlanEnd object.
 */
const createPlanResult = async function (
    planOptions: PlanOptions,
    planHash: SHA256Hash,
    planStartTime: number,
    args: Array<any>,
    previousPlanEndObj?: PlanEndObj
): Promise<PlanResult> {
    // Containers to collect all promises for the respective object type writers created by the
    // module. To be used when creating the PlanEnd object at the end of the Plan.
    const writers: WritersPromises = {
        versionedObjs: [],
        unversionedObjs: [],
        clobs: [],
        blobs: [],
        subPlans: []
    };

    // Function given to the module which it can use to store objects. It lets us keep track of all
    // object creation actions of the module.
    const writeStorageApi: WriteStorageApiObj = createPlanStorageApiObj(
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
    const objectCreatingPromise: Promise<*> = moduleExports.createObjects(
        writeStorageApi, ...args
    );

    let returnedObjResults: Array<UnversionedObjectCreationResult<*> | VersionedObjectCreationResult<*>>;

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

        // We add an empty catch() to prevent the promise from throwing an error if it is
        // rejected: We don't deal with the concrete error here, after we rolled back the
        // Plan we re-throw the error to the caller.
        await objectCreatingPromise.catch(() => null);

        await StoragePlanRollback.rollback(
            planHash,
            await collectWriterResults(writers)
        );

        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    returnedObjResults = Array.isArray(returnedObjResults) ?
        returnedObjResults :
        [returnedObjResults];

    // A quick and _incomplete_ check for presence of the key properties should suffice. This is
    // not meant to protect against malice, but against errors of module developers. We don't
    // even check the hashes against the hash RegExp in StorageBaseCommon.CRYPTO_HASH_RE because
    // all we check is if it is there, if this looks like a(n) (Un)VersionedObjectCreationResult
    // return type.
    const everyResultIsOkay: boolean = returnedObjResults.every(
        (result: UnversionedObjectCreationResult<*> | VersionedObjectCreationResult<*>): boolean =>
            typeof result.obj === 'object' && result.obj !== null &&
            typeof result.objHash === 'string' &&
            typeof result.status === 'string'
    );

    if (!everyResultIsOkay) {
        throw new TypeError(
            `Result of Plan ${planHash} not of type Array<(Unv|V)ersionedObjectCreationResult>, ` +
            'Plan result: ' + JSON.stringify(returnedObjResults)
        );
    }

    let writerResults: WritersResults;

    try {
        writerResults = await collectWriterResults(writers);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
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
        child: writerResults.subPlans.map((child: SHA256Hash) => ({
            type: 'Reference',
            hash: child
        })),
        objectVersioned: writerResults.versionedObjs,
        objectUnversioned: writerResults.unversionedObjs,
        clob: writerResults.clobs,
        blob: writerResults.blobs,
        // This is a set less or equal than the objHashes of "objectVersioned" above. We save
        // the actual results minus the objects themselves - which are unnecessary because their
        // hash represents them (not to mention the huge waste of space of including them too).
        // NOTE: We assume that unlike the collected results above the order of the results
        // actually returned by the object-creating function matters. This property has
        // "sequenceMatters:true" set in the PlanEnd recipe.
        returns: returnedObjResults.map(
            (o: UnversionedObjectCreationResult<*> | VersionedObjectCreationResult<*>): SHA256Hash => o.objHash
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

    // PlanEnd objects are stored under a fixed hash depending only on the Plan hash
    const planEndHash: SHA256Hash = calculatePlanEndHash(planHash);

    // Keep this synchronous call out of the try/catch for the asynchronous function calls
    const planEndObjMicrodata: string = ObjectToMicrodata.convert(planEndObj);

    try {
        // Create the PlanEnd object to mark the end of the Plan (transaction). We already have the
        // object and we don't need the details of the result of storing it apart from if it
        // succeeded or not, which we get for free because in case of failure an error is thrown.
        // The PlanEnd object is stored under a fixed hash that only depends on the Plan hash but
        // not the contents.
        await StorageBase.writeUTF8TextFile(planEndObjMicrodata, planEndHash);

        // Since the PlanEnd object contains Reference objects we need to call the handler that
        // writes or updates the reverse maps for the target objects to point to the PlanEnd object,
        // something the regular object storing functions for both versioned and unversioned objects
        // does too but not the low-level storage function that we used above.
        await StorageReferencesHandler.referenceObjectsHandler(
            planEndObj,
            {
                objHash: planEndHash,
                status: StorageBaseCommon.CREATION_STATUS.NEW
            }
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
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
 * extract exactly one or many (array) VersionedObjectCreationResult objects from the PlanEnd
 * object and return it. Internally we can use the full PlanEnd object's multitude of details
 * about the Plan.
 * @private
 * @param {PlanOptions} planOptions
 * @param {string} sArgs sorted-stringified version of the arguments
 * @param {Array<*>} args
 * @returns {Promise.<PlanResult>} Resolves with the results of the Plan as an array of
 * VersionedObjectCreationResult objects plus the PlanEnd object.
 */
const createObjectsWithPlan = async function (
    planOptions: PlanOptions,
    sArgs: string,
    args: Array<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectCreationResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<PlanResult> {
    // Make a note of the time Plan execution starts. If a new Plan is created this will be
    // written into the PlanEnd object.
    const planStartTime: number = Date.now();

    let moduleLoader: LoadModuleResult;

    try {
        // The module-loading is "serialized" just in case - unsure if it's actually necessary, but
        // it does not hurt. The result of this first phase is the Plan object and it's hash.
        moduleLoader = await ModuleLoader.load(planOptions.module);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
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
                hash: moduleLoader.hash,
                id: moduleLoader.idHash
            } :
            undefined,
        // The dependencies need to be saved for two reasons: A) To include <i>all</i>
        // code in the Plan(-hash), not just the main module, and B) to be able to
        // replay the Plan using the exact same code, since code modules could have been
        // updated. When this is turned into microdata "dependency" entries are
        // automatically sorted after having been turned into microdata sub-strings, since
        // this property is not declared with "sequenceMatters". This ensures that a
        // random change in sequence still leads to the same crypto-hash of the Plan
        // object. So there is no need to sort here.
        // A) Versioned code modules in ONE storage: these are hashes pointing to "Module"
        // objects which point to code identified by a hash.
        moduleDependency: moduleLoader.moduleDependencies.map(
            (o: {hash: SHA256Hash, idHash: SHA256Hash}) => ({
                type: 'Reference',
                hash: o.hash,
                id: o.idHash
            })
        ),
        // B) All other dependencies for which we only have a name, which may be a 3rd party
        // npm package but also a ONE core library module.
        namedDependency: moduleLoader.namedDependencies
    };

    let storePlan: UnversionedObjectCreationResult<PlanObj>;

    try {
        // If the Plan object already exists the "status" property of the creation result will be
        // StorageUnversionedObjects.CREATION_STATUS.EXISTS, meaning the exact same Plan already
        // ran.
        storePlan = await StorageUnversionedObjects.storeUnversionedObject(planObj);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    if (storePlan.status === StorageBaseCommon.CREATION_STATUS.EXISTS) {
        // At this point the exact same Plan either
        //  - Already ran and we can simply return the previous results (unless `force` is true),
        //  - Already ran but didn't finish successfully.
        // We find out if it finished by trying to load the Plan's matching PlanEnd object.

        const planEndHash: SHA256Hash = calculatePlanEndHash(storePlan.objHash);

        let planEndObj: PlanEndObj;

        try {
            // This is (a) - If the promise resolves with a PlanEnd object this Plan was already
            // ran and is finished.
            planEndObj = await StorageUnversionedObjects.getObjectAsObjectWithType(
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
                // A method to get a full stack trace from async. function calls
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
            // The silly-looking "await" statements enable the try/catch for these promises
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
            // A method to get a full stack trace from async. function calls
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
            // The silly-looking "await" enables the try/catch for this promise
            return await createPlanResult(
                planOptions, storePlan.objHash, planStartTime, args
            );
        } catch (err) {
            // A method to get a full stack trace from async. function calls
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
    args: Array<any>
): Promise<PlanResult> {
    if (typeof planOptions !== 'object' || planOptions === null) {
        throw new TypeError('Mandatory paremeter "planOptions" (object) is missing');
    }

    // If there is a version map policy it must be an object. The keys must be valid (known) ONE
    // object types or '*' for a default policy.
    if (
        planOptions.versionMapPolicy !== undefined &&
        (
            typeof planOptions.versionMapPolicy !== 'object' ||
            planOptions.versionMapPolicy === null ||
            Object.keys(planOptions.versionMapPolicy).some(
                (key: string) => key !== '*' && !ObjectRecipes.hasType(key)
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
    const sArgs: string = sortedStringify(args);

    // This does not consider different versions of modules. It does not need to since this is
    // about Plans running right now. They will all get the same modules, and if module version
    // information becomes part of the Plan creation we only need to add the parameter, not the
    // actual versions (hashes of code modules) because again all Plan creations running in
    // parallel will get the same modules if they provide the same arguments. This would only
    // change over time, for example if module version is "Latest" and modules get updated.
    const stringPlanId = `[${planOptions.module}](${sArgs})`;

    const running: ?Promise<PlanResult> = runningPlans.get(stringPlanId);

    if (running instanceof Promise) {
        MessageBus.send(
            'alert',
            'Same Plan is in progress: [' + planOptions.module + '](' + sArgs.substr(0, 420) + ']'
        );

        return running;
    }

    const planPromise: Promise<PlanResult> = createObjectsWithPlan(planOptions, sArgs, args);

    runningPlans.set(stringPlanId, planPromise);

    // This just removes the cached entry, the empty catch converts it to a "finally()" method.
    // There is no need to synchronize this with the caller so there is no need to put it into the
    // promise chain sent to the caller.
    planPromise
    .catch(() => null)  // Ignore and convert to a success
    .then(() => runningPlans.delete(stringPlanId));

    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await planPromise;
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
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
 * <b>Important:</b> If the code might create different objects even for the exact same arguments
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
 * @returns {Promise.<UnversionedObjectCreationResult|VersionedObjectCreationResult[]>} Resolves
 * with the results of the Plan as an array of {@link VersionedObjectCreationResult} or
 * {@link UnversionedObjectCreationResult} objects.
 */
module.exports.createManyObjects = async function (
    planOptions: PlanOptions,
    ...args: Array<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectCreationResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<Array<any>> {
    let planResult: PlanResult;

    try {
        planResult = await callPlan(planOptions, args);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // Throw away the PlanEnd object which is there for internal uses.
    return planResult.results;
};

/**
 * This function is a frontend for
 * {@link module:storage-plan.createManyObjects|createManyObjects}
 * which checks that there really is exactly one {@link VersionedObjectCreationResult} and returns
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
 * @returns {Promise.<UnversionedObjectCreationResult|VersionedObjectCreationResult>} Resolves
 * with the results of the Plan as a single {@link VersionedObjectCreationResult} or
 * {@link UnversionedObjectCreationResult} object.
 */
module.exports.createSingleObject = async function (
    planOptions: PlanOptions,
    ...args: Array<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectCreationResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<any> {
    let planResult: PlanResult;

    try {
        planResult = await callPlan(planOptions, args);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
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
