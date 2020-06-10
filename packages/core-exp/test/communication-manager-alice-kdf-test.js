"use strict";

var _base64Js = require("base64-js");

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
    BobsProcess = (0, _child_process.fork)('./test/communication-manager-bob-kdf.js');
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
  }

  before(async () => {
    CommunicationServer.stop();
    CommunicationServer.start({
      silent: true
    });
    forkBob();
    await sendToBob(_communication_manager_common.FUNCTION.init);
  });
  it('connect and authenticate with kdf', async function test2() {
    this.timeout(10000);
    const generatedPairingInformation = await sendToBob(_communication_manager_common.FUNCTION.generateFirstPairingInformation);
    const bobPubKey = generatedPairingInformation.publicKeyLocal;
    generatedPairingInformation.publicKeyLocal = generatedPairingInformation.publicKeyRemote;
    generatedPairingInformation.publicKeyRemote = bobPubKey;
    const personRandomEmail = await sendToBob(_communication_manager_common.FUNCTION.getOwnerEmail);
    const receivedNonce = await sendToBob(_communication_manager_common.FUNCTION.getNonce);
    const communicationManager = (0, _communicationManager.createCommunicationManager)();
    communicationManager.setPassword(_communication_manager_common.CONFIGURATION.bob.instanceOptions.secret);
    await communicationManager.generateDerivationKey((0, _base64Js.toByteArray)(receivedNonce));
    await Promise.all([sendToBob(_communication_manager_common.FUNCTION.connectToPersonalCloud), communicationManager.connectToPersonalCloud(_communication_manager_common.CONFIGURATION.commServerUrl, generatedPairingInformation, true)]);
    await (0, _instance.initInstance)({
      name: _communication_manager_common.CONFIGURATION.alice.instanceOptions.name,
      email: personRandomEmail,
      secret: _communication_manager_common.CONFIGURATION.alice.instanceOptions.secret,
      directory: _communication_manager_common.CONFIGURATION.alice.instanceOptions.directory
    });
    const thisInstanceIdHash = (0, _instance.getInstanceIdHash)();

    if (thisInstanceIdHash) {
      await Promise.all([sendToBob(_communication_manager_common.FUNCTION.overwriteOwner), communicationManager.overwriteOwner(thisInstanceIdHash, true)]);
    }
  });
  after(async () => {
    await (0, _helpers.deleteTestDB)(_communication_manager_common.CONFIGURATION.alice.instanceOptions.directory);
    await sendToBob(_communication_manager_common.FUNCTION.closeAllConnections);
    (0, _instance.closeInstance)();
    BobsProcess.disconnect();
    CommunicationServer.stop();
  });
});