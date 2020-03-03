"use strict";

var _logger = require("../lib/logger");

var _objectGraphIterator = require("../lib/object-graph-iterator");

var _reverseMapQuery = require("../lib/reverse-map-query");

var _chumSyncCommon = require("./_chum-sync-common");

var _helpers = require("./_helpers");

var _object = require("../lib/util/object");

var _instance = require("../lib/instance");

(0, _logger.start)({
  includeInstanceName: true,
  types: ['alert', 'error']
});
let reportInterval;

async function iteratorTest(dir) {
  await (0, _helpers.init)({
    email: _chumSyncCommon.CONFIGURATION.alice.initialDataObj.email,
    name: _chumSyncCommon.CONFIGURATION.alice.initialDataObj.instanceName,
    dbKey: dir,
    deleteDb: false,
    initiallyEnabledReverseMapTypes: []
  });
  const bobId = await (0, _object.calculateIdHashOfObj)(_chumSyncCommon.CONFIGURATION.bob.person);
  const accessObjHashes = [...(await (0, _reverseMapQuery.getAllValues)(bobId, true, 'Access')), ...(await (0, _reverseMapQuery.getAllValues)(bobId, true, 'AccessMutable'))].map(entry => entry.toHash);
  let count = 0;
  reportInterval = setInterval(() => {
    const mem = (0, _helpers.objWithNumberValuesToReadableStr)(process.memoryUsage());
    console.log(`Current tree #${count}, ${mem}`);
  }, 1000);
  console.log('\nBottom-up, nr. trees: ', accessObjHashes.length);

  for (const accessObjHash of accessObjHashes) {
    count += 1;
    await (0, _objectGraphIterator.iterateGraphFromObject)(accessObjHash, ({
      hash,
      links,
      path,
      hashesForIdReferences
    }) => {}, {
      topDown: false,
      idObjectsLatestOnly: false
    });
  }

  count = 0;
  console.log('\nTop-down, nr. trees: ', accessObjHashes.length);

  for (const accessObjHash of accessObjHashes) {
    count += 1;
    await (0, _objectGraphIterator.iterateGraphFromObject)(accessObjHash, ({
      hash,
      links,
      path,
      hashesForIdReferences
    }) => {}, {
      topDown: true,
      idObjectsLatestOnly: false
    });
  }

  clearInterval(reportInterval);
  (0, _instance.closeInstance)();
}

async function run() {
  await iteratorTest(_chumSyncCommon.CONFIGURATION.alice.initialDataObj.directory + '-large-deep');
  await iteratorTest(_chumSyncCommon.CONFIGURATION.alice.initialDataObj.directory + '-large-shallow');
}

run().then(console.log).catch(err => {
  if (reportInterval !== undefined) {
    clearInterval(reportInterval);
  }

  console.error(err);
});