"use strict";

var _chai = require("chai");

var _child_process = require("child_process");

var _access = require("../lib/access");

var _chumSync = require("../lib/chum-sync");

var _logger = require("../lib/logger");

var _messageBus = require("../lib/message-bus");

var _storage = require("../lib/storage");

var _storageBaseCommon = require("../lib/storage-base-common");

var _storageUnversionedObjects = require("../lib/storage-unversioned-objects");

var _storageVersionedObjects = require("../lib/storage-versioned-objects");

var _cryptoHelpers = require("../lib/system/crypto-helpers");

var _storageBase = require("../lib/system/storage-base");

var _storageStreams = require("../lib/system/storage-streams");

var CommunicationServer = require("../lib/tools/communication-server");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var _chumSyncCommon = require("./_chum-sync-common");

var _storageHelpers = require("./_storage-helpers");

(0, _logger.start)({
  includeInstanceName: true,
  types: ['error']
});
const MessageBus = (0, _messageBus.createMessageBus)('test:chum-sync-alice');
const TIMEOUT = 1000000;
const FAKE_STORAGE_WRITE_API = {
  storeUnversionedObject: _storageUnversionedObjects.storeUnversionedObject,
  createFileWriteStream: _storageStreams.createFileWriteStream,
  storeVersionedObject: obj => (0, _storageVersionedObjects.storeVersionedObject)(obj, '0'.repeat(64)),
  storeUTF8Clob: _storageBase.storeUTF8Clob,
  createManyObjectsThroughPureSubPlan: (planOptions, ...args) => (0, _storage.createManyObjectsThroughPurePlan)(planOptions, args)
};

function humanReadablyByteCount(size) {
  const i = size === 0 ? 0 : Math.floor(Math.log(size) / Math.log(1024));
  return Number(size / Math.pow(1024, i)).toFixed(2) + ' ' + ['B', 'kB', 'MB', 'GB', 'TB'][i];
}

function objWithNumberValuesToReadableStr(obj) {
  return Object.keys(obj).map(key => (0, _typeChecksBasic.isNumber)(obj[key]) ? `${key}: ${humanReadablyByteCount(obj[key])}` : JSON.stringify(obj[key])).join(', ');
}

async function createTestFiles(WriteStorage, moduleCreateRandomString, depth = 1000, previousLastRoot) {
  function createRandKVMapObj() {
    return WriteStorage.storeUnversionedObject({
      type: 'OneTest$KeyValueMap',
      name: `Demo Map ${Math.floor(Math.random() * 10000)}`,
      keyJsType: 'string',
      valueJsType: 'string',
      item: Array.from({
        length: Math.floor(Math.random() * 26) + 2
      }, (_x, i) => ({
        key: String(i * 10),
        value: [String(i * 100)]
      }))
    });
  }

  async function createRandEmailObj(versionCount = 1) {
    const messageId = await moduleCreateRandomString(64);

    for (let i = 0; i < versionCount - 1; i++) {
      await WriteStorage.storeVersionedObject({
        type: 'OneTest$Email',
        messageID: messageId,
        date: Date.now() - Math.floor(Math.random() * 10000),
        subject: await moduleCreateRandomString(100)
      });
    }

    return await WriteStorage.storeVersionedObject({
      type: 'OneTest$Email',
      messageID: messageId,
      date: Date.now() - Math.floor(Math.random() * 10000),
      subject: await moduleCreateRandomString(100)
    });
  }

  async function createRandomBlob() {
    const blob1Stream = WriteStorage.createFileWriteStream();
    blob1Stream.promise.catch(err => console.log(err));

    for (let i = 1; i < Math.floor(Math.random() * 32) + 2; i++) {
      const uint8Array = new Uint8Array(256);

      for (let j = 0; j < uint8Array.byteLength; j++) {
        uint8Array[j] = i * j % 255;
      }

      blob1Stream.write(uint8Array.buffer);
    }

    return await blob1Stream.end();
  }

  async function createRandomClob() {
    return await WriteStorage.storeUTF8Clob((await moduleCreateRandomString(Math.floor(Math.random() * 2049) + 100)));
  }

  let lastRoot = previousLastRoot;

  for (let i = 0; i < depth; i++) {
    lastRoot = await WriteStorage.storeUnversionedObject({
      type: 'OneTest$ReferenceTest',
      versionedRef: Math.random() < 0.6 ? [(await createRandEmailObj()).hash] : undefined,
      unversionedRef: lastRoot ? [lastRoot.hash] : [(await createRandKVMapObj()).hash],
      idRef: Math.random() < 0.01 ? [(await createRandEmailObj(Math.floor(Math.random() * 100))).idHash] : undefined,
      blob: Math.random() < 0.1 ? [(await createRandomBlob()).hash] : undefined,
      clob: Math.random() < 0.1 ? [(await createRandomClob()).hash] : undefined
    });
  }

  if (lastRoot === undefined) {
    throw new Error('lastRoot is undefined, "depth": ' + depth);
  }

  return lastRoot;
}

describe('ChumSync Alice Deep Graph tests', () => {
  let defaultInitialChumObj;
  let BobsProcess;
  let bobIdRef;
  const requests = new Map();
  let requestId = 0;
  const roots = [];

  function sendToBob(type, data) {
    return new Promise((resolve, reject) => {
      MessageBus.send('log', 'sendToBob ' + type + (data === undefined ? '' : ', ' + JSON.stringify(data)));
      BobsProcess.send({
        type,
        id: requestId,
        data
      });
      requests.set(requestId, [resolve, reject]);
      requestId += 1;
    });
  }

  before(async function runBefore() {
    MessageBus.send('log', 'TEST SETUP "BEFORE" (forks Bob)');
    BobsProcess = (0, _child_process.fork)('./test/chum-sync-bob', undefined, {
      stdio: ['pipe', 'pipe', 'pipe', 'ipc']
    });

    if (!(0, _typeChecksBasic.isObject)(BobsProcess.stdout) || !(0, _typeChecksBasic.isObject)(BobsProcess.stderr)) {
      throw new Error('No stdout or stderr on Bob');
    }

    BobsProcess.stdout.on('data', data => {
      const buff = Buffer.from(data);
      process.stdout.write('[BOB] ' + buff.toString('utf8'));
    });
    BobsProcess.stderr.on('data', data => {
      const buff = Buffer.from(data);
      process.stdout.write('[BOB] ERROR: ' + buff.toString('utf8'));
    });
    BobsProcess.on('message', json => {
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
    CommunicationServer.stop();
    CommunicationServer.start({
      silent: true
    });
    await Promise.all([sendToBob(_chumSyncCommon.FUNCTION.init), (0, _storageHelpers.init)({
      email: _chumSyncCommon.CONFIGURATION.alice.initialDataObj.email,
      name: _chumSyncCommon.CONFIGURATION.alice.initialDataObj.instanceName,
      dbKey: _chumSyncCommon.CONFIGURATION.alice.initialDataObj.directory + '-large',
      deleteDb: false
    })]);
    const [alice, bob] = await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_LATEST
      }
    }, _chumSyncCommon.CONFIGURATION.alice.person, _chumSyncCommon.CONFIGURATION.bob.person);
    bobIdRef = bob.idHash;
    defaultInitialChumObj = {
      commServerUrl: `ws://${_chumSyncCommon.CONFIGURATION.testConnection.host}:${_chumSyncCommon.CONFIGURATION.testConnection.port}`,
      commServerGroupName: `${_chumSyncCommon.CONFIGURATION.alice.person.name}:${_chumSyncCommon.CONFIGURATION.bob.person.name}`,
      chumName: 'MochaTest',
      localInstanceName: _chumSyncCommon.CONFIGURATION.alice.instance.name,
      remoteInstanceName: _chumSyncCommon.CONFIGURATION.bob.instance.name,
      personForAuthAtRemote: alice.idHash,
      secretForAuthAtRemote: 'fcfbfb1301e2cd426744d8d8f81794547f9225371b8c4e122ecea1596b441d81',
      getStopFunction: wsClose => wsClose,
      keepRunning: false,
      idObjectLatestOnly: false,
      maxNotificationDelay: 20
    };
  });
  after(async function runAfter() {
    await sendToBob(_chumSyncCommon.FUNCTION.deleteTestDB);
    BobsProcess.disconnect();
    CommunicationServer.stop();
  });
  it('should create a lot of test files', async function () {
    this.timeout(TIMEOUT);

    if ((await (0, _storageBase.listAllIdHashes)()).length > 20) {
      console.log('Test files already exist');
      return;
    }

    const chumTestPlan = `'use strict;'
            module.exports.createObjects = ${createTestFiles.toString()}`;
    const codeCreationResult = await (0, _storageHelpers.createCodeModule)('LargeChumTestPlan', chumTestPlan);
    (0, _chai.expect)(codeCreationResult.obj.type).to.equal('Module');
    (0, _chai.expect)(codeCreationResult.obj.name).to.equal('@module/LargeChumTestPlan');
    (0, _chai.expect)(codeCreationResult.obj.requires.length).to.equal(0);
    (0, _chai.expect)(codeCreationResult.obj.code).to.equal((await (0, _cryptoHelpers.createCryptoHash)(chumTestPlan)));
    console.log('TEST FILE CREATION - START');
    const testFileCreationStart = Date.now();

    for (let nrAccessibleGraphs = 0; nrAccessibleGraphs < 20; nrAccessibleGraphs++) {
      const root = await createTestFiles(FAKE_STORAGE_WRITE_API, _cryptoHelpers.createRandomString, 10000);
      roots.push(root);
      await (0, _access.createObjects)(FAKE_STORAGE_WRITE_API, [{
        object: root.hash,
        person: [bobIdRef],
        group: [],
        mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
      }]);
    }

    console.log(`TEST FILE CREATION - DONE ${Math.round((Date.now() - testFileCreationStart) / 1000)} s`);
  });
  it('should run a full sync using previously created objects', async function () {
    this.timeout(TIMEOUT);
    const chumStart = Date.now();
    const bobPromise = sendToBob(_chumSyncCommon.FUNCTION.emptyChum);
    bobPromise.catch(e => console.log('BOB:', e));
    console.log('ALICE [START]: ', objWithNumberValuesToReadableStr(process.memoryUsage()));
    const alicePromise = (0, _chumSync.createObjects)(FAKE_STORAGE_WRITE_API, defaultInitialChumObj);
    const reportInterval = setInterval(() => {
      console.log('ALICE: ', objWithNumberValuesToReadableStr(process.memoryUsage()));
      sendToBob('report memory usage').then(data => console.log('BOB: ', objWithNumberValuesToReadableStr(data)));
    }, 1000);
    const alice = await alicePromise;
    clearInterval(reportInterval);
    console.log('ALICE Chum object');
    console.log('Errors', alice.obj.errors);
    console.log('AtoBObjects (nr)', alice.obj.AtoBObjects.length);
    console.log('BtoAObjects (nr)', alice.obj.BtoAObjects.length);
    console.log('AtoBOther (nr)', alice.obj.AtoBOther.length);
    console.log('BtoAOther (nr)', alice.obj.BtoAOther.length);
    console.log('Statistics', alice.obj.statistics);
    console.log('Unacknowledged', alice.obj.unacknowledged);
    console.log(`CHUM - DONE ${Math.round((Date.now() - chumStart) / 1000)} s`);
    await Promise.all(roots.map(async root => {
      const result = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, root.hash);
      (0, _chai.expect)(result).to.equal(true);
    }));

    try {
      const bob = await bobPromise;
      (0, _chai.expect)(alice.obj.errors.length).to.equal(0);
      (0, _chai.expect)(bob.obj.errors.length).to.equal(0);
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
    }
  });
});