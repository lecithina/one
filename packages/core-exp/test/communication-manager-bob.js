"use strict";

var _messageBus = require("../lib/message-bus");

var _communicationManager = require("../lib/communication-manager");

var _instance = require("../lib/instance");

var _communication_manager_common = require("./_communication_manager_common");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var Logger = require("../lib/logger");

var _helpers = require("./_helpers");

Logger.start({
  includeInstanceName: true
});
const MessageBus = (0, _messageBus.createMessageBus)('test:communication-manager-bob');
let firstCommunicationManager;
let nextCommunicationManager;
let takeOverCommunicationManager;
let takeOverNextCommunicationManager;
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
  const instanceIdHash = (0, _instance.getInstanceIdHash)();

  if (instanceIdHash !== undefined) {
    firstCommunicationManager = (0, _communicationManager.createCommunicationManager)(instanceIdHash);
    nextCommunicationManager = (0, _communicationManager.createCommunicationManager)(instanceIdHash);
    takeOverCommunicationManager = (0, _communicationManager.createCommunicationManager)(instanceIdHash);
    takeOverNextCommunicationManager = (0, _communicationManager.createCommunicationManager)(instanceIdHash);
  }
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

  await firstCommunicationManager.sendEncryptedMessage('Hello world!', true, true);
}

async function connectForTakeOver() {
  await takeOverCommunicationManager.connectFirstTime(_communication_manager_common.CONFIGURATION.commServerUrl, generatedPairingInformation, false);
  await takeOverCommunicationManager.sendEncryptedMessage('Hello world!', true, false);
}

async function connectNextTime() {
  await nextCommunicationManager.connectNextTime(_communication_manager_common.CONFIGURATION.commServerUrl, authenticatedContact);
  await nextCommunicationManager.sendEncryptedMessage('Hello world!', true, true);
}

async function connectNextTimeTakeOver() {
  await takeOverNextCommunicationManager.connectNextTime(_communication_manager_common.CONFIGURATION.commServerUrl, authenticatedContact);
  await takeOverNextCommunicationManager.sendEncryptedMessage('Hello world!', false, false);
}

async function closeAllConnections() {
  if (firstCommunicationManager) {
    firstCommunicationManager.closeConnection();
  }

  if (nextCommunicationManager) {
    nextCommunicationManager.closeConnection();
  }

  if (takeOverCommunicationManager) {
    takeOverCommunicationManager.closeConnection();
  }

  if (takeOverNextCommunicationManager) {
    takeOverNextCommunicationManager.closeConnection();
  }

  (0, _instance.closeInstance)();
  await (0, _helpers.deleteTestDB)(_communication_manager_common.CONFIGURATION.bob.instanceOptions.directory);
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

      case _communication_manager_common.FUNCTION.connectNextTimeTakeOver:
        {
          connectNextTimeTakeOver().then(() => send({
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

      default:
        {
          console.error(`Unknown function ${msg.type}`);
        }
    }
  } catch (err) {
    MessageBus.send('error', err);
  }
});