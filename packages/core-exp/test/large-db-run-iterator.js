"use strict";

var _logger = require("../lib/logger");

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
  const accessObjs = await (0, _reverseMapQuery.getAllEntries)(bobId, true, 'Access');
  const mutAccessObjs = await (0, _reverseMapQuery.getAllEntries)(bobId, true, 'AccessMutable');
  console.log('ACCESS:', accessObjs);
  console.log('ACCESSMUTABLE:', mutAccessObjs);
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