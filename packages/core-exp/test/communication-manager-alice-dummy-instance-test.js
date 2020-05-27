"use strict";

var _chai = require("chai");

var _child_process = require("child_process");

var _communicationManager = require("../lib/communication-manager");

var _instance = require("../lib/instance");

var _instanceCrypto = require("../lib/instance-crypto");

var Logger = require("../lib/logger");

var _messageBus = require("../lib/message-bus");

var _plan = require("../lib/plan");

var _storage = require("../lib/storage");

var CommunicationServer = require("../lib/tools/communication-server");

var _object = require("../lib/util/object");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var _chumSyncCommon = require("./_chum-sync-common");

var _communication_manager_common = require("./_communication_manager_common");

var _helpers = require("./_helpers");

Logger.start({
  includeInstanceName: true
});
const MessageBus = (0, _messageBus.createMessageBus)('communication-manager-alice-dummy-instance-test');
describe('Establish a connection between Alice and Bob using and start chums.', () => {
  let BobsProcess;
  const requests = new Map();
  let requestId = 0;
  let authenticatedContact;
  let authenticatedContactDummy;
  let aliceInstanceIdHash;

  function sendToBob(type, data) {
    return new Promise((resolve, reject) => {
      MessageBus.send('log', 'sendToBob ' + type);
      BobsProcess.send({
        type,
        id: requestId,
        data
      });
      requests.set(requestId, [resolve, reject]);
      requestId += 1;
    });
  }

  function forkBob() {
    MessageBus.send('log', 'forks Bob');
    BobsProcess = (0, _child_process.fork)('./test/communication-manager-bob-dummy-instance.js');
    BobsProcess.on('message', json => {
      const msg = JSON.parse(json);
      MessageBus.send('log', 'Reply from Bob: ' + JSON.stringify(msg.id));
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

  before(async () => {
    CommunicationServer.stop();
    CommunicationServer.start({
      silent: true
    });
    forkBob();
    await (0, _instance.initInstance)(_communication_manager_common.CONFIGURATION.alice.instanceOptions);
    const instanceIdHash = (0, _instance.getInstanceIdHash)();

    if (instanceIdHash) {
      aliceInstanceIdHash = instanceIdHash;
    }

    await sendToBob(_communication_manager_common.FUNCTION.init);
  });
  it('connect with Bob from two instances', async function test() {
    this.timeout(10000);
    const dummyInstnce = await (0, _plan.createSingleObjectThroughImpurePlan)({
      module: '@one/instance-creator'
    }, _communication_manager_common.CONFIGURATION.dummy.instanceOptions);
    await (0, _instanceCrypto.authenticateOwner)(_communication_manager_common.CONFIGURATION.dummy.instanceOptions.secret, dummyInstnce.obj.owner, dummyInstnce.idHash);
    await (0, _instanceCrypto.loadInstanceKeys)(_communication_manager_common.CONFIGURATION.dummy.instanceOptions.secret, dummyInstnce.idHash);
    const communicationManagerDummy = (0, _communicationManager.createCommunicationManager)(dummyInstnce.idHash);
    const generatedPairingInformationDummy = await sendToBob(_communication_manager_common.FUNCTION.generateFirstPairingInformationDummy);
    let bobPubKey = generatedPairingInformationDummy.publicKeyLocal;
    generatedPairingInformationDummy.publicKeyLocal = generatedPairingInformationDummy.publicKeyRemote;
    generatedPairingInformationDummy.publicKeyRemote = bobPubKey;
    const connectResponseDummy = await Promise.all([sendToBob(_communication_manager_common.FUNCTION.connectFirstTimeDummy), communicationManagerDummy.connectFirstTime(_communication_manager_common.CONFIGURATION.commServerUrl, generatedPairingInformationDummy, true)]);

    if (connectResponseDummy[1]) {
      authenticatedContactDummy = connectResponseDummy[1];
    }

    const connectionDummy = communicationManagerDummy.getWebSocketPromisifier();
    const defaultInitialChumObjDummy = {
      connection: connectionDummy,
      chumName: 'MochaTest',
      localInstanceName: _communication_manager_common.CONFIGURATION.alice.instanceOptions.name,
      remoteInstanceName: _communication_manager_common.CONFIGURATION.bob.instanceOptions.name,
      keepRunning: false,
      maxNotificationDelay: 20
    };
    const testResDummy = await (0, _chumSyncCommon.createObj)({
      type: 'Person',
      email: 'testpersonDummy@mail.com'
    });
    const bobIdHash = await (0, _object.calculateIdHashOfObj)({
      type: 'Person',
      email: _communication_manager_common.CONFIGURATION.bob.instanceOptions.email
    });
    await (0, _plan.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [{
      object: testResDummy.hash,
      person: [bobIdHash],
      group: [],
      mode: _storage.SET_ACCESS_MODE.REPLACE
    }]);
    const bobPromiseDummy = sendToBob(_communication_manager_common.FUNCTION.emptyChumDummy);
    bobPromiseDummy.catch(e => console.log('BOB:', e));
    const dummyPromise = (0, _plan.createSingleObjectThroughImpurePlan)({
      module: '@one/chum-sync'
    }, defaultInitialChumObjDummy);
    const dummy = await dummyPromise;
    const dummyBob = await bobPromiseDummy;
    const resultDummy = await sendToBob(_communication_manager_common.FUNCTION.checkExistence, testResDummy.hash);
    communicationManagerDummy.closeConnection();
    (0, _chai.expect)(resultDummy).to.equal(true);
    (0, _chai.expect)(dummy.obj.errors.length).to.equal(0);
    (0, _chai.expect)(dummyBob.obj.errors.length).to.equal(0);
    (0, _chai.expect)(connectionDummy.remotePersonIdHash).to.be.equal(authenticatedContactDummy.personIdHash);
    const communicationManager = (0, _communicationManager.createCommunicationManager)(aliceInstanceIdHash);
    const generatedPairingInformation = await sendToBob(_communication_manager_common.FUNCTION.generateFirstPairingInformation);
    bobPubKey = generatedPairingInformation.publicKeyLocal;
    generatedPairingInformation.publicKeyLocal = generatedPairingInformation.publicKeyRemote;
    generatedPairingInformation.publicKeyRemote = bobPubKey;
    const connectResponse = await Promise.all([sendToBob(_communication_manager_common.FUNCTION.connectFirstTime), communicationManager.connectFirstTime(_communication_manager_common.CONFIGURATION.commServerUrl, generatedPairingInformation, true)]);

    if (connectResponse[1]) {
      authenticatedContact = connectResponse[1];
    }

    const connection = communicationManager.getWebSocketPromisifier();
    const defaultInitialChumObj = {
      connection,
      chumName: 'MochaTest',
      localInstanceName: _communication_manager_common.CONFIGURATION.alice.instanceOptions.name,
      remoteInstanceName: _communication_manager_common.CONFIGURATION.bob.instanceOptions.name,
      keepRunning: false,
      maxNotificationDelay: 20
    };
    const testRes = await (0, _chumSyncCommon.createObj)({
      type: 'Person',
      email: 'testpersonA@mail.com'
    });
    await (0, _plan.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [{
      object: testRes.hash,
      person: [bobIdHash],
      group: [],
      mode: _storage.SET_ACCESS_MODE.REPLACE
    }]);
    const bobPromise = sendToBob(_communication_manager_common.FUNCTION.emptyChum);
    bobPromise.catch(e => console.log('BOB:', e));
    const alicePromise = (0, _plan.createSingleObjectThroughImpurePlan)({
      module: '@one/chum-sync'
    }, defaultInitialChumObj);
    const alice = await alicePromise;
    const bob = await bobPromise;
    const result = await sendToBob(_communication_manager_common.FUNCTION.checkExistence, testRes.hash);
    communicationManager.closeConnection();
    (0, _chai.expect)(result).to.equal(true);
    (0, _chai.expect)(alice.obj.errors.length).to.equal(0);
    (0, _chai.expect)(bob.obj.errors.length).to.equal(0);
    (0, _chai.expect)(connection.remotePersonIdHash).to.be.equal(authenticatedContact.personIdHash);
  });
  after(async () => {
    await (0, _helpers.deleteTestDB)(_communication_manager_common.CONFIGURATION.alice.instanceOptions.directory);
    await sendToBob(_communication_manager_common.FUNCTION.closeAllConnections);
    (0, _instance.closeInstance)();
    BobsProcess.disconnect();
    CommunicationServer.stop();
  });
});