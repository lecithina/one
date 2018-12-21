#!/usr/bin/env node
// @flow
'use strict';

/* eslint-disable no-console */

/**
 * Find hashes of unfinished Plans
 *
 * Usage:
 *
 *   flow-node ./tools/storage-statistics.js
 *
 * @module
 */

import type {OneObjectTypeNames} from '../core-types.js';
import type {StorageObjectsOverview} from '../storage-statistics.js';

import * as Instance from '../instance.js';
import * as StorageStatistics from '../storage-statistics.js';

const directory = process.argv[2];

if (!directory) {
    console.log(
        '\nUsage: ./tools/storage-statistics.js [path]\n' +
        '\nExample: ./tools/storage-statistics.js /C/ONE/\n'
    );
    process.exit(0);
}

/**
 * @static
 * @returns {Promise<void>}
 */
async function run () {
    await Instance.init({
        type: 'InstanceOptions',
        email: 'foo@bar.com',
        instanceName: 'Dontcare',
        directory: directory
    });

    const result: StorageObjectsOverview = await StorageStatistics.storageObjectsOverview();

    const unfinished: Array<SHA256Hash> = result.nrUnfinishedPlans;

    let output: string = `
Total nr. of files: ${result.nrFiles}

Nr. of objects by type:

${(Object.keys(result.typeCounts): any)
    .sort()
    .map((type: OneObjectTypeNames) => '  ' + type + ': ' + result.typeCounts[type])
    .join('\n')}

Nr. of unfinished Plans: ${unfinished.length}
`;

    if (unfinished.length > 0) {
        output += '\nHashes of unfinished Plan objects:\n' +
            JSON.stringify(unfinished, null, 4);
    }

    console.log(output);
}

run().catch(console.error);
