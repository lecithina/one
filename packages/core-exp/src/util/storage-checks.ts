/* eslint-disable no-await-in-loop */
/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2023
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

import {createError} from '../errors.js';
import type {BLOB, HashTypes} from '../recipes.js';
import {readBlobAsArrayBuffer} from '../storage-blob.js';
import {getObject} from '../storage-unversioned-objects.js';
import {getIdObject} from '../storage-versioned-objects.js';
import {getFileType, listAllObjectHashes, readUTF8TextFile} from '../system/storage-base.js';
import {findLinkedHashesAndItempropsInObject} from './object-find-links.js';
import {createReadonlyTrackingObj} from './object.js';
import {isFunction} from './type-checks-basic.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';

export interface StorageCheckStatistics {
    nrFilesVisited: number;
    nrIdObjectsVisited: number;
    nrObjectsVisited: number;
    nrBlobsVisited: number;
    nrClobsVisited: number;
    problems: Map<SHA256Hash<HashTypes> | SHA256IdHash, string[]>;
}

let checkIsRunning = false;

/**
 * Function to check storage integrity of storage space "objects". It iterates over all files
 * and checks if all linked hashs exist and are readable, and if all links have the correct tyoe
 * asked for in the recipe.
 * @static
 * @param {function(string):undefined} [onProblemCb]
 * @param {function(StorageCheckStatistics):undefined} [onProgressCb]
 * @returns {Promise<StorageCheckStatistics>}
 */
export async function checkAllObjectHashes(
    onProblemCb: (problem: string) => void = () => undefined,
    onProgressCb: (stats: Readonly<StorageCheckStatistics>) => void = () => undefined
): Promise<StorageCheckStatistics> {
    function addProblem(hash: SHA256Hash<HashTypes> | SHA256IdHash, msg: string): void {
        const issueList = Stats.problems.get(hash) || [];
        issueList.push(msg);
        Stats.problems.set(hash, issueList);
        onProblemCb(msg);
    }

    if (checkIsRunning) {
        throw createError('USC-CAOH1');
    }

    checkIsRunning = true;

    const Stats: StorageCheckStatistics = {
        nrFilesVisited: 0,
        nrIdObjectsVisited: 0,
        nrObjectsVisited: 0,
        nrBlobsVisited: 0,
        nrClobsVisited: 0,
        problems: new Map()
    };

    const ReadonlyStats = createReadonlyTrackingObj(Stats);

    let reportInterval: undefined | ReturnType<typeof setInterval>;

    if (isFunction(onProgressCb)) {
        reportInterval = setInterval(() => {
            onProgressCb(ReadonlyStats);
        }, 750);
    }

    const hashes = await listAllObjectHashes();

    for (const hash of hashes) {
        Stats.nrFilesVisited += 1;

        const type = await getFileType(hash);

        if (type === 'BLOB') {
            Stats.nrBlobsVisited += 1;

            try {
                // TEST if it's possible to read the file (test for corruption)
                await readBlobAsArrayBuffer(hash as SHA256Hash<BLOB>);
            } catch (err) {
                addProblem(hash, `${hash} (${type}): Problem attempting to read: ${err.message}`);
            }

            continue;
        }

        if (type === 'CLOB') {
            Stats.nrClobsVisited += 1;

            try {
                // TEST if it's possible to read the file (test for corruption)
                await readUTF8TextFile(hash);
            } catch (err) {
                addProblem(hash, `${hash} (${type}): Problem attempting to read: ${err.message}`);
            }

            continue;
        }

        // TODO Check reverse maps and, for versioned and for ID objects, version maps

        if (type.endsWith(' [ID]')) {
            Stats.nrIdObjectsVisited += 1;

            try {
                const obj = await getIdObject(hash as SHA256IdHash);
                const deps = findLinkedHashesAndItempropsInObject(obj);
            } catch (err) {
                addProblem(hash, `${hash} (${type}): Problem attempting to read: ${err.message}`);
            }

            continue;
        }

        Stats.nrIdObjectsVisited += 1;

        try {
            const obj = await getObject(hash as SHA256Hash);
            const deps = findLinkedHashesAndItempropsInObject(obj);
        } catch (err) {
            addProblem(hash, `${hash} (${type}): Problem attempting to read: ${err.message}`);
        }
    }

    if (reportInterval !== undefined) {
        clearInterval(reportInterval);
    }

    checkIsRunning = false;

    return Stats;
}
