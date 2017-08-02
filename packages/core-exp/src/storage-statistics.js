// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {PlanEndObj, SHA256Hash} from './object-recipes';

/**
 * @global
 * @typedef {Object.<OneObjectTypeNames, number>} StorageObjectsOverview
 * @property {number} nrFiles
 * @property {Array<SHA256Hash>} nrUnfinishedPlans
 */
export type StorageObjectsOverview = {
    nrFiles: number,
    nrUnfinishedPlans: Array<SHA256Hash>,
    typeCounts: {
        [OneObjectTypeNames]: number
    }
};

const PromiseHelpers = require('./promise-helpers.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageBase = require('./system/storage-base.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StoragePlan = require('./storage-plan.js');

/**
 * Checks the entire storage for aborted Plans (Plan object exists but no PlanEnd object). If a
 * Plan hash is given only that Plan is checked.
 * @returns {Promise.<Array.<SHA256Hash>>}
 */
module.exports.storageObjectsOverview = async function (): Promise<StorageObjectsOverview> {
    let allHashes: SHA256Hash[];
    let types: Array<OneObjectTypeNames | 'BINARY' | Error>;

    try {
        allHashes = await StorageBase.listAllHashes();

        // "settleParallel" because there may be unknown types for which we don't know the recipes,
        // which is okay because we only care about Plan/PlanEnd objects but they cause a rejected
        // promise.
        types = await PromiseHelpers.settleParallel(
            // We assume it's okay to start a huge amount of I/O requests in parallel, that the
            // OS is going to make sense of it. If it's not okay just wrap getFileType in
            // PromiseHelpers.serializeWithType(
            //   'getFileType', () => StorageBaseCommon.getFileType(hash)
            // )
            allHashes.map((hash: SHA256Hash) => StorageBaseCommon.getFileType(hash))
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    const typeCounts: {[OneObjectTypeNames]: number} = types.reduce(
        (counts: Object, detectedType: OneObjectTypeNames | 'BINARY' | Error) => {
            let type: string;

            if (typeof detectedType === 'string') {
                type = detectedType;
            } else {
                const match = detectedType.message.match(/[^"]*"([^"]+).*/);

                if (match) {
                    type = match[1];
                }
            }

            if (counts[type]) {
                counts[type] += 1;
            } else {
                counts[type] = 1;
            }

            return counts;
        },
        {}
    );

    // COMBINE INFORMATION FROM "allHashes" AND "types":
    // Find all hashes that are Plan objects (Error values from unknown types can simply be ignored)
    const planHashes: SHA256Hash[] = allHashes.filter(
        // Array "types" was created 1:1 from "allHashes", i.e. we can simply use the current
        // index to see the type for "hash" in that array.
        (hash: SHA256Hash, index: number) => types[index] === 'Plan'
    );

    // Find all PlanEnd objects for the Plans. "settleParallel" is a MUST since missing PlanEnd
    // objects (causing rejected promises) is exactly what we are looking for.
    let planEndObjects: Array<PlanEndObj | Error>;

    try {
        planEndObjects = await PromiseHelpers.settleParallel(
            planHashes.map(
                (planHash: SHA256Hash) =>
                    // Not using StorageBase.exists(planHash) to additionally check the validity of
                    // the PlanEnd objects by reading and sending them through the parser and also
                    // checking the type string
                    StorageUnversionedObjects.getObjectAsObjectWithType(
                        StoragePlan.calculatePlanEndHash(planHash),
                        'PlanEnd'
                    )
            )
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // Find all Plan hashes for which there is no PlanEnd object
    const nrUnfinishedPlans: SHA256Hash[] = planEndObjects.reduce(
        (prev: SHA256Hash[], curr: PlanEndObj | Error, index: number) =>
            curr instanceof Error ?
                prev.concat(planHashes[index]) :
                prev,
        []
    );

    return {
        nrFiles: allHashes.length,
        nrUnfinishedPlans,
        typeCounts
    };
};
