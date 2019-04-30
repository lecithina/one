#!/usr/bin/env node
'use strict';

/* eslint-disable no-console */

/**
 * Find hashes of unfinished Plans
 *
 * Usage:
 *
 *   node ./lib/tools/storage-statistics.js
 *
 * @module
 */

import {SHA256Hash} from '../core-types';
import {initInstance} from '../instance';
import {storageObjectsOverview, StorageObjectsOverview} from '../storage-statistics';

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
async function run (): Promise<void> {
    await initInstance({
        type: 'InstanceOptions',
        email: 'foo@bar.com',
        instanceName: 'Dontcare',
        directory: directory
    });

    const result: StorageObjectsOverview = await storageObjectsOverview();

    const unfinished: Array<SHA256Hash> = result.unfinishedPlans;

    let output: string = `
Total nr. of files: ${result.nrFiles}

Nr. of objects by type:

${Object.keys(result.typeCounts)
    .sort()
    .map(type => '  ' + type + ': ' + result.typeCounts[type])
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
