"use strict";

var _chai = require("chai");

var _child_process = require("child_process");

var _communicationManager = require("../lib/communication-manager");

var _instance = require("../lib/instance");

var Logger = require("../lib/logger");

var _messageBus = require("../lib/message-bus");

var CommunicationServer = require("../lib/tools/communication-server");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var _communication_manager_common = require("./_communication_manager_common");

var _helpers = require("./_helpers");

Logger.start({
  includeInstanceName: true
});
const MessageBus = (0, _messageBus.createMessageBus)('communication-manager-alice-test');
describe('Establish a connection between Alice and Bob using web sockets.', () => {
  let BobsProcess;
  const requests = new Map();
  let requestId = 0;
  let authenticatedContact;
  let instanceIdHash;
  let ownerIdHash;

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
    const initialisedInstance = await (0, _instance.initInstance)(_communication_manager_common.CONFIGURATION.alice.instanceOptions);
    ownerIdHash = initialisedInstance.owner;
    const instance = (0, _instance.getInstanceIdHash)();

    if (instance !== undefined) {
      instanceIdHash = instance;
    }

    await sendToBob(_communication_manager_common.FUNCTION.init);
  });
  it('connect and authenticate when the public keys need to be exchanged', async function test2() {
    this.timeout(10000);
    const communicationManager = (0, _communicationManager.createCommunicationManager)(instanceIdHash);
    const generatedPairingInformation = await sendToBob(_communication_manager_common.FUNCTION.generateFirstPairingInformation);
    const bobPubKey = generatedPairingInformation.publicKeyLocal;
    generatedPairingInformation.publicKeyLocal = generatedPairingInformation.publicKeyRemote;
    generatedPairingInformation.publicKeyRemote = bobPubKey;
    const connectResponse = await Promise.all([sendToBob(_communication_manager_common.FUNCTION.connectFirstTime), communicationManager.connectFirstTime(_communication_manager_common.CONFIGURATION.commServerUrl, generatedPairingInformation, true)]);

    if (connectResponse[1]) {
      authenticatedContact = connectResponse[1];
    }

    const websocketPromisifier = communicationManager.getWebSocketPromisifier();
    const message = await communicationManager.consumeReceivedMessage();
    MessageBus.send('log', 'Received message:' + message);
    communicationManager.closeConnection();
    (0, _chai.expect)(connectResponse[1]).to.not.be.an('undefined');
    (0, _chai.expect)(message).to.be.equal('"Hello world!"');
    (0, _chai.expect)(websocketPromisifier.localPersonIdHash).to.be.equal(ownerIdHash);
    (0, _chai.expect)(websocketPromisifier.remotePersonIdHash).to.be.equal(authenticatedContact.personIdHash);
  });
  it('connect and authenticate when the public keys are already exchanged', async function test3() {
    this.timeout(10000);
    const communicationManager = (0, _communicationManager.createCommunicationManager)(instanceIdHash);
    await Promise.all([sendToBob(_communication_manager_common.FUNCTION.connectNextTime), communicationManager.connectNextTime(_communication_manager_common.CONFIGURATION.commServerUrl, authenticatedContact)]);
    const websocketPromisifier = communicationManager.getWebSocketPromisifier();
    const message = await communicationManager.consumeReceivedMessage();
    MessageBus.send('log', 'Received message:' + message);
    communicationManager.closeConnection();
    (0, _chai.expect)(message).to.be.equal('"Hello world!"');
    (0, _chai.expect)(websocketPromisifier.localPersonIdHash).to.be.equal(ownerIdHash);
    (0, _chai.expect)(websocketPromisifier.remotePersonIdHash).to.be.equal(authenticatedContact.personIdHash);
  });
  it('instance take over', async function test4() {
    this.timeout(10000);
    const communicationManager = (0, _communicationManager.createCommunicationManager)(instanceIdHash);
    const generatedPairingInformation = await sendToBob(_communication_manager_common.FUNCTION.generateTaveOverPairingInformation);
    const bobPubKey = generatedPairingInformation.publicKeyLocal;
    generatedPairingInformation.publicKeyLocal = generatedPairingInformation.publicKeyRemote;
    generatedPairingInformation.publicKeyRemote = bobPubKey;
    communicationManager.setPassword(_communication_manager_common.CONFIGURATION.alice.instanceOptions.secret);
    const connectResponse = await Promise.all([sendToBob(_communication_manager_common.FUNCTION.connectForTakeOver), communicationManager.connectFirstTime(_communication_manager_common.CONFIGURATION.commServerUrl, generatedPairingInformation, true)]);

    if (connectResponse[1]) {
      authenticatedContact = connectResponse[1];
    }

    const websocketPromisifier = communicationManager.getWebSocketPromisifier();
    const message = await communicationManager.consumeReceivedMessage();
    MessageBus.send('log', 'Received message:' + message);
    communicationManager.closeConnection();
    (0, _chai.expect)(connectResponse[1]).to.not.be.an('undefined');
    (0, _chai.expect)(message).to.be.equal('"Hello world!"');
    (0, _chai.expect)(websocketPromisifier.localPersonIdHash).to.be.equal(ownerIdHash);
    (0, _chai.expect)(websocketPromisifier.remotePersonIdHash).to.be.equal(ownerIdHash);
  });
  it('instance take over connect next time', async function test5() {
    this.timeout(10000);
    const communicationManager = (0, _communicationManager.createCommunicationManager)(instanceIdHash);
    await Promise.all([sendToBob(_communication_manager_common.FUNCTION.connectNextTimeTakeOver), communicationManager.connectNextTime(_communication_manager_common.CONFIGURATION.commServerUrl, authenticatedContact)]);
    const websocketPromisifier = communicationManager.getWebSocketPromisifier();
    const message = await communicationManager.consumeReceivedMessage();
    MessageBus.send('log', 'Received message:' + message);
    communicationManager.closeConnection();
    (0, _chai.expect)(message).to.be.equal('"Hello world!"');
    (0, _chai.expect)(websocketPromisifier.localPersonIdHash).to.be.equal(ownerIdHash);
    (0, _chai.expect)(websocketPromisifier.remotePersonIdHash).to.be.equal(authenticatedContact.personIdHash);
  });
  after(async () => {
    await (0, _helpers.deleteTestDB)(_communication_manager_common.CONFIGURATION.alice.instanceOptions.directory);
    await sendToBob(_communication_manager_common.FUNCTION.closeAllConnections);
    (0, _instance.closeInstance)();
    BobsProcess.disconnect();
    CommunicationServer.stop();
  });
});