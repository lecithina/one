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

import {ObjectCreationResult, OneUnversionedObjectTypes, Plan, SHA256Hash} from '@OneCoreTypes';
import {createError} from './errors';
import {ensureVersionedObjectTypeName, isVersionedObjectType} from './object-recipes';
import {PlanResult} from './plan';
import {
    AnyObjectCreation,
    PlanOptions,
    UnversionedObjectResult,
    VersionedObjectResult,
    VersionMapUpdatePolicy
} from './storage';
import {CREATION_STATUS, VERSION_UPDATES} from './storage-base-common';
import {getObject, unversionedObjEvent} from './storage-unversioned-objects';
import {getVersionedObjectByHash, versionedObjEvent} from './storage-versioned-objects';
import {createVersionMapOrAppendEntryAtomic} from './version-map-updater';

/**
 * From the previous results of a Plan stored in the Plan object this function recreates the
 * original {@link UnversionedObjectResult} object originally returned by the Plan
 * function ran for this Plan as part of an array of returned (versioned an/or unversioned)
 * object creation results.
 * @private
 * @param {ObjectCreationResult} previousResult - The previous result with a reference to
 * the object instead of the object itself
 * @returns {Promise<UnversionedObjectResult>}
 */
async function createPreviousUnversionedObjectResult(
    previousResult: ObjectCreationResult
): Promise<UnversionedObjectResult> {
    // Type cast: We presume without check that this is an unversioned object, because we got
    // the hash from the list of unversioned results in the Plan object
    const obj = (await getObject(previousResult.reference.hash)) as OneUnversionedObjectTypes;

    const objCreationResult: UnversionedObjectResult = {
        obj,
        hash: previousResult.reference.hash,
        // DIFFERENT: The object (obviously) already exists this time around
        status: CREATION_STATUS.EXISTS
    };

    unversionedObjEvent.dispatch(objCreationResult);

    return objCreationResult;
}

/**
 * From the previous results of a Plan stored in the Plan object this function recreates the
 * original {@link VersionedObjectResult} object originally returned by the Plan
 * function ran for this Plan as part of an array of returned (versioned an/or unversioned)
 * object creation results.
 * This function does that for versioned objects. Since versioned objects have a version map and
 * since running a previous Plan should probably have consequences for "versions in time",
 * usually to make the respective object the most current version, here we also update the
 * {@link VersionMapObj|VersionMap}.
 * @private
 * @param {ObjectCreationResult} previousResult - The previous result with a reference to
 * the object instead of the object itself
 * @param {SHA256Hash} planHash - Needed to include in the update to the version map
 * @param {VersionMapUpdatePolicy} versionMapPolicy
 * @returns {Promise<VersionedObjectResult>}
 */
async function createPreviousVersionedObjectCreation(
    previousResult: ObjectCreationResult,
    planHash: SHA256Hash,
    versionMapPolicy: VersionMapUpdatePolicy
): Promise<VersionedObjectResult> {
    // For static type analysis, which assumes the "previousResult" object could be mutated by the
    // functions we call below, so the type refinement just below would be ignored.
    const prevIdHash = previousResult.idHash;

    if (prevIdHash === undefined) {
        throw createError(
            'Expecting a versioned object result, but there is no ID hash in previous ' +
                'Plan result ' +
                JSON.stringify(previousResult)
        );
    }

    const obj = await getVersionedObjectByHash(previousResult.reference.hash);

    // Returning previous Plan results should still update the version map - depending on
    // the given version map policy (default is to always update it).
    const timestamp = await createVersionMapOrAppendEntryAtomic(
        prevIdHash,
        planHash,
        previousResult.reference.hash,
        CREATION_STATUS.EXISTS,
        versionMapPolicy[ensureVersionedObjectTypeName(previousResult.type)] ||
            versionMapPolicy['*'] ||
            VERSION_UPDATES.ALWAYS
    );

    const objCreationResult: VersionedObjectResult = {
        obj,
        hash: previousResult.reference.hash,
        idHash: prevIdHash,
        // DIFFERENT: The object (obviously) already exists this time around
        status: CREATION_STATUS.EXISTS,
        // DIFFERENT: The timestamp of *this* run of the Plan
        timestamp
    };

    versionedObjEvent.dispatch(objCreationResult);

    return objCreationResult;
}

/**
 * This function is used by createObjectsWithPlan() when it is found the same Plan has already been
 * executed at some point and we already have its results. It retrieves objects from storage
 * based on concrete object hashes (and not ID-object hashes), and since objects don't change
 * once written this does not need to be serialized, meaning it does not matter if write
 * operations occur in the middle of that function (it contains several asynchronous steps).
 *
 * The ONE object creation results returned to the caller by the previous Plan are stored in a
 * different format and have to be transformed back into object creation result objects.
 *
 * When this function is called the exact same Plan either
 *  - Already ran and we can simply return the previous results,
 *  - Already ran but didn't finish successfully.
 * We find out if it finished by trying to load the Plan's matching Plan object.
 * @private
 * @param {SHA256Hash} planHash
 * @param {Plan} planObj
 * @param {PlanOptions} planOptions
 * @returns {Promise<PlanResult>}
 */
export async function handleExistingPurePlan(
    planHash: SHA256Hash,
    planObj: Plan,
    {versionMapPolicy = {}}: PlanOptions
): Promise<PlanResult> {
    if (!Array.isArray(planObj.returns)) {
        throw createError(`No returns were recorded for plan ${planHash}`);
    }

    // The "await" statements enable the try/catch for these promises
    const results = await Promise.all(
        planObj.returns.map(
            (objHash): Promise<AnyObjectCreation> => {
                if (!Array.isArray(planObj.object)) {
                    throw createError(`No object creation was recorded for plan ${planHash}`);
                }

                const previousResult = planObj.object.find(r => r.reference.hash === objHash);

                if (previousResult) {
                    // Transform stored previous result into the appropriate format
                    return isVersionedObjectType(previousResult.type)
                        ? // The 2nd and 3rd parameter are used to also update the version map
                          // if the policy says that it should be updated.
                          createPreviousVersionedObjectCreation(
                              previousResult,
                              planHash,
                              versionMapPolicy
                          )
                        : createPreviousUnversionedObjectResult(previousResult);
                }

                throw createError(
                    `While recreating the result of Plan ${planHash}: ` +
                        `Hash ${objHash} not found in the results of the previous Plan object`
                );
            }
        )
    );

    return {
        plan: planObj,
        planHash,
        results
    };
}
