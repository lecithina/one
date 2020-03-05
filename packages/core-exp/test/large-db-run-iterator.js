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
  let maxRSS = 0;
  let maxHeapUsed = 0;
  let maxHeapTotal = 0;
  reportInterval = setInterval(() => {
    const mem = (0, _helpers.objWithNumberValuesToReadableStr)(process.memoryUsage());
    console.log(`Current tree #${count}, ${mem}`);
  }, 1000);
  console.log(`\nBottom-up, nr. trees: ${accessObjHashes.length}\n`);

  for (const accessObjHash of accessObjHashes) {
    count += 1;
    await (0, _objectGraphIterator.iterateGraphFromObject)(accessObjHash, ({
      hash,
      links,
      path,
      hashesForIdReferences
    }) => {
      const {
        rss,
        heapUsed,
        heapTotal
      } = process.memoryUsage();

      if (rss > maxRSS) {
        maxRSS = rss;
      }

      if (heapUsed > maxHeapUsed) {
        maxHeapUsed = heapUsed;
      }

      if (heapTotal > maxHeapTotal) {
        maxHeapTotal = heapTotal;
      }
    }, {
      topDown: false,
      idObjectsLatestOnly: false
    });
  }

  console.log(`\nBottom-up, max RSS ${(0, _helpers.humanReadablyByteCount)(maxRSS)}, heapUsed ${(0, _helpers.humanReadablyByteCount)(maxHeapUsed)}, heapTotal ${(0, _helpers.humanReadablyByteCount)(maxHeapTotal)}`);
  count = 0;
  maxRSS = 0;
  maxHeapUsed = 0;
  maxHeapTotal = 0;
  console.log(`\nTop-down, nr. trees: ${accessObjHashes.length}\n`);

  for (const accessObjHash of accessObjHashes) {
    count += 1;
    await (0, _objectGraphIterator.iterateGraphFromObject)(accessObjHash, ({
      hash,
      links,
      path,
      hashesForIdReferences
    }) => {
      const {
        rss,
        heapUsed,
        heapTotal
      } = process.memoryUsage();

      if (rss > maxRSS) {
        maxRSS = rss;
      }

      if (heapUsed > maxHeapUsed) {
        maxHeapUsed = heapUsed;
      }

      if (heapTotal > maxHeapTotal) {
        maxHeapTotal = heapTotal;
      }
    }, {
      topDown: true,
      idObjectsLatestOnly: false
    });
  }

  console.log(`\nTop-down, max RSS ${(0, _helpers.humanReadablyByteCount)(maxRSS)}, heapUsed ${(0, _helpers.humanReadablyByteCount)(maxHeapUsed)}, heapTotal ${(0, _helpers.humanReadablyByteCount)(maxHeapTotal)}`);
  clearInterval(reportInterval);
  (0, _instance.closeInstance)();
}

async function run() {
  await iteratorTest(_chumSyncCommon.CONFIGURATION.alice.initialDataObj.directory + '-large-deep');
}

run().then(console.log).catch(err => {
  if (reportInterval !== undefined) {
    clearInterval(reportInterval);
  }

  console.error(err);
});