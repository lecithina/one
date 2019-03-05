// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * An optional module that thus far only provides a method to check ONE object storage for
 * aborted plans.
 * @module
 */

import type {PlanEndObj} from './core-types.js';

/**
 * @typedef {Object<OneObjectTypeNames, number>} StorageObjectsOverview
 * @property {number} nrFiles
 * @property {Array<SHA256Hash>} nrUnfinishedPlans
 */
export type StorageObjectsOverview = {
    nrFiles: number,
    nrUnfinishedPlans: Array<SHA256Hash>,
    typeCounts: {
        [string | 'BINARY']: number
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
 * @async
 * @returns {Promise<StorageObjectsOverview>}
 */
async function storageObjectsOverview (): Promise<StorageObjectsOverview> {
    let allHashes: Array<SHA256Hash>;

    try {
        allHashes = await listAllObjectHashes();
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // This array is laid out "parallel" to allHashes, i.e. each element in this array corresponds
    // to the element in allHashes.
    let types: Array<string>;

    try {
        types = await Promise.all(
            // We assume it's okay to start a huge amount of I/O requests in parallel, that the
            // OS is going to make sense of it. If it's not okay just wrap getFileType in
            // PromiseUtils.serializeWithType('getFileType', () => getFileType(hash))
            allHashes.map((hash: SHA256Hash): Promise<string> => getFileType(hash))
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // The key (string) is a ONE object type name or 'BINARY'
    const typeCounts: {[string]: number} = types.reduce(
        (counts: {[string]: number}, type: string) => {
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
    const planHashes: Array<SHA256Hash> = allHashes.filter(
        // Array "types" was created 1:1 from "allHashes", i.e. we can simply use the current
        // index to see the type for "hash" in that array.
        (_hash: SHA256Hash, index: number) => types[index] === 'Plan'
    );

    // Find all PlanEnd objects for the Plans. "settleParallel" is a MUST since missing PlanEnd
    // objects (causing rejected promises) is exactly what we are looking for.
    // NO try/catch BECAUSE settleParallel() NEVER REJECTS
    const planEndObjects: Array<PlanEndObj | Error> = await settleParallel(
        planHashes.map(
            async (planHash: SHA256Hash): Promise<PlanEndObj> =>
                // Not using StorageBase.exists(planHash), instead be even more stringent by
                // checking the validity of the PlanEnd objects by reading and sending them
                // through the parser (done by getObjectWithType) and also checking the type
                getObjectWithType(
                    await calculatePlanEndHash(planHash),
                    'PlanEnd'
                )
        )
    );

    // Find all Plan hashes for which there is no PlanEnd object
    const nrUnfinishedPlans: Array<SHA256Hash> = planEndObjects.reduce(
        (arr: Array<SHA256Hash>, current: PlanEndObj | Error, index: number) => {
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

export {storageObjectsOverview};
