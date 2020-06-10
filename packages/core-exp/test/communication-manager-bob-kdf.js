"use strict";

var _base64Js = require("base64-js");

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
let communicationManager;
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
    communicationManager = (0, _communicationManager.createCommunicationManager)(instanceIdHash);
    communicationManager.setPassword(_communication_manager_common.CONFIGURATION.bob.instanceOptions.secret);
  }
}

async function getNonce() {
  const nonceUint8Array = await communicationManager.generateDerivationKey();
  return (0, _base64Js.fromByteArray)(nonceUint8Array);
}

async function connectToPersonalCloud() {
  await communicationManager.connectToPersonalCloud(_communication_manager_common.CONFIGURATION.commServerUrl, generatedPairingInformation, false);
}

async function overwriteOwner() {
  const instanceIdHash = (0, _instance.getInstanceIdHash)();

  if (instanceIdHash !== undefined) {
    await communicationManager.overwriteOwner(instanceIdHash, false);
  }
}

async function generateFirstPairingInformation() {
  generatedPairingInformation = await communicationManager.getFirstPairingInformation();
  return generatedPairingInformation;
}

async function closeAllConnections() {
  if (communicationManager) {
    communicationManager.closeConnection();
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

      case _communication_manager_common.FUNCTION.getOwnerEmail:
        {
          send({
            id: msg.id,
            data: _communication_manager_common.CONFIGURATION.bob.instanceOptions.email
          });
          break;
        }

      case _communication_manager_common.FUNCTION.getNonce:
        {
          getNonce().then(result => send({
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

      case _communication_manager_common.FUNCTION.connectToPersonalCloud:
        {
          connectToPersonalCloud().then(() => send({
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

      case _communication_manager_common.FUNCTION.overwriteOwner:
        {
          overwriteOwner().then(() => send({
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