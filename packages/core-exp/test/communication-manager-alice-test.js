"use strict";

var _child_process = require("child_process");

var Logger = require("../lib/logger");

var _instance = require("../lib/instance");

var _communicationManager = require("../lib/communication-manager");

var _chai = require("chai");

var _messageBus = require("../lib/message-bus");

var _plan = require("../lib/plan");

var _storage = require("../lib/storage");

var _object = require("../lib/util/object");

var _chumSyncCommon = require("./_chum-sync-common");

var _communication_manager_common = require("./_communication_manager_common");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var CommunicationServer = require("../lib/tools/communication-server");

Logger.start({
  includeInstanceName: true
});
const MessageBus = (0, _messageBus.createMessageBus)('communication-manager-alice-test');
describe('Establish a connection between Alice and Bob using web sockets.', function () {
  let BobsProcess;
  const requests = new Map();
  let requestId = 0;
  let authenticatedContact;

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
    BobsProcess = (0, _child_process.fork)('./test/communication-manager-bob.js');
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
    await sendToBob(_communication_manager_common.FUNCTION.init);
  });
  it('connect and authenticate when the public keys need to be exchanged', async function () {
    const aliceIdHash = await (0, _object.calculateIdHashOfObj)({
      type: 'Person',
      email: _communication_manager_common.CONFIGURATION.alice.instanceOptions.email
    });
    const bobIdHash = await (0, _object.calculateIdHashOfObj)({
      type: 'Person',
      email: _communication_manager_common.CONFIGURATION.bob.instanceOptions.email
    });
    const communicationManager = (0, _communicationManager.createCommunicationManager)();
    const generatedPairingInformation = await sendToBob(_communication_manager_common.FUNCTION.generateFirstPairingInformation);
    const bobPubKey = generatedPairingInformation.publicKeyLocal;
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
      personForAuthAtRemote: aliceIdHash,
      secretForAuthAtRemote: 'password',
      getStopFunction: wsClose => wsClose,
      keepRunning: false,
      maxNotificationDelay: 20
    };
    const testRes = await (0, _chumSyncCommon.createObj)({
      type: 'Person',
      email: 'testperson@mail.com'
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
    (0, _chai.expect)(result).to.equal(true);
    (0, _chai.expect)(alice.obj.errors.length).to.equal(0);
    (0, _chai.expect)(bob.obj.errors.length).to.equal(0);
    communicationManager.closeConnection();
    (0, _chai.expect)(true).to.be.an('boolean');
  });
  it('connect and authenticate when the public keys are already exchanged', async function () {
    const communicationManager = (0, _communicationManager.createCommunicationManager)();
    (0, _chai.expect)(authenticatedContact).to.not.be.an('undefined');
    await Promise.all([sendToBob(_communication_manager_common.FUNCTION.connectNextTime), communicationManager.connectNextTime(_communication_manager_common.CONFIGURATION.commServerUrl, authenticatedContact, true)]);
    await communicationManager.sendEncryptedMessage('Hello world!', true, true);
    communicationManager.closeConnection();
    (0, _chai.expect)(true).to.be.an('boolean');
  });
  it('instance take over', async function () {
    const communicationManager = (0, _communicationManager.createCommunicationManager)();
    const generatedPairingInformation = await sendToBob(_communication_manager_common.FUNCTION.generateTaveOverPairingInformation);
    const bobPubKey = generatedPairingInformation.publicKeyLocal;
    generatedPairingInformation.publicKeyLocal = generatedPairingInformation.publicKeyRemote;
    generatedPairingInformation.publicKeyRemote = bobPubKey;
    communicationManager.setPassword(_communication_manager_common.CONFIGURATION.alice.instanceOptions.secret);
    await Promise.all([sendToBob(_communication_manager_common.FUNCTION.connectForTakeOver), communicationManager.connectFirstTime(_communication_manager_common.CONFIGURATION.commServerUrl, generatedPairingInformation, true)]);
    communicationManager.closeConnection();
    (0, _chai.expect)(true).to.be.an('boolean');
  });
  after(async () => {
    await sendToBob(_communication_manager_common.FUNCTION.closeAllConnections);
    (0, _instance.closeInstance)();
    CommunicationServer.stop();
  });
});