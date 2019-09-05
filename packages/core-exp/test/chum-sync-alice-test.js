"use strict";

var _chai = require("chai");

var _child_process = require("child_process");

var _fs = require("fs");

var _messageBus = require("../lib/message-bus");

var _moduleLoader = require("../lib/module-loader");

var _storage = require("../lib/storage");

var _storageBaseCommon = require("../lib/storage-base-common");

var _cryptoHelpers = require("../lib/system/crypto-helpers");

var _storageBase = require("../lib/system/storage-base");

var _storageStreams = require("../lib/system/storage-streams");

var CommunicationServer = require("../lib/tools/communication-server");

var _promise = require("../lib/util/promise");

var _typeChecks = require("../lib/util/type-checks");

var _chumSyncCommon = require("./_chum-sync-common");

var _storageHelpers = require("./_storage-helpers");

var _logger = require("../lib/logger");

(0, _logger.start)({
  includeInstanceName: true,
  types: ['error']
});
const MessageBus = (0, _messageBus.createMessageBus)('test:chum-sync-alice');
const readFile = _fs.promises.readFile;
let Conf;
describe('ChumSync Alice tests', () => {
  let defaultInitialChumObj;
  let BobsProcess;
  let bobIdRef;
  let aliceIdRef;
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

    await (0, _storageHelpers.init)(Conf.alice.initialDataObj.email, Conf.alice.initialDataObj.instanceName, Conf.alice.initialDataObj.directory);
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
      personIdForAuthAtRemote: alice.idHash,
      secretForAuthAtRemote: Conf.alice.person.secret,
      getStopFunction: wsClose => wsClose,
      keepRunning: false,
      idObjectLatestOnly: false,
      maxNotificationDelay: 20
    };
    bobIdRef = bob.idHash;
    aliceIdRef = alice.idHash;
  });
  before(async () => {
    MessageBus.send('log', 'TEST SETUP "BEFORE" (forks Bob)');
    Conf = await (0, _chumSyncCommon.getConfiguration)();
    BobsProcess = (0, _child_process.fork)('./test/chum-sync-bob', undefined, {
      stdio: ['pipe', 'pipe', 'pipe', 'ipc']
    });

    if (!(0, _typeChecks.isObject)(BobsProcess.stdout)) {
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

      if ((0, _typeChecks.isObject)(msg.error)) {
        reject(msg.error);
      } else {
        resolve(msg.data);
      }

      requests.delete(msg.id);
    });
  });
  it('should run a full sync of no accessible objects', async function () {
    this.timeout(10000);
    const bobPromise = sendToBob(_chumSyncCommon.FUNCTION.emptyChum);

    try {
      await (0, _storage.createSingleObjectThroughImpurePlan)({
        module: '@one/chum-sync'
      }, defaultInitialChumObj, Conf.alice.instance.name);
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
    }

    try {
      await bobPromise;
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
    }
  });
  it('should run a full sync of no accessible objects with delayed start of Bob', async function () {
    this.timeout(10000);
    const bobPromise = (0, _promise.wait)(1000).then(() => sendToBob(_chumSyncCommon.FUNCTION.emptyChum)).catch(err => MessageBus.send('error', err));

    try {
      await (0, _storage.createSingleObjectThroughImpurePlan)({
        module: '@one/chum-sync'
      }, defaultInitialChumObj, Conf.alice.instance.name);
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
    }

    try {
      await bobPromise;
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
    }
  });
  it('should run a full sync with object access', async function () {
    this.timeout(10000);
    const testRes = await (0, _chumSyncCommon.createObj)({
      type: 'Person',
      email: 'testperson@mail.com',
      name: 'Tester',
      secret: await (0, _cryptoHelpers.createCryptoHash)('hashedAndSaltedPassword')
    });
    await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [{
      object: testRes.hash,
      person: [bobIdRef],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    }]);
    const bobPromise = sendToBob(_chumSyncCommon.FUNCTION.emptyChum);
    bobPromise.catch(e => console.log('BOB:', e));
    const alice = await (0, _storage.createSingleObjectThroughImpurePlan)({
      module: '@one/chum-sync'
    }, defaultInitialChumObj, Conf.alice.instance.name);
    const result = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, testRes.hash);
    (0, _chai.expect)(result).to.equal(true);

    try {
      const bob = await bobPromise;
      (0, _chai.expect)(alice.obj.errors.length).to.equal(0);
      (0, _chai.expect)(bob.obj.errors.length).to.equal(0);
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
    }
  });
  it('should run a full sync with id access', async function () {
    this.timeout(10000);
    const testRes = await (0, _chumSyncCommon.createObj)({
      type: 'Person',
      email: 'testperson@mail.com',
      name: 'Tester',
      secret: await (0, _cryptoHelpers.createCryptoHash)('hashedAndSaltedPassword')
    });
    await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [{
      id: testRes.idHash,
      person: [bobIdRef],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    }]);
    const bobPromise = sendToBob(_chumSyncCommon.FUNCTION.emptyChum);
    bobPromise.catch(e => console.log('BOB:', e));
    const alice = await (0, _storage.createSingleObjectThroughImpurePlan)({
      module: '@one/chum-sync'
    }, defaultInitialChumObj, Conf.alice.instance.name);
    const result = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, testRes.hash);
    (0, _chai.expect)(result).to.equal(true);

    try {
      const bob = await bobPromise;
      (0, _chai.expect)(alice.obj.errors.length).to.equal(0);
      (0, _chai.expect)(bob.obj.errors.length).to.equal(0);
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
    }
  });
  it('should run a full sync and then remain connected and send new accessible objects', async function () {
    this.timeout(10000);
    let stopChum;
    const testPersonObjResult = await (0, _chumSyncCommon.createObj)({
      type: 'Person',
      email: 'onGoingChumtestperson@mail.com',
      name: 'Tester',
      secret: await (0, _cryptoHelpers.createCryptoHash)('hashedAndSaltedPassword')
    });
    await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [{
      id: testPersonObjResult.idHash,
      person: [bobIdRef],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    }]);
    const person1Result = await sendToBob(_chumSyncCommon.FUNCTION.createObj, {
      obj: {
        type: 'Person',
        email: 'demo1@demo.org'
      }
    });
    (0, _chai.expect)(person1Result.status).to.equal('new');
    (0, _chai.expect)(person1Result.obj.type).to.equal('Person');
    const email1Result = await sendToBob(_chumSyncCommon.FUNCTION.createObj, {
      obj: {
        type: 'OneTest$Email',
        messageID: '1-dummy-123.123@dummy.com',
        from: [person1Result.idHash],
        to: [person1Result.idHash],
        cc: [],
        date: 1438418318010,
        subject: 'Nothing'
      }
    });
    (0, _chai.expect)(email1Result.status).to.equal('new');
    (0, _chai.expect)(email1Result.obj.type).to.equal('OneTest$Email');
    await sendToBob(_chumSyncCommon.FUNCTION.grantAccess, {
      id: email1Result.idHash,
      person: [aliceIdRef],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    });
    const alicePromise = (0, _storage.createSingleObjectThroughImpurePlan)({
      module: '@one/chum-sync'
    }, Object.assign({}, defaultInitialChumObj, {
      keepRunning: true,
      getStopFunction: closeFn => {
        stopChum = closeFn;
      },
      idObjectsLatestOnly: false,
      maxNotificationDelay: 20
    }), Conf.alice.instance.name);
    alicePromise.catch(e => console.log('ALICE:', e));
    const bobPromise = sendToBob(_chumSyncCommon.FUNCTION.onGoingChum);
    bobPromise.catch(e => console.log('BOB:', e));
    await (0, _promise.wait)(500);
    const result1 = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, testPersonObjResult.hash);
    (0, _chai.expect)(result1).to.equal(true);
    const altVersionObjRes = await (0, _chumSyncCommon.createObj)({
      type: 'Person',
      email: 'onGoingChumtestperson@mail.com',
      name: 'Alternative Name',
      secret: await (0, _cryptoHelpers.createCryptoHash)('hashedAndSaltedPassword')
    });
    const person2Result = await sendToBob(_chumSyncCommon.FUNCTION.createObj, {
      obj: {
        type: 'Person',
        email: 'other@gigi.org'
      }
    });
    (0, _chai.expect)(person2Result.status).to.equal('new');
    (0, _chai.expect)(person2Result.obj.type).to.equal('Person');
    const email2Result = await sendToBob(_chumSyncCommon.FUNCTION.createObj, {
      obj: {
        type: 'OneTest$Email',
        messageID: '2-dummy-123.123@dummy.com',
        from: [person1Result.idHash],
        to: [person1Result.idHash, person2Result.idHash],
        cc: [],
        date: 1438418318011,
        subject: 'Zwei Anhänge'
      }
    });
    (0, _chai.expect)(email2Result.status).to.equal('new');
    (0, _chai.expect)(email2Result.obj.type).to.equal('OneTest$Email');
    await (0, _promise.wait)(500);
    const result2 = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, altVersionObjRes.hash);
    (0, _chai.expect)(result2).to.equal(true);
    const result3 = await (0, _chumSyncCommon.checkExistence)(person2Result.hash);
    (0, _chai.expect)(result3).to.equal(false);
    const result4 = await (0, _chumSyncCommon.checkExistence)(email2Result.hash);
    (0, _chai.expect)(result4).to.equal(false);
    await sendToBob(_chumSyncCommon.FUNCTION.grantAccess, {
      object: email2Result.hash,
      person: [bobIdRef, aliceIdRef],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    });
    await (0, _promise.wait)(500);
    const result5 = await (0, _chumSyncCommon.checkExistence)(person2Result.hash);
    (0, _chai.expect)(result5).to.equal(true);
    const result6 = await (0, _chumSyncCommon.checkExistence)(email2Result.hash);
    (0, _chai.expect)(result6).to.equal(true);
    const aliceVersionMapEntriesBefore = await (0, _storage.getAllVersionMapEntries)(person2Result.idHash);
    const bobVersionMapEntriesBefore = await sendToBob(_chumSyncCommon.FUNCTION.getAllVersionMapEntries, person2Result.idHash);
    (0, _chai.expect)(bobVersionMapEntriesBefore.length).to.equal(aliceVersionMapEntriesBefore.length);
    const person3Result = await sendToBob(_chumSyncCommon.FUNCTION.createObj, {
      obj: person2Result.obj,
      policy: _storage.VERSION_UPDATES.ALWAYS
    });
    (0, _chai.expect)(person3Result.status).to.equal('exists');
    await (0, _promise.wait)(500);
    const aliceVersionMapEntriesAfter = await (0, _storage.getAllVersionMapEntries)(person2Result.idHash);
    const bobVersionMapEntriesAfter = await sendToBob(_chumSyncCommon.FUNCTION.getAllVersionMapEntries, person2Result.idHash);
    (0, _chai.expect)(bobVersionMapEntriesAfter.length).to.equal(aliceVersionMapEntriesAfter.length + 1);
    await (0, _promise.wait)(500);

    if (stopChum === undefined) {
      throw new Error('No stopChum function');
    }

    stopChum();

    try {
      const [bob, alice] = await Promise.all([bobPromise, alicePromise]);

      if (alice.obj.errors.length > 0) {
        console.log('ALICE ERRORS:');
        alice.obj.errors.forEach(err => console.log(err));
      }

      if (bob.obj.errors.length > 0) {
        console.log('BOB ERRORS:');
        bob.obj.errors.forEach(err => console.log(err));
      }

      (0, _chai.expect)(alice.obj.errors.length).to.equal(0);
      (0, _chai.expect)(bob.obj.errors.length).to.equal(0);
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
    }
  });
  it('should transfer blobs and clobs', async function () {
    this.timeout(10000);
    let stopChum;
    const testPersonObjResult = await (0, _chumSyncCommon.createObj)({
      type: 'Person',
      email: 'onGoingChumtestperson@mail.com',
      name: 'Tester',
      secret: await (0, _cryptoHelpers.createCryptoHash)('hashedAndSaltedPassword')
    });
    await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [{
      id: testPersonObjResult.idHash,
      person: [bobIdRef],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    }]);
    const person1Result = await sendToBob(_chumSyncCommon.FUNCTION.createObj, {
      obj: {
        type: 'Person',
        email: 'demo1@demo.org'
      }
    });
    (0, _chai.expect)(person1Result.status).to.equal('new');
    (0, _chai.expect)(person1Result.obj.type).to.equal('Person');
    const alicePromise = (0, _storage.createSingleObjectThroughImpurePlan)({
      module: '@one/chum-sync'
    }, Object.assign({}, defaultInitialChumObj, {
      keepRunning: true,
      getStopFunction: closeFn => {
        stopChum = closeFn;
      },
      idObjectsLatestOnly: false,
      maxNotificationDelay: 20
    }), Conf.alice.instance.name);
    alicePromise.catch(console.log);
    const bobPromise = sendToBob(_chumSyncCommon.FUNCTION.onGoingChum);
    bobPromise.catch(console.log);
    await (0, _promise.wait)(500);
    const result1 = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, testPersonObjResult.hash);
    const clob = await readFile(__dirname + '/indexedbTest.html', 'utf8');
    const clobRes = await (0, _storageBase.storeUTF8Clob)(clob);
    const clobAttachmentRes = await (0, _chumSyncCommon.createObj)({
      type: 'OneTest$ClobAttachment',
      dataType: 'utf8',
      data: clobRes.hash
    });
    await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [{
      object: clobAttachmentRes.hash,
      person: [bobIdRef],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    }]);
    const blobBuffer = await readFile(__dirname + '/index.html');
    const rStream = (0, _storageStreams.createFileWriteStream)();
    rStream.write(blobBuffer);
    const blobRes = await rStream.end();
    const blobAttachment = {
      type: 'OneTest$BlobAttachment',
      dataType: 'html',
      data: blobRes.hash
    };
    const blobAttachmentRes = await (0, _chumSyncCommon.createObj)(blobAttachment);
    await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [{
      object: blobAttachmentRes.hash,
      person: [bobIdRef],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    }]);
    const bigBlobBuffer = await readFile(__dirname + '/heic1501a.jpg');
    const bigBlobStream = (0, _storageStreams.createFileWriteStream)();
    bigBlobStream.write(bigBlobBuffer);
    const bigBlobRes = await bigBlobStream.end();
    const bigBlobAttachment = {
      type: 'OneTest$BlobAttachment',
      dataType: 'image',
      data: bigBlobRes.hash
    };
    const bigBlobAttachmentRes = await (0, _chumSyncCommon.createObj)(bigBlobAttachment);
    await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [{
      object: bigBlobAttachmentRes.hash,
      person: [bobIdRef],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    }]);
    await (0, _promise.wait)(1500);
    const result2 = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, clobAttachmentRes.hash);
    const result3 = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, blobAttachmentRes.hash);
    const result4 = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, bigBlobAttachmentRes.hash);

    if (stopChum === undefined) {
      throw new Error('No stopChum function');
    }

    stopChum();
    let bob, alice;

    try {
      [bob, alice] = await Promise.all([bobPromise, alicePromise]);
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
      return;
    }

    (0, _chai.expect)(alice.obj.errors.length, 'Alice: ' + alice.obj.errors.map(o => o.message).join('\n')).to.equal(0);
    (0, _chai.expect)(bob.obj.errors.length, 'Bob: ' + bob.obj.errors.map(o => o.message).join('\n')).to.equal(0);
    (0, _chai.expect)(result1).to.equal(true);
    (0, _chai.expect)(result2).to.equal(true);
    (0, _chai.expect)(result3).to.equal(true);
    (0, _chai.expect)(result4).to.equal(true);
  });
  it('should not transfer data without access', async function () {
    this.timeout(10000);
    const bobPromise = sendToBob(_chumSyncCommon.FUNCTION.onGoingChum);
    bobPromise.catch(console.log);
    let stopChum;
    const alicePromise = (0, _storage.createSingleObjectThroughImpurePlan)({
      module: '@one/chum-sync'
    }, Object.assign({}, defaultInitialChumObj, {
      keepRunning: true,
      getStopFunction: closeFn => {
        stopChum = closeFn;
      },
      idObjectsLatestOnly: false,
      maxNotificationDelay: 20
    }), Conf.alice.instance.name);
    alicePromise.catch(console.log);
    await (0, _promise.wait)(1000);
    const testObjResult = await (0, _chumSyncCommon.createObj)({
      type: 'Person',
      email: 'onGoingChumtestperson@mail.com',
      name: 'Tester',
      secret: await (0, _cryptoHelpers.createCryptoHash)('hashedAndSaltedPassword')
    });
    await (0, _promise.wait)(1000);
    const result1 = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, testObjResult.hash);
    (0, _chai.expect)(result1).to.equal(false);

    if (stopChum === undefined) {
      throw new Error('No stopChum function');
    }

    stopChum();

    try {
      const [bob, alice] = await Promise.all([bobPromise, alicePromise]);
      (0, _chai.expect)(alice.obj.errors.length).to.equal(0);
      (0, _chai.expect)(bob.obj.errors.length).to.equal(0);
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
    }
  });
  it('should handle premature connection closing', async function () {
    this.timeout(10000);
    const errors = [];
    MessageBus.on('error', (src, err) => void errors.push(src + ': ' + String(err)));
    const bobPromise = sendToBob(_chumSyncCommon.FUNCTION.onGoingChum);
    bobPromise.catch(console.log);
    let stopChum;
    const alicePromise = (0, _storage.createSingleObjectThroughImpurePlan)({
      module: '@one/chum-sync'
    }, Object.assign({}, defaultInitialChumObj, {
      keepRunning: true,
      getStopFunction: closeFn => {
        stopChum = closeFn;
      },
      idObjectsLatestOnly: false,
      maxNotificationDelay: 20
    }), Conf.alice.instance.name);
    alicePromise.catch(console.log);
    await (0, _promise.wait)(1000);
    const testPersonObjResult = await (0, _chumSyncCommon.createObj)({
      type: 'Person',
      email: 'onGoingChumtestperson@mail.com',
      name: 'Tester',
      secret: await (0, _cryptoHelpers.createCryptoHash)('hashedAndSaltedPassword')
    });
    await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [{
      id: testPersonObjResult.idHash,
      person: [bobIdRef],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    }]);

    if (stopChum === undefined) {
      throw new Error('No stopChum function');
    }

    stopChum();
    let bob = {
      obj: {
        errors: ['WRONG TURN']
      }
    };
    let alice = bob;

    try {
      [bob, alice] = await Promise.all([bobPromise, alicePromise]);
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
    }

    if (alice.obj.errors.length > 0) {
      console.log('ALICE', JSON.stringify(alice.obj.errors, _chumSyncCommon.errObjConverter, 4));
    }

    if (bob.obj.errors.length > 0) {
      console.log('BOB', JSON.stringify(bob.obj.errors, _chumSyncCommon.errObjConverter, 4));
    }

    (0, _chai.expect)(alice.obj.errors.length, alice.obj.errors).to.equal(0);
    (0, _chai.expect)(bob.obj.errors.length, bob.obj.errors).to.equal(0);
    const result1 = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, testPersonObjResult.hash);
    (0, _chai.expect)(result1).to.equal(false);
    await (0, _promise.wait)(1000);
    (0, _chai.expect)(errors.length, errors.join('\n')).to.equal(0);
  });
  it('should send the module to bob, load it there and check some of the content', async function () {
    this.timeout(5000);
    const fnName = 'someFunction';
    const code = `module.exports.${fnName} = msg => console.log(msg);`;
    const moduleName = 'ChumSyncAliceTest';
    const moduleRef = `@module/${moduleName}`;
    const moduleRes = await (0, _storageHelpers.createCodeModule)(moduleName, code);
    await (0, _moduleLoader.load)(moduleRef);
    const requiredModule = (0, _moduleLoader.requireModule)(moduleRef);
    (0, _chai.expect)(Object.prototype.hasOwnProperty.call(requiredModule, fnName)).to.be.true;
    await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [{
      object: moduleRes.hash,
      person: [bobIdRef],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    }]);
    const bobPromise = sendToBob(_chumSyncCommon.FUNCTION.emptyChum);
    bobPromise.catch(e => console.log('BOB:', e));
    const alice = await (0, _storage.createSingleObjectThroughImpurePlan)({
      module: '@one/chum-sync'
    }, defaultInitialChumObj, Conf.alice.instance.name);
    const result = await sendToBob(_chumSyncCommon.FUNCTION.checkExistence, moduleRes.hash);
    (0, _chai.expect)(result).to.equal(true);
    const hasSameFunction = await sendToBob(_chumSyncCommon.FUNCTION.moduleTest, {
      moduleName: moduleRef,
      fnName
    });
    (0, _chai.expect)(hasSameFunction).to.be.true;

    try {
      const bob = await bobPromise;
      (0, _chai.expect)(alice.obj.errors.length).to.equal(0);
      (0, _chai.expect)(bob.obj.errors.length).to.equal(0);
    } catch (err) {
      MessageBus.send('error', err);
      (0, _chai.expect)(false, err).to.be.true;
    }
  });
  after(async () => {
    MessageBus.send('log', 'END OF CHUM TESTS - Cleaning up');
    await sendToBob(_chumSyncCommon.FUNCTION.deleteTestDB);
    await (0, _storageHelpers.deleteTestDB)(Conf.alice.initialDataObj.directory);
    BobsProcess.disconnect();
    CommunicationServer.stop();
  });
});