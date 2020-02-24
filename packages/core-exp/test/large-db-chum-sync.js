"use strict";

var _child_process = require("child_process");

var _chumSync = require("../lib/chum-sync");

var _logger = require("../lib/logger");

var _messageBus = require("../lib/message-bus");

var _storage = require("../lib/storage");

var _storageUnversionedObjects = require("../lib/storage-unversioned-objects");

var _storageVersionedObjects = require("../lib/storage-versioned-objects");

var _storageBase = require("../lib/system/storage-base");

var _storageStreams = require("../lib/system/storage-streams");

var CommunicationServer = require("../lib/tools/communication-server");

var _object = require("../lib/util/object");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var _chumSyncCommon = require("./_chum-sync-common");

var _helpers = require("./_helpers");

var _instance = require("../lib/instance");

const FAKE_STORAGE_WRITE_API = {
  storeUnversionedObject: _storageUnversionedObjects.storeUnversionedObject,
  createFileWriteStream: _storageStreams.createFileWriteStream,
  storeVersionedObject: obj => (0, _storageVersionedObjects.storeVersionedObject)(obj, '0'.repeat(64)),
  storeUTF8Clob: _storageBase.storeUTF8Clob,
  createManyObjectsThroughPureSubPlan: (planOptions, ...args) => (0, _storage.createManyObjectsThroughPurePlan)(planOptions, args)
};
const MessageBus = (0, _messageBus.createMessageBus)('test:chum-sync-alice');
(0, _logger.start)({
  includeInstanceName: true,
  types: ['alert', 'error']
});
let bobsProcess;
let reportInterval;
const requests = new Map();
let requestId = 0;

function sendToBob(type, data) {
  return new Promise((resolve, reject) => {
    MessageBus.send('log', 'sendToBob ' + type + (data === undefined ? '' : ', ' + JSON.stringify(data)));
    bobsProcess.send({
      type,
      id: requestId,
      data
    });
    requests.set(requestId, [resolve, reject]);
    requestId += 1;
  });
}

function forkBob() {
  MessageBus.send('log', 'TEST SETUP "BEFORE" (forks Bob)');
  bobsProcess = (0, _child_process.fork)('./test/chum-sync-bob', undefined, {
    stdio: ['pipe', 'pipe', 'pipe', 'ipc']
  });

  if (!(0, _typeChecksBasic.isObject)(bobsProcess.stdout) || !(0, _typeChecksBasic.isObject)(bobsProcess.stderr)) {
    throw new Error('No stdout or stderr on Bob');
  }

  bobsProcess.stdout.on('data', data => {
    const buff = Buffer.from(data);
    process.stdout.write('[BOB] ' + buff.toString('utf8'));
  });
  bobsProcess.stderr.on('data', data => {
    const buff = Buffer.from(data);
    process.stdout.write('[BOB] ERROR: ' + buff.toString('utf8'));
  });
  bobsProcess.on('message', json => {
    const msg = JSON.parse(json);
    const [resolve, reject] = requests.get(msg.id) || [undefined, undefined];

    if (!resolve || !reject) {
      throw new Error('No resolve or reject (undefined), id: ' + msg.id);
    }

    if ((0, _typeChecksBasic.isObject)(msg.error)) {
      reject(msg.error);
    } else {
      resolve(msg.data);
    }

    requests.delete(msg.id);
  });
}

async function chumTest(dir) {
  CommunicationServer.stop();
  CommunicationServer.start({
    silent: true
  });
  await Promise.all([sendToBob(_chumSyncCommon.FUNCTION.init), (0, _helpers.init)({
    email: _chumSyncCommon.CONFIGURATION.alice.initialDataObj.email,
    name: _chumSyncCommon.CONFIGURATION.alice.initialDataObj.instanceName,
    dbKey: dir,
    deleteDb: false,
    initiallyEnabledReverseMapTypes: []
  })]);
  const chumStart = Date.now();
  const bobPromise = sendToBob(_chumSyncCommon.FUNCTION.emptyChum);
  bobPromise.catch(e => console.log('BOB:', e));
  console.log('\n\nALICE [START]: ', (0, _helpers.objWithNumberValuesToReadableStr)(process.memoryUsage()));
  const alicePromise = (0, _chumSync.createObjects)(FAKE_STORAGE_WRITE_API, {
    commServerUrl: `ws://${_chumSyncCommon.CONFIGURATION.testConnection.host}:${_chumSyncCommon.CONFIGURATION.testConnection.port}`,
    commServerGroupName: `${_chumSyncCommon.CONFIGURATION.alice.person.name}:${_chumSyncCommon.CONFIGURATION.bob.person.name}`,
    chumName: 'MochaTest',
    localInstanceName: _chumSyncCommon.CONFIGURATION.alice.instance.name,
    remoteInstanceName: _chumSyncCommon.CONFIGURATION.bob.instance.name,
    personForAuthAtRemote: await (0, _object.calculateIdHashOfObj)(_chumSyncCommon.CONFIGURATION.alice.person),
    secretForAuthAtRemote: 'fcfbfb1301e2cd426744d8d8f81794547f9225371b8c4e122ecea1596b441d81',
    getStopFunction: wsClose => wsClose,
    keepRunning: false,
    idObjectLatestOnly: false,
    maxNotificationDelay: 20
  });
  reportInterval = setInterval(() => {
    console.log('ALICE: ', (0, _helpers.objWithNumberValuesToReadableStr)(process.memoryUsage()));
    sendToBob('report memory usage').then(data => console.log('BOB: ', (0, _helpers.objWithNumberValuesToReadableStr)(data)));
  }, 1000);
  const alice = await alicePromise;
  clearInterval(reportInterval);
  console.log(`CHUM - DONE ${Math.round((Date.now() - chumStart) / 1000)} s`);
  const bob = await bobPromise;
  console.log('\nALICE Chum object');
  console.log('Errors', alice.obj.errors);
  console.log('AtoBObjects (nr)', alice.obj.AtoBObjects.length);
  console.log('BtoAObjects (nr)', alice.obj.BtoAObjects.length);
  console.log('AtoBOther (nr)', alice.obj.AtoBOther.length);
  console.log('BtoAOther (nr)', alice.obj.BtoAOther.length);
  console.log('Statistics', alice.obj.statistics);
  console.log('Unacknowledged', alice.obj.unacknowledged);
  console.log('Alice errors: ', alice.obj.errors);
  console.log('\nBOB Chum object');
  console.log('Errors', bob.obj.errors);
  console.log('AtoBObjects (nr)', bob.obj.AtoBObjects.length);
  console.log('BtoAObjects (nr)', bob.obj.BtoAObjects.length);
  console.log('AtoBOther (nr)', bob.obj.AtoBOther.length);
  console.log('BtoAOther (nr)', bob.obj.BtoAOther.length);
  console.log('Statistics', bob.obj.statistics);
  console.log('Unacknowledged', bob.obj.unacknowledged);
  console.log('Bob errors: ', bob.obj.errors);
  await sendToBob(_chumSyncCommon.FUNCTION.deleteTestDB);
  (0, _instance.closeInstance)();
  CommunicationServer.stop();
}

async function run() {
  forkBob();
  await chumTest(_chumSyncCommon.CONFIGURATION.alice.initialDataObj.directory + '-large-deep');
  await chumTest(_chumSyncCommon.CONFIGURATION.alice.initialDataObj.directory + '-large-shallow');
  bobsProcess.disconnect();
}

run().then(console.log).catch(err => {
  if (reportInterval !== undefined) {
    clearInterval(reportInterval);
  }

  console.error(err);
});