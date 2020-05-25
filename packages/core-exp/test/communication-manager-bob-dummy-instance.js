"use strict";

var _messageBus = require("../lib/message-bus");

var _communicationManager = require("../lib/communication-manager");

var _instance = require("../lib/instance");

var _plan = require("../lib/plan");

var _storage = require("../lib/storage");

var _typeChecks = require("../lib/util/type-checks");

var _communication_manager_common = require("./_communication_manager_common");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var Logger = require("../lib/logger");

var _helpers = require("./_helpers");

Logger.start({
  includeInstanceName: true
});
const MessageBus = (0, _messageBus.createMessageBus)('test:communication-manager-bob-chum');
let dummyCommunicationManager;
let aliceCommunicationManager;
let generatedPairingInformation;

function send(obj) {
  if (!(0, _typeChecksBasic.isFunction)(process.send)) {
    throw new Error('process.send is not defined');
  }

  process.send(JSON.stringify(obj));
}

async function init() {
  await (0, _instance.initInstance)(_communication_manager_common.CONFIGURATION.bob.instanceOptions);
  const instanceIdHash = (0, _instance.getInstanceIdHash)();

  if (instanceIdHash !== undefined) {
    dummyCommunicationManager = (0, _communicationManager.createCommunicationManager)(instanceIdHash);
    aliceCommunicationManager = (0, _communicationManager.createCommunicationManager)(instanceIdHash);
  }
}

async function generateFirstPairingInformation(communicationManager) {
  generatedPairingInformation = await communicationManager.getFirstPairingInformation();
  return generatedPairingInformation;
}

async function connectFirstTime(communicationManager) {
  await communicationManager.connectFirstTime(_communication_manager_common.CONFIGURATION.commServerUrl, generatedPairingInformation, false);
}

async function closeAllConnections() {
  if (dummyCommunicationManager) {
    dummyCommunicationManager.closeConnection();
  }

  if (aliceCommunicationManager) {
    aliceCommunicationManager.closeConnection();
  }

  (0, _instance.closeInstance)();
  await (0, _helpers.deleteTestDB)(_communication_manager_common.CONFIGURATION.bob.instanceOptions.directory);
}

async function emptyChum(communicationManager) {
  MessageBus.send('log', 'Running "emptyChum"');
  const connection = communicationManager.getWebSocketPromisifier();
  const defaultInitialChumObj = {
    connection,
    chumName: 'MochaTest',
    localInstanceName: _communication_manager_common.CONFIGURATION.alice.instanceOptions.name,
    remoteInstanceName: _communication_manager_common.CONFIGURATION.bob.instanceOptions.name,
    keepRunning: false,
    maxNotificationDelay: 20
  };
  return (0, _plan.createSingleObjectThroughImpurePlan)({
    module: '@one/chum-sync'
  }, defaultInitialChumObj);
}

async function checkExistence(hash) {
  return await (0, _storage.exists)(hash);
}

process.on('message', msg => {
  MessageBus.send('log', 'Received message ' + JSON.stringify(msg.type));

  try {
    switch (msg.type) {
      case _communication_manager_common.FUNCTION.init:
        {
          init().then(() => send({
            id: msg.id
          })).catch(err => {
            MessageBus.send('error', err);
            return send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case _communication_manager_common.FUNCTION.generateFirstPairingInformation:
        {
          generateFirstPairingInformation(aliceCommunicationManager).then(result => send({
            id: msg.id,
            data: result
          })).catch(err => {
            MessageBus.send('error', err);
            return send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case _communication_manager_common.FUNCTION.generateFirstPairingInformationDummy:
        {
          generateFirstPairingInformation(dummyCommunicationManager).then(result => send({
            id: msg.id,
            data: result
          })).catch(err => {
            MessageBus.send('error', err);
            return send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case _communication_manager_common.FUNCTION.connectFirstTime:
        {
          connectFirstTime(aliceCommunicationManager).then(() => send({
            id: msg.id
          })).catch(err => {
            MessageBus.send('error', err);
            return send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case _communication_manager_common.FUNCTION.connectFirstTimeDummy:
        {
          connectFirstTime(dummyCommunicationManager).then(() => send({
            id: msg.id
          })).catch(err => {
            MessageBus.send('error', err);
            return send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case _communication_manager_common.FUNCTION.closeAllConnections:
        {
          closeAllConnections().then(() => {
            send({
              id: msg.id
            });
            process.exit(1);
          }).catch(err => {
            MessageBus.send('error', err);
            return send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case _communication_manager_common.FUNCTION.checkExistence:
        {
          MessageBus.send('log', 'Running "checkExistence"');
          checkExistence((0, _typeChecks.ensureHash)(msg.data)).then(result => send({
            id: msg.id,
            data: result
          })).catch(err => {
            MessageBus.send('error', err);
            return send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case _communication_manager_common.FUNCTION.emptyChum:
        {
          emptyChum(aliceCommunicationManager).then(result => send({
            id: msg.id,
            data: result
          })).catch(err => {
            MessageBus.send('error', err);
            return send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case _communication_manager_common.FUNCTION.emptyChumDummy:
        {
          emptyChum(dummyCommunicationManager).then(result => send({
            id: msg.id,
            data: result
          })).catch(err => {
            MessageBus.send('error', err);
            return send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      default:
        {
          console.error(`Unknown function ${msg.type}`);
        }
    }
  } catch (err) {
    MessageBus.send('error', err);
  }
});