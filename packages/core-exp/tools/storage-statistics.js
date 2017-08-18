#!/usr/bin/env flow-node
//      
'use strict';

/* eslint-disable no-console */

/**
 * @file Find hashes of unfinished Plans
 *
 * Usage:
 *
 *   flow-node ./tools/storage-statistics.js
 */

                                                                      
                                                                  

const Instance = require('../lib/instance.js');
const StorageStatistics = require('../lib/storage-statistics.js');

const directory = process.argv[2];

if (!directory) {
    console.log(
        '\nUsage: ./tools/storage-statistics.js [path]\n' +
        '\nExample: ./tools/storage-statistics.js /C/ONE/\n'
    );
    process.exit(0);
}

const run = async function () {
    await Instance.init({
        email: 'foo@bar.com',
        instanceName: 'Dontcare',
        directory: directory,
        createDirectoryIfMissing: false
    });

    const result                         = await StorageStatistics.storageObjectsOverview();

    const unfinished                    = result.nrUnfinishedPlans;

    let output         = `
Total nr. of files: ${result.nrFiles}

Nr. of objects by type:

${(Object.keys(result.typeCounts)     )
    .sort()
    .map((type                    ) => '  ' + type + ': ' + result.typeCounts[type])
    .join('\n')}

Nr. of unfinished Plans: ${unfinished.length}
`;

    if (unfinished.length > 0) {
        output += '\nHashes of unfinished Plan objects:\n' +
            JSON.stringify(unfinished, null, 4);
    }

    console.log(output);
};

run().catch(console.error);
