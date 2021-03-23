#!/usr/bin/env node
'use strict';

/* eslint-disable no-console */

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2020
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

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
 * @module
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
 * @returns {Promise<undefined>}
 */
async function run(): Promise<void> {
    await initInstance({
        email: 'foo@bar.com',
        secret: '',
        name: 'Dontcare',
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
