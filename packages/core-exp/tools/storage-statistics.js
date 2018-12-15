#!/usr/bin/env node
'use strict';

var _interopRequireWildcard = require("@babel/runtime/helpers/interopRequireWildcard");

var Instance = _interopRequireWildcard(require("../instance.js"));

var StorageStatistics = _interopRequireWildcard(require("../storage-statistics.js"));

const directory = process.argv[2];

if (!directory) {
  console.log('\nUsage: ./tools/storage-statistics.js [path]\n' + '\nExample: ./tools/storage-statistics.js /C/ONE/\n');
  process.exit(0);
}

const run = async function () {
  await Instance.init({
    type: 'InstanceOptions',
    email: 'foo@bar.com',
    instanceName: 'Dontcare',
    directory: directory
  });
  const result = await StorageStatistics.storageObjectsOverview();
  const unfinished = result.nrUnfinishedPlans;
  let output = `
Total nr. of files: ${result.nrFiles}

Nr. of objects by type:

${Object.keys(result.typeCounts).sort().map(type => '  ' + type + ': ' + result.typeCounts[type]).join('\n')}

Nr. of unfinished Plans: ${unfinished.length}
`;

  if (unfinished.length > 0) {
    output += '\nHashes of unfinished Plan objects:\n' + JSON.stringify(unfinished, null, 4);
  }

  console.log(output);
};

run().catch(console.error);