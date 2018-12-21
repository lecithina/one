// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * An optional module that provides a method to check ONE object storage.
 * @module
 */

import type {
    OneObjectTypeNames,
    OneObjectTypeNamesAndBinary,
    PlanEndObj
} from './core-types.js';

/**
 * @typedef {Object<OneObjectTypeNames, number>} StorageObjectsOverview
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

import {settleParallel} from './util/promise.js';
import {getFileType, listAllObjectHashes} from './system/storage-base.js';
import {getObjectWithType} from './storage-unversioned-objects.js';
import {calculatePlanEndHash} from './plan-PlanEnd-hash.js';

/**
 * Checks the entire storage for aborted Plans (Plan object exists but no PlanEnd object). If a
 * Plan hash is given only that Plan is checked.
 * @static
 * @returns {Promise<Array<SHA256Hash>>}
 */
export async function storageObjectsOverview (): Promise<StorageObjectsOverview> {
    let allHashes: SHA256Hash[];

    try {
        allHashes = await listAllObjectHashes();
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // "settleParallel" because there may be unknown types for which we don't know the recipes,
    // which is okay because we only care about Plan/PlanEnd objects but they cause a rejected
    // promise.
    // NO try/catch BECAUSE settleParallel() NEVER REJECTS
    const types: Array<OneObjectTypeNamesAndBinary | Error> = await settleParallel(
        // We assume it's okay to start a huge amount of I/O requests in parallel, that the
        // OS is going to make sense of it. If it's not okay just wrap getFileType in
        // PromiseUtils.serializeWithType(
        //   'getFileType', () => StorageBaseCommon.getFileType(hash)
        // )
        allHashes.map((hash: SHA256Hash): Promise<OneObjectTypeNamesAndBinary> =>
            getFileType(hash)
        )
    );

    const typeCounts: {[OneObjectTypeNames]: number} = types.reduce(
        (counts: Object, detectedType: OneObjectTypeNamesAndBinary | Error) => {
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
    // NO try/catch BECAUSE settleParallel() NEVER REJECTS
    const planEndObjects: Array<PlanEndObj | Error> = await settleParallel(
        planHashes.map(
            async (planHash: SHA256Hash) =>
                // Not using StorageBase.exists(planHash) to additionally check the validity of
                // the PlanEnd objects by reading and sending them through the parser and also
                // checking the type string
                getObjectWithType(
                    await calculatePlanEndHash(planHash),
                    'PlanEnd'
                )
        )
    );

    // Find all Plan hashes for which there is no PlanEnd object
    const nrUnfinishedPlans: SHA256Hash[] = planEndObjects.reduce(
        (arr: SHA256Hash[], current: PlanEndObj | Error, index: number) => {
            if (current instanceof Error) {
                arr.push(planHashes[index]);
            }

            return arr;
        },
        []  // Can be empty => needs initial value
    );

    return {
        nrFiles: allHashes.length,
        nrUnfinishedPlans,
        typeCounts
    };
}
