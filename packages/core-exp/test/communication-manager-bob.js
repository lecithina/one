"use strict";

var _messageBus = require("../lib/message-bus");

var _communicationManager = require("../lib/communication-manager");

var _instance = require("../lib/instance");

var _plan = require("../lib/plan");

var _storage = require("../lib/storage");

var _object = require("../lib/util/object");

var _typeChecks = require("../lib/util/type-checks");

var _communication_manager_common = require("./_communication_manager_common");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var Logger = require("../lib/logger");

Logger.start({
  includeInstanceName: true
});
const MessageBus = (0, _messageBus.createMessageBus)('test:communication-manager-bob');
let firstCommunicationManager;
let nextCommunicationManager;
let takeOverCommunicationManager;
let generatedPairingInformation;
let authenticatedContact;

function send(obj) {
  if (!(0, _typeChecksBasic.isFunction)(process.send)) {
    throw new Error('process.send is not defined');
  }

  process.send(JSON.stringify(obj));
}

async function init() {
  await (0, _instance.initInstance)(_communication_manager_common.CONFIGURATION.bob.instanceOptions);
  firstCommunicationManager = (0, _communicationManager.createCommunicationManager)();
  nextCommunicationManager = (0, _communicationManager.createCommunicationManager)();
  takeOverCommunicationManager = (0, _communicationManager.createCommunicationManager)();
}

async function generateFirstPairingInformation() {
  generatedPairingInformation = await firstCommunicationManager.getFirstPairingInformation();
  return generatedPairingInformation;
}

async function generateTakeOverPairingInformation() {
  generatedPairingInformation = await takeOverCommunicationManager.getFirstPairingInformation(true);
  takeOverCommunicationManager.setPassword(_communication_manager_common.CONFIGURATION.bob.instanceOptions.secret);
  return generatedPairingInformation;
}

async function connectFirstTime() {
  const authenticatedContactResponse = await firstCommunicationManager.connectFirstTime(_communication_manager_common.CONFIGURATION.commServerUrl, generatedPairingInformation, false);

  if (authenticatedContactResponse) {
    authenticatedContact = authenticatedContactResponse;
  }
}

async function connectForTakeOver() {
  await takeOverCommunicationManager.connectFirstTime(_communication_manager_common.CONFIGURATION.commServerUrl, generatedPairingInformation, false);
}

async function connectNextTime() {
  await nextCommunicationManager.connectNextTime(_communication_manager_common.CONFIGURATION.commServerUrl, authenticatedContact, false);
}

function closeAllConnections() {
  if (firstCommunicationManager) {
    firstCommunicationManager.closeConnection();
  }

  if (nextCommunicationManager) {
    nextCommunicationManager.closeConnection();
  }

  if (takeOverCommunicationManager) {
    takeOverCommunicationManager.closeConnection();
  }

  (0, _instance.closeInstance)();
}

async function emptyChum() {
  MessageBus.send('log', 'Running "emptyChum"');
  const bobIdHash = await (0, _object.calculateIdHashOfObj)({
    type: 'Person',
    email: _communication_manager_common.CONFIGURATION.bob.instanceOptions.email
  });
  const connection = firstCommunicationManager.getWebSocketPromisifier();
  const defaultInitialChumObj = {
    connection,
    chumName: 'MochaTest',
    localInstanceName: _communication_manager_common.CONFIGURATION.alice.instanceOptions.name,
    remoteInstanceName: _communication_manager_common.CONFIGURATION.bob.instanceOptions.name,
    personForAuthAtRemote: bobIdHash,
    secretForAuthAtRemote: 'password',
    getStopFunction: wsClose => wsClose,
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
          generateFirstPairingInformation().then(result => send({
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
          connectFirstTime().then(() => send({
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

      case _communication_manager_common.FUNCTION.connectNextTime:
        {
          connectNextTime().then(() => send({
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
          closeAllConnections();
          send({
            id: msg.id
          });
          process.exit(1);
          break;
        }

      case _communication_manager_common.FUNCTION.generateTaveOverPairingInformation:
        {
          generateTakeOverPairingInformation().then(result => send({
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

      case _communication_manager_common.FUNCTION.connectForTakeOver:
        {
          connectForTakeOver().then(() => send({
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
          emptyChum().then(result => send({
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