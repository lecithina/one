'use strict';

import * as chai from 'chai';
const expect = chai.expect;
import { fork } from 'child_process';
import { FUNCTION } from './_chum-sync-common';
import * as CommunicationServer from '../lib/tools/communication-server';
import * as CryptoHelpers from '../lib/system/crypto-helpers';
import { createMessageBus } from '../lib/message-bus';
import * as PromiseUtils from '../lib/util/promise';
import * as Storage from '../lib/storage';
import * as StorageBaseCommon from '../lib/storage-base-common';
import * as StorageBase from '../lib/system/storage-base';
import * as StorageStreams from '../lib/system/storage-streams';
import * as StorageHelpers from './_storage-helpers';
import { isObject } from '../lib/util/type-checks';
import * as ModuleLoader from '../lib/module-loader';
const SET_ACCESS_MODE = StorageBaseCommon.SET_ACCESS_MODE;
const MessageBus = createMessageBus('test:chum-sync-alice');
import * as fs from 'fs';
import * as util from 'util';
const readFile = util.promisify(fs.readFile);
import { checkExistence, createObj, getConfiguration, grantAccess, errObjConverter } from './_chum-sync-common';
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
      await sendToBob(FUNCTION.init);
    } catch (err) {
      MessageBus.send('error', err);
    }

    await StorageHelpers.init(Conf.alice.initialDataObj.email, Conf.alice.initialDataObj.instanceName, Conf.alice.initialDataObj.directory);
    const [alice, bob] = await Storage.createManyObjectsThroughPurePlan({
      module: '@one/identity',
      versionMapPolicy: {
        '*': Storage.VERSION_UPDATES.NONE_IF_LATEST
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
    bobIdRef = {
      type: 'ReferenceToId',
      idHash: bob.idHash
    };
    aliceIdRef = {
      type: 'ReferenceToId',
      idHash: alice.idHash
    };
  });
  before(async () => {
    MessageBus.send('log', 'TEST SETUP "BEFORE" (forks Bob)');
    Conf = await getConfiguration();
    BobsProcess = fork('./test/chum-sync-bob', undefined, {
      stdio: ['pipe', 'pipe', 'pipe', 'ipc']
    });

    if (!isObject(BobsProcess.stdout)) {
      throw new Error('No stdout on Bob');
    }

    BobsProcess.stdout.on('data', data => {
      const buff = Buffer.from(data);
      process.stdout.write(buff.toString('utf8'));
    });
    BobsProcess.on('message', json => {
      const msg = JSON.parse(json);
      MessageBus.send('log', 'onMessage Bob ' + JSON.stringify(msg));
      const [resolve, reject] = requests.get(msg.id) || [undefined, undefined];

      if (!resolve || !reject) {
        throw new Error('No resolve or reject (undefined), id: ' + msg.id);
      }

      if (isObject(msg.error)) {
        reject(msg.error);
      } else {
        resolve(msg.data);
      }

      requests.delete(msg.id);
    });
  });
  it('should run a full sync of no accessible objects', async function () {
    this.timeout(10000);
    const bobPromise = sendToBob(FUNCTION.emptyChum);

    try {
      await Storage.createSingleObjectThroughImpurePlan({
        module: '@one/chum-sync'
      }, defaultInitialChumObj, Conf.alice.instance.name);
    } catch (err) {
      MessageBus.send('error', err);
      expect(false, err).to.be.true;
    }

    try {
      await bobPromise;
    } catch (err) {
      MessageBus.send('error', err);
      expect(false, err).to.be.true;
    }
  });
  it('should run a full sync of no accessible objects with delayed start of Bob', async function () {
    this.timeout(10000);
    const bobPromise = PromiseUtils.wait(1000).then(() => sendToBob(FUNCTION.emptyChum)).catch(err => MessageBus.send('error', err));

    try {
      await Storage.createSingleObjectThroughImpurePlan({
        module: '@one/chum-sync'
      }, defaultInitialChumObj, Conf.alice.instance.name);
    } catch (err) {
      MessageBus.send('error', err);
      expect(false, err).to.be.true;
    }

    try {
      await bobPromise;
    } catch (err) {
      MessageBus.send('error', err);
      expect(false, err).to.be.true;
    }
  });
  it('should run a full sync with object access', async function () {
    this.timeout(10000);
    const testRes = await createObj({
      type: 'Person',
      email: 'testperson@mail.com',
      name: 'Tester',
      secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
    });
    await grantAccess({
      object: {
        type: 'Reference',
        hash: testRes.hash
      },
      person: [bobIdRef],
      group: [],
      mode: StorageBaseCommon.SET_ACCESS_MODE.REPLACE
    });
    const bobPromise = sendToBob(FUNCTION.emptyChum);
    bobPromise.catch(e => console.log('BOB:', e));
    const alice = await Storage.createSingleObjectThroughImpurePlan({
      module: '@one/chum-sync'
    }, defaultInitialChumObj, Conf.alice.instance.name);
    const result = await sendToBob(FUNCTION.checkExistence, testRes.hash);
    expect(result).to.equal(true);

    try {
      const bob = await bobPromise;
      expect(alice.obj.errors.length).to.equal(0);
      expect(bob.obj.errors.length).to.equal(0);
    } catch (err) {
      MessageBus.send('error', err);
      expect(false, err).to.be.true;
    }
  });
  it('should run a full sync with id access', async function () {
    this.timeout(10000);
    const testRes = await createObj({
      type: 'Person',
      email: 'testperson@mail.com',
      name: 'Tester',
      secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
    });
    await grantAccess({
      id: {
        type: 'ReferenceToId',
        idHash: testRes.idHash
      },
      person: [bobIdRef],
      group: [],
      mode: StorageBaseCommon.SET_ACCESS_MODE.REPLACE
    });
    const bobPromise = sendToBob(FUNCTION.emptyChum);
    bobPromise.catch(e => console.log('BOB:', e));
    const alice = await Storage.createSingleObjectThroughImpurePlan({
      module: '@one/chum-sync'
    }, defaultInitialChumObj, Conf.alice.instance.name);
    const result = await sendToBob(FUNCTION.checkExistence, testRes.hash);
    expect(result).to.equal(true);

    try {
      const bob = await bobPromise;
      expect(alice.obj.errors.length).to.equal(0);
      expect(bob.obj.errors.length).to.equal(0);
    } catch (err) {
      MessageBus.send('error', err);
      expect(false, err).to.be.true;
    }
  });
  it('should run a full sync and then remain connected and send new accessible objects', async function () {
    this.timeout(10000);
    let stopChum;
    const testPersonObjResult = await createObj({
      type: 'Person',
      email: 'onGoingChumtestperson@mail.com',
      name: 'Tester',
      secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
    });
    await grantAccess({
      id: {
        type: 'ReferenceToId',
        idHash: testPersonObjResult.idHash
      },
      person: [bobIdRef],
      group: [],
      mode: SET_ACCESS_MODE.REPLACE
    });
    const person1Result = await sendToBob(FUNCTION.createObj, {
      type: 'Person',
      email: 'demo1@demo.org'
    });
    expect(person1Result.status).to.equal('new');
    expect(person1Result.obj.type).to.equal('Person');
    const email1Result = await sendToBob(FUNCTION.createObj, {
      type: 'OneTest$Email',
      messageID: '1-dummy-123.123@dummy.com',
      from: [{
        type: 'ReferenceToId',
        idHash: person1Result.idHash
      }],
      to: [{
        type: 'ReferenceToId',
        idHash: person1Result.idHash
      }],
      cc: [],
      date: 1438418318010,
      subject: 'Nothing'
    });
    expect(email1Result.status).to.equal('new');
    expect(email1Result.obj.type).to.equal('OneTest$Email');
    await sendToBob(FUNCTION.grantAccess, {
      id: {
        type: 'ReferenceToId',
        idHash: email1Result.idHash
      },
      person: [aliceIdRef],
      group: [],
      mode: SET_ACCESS_MODE.REPLACE
    });
    const alicePromise = Storage.createSingleObjectThroughImpurePlan({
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
    const bobPromise = sendToBob(FUNCTION.onGoingChum);
    bobPromise.catch(e => console.log('BOB:', e));
    await PromiseUtils.wait(500);
    const result1 = await sendToBob(FUNCTION.checkExistence, testPersonObjResult.hash);
    expect(result1).to.equal(true);
    const altVersionObjRes = await createObj({
      type: 'Person',
      email: 'onGoingChumtestperson@mail.com',
      name: 'Alternative Name',
      secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
    });
    const person2Result = await sendToBob(FUNCTION.createObj, {
      type: 'Person',
      email: 'other@gigi.org'
    });
    expect(person2Result.status).to.equal('new');
    expect(person2Result.obj.type).to.equal('Person');
    const email2Result = await sendToBob(FUNCTION.createObj, {
      type: 'OneTest$Email',
      messageID: '2-dummy-123.123@dummy.com',
      from: [{
        type: 'ReferenceToId',
        idHash: person1Result.idHash
      }],
      to: [{
        type: 'ReferenceToId',
        idHash: person1Result.idHash
      }, {
        type: 'ReferenceToId',
        idHash: person2Result.idHash
      }],
      cc: [],
      date: 1438418318011,
      subject: 'Zwei Anhänge'
    });
    expect(email2Result.status).to.equal('new');
    expect(email2Result.obj.type).to.equal('OneTest$Email');
    await PromiseUtils.wait(500);
    const result2 = await sendToBob(FUNCTION.checkExistence, altVersionObjRes.hash);
    expect(result2).to.equal(true);
    const result3 = await checkExistence(person2Result.hash);
    expect(result3).to.equal(false);
    const result4 = await checkExistence(email2Result.hash);
    expect(result4).to.equal(false);
    await sendToBob(FUNCTION.grantAccess, {
      object: {
        type: 'Reference',
        hash: email2Result.hash
      },
      person: [bobIdRef, aliceIdRef],
      group: [],
      mode: SET_ACCESS_MODE.REPLACE
    });
    await PromiseUtils.wait(500);
    const result5 = await checkExistence(person2Result.hash);
    expect(result5).to.equal(true);
    const result6 = await checkExistence(email2Result.hash);
    expect(result6).to.equal(true);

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

      expect(alice.obj.errors.length).to.equal(0);
      expect(bob.obj.errors.length).to.equal(0);
    } catch (err) {
      MessageBus.send('error', err);
      expect(false, err).to.be.true;
    }
  });
  it('should transfer blobs and clobs', async function () {
    this.timeout(10000);
    let stopChum;
    const testPersonObjResult = await createObj({
      type: 'Person',
      email: 'onGoingChumtestperson@mail.com',
      name: 'Tester',
      secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
    });
    await grantAccess({
      id: {
        type: 'ReferenceToId',
        idHash: testPersonObjResult.idHash
      },
      person: [bobIdRef],
      group: [],
      mode: SET_ACCESS_MODE.REPLACE
    });
    const person1Result = await sendToBob(FUNCTION.createObj, {
      type: 'Person',
      email: 'demo1@demo.org'
    });
    expect(person1Result.status).to.equal('new');
    expect(person1Result.obj.type).to.equal('Person');
    const alicePromise = Storage.createSingleObjectThroughImpurePlan({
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
    const bobPromise = sendToBob(FUNCTION.onGoingChum);
    bobPromise.catch(console.log);
    await PromiseUtils.wait(500);
    const result1 = await sendToBob(FUNCTION.checkExistence, testPersonObjResult.hash);
    const clob = await readFile(__dirname + '/indexedbTest.html', 'utf8');
    const clobRes = await StorageBase.storeUTF8Clob(clob);
    const clobAttachmentRes = await createObj({
      type: 'OneTest$ClobAttachment',
      dataType: 'utf8',
      data: {
        type: 'ReferenceToClob',
        hash: clobRes.hash
      }
    });
    await grantAccess({
      object: {
        type: 'Reference',
        hash: clobAttachmentRes.hash
      },
      person: [bobIdRef],
      group: [],
      mode: SET_ACCESS_MODE.REPLACE
    });
    const blobBuffer = await readFile(__dirname + '/index.html');
    const rStream = StorageStreams.createFileWriteStream();
    rStream.write(blobBuffer);
    const blobRes = await rStream.end();
    const blobAttachment = {
      type: 'OneTest$BlobAttachment',
      dataType: 'html',
      data: {
        type: 'ReferenceToBlob',
        hash: blobRes.hash
      }
    };
    const blobAttachmentRes = await createObj(blobAttachment);
    await grantAccess({
      object: {
        type: 'Reference',
        hash: blobAttachmentRes.hash
      },
      person: [bobIdRef],
      group: [],
      mode: SET_ACCESS_MODE.REPLACE
    });
    const bigBlobBuffer = await readFile(__dirname + '/heic1501a.jpg');
    const bigBlobStream = StorageStreams.createFileWriteStream();
    bigBlobStream.write(bigBlobBuffer);
    const bigBlobRes = await bigBlobStream.end();
    const bigBlobAttachment = {
      type: 'OneTest$BlobAttachment',
      dataType: 'image',
      data: {
        type: 'ReferenceToBlob',
        hash: bigBlobRes.hash
      }
    };
    const bigBlobAttachmentRes = await createObj(bigBlobAttachment);
    await grantAccess({
      object: {
        type: 'Reference',
        hash: bigBlobAttachmentRes.hash
      },
      person: [bobIdRef],
      group: [],
      mode: SET_ACCESS_MODE.REPLACE
    });
    await PromiseUtils.wait(1500);
    const result2 = await sendToBob(FUNCTION.checkExistence, clobAttachmentRes.hash);
    const result3 = await sendToBob(FUNCTION.checkExistence, blobAttachmentRes.hash);
    const result4 = await sendToBob(FUNCTION.checkExistence, bigBlobAttachmentRes.hash);

    if (stopChum === undefined) {
      throw new Error('No stopChum function');
    }

    stopChum();
    let bob, alice;

    try {
      [bob, alice] = await Promise.all([bobPromise, alicePromise]);
    } catch (err) {
      MessageBus.send('error', err);
      expect(false, err).to.be.true;
      return;
    }

    expect(alice.obj.errors.length, 'Alice: ' + alice.obj.errors.map(o => o.message).join('\n')).to.equal(0);
    expect(bob.obj.errors.length, 'Bob: ' + bob.obj.errors.map(o => o.message).join('\n')).to.equal(0);
    expect(result1).to.equal(true);
    expect(result2).to.equal(true);
    expect(result3).to.equal(true);
    expect(result4).to.equal(true);
  });
  it('should not transfer data without access', async function () {
    this.timeout(10000);
    const bobPromise = sendToBob(FUNCTION.onGoingChum);
    bobPromise.catch(console.log);
    let stopChum;
    const alicePromise = Storage.createSingleObjectThroughImpurePlan({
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
    await PromiseUtils.wait(1000);
    const testObjResult = await createObj({
      type: 'Person',
      email: 'onGoingChumtestperson@mail.com',
      name: 'Tester',
      secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
    });
    await PromiseUtils.wait(1000);
    const result1 = await sendToBob(FUNCTION.checkExistence, testObjResult.hash);
    expect(result1).to.equal(false);

    if (stopChum === undefined) {
      throw new Error('No stopChum function');
    }

    stopChum();

    try {
      const [bob, alice] = await Promise.all([bobPromise, alicePromise]);
      expect(alice.obj.errors.length).to.equal(0);
      expect(bob.obj.errors.length).to.equal(0);
    } catch (err) {
      MessageBus.send('error', err);
      expect(false, err).to.be.true;
    }
  });
  it('should handle premature connection closing', async function () {
    this.timeout(10000);
    const errors = [];
    MessageBus.on('error', (src, err) => void errors.push(src + ': ' + String(err)));
    const bobPromise = sendToBob(FUNCTION.onGoingChum);
    bobPromise.catch(console.log);
    let stopChum;
    const alicePromise = Storage.createSingleObjectThroughImpurePlan({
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
    await PromiseUtils.wait(1000);
    const testPersonObjResult = await createObj({
      type: 'Person',
      email: 'onGoingChumtestperson@mail.com',
      name: 'Tester',
      secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
    });
    await grantAccess({
      id: {
        type: 'ReferenceToId',
        idHash: testPersonObjResult.idHash
      },
      person: [bobIdRef],
      group: [],
      mode: SET_ACCESS_MODE.REPLACE
    });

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
      expect(false, err).to.be.true;
    }

    if (alice.obj.errors.length > 0) {
      console.log('ALICE', JSON.stringify(alice.obj.errors, errObjConverter, 4));
    }

    if (bob.obj.errors.length > 0) {
      console.log('BOB', JSON.stringify(bob.obj.errors, errObjConverter, 4));
    }

    expect(alice.obj.errors.length, alice.obj.errors).to.equal(0);
    expect(bob.obj.errors.length, bob.obj.errors).to.equal(0);
    const result1 = await sendToBob(FUNCTION.checkExistence, testPersonObjResult.hash);
    expect(result1).to.equal(false);
    await PromiseUtils.wait(1000);
    expect(errors.length, errors.join('\n')).to.equal(0);
  });
  it('should send the module to bob, load it there and check some of the content', async function () {
    this.timeout(5000);
    const fnName = 'someFunction';
    const code = `module.exports.${fnName} = msg => console.log(msg);`;
    const moduleName = 'test';
    const moduleRef = `@module/${moduleName}`;
    const moduleRes = await Storage.createSingleObjectThroughImpurePlan({
      module: '@one/module-importer'
    }, {
      moduleName,
      code
    });
    await grantAccess({
      id: {
        type: 'ReferenceToId',
        idHash: moduleRes.idHash
      },
      person: [bobIdRef],
      group: [],
      mode: SET_ACCESS_MODE.REPLACE
    });
    await ModuleLoader.load(moduleRef);
    const requiredModule = ModuleLoader.requireModule(moduleRef);
    expect(requiredModule.hasOwnProperty(fnName)).to.be.true;
    await grantAccess({
      object: {
        type: 'Reference',
        hash: moduleRes.hash
      },
      person: [bobIdRef],
      group: [],
      mode: StorageBaseCommon.SET_ACCESS_MODE.REPLACE
    });
    const bobPromise = sendToBob(FUNCTION.emptyChum);
    bobPromise.catch(e => console.log('BOB:', e));
    const alice = await Storage.createSingleObjectThroughImpurePlan({
      module: '@one/chum-sync'
    }, defaultInitialChumObj, Conf.alice.instance.name);
    const result = await sendToBob(FUNCTION.checkExistence, moduleRes.hash);
    expect(result).to.equal(true);
    const hasSameFunction = await sendToBob(FUNCTION.moduleTest, {
      moduleName: moduleRef,
      fnName
    });
    expect(hasSameFunction).to.be.true;

    try {
      const bob = await bobPromise;
      expect(alice.obj.errors.length).to.equal(0);
      expect(bob.obj.errors.length).to.equal(0);
    } catch (err) {
      MessageBus.send('error', err);
      expect(false, err).to.be.true;
    }
  });
  after(async () => {
    MessageBus.send('log', 'END OF CHUM TESTS - Cleaning up');
    await sendToBob(FUNCTION.deleteTestDB);
    await StorageHelpers.deleteTestDB(Conf.alice.initialDataObj.directory);
    BobsProcess.disconnect();
    CommunicationServer.stop();
  });
});