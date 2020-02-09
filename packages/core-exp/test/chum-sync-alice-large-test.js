"use strict";

var _chai = require("chai");

var _child_process = require("child_process");

var _logger = require("../lib/logger");

var _messageBus = require("../lib/message-bus");

var _storage = require("../lib/storage");

var _storageBaseCommon = require("../lib/storage-base-common");

var _cryptoHelpers = require("../lib/system/crypto-helpers");

var CommunicationServer = require("../lib/tools/communication-server");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var _chumSyncCommon = require("./_chum-sync-common");

var _storageHelpers = require("./_storage-helpers");

(0, _logger.start)({
  includeInstanceName: true,
  types: ['error']
});
const MessageBus = (0, _messageBus.createMessageBus)('test:chum-sync-alice');
let Conf;

async function fn(WriteStorage, moduleCreateRandomString, depth = 1000, previousLastRoot) {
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

  beforeEach(async () => {
    MessageBus.send('log', 'TEST SETUP "BEFORE EACH"');
    CommunicationServer.stop();
    CommunicationServer.start({
      silent: true
    });

    try {
      await sendToBob(_chumSyncCommon.FUNCTION.init);
    } catch (err) {
      MessageBus.send('error', err);
    }

    await (0, _storageHelpers.init)({
      email: Conf.alice.initialDataObj.email,
      name: Conf.alice.initialDataObj.instanceName,
      dbKey: Conf.alice.initialDataObj.directory
    });
    const [alice, bob] = await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_LATEST
      }
    }, Conf.alice.person, Conf.bob.person);
    defaultInitialChumObj = {
      commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
      commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
      chumName: 'MochaTest',
      localInstanceName: Conf.alice.instance.name,
      remoteInstanceName: Conf.bob.instance.name,
      personForAuthAtRemote: alice.idHash,
      secretForAuthAtRemote: Conf.alice.person.secret,
      getStopFunction: wsClose => wsClose,
      keepRunning: false,
      idObjectLatestOnly: false,
      maxNotificationDelay: 20
    };
    bobIdRef = bob.idHash;
  });
  before(() => {
    MessageBus.send('log', 'TEST SETUP "BEFORE" (forks Bob)');
    Conf = (0, _chumSyncCommon.getConfiguration)();
    BobsProcess = (0, _child_process.fork)('./test/chum-sync-bob', undefined, {
      stdio: ['pipe', 'pipe', 'pipe', 'ipc']
    });

    if (!(0, _typeChecksBasic.isObject)(BobsProcess.stdout)) {
      throw new Error('No stdout on Bob');
    }

    BobsProcess.stdout.on('data', data => {
      const buff = Buffer.from(data);
      process.stdout.write(buff.toString('utf8'));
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
  });
  it('should run a full sync with object access and few but deep graphs', async function () {
    this.timeout(1000000);
    const chumTestPlan = `'use strict;'
            module.exports.createObjects = ${fn.toString()}`;
    const codeCreationResult = await (0, _storageHelpers.createCodeModule)('LargeChumTestPlan', chumTestPlan);
    (0, _chai.expect)(codeCreationResult.obj.type).to.equal('Module');
    (0, _chai.expect)(codeCreationResult.obj.name).to.equal('@module/LargeChumTestPlan');
    (0, _chai.expect)(codeCreationResult.obj.requires.length).to.equal(0);
    (0, _chai.expect)(codeCreationResult.obj.code).to.equal((await (0, _cryptoHelpers.createCryptoHash)(chumTestPlan)));
    const roots = [];
    console.log('TEST FILE CREATION - START');
    const testFileCreationStart = Date.now();

    for (let nrAccessibleGraphs = 0; nrAccessibleGraphs < 20; nrAccessibleGraphs++) {
      const root = await (0, _storage.createSingleObjectThroughPurePlan)({
        module: '@module/LargeChumTestPlan',
        versionMapPolicy: {
          '*': _storage.VERSION_UPDATES.ALWAYS
        }
      }, _cryptoHelpers.createRandomString, 15000);
      await (0, _storage.createSingleObjectThroughPurePlan)({
        module: '@one/access'
      }, [{
        object: root.hash,
        person: [bobIdRef],
        group: [],
        mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
      }]);
      roots.push(root);
    }

    console.log(`TEST FILE CREATION - DONE ${Math.round((Date.now() - testFileCreationStart) / 1000)} s`);
    console.log('CHUM - START');
    const chumStart = Date.now();
    const bobPromise = sendToBob(_chumSyncCommon.FUNCTION.emptyChum);
    bobPromise.catch(e => console.log('BOB:', e));
    const alice = await (0, _storage.createSingleObjectThroughImpurePlan)({
      module: '@one/chum-sync'
    }, defaultInitialChumObj, Conf.alice.instance.name);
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

    console.log('ALL DONE');
  });
  after(async function () {
    this.timeout(10000);
    MessageBus.send('log', 'END OF CHUM TESTS - Cleaning up');
    await sendToBob(_chumSyncCommon.FUNCTION.deleteTestDB);
    await (0, _storageHelpers.deleteTestDB)(Conf.alice.initialDataObj.directory);
    BobsProcess.disconnect();
    CommunicationServer.stop();
  });
});