#!/usr/bin/env node
'use strict';

/* eslint-disable no-console */

/**
 * Find hashes of unfinished Plans
 *
 * ## Usage:
 *
 * ```
 *   node ./lib/tools/storage-statistics.js PATH_TO_STORAGE
 * ```
 *
 * or just
 *
 * ```
 *   ./lib/tools/storage-statistics.js PATH_TO_STORAGE
 * ```
 * @file
 */

import {initInstance} from '../instance';
import {storageObjectsOverview} from '../storage-statistics';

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
async function run(): Promise<void> {
    await initInstance({
        type: 'InstanceOptions',
        email: 'foo@bar.com',
        secret: '',
        instanceName: 'Dontcare',
        directory: directory
    });

    const result = await storageObjectsOverview();

    const unfinished = result.unfinishedPlans;

    let output = `
Total nr. of files: ${result.nrFiles}

Nr. of objects by type:

${Object.keys(result.typeCounts)
    .sort()
    .map(type => '  ' + type + ': ' + result.typeCounts[type])
    .join('\n')}

Nr. of unfinished Plans: ${unfinished.length}
`;

    if (unfinished.length > 0) {
        output += '\nHashes of unfinished Plan objects:\n' + JSON.stringify(unfinished, null, 4);
    }

    console.log(output);
}

run().catch(console.error);
