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
    OneUnversionedObjectTypes,
    OneVersionedObjectTypes,
    PlanEndObj,
    ObjectCreationResult
} from './core-types.js';
import type {PlanResult} from './plan.js';
import type {
    AnyObjectCreation,
    PlanOptions,
    UnversionedObjectCreation,
    VersionedObjectCreation,
    VersionMapUpdatePolicy
} from './storage.js';
import type {Void} from './type-checks.js';

const ObjectRecipes = require('./object-recipes.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const VersionMapUpdater = require('./version-map-updater.js');

/**
 * Caching this imported property saves approximately half a femtosecond each time this property is
 * accessed /s
 * @private
 * @see {@link module:storage-base-common.VERSION_UPDATES}
 * @type {VersionUpdatesEnum}
 */
const VERSION_UPDATES = StorageBaseCommon.VERSION_UPDATES;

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
module.exports.getPreviousResult = async function (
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
