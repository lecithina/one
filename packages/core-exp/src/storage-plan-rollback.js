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
    BlobCreationResultObj,
    ClobCreationResultObj,
    PlanEndObj,
    OneObjectTypeNames,
    SHA256Hash,
    UnversionedCreationResultObj,
    UnversionedReferenceObj,
    VersionedCreationResultObj
} from './object-recipes';

/**
 * @private
 * @typedef {Object} WritersResults
 * @property {Array.<VersionedCreationResultObj>} versionedObjs
 * @property {Array.<UnversionedCreationResultObj>} unversionedObjs
 * @property {Array.<ClobCreationResultObj>} clobs
 * @property {Array.<BlobCreationResultObj>} blobs
 * @property {Array.<SHA256Hash>} subPlans
 */
export type WritersResults = {|
    versionedObjs: Array<VersionedCreationResultObj>,
    unversionedObjs: Array<UnversionedCreationResultObj>,
    clobs: Array<ClobCreationResultObj>,
    blobs: Array<BlobCreationResultObj>,
    subPlans: Array<SHA256Hash>
|};

const MessageBus = require('./message-bus.js').create('storage-plan-rollback');
// const PromiseHelpers = require('./promise-helpers.js');
// const VersionMapQuery = require('./version-map-query.js');
const ReverseMapQuery = require('./reverse-map-query.js');
const ReverseMapUpdater = require('./reverse-map-updater.js');
// const StorageBaseCommon = require('./storage-base-common.js');
// const StorageBase = require('./system/storage-base.js');
const StorageBaseDeleteFile = require('./system/storage-base-delete-file.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
// const StorageVersionedObjects = require('./storage-versioned-objects.js');
// const StorageReferencesHandler = require('./storage-references-handler.js');
const StoragePlan = require('./storage-plan.js');
const ObjectRecipes = require('./object-recipes.js');

/**
 * For each meta ID object representing all possible actually and potentially existing versions
 * of an object there can be as many {@link ReverseMapObj|ReverseMap} objects as there are ONE
 * object types. During Plan rollback we need to include all potential map files before deleting
 * a versioned object.
 * @private
 * @param {SHA256Hash} idHash The ID hash of a meta ID object representing all actually and
 * potentially existing versions of an object.
 * @returns {Array.<SHA256Hash>} Array of hashes of actually or potentially existing
 * {@link ReverseMapObj|ReverseMap} files for the given ID hash.
 */
const createAllReverseMapHashesForIdHash = function (idHash: SHA256Hash): Array<SHA256Hash> {
    // TODO: this can be limited severely if object-recipes parses all recipes to see who CAN
    // actually reference whom
    return ObjectRecipes.getKnownTypes()
    .map((type: OneObjectTypeNames) =>
        ReverseMapUpdater.calculateReverseMapHash(idHash, type)
    );
};

// /*
//  * @ param {SHA256Hash} planHash
//  * @ returns {Promise.<Array.<SHA256Hash>>}
//  */
// module.exports.findObjectsCreatedByPlan = async function (
//     planHash: SHA256Hash
// ): Promise<Array<SHA256Hash>> {
//     const allHashes: SHA256Hash[] = await StorageBase.listAllHashes();
//
//     // "settleParallel" because there may be unknown types for which we don't know the recipes,
//     // which is okay because we only care about Plan/PlanEnd objects but they cause a rejected
//     // promise.
//     const types: (OneObjectTypeNames | 'BINARY' | Error)[] = await
// PromiseHelpers.settleParallel(
//         // We assume it's okay to start a huge amount of I/O requests in parallel, that the
//         // OS is going to make sense of it. If it's not okay just wrap getFileType in
//         // PromiseHelpers.serializeWithType(
//         //   'getFileType', () => StorageBaseCommon.getFileType(hash)
//         // )
//         allHashes.map((hash: SHA256Hash) => StorageBaseCommon.getFileType(hash))
//     );
//
//     // Find all hashes that are Plan objects (Error values from unknown types can simply be
// ignored) const versionMapHashes: SHA256Hash[] = types.reduce( (prev: SHA256Hash[], curr:
// OneObjectTypeNames | 'BINARY' | Error, index: number) => curr === 'Plan' ?
// prev.concat(allHashes[index]) : prev, [] );  };

/**
 * Rollback all versioned object related writes:
 * - The object itself
 * - Its VersionMap, entirely or one entry
 * - ReverseMap(s) of objects referenced by the object
 * @private
 * @param {VersionedCreationResultObj} writeResult An versioned object creation result object of a
 * Plan function
 * @param {Map<SHA256Hash, Array<Promise<void>>>} versionedObjectsRollbackJobsMap READ-ONLY: The
 * map is used to lookup if a hash found to reference the object that the function is told to
 * "rollback" (delete) is in the list of active rollback jobs. If that is the case we wait for
 * that job to finish before proceeding. This helps us prevent that the function skips rolling
 * back an object erroneously based merely on accidents of asynchronous timing randomness.
 * @returns {Promise.<void>}
 */
const rollbackVersionedObject = async function (
    writeResult: VersionedCreationResultObj,
    versionedObjectsRollbackJobsMap: Map<SHA256Hash, Promise<void>>
): Promise<void> {
    // const versionMapEntries: Array<[SHA256Hash, SHA256Hash]> = await VersionMapQuery.allEntries(
    //     writeResult.object.id
    // );

    // There can be as many ReverseMaps for
    const potentialReverseMapHashes: SHA256Hash[] = createAllReverseMapHashesForIdHash(
        // TODO: unversioned objects
        writeResult.object.id
    );

    const reverseMaps: Map<SHA256Hash, Map<SHA256Hash, Array<SHA256Hash>>> = new Map();

    // Try loading each potential ReverseMap file. If the ReverseMap exists store its text
    // contents in the map. If there is a FileNotFoundError remove the hash from the map. We end
    // up with both hash and contents of those ReverseMaps that exist for the object that we
    // want to rollback (remove).
    try {
        await Promise.all(
            potentialReverseMapHashes.map(
                async (hash: SHA256Hash) => {
                    try {
                        reverseMaps.set(
                            hash,
                            await ReverseMapQuery.allEntries(hash)
                        );
                    } catch (err) {
                        // Ignore non-existent ReverseMaps
                        if (err.name !== 'FileNotFoundError') {
                            throw err;
                        }
                    }
                }
            )
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // Iterate over "writeResult.reverseMapUpdates" and remove all entries made for this object
    // in the ReverseMaps belonging to objects referenced by this object.
    // await Promise.all(
    //     writeResult.reverseMapUpdates.map(async ([hash, status]) => {
    //         await ReverseMapUpdater.removeEntry(hash, writeResult.object.hash);
    //     })
    // );

};

/**
 * This function removes all traces left by a Plan from storage:
 *
 * - The {@link PlanObj|Plan} object
 * - The {@link PlanEndObj|PlanEnd} object (the latter may not exist, if this is the rollback of
 *   an aborted Plan that never finished)
 * - All versioned objects created by the Plan unless they already existed, which includes
 *   modifying and possibly removing (if the removed object is the only version) the
 *   {@link VersionMapObj|VersionMap} and all {@link ReverseMapObj|ReverseMap} files
 * - All unversioned objects, CLOBs and BLOBs unless they already existed
 * - Recursion: Do the same for any sub-Plans belonging to the Plan
 *
 * TODO Removing based on original creation status is not reliable enough, and we only have a
 * reference count for versioned objects (to use that instead)... what about unversioned
 * objects, CLOBs and BLOBs? Example: A BLOB is linked to by multiple objects and we remove a
 * Plan that first created the BLOB. If we use its status of "NEW" we may think we can safely
 * delete it, and we don't have a reference count!
 *
 * @param {SHA256Hash} planHash
 * @param {WritersResults} writersResults
 * @returns {Promise.<undefined>} Returns nothing, the rollback either succeeds of it does not.
 * If it does not the promise is rejected with the error.
 */
module.exports.rollback = async function (
    planHash: SHA256Hash,
    writersResults: WritersResults
): Promise<void> {
    // We don't look at the returns of any of the following specific rollback/delete functions
    // because there is nothing we can do anyway - this already _is_ an error handling method.
    // If something goes wrong there we get an exception and that is just as it should be.

    try {
        // At the very least remove the Plan file...
        await StorageBaseDeleteFile.deleteFile(planHash);

        // ...and the corresponding PlanEnd file if it exists (aborted Plans don't have one).
        await StorageBaseDeleteFile.deleteFile(
            StoragePlan.calculatePlanEndHash(planHash)
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // Versioned objects can be rolled back easily because through their ReverseMaps we know if
    // they are referenced from somewhere else. THE OBJECTS MAY POINT TO EACH OTHER! The objects
    // that we want to remove may hold references to other objects we want to remove. Since we
    // check the ReverseMap entries of an object before doing so the deletion may _temporarily_
    // be rejected simply because another object that is about to be deleted still exists for a
    // few milliseconds.
    //
    // We could reverse the "writersResults.versionedObjs" array and wait for every individual
    // asynchronous versioned object rollback function to finish before starting the next one,
    // but that would not be very efficient. Instead we start them all at once, and every
    // individual job that finds that an object it wants to remove is being referenced by an
    // object that we have in our list of rollbacks can be await-ed.

    const versionedObjectsRollbackJobsMap: Map<SHA256Hash, Promise<void>> = new Map();

    // We don't use the
    writersResults.versionedObjs.forEach((vResult: VersionedCreationResultObj) => {
        versionedObjectsRollbackJobsMap.set(
            vResult.object.hash,
            rollbackVersionedObject(vResult, versionedObjectsRollbackJobsMap)
        );
    });

    try {
        await Promise.all(
            Array.from(versionedObjectsRollbackJobsMap.values())
        );

        // We cannot easily rollback objects for which we have no "reference count", i.e. the
        // number of (remaining) objects - versioned or unversioned ONE objects - containing the
        // hash of this object as a pointer. We leave this to a "garbage collection" activity that
        // scans the entire storage to determine unused objects.

        // Recursion
        await Promise.all(
            writersResults.subPlans.map(rollbackFinishedPlan)
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // Leftovers: unversioned objects, CLOBs, BLOBs. Removing them requires a full scan of the
    // storage to see if they are being linked to from somewhere else.
    MessageBus.send(
        'log',
        'Completed rollback of Plan ' + planHash + '\n' +

        '- Versioned objects (rolled back):\n' +
        writersResults.versionedObjs.map((result: VersionedCreationResultObj) =>
            '  ' + result.object.hash
        )
        .join('\n') + '\n\n' +

        '- Unversioned objects (NOT rolled back):\n' +
        writersResults.unversionedObjs.map((result: UnversionedCreationResultObj) =>
            '    ' + result.object.hash + '(' + result.type + ')'
        )
        .join('\n') + '\n\n' +

        '- CLOBs (NOT rolled back):\n' +
        '  ' +
        writersResults.clobs.map((result: ClobCreationResultObj) => result.objHash).join(', ') +
        '\n\n' +

        '- BLOBs (NOT rolled back):\n' +
        '  ' +
        writersResults.blobs.map((result: BlobCreationResultObj) => result.objHash).join(', ') +
        '\n\n' +

        // subPlans: Array<SHA256Hash>
        '- Sub-Plans (rolled back):\n' +
        '  ' +
        writersResults.subPlans.map((planHash: SHA256Hash) => planHash).join(', ') +
        '\n'
    );
};

const rollback = module.exports.rollback;

/**
 * Rollback by deleting all files and objects created by this {@link PlanObj|Plan} (provided
 * they did not already exist previously) and by removing all {@link ReverseMapObj|ReverseMap} and
 * {@link VersionMapObj|VersionMap} entries caused by this Plan.
 *
 * Results of Plans including a full record of every file they created or modified (in the case
 * of ReverseMap and SystemMap system files) are stored in the {@link PlanEndObj|PlanEnd} object
 * for the given Plan.
 *
 * @param {SHA256Hash} planHash The hash of the Plan that is to be rolled back, i.e. deleted
 * @returns {Promise.<undefined>} Returns nothing, the rollback either succeeds of it does not.
 * If it does not the promise is rejected with the error.
 */
module.exports.rollbackFinishedPlan = async function (planHash: SHA256Hash): Promise<void> {
    let planEndObj: PlanEndObj;

    try {
        planEndObj = await StorageUnversionedObjects.getObjectAsObjectWithType(
            StoragePlan.calculatePlanEndHash(planHash), 'PlanEnd'
        );

        // This call can now use exactly the same API as the one for aborted Plans from the function
        // that runs Plans in storage-plan.

        // The silly-looking "await" enables the try/catch for this promise
        return await rollback(
            planHash,
            {
                versionedObjs: planEndObj.objectVersioned,
                unversionedObjs: planEndObj.objectUnversioned || [],
                clobs: planEndObj.clob || [],
                blobs: planEndObj.blob || [],
                subPlans: (planEndObj.child || []).map((child: UnversionedReferenceObj) => child.hash)
            }
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};

const rollbackFinishedPlan = module.exports.rollbackFinishedPlan;
