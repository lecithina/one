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

/**
 * @typedef {object} StorageObjectsOverview
 * @property {number} nrFiles
 * @property {SHA256Hash[]} unfinishedPlans
 */
export interface StorageObjectsOverview {
    nrFiles: number;
    unfinishedPlans: Array<SHA256Hash<Plan>>;
    typeCounts: Record<string | 'BLOB', number>;
}

import type {Plan} from './recipes';
import {STORAGE} from './storage-base-common';
import {exists, getFileType, listAllObjectHashes} from './system/storage-base';
import type {SHA256Hash} from './util/type-checks';

/**
 * TODO Look in tmp storage now
 * Checks the entire storage for aborted Plans (Plan object exists but no Plan object). If a
 * Plan hash is given only that Plan is checked.
 * @static
 * @async
 * @returns {Promise<StorageObjectsOverview>}
 */
export async function storageObjectsOverview(): Promise<StorageObjectsOverview> {
    const allHashes = await listAllObjectHashes();

    // This array is laid out "parallel" to allHashes, i.e. each element in this array corresponds
    // to the element in allHashes.
    const types = await Promise.all(
        // We assume it's okay to start a huge amount of I/O requests in parallel, that the
        // OS is going to make sense of it. If it's not okay just wrap getFileType in
        // PromiseUtils.serializeWithType('getFileType', () => getFileType(hash))
        allHashes.map(hash => getFileType(hash))
    );

    // The key (string) is a ONE object type name or 'BLOB'
    const typeCounts = types.reduce((counts, type) => {
        if (counts[type]) {
            counts[type] += 1;
        } else {
            counts[type] = 1;
        }

        return counts;
    }, {} as Record<string | 'BLOB', number>);

    // COMBINE INFORMATION FROM "allHashes" AND "types":
    // Find all hashes that are Plan objects (Error values from unknown types can simply be ignored)
    const planHashes = allHashes.filter(
        // Array "types" was created 1:1 from "allHashes", i.e. we can simply use the current
        // index to see the type for "hash" in that array.
        (_hash, index) => types[index] === 'Plan'
    ) as Array<SHA256Hash<Plan>>;

    const planEndObjectExists = await Promise.all(
        planHashes.map(planHash => exists(planHash, STORAGE.TMP))
    );

    // TODO Find all Plan hashes for which there is no Plan object
    const unfinishedPlans = planEndObjectExists.reduce(
        (arr, current, index) => {
            if (!current) {
                arr.push(planHashes[index]);
            }

            return arr;
        },
        [] as Array<SHA256Hash<Plan>> // Can be empty => needs initial value
    );

    return {
        nrFiles: allHashes.length,
        unfinishedPlans,
        typeCounts
    };
}
