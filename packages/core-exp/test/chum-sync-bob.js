"use strict";

var _instance = require("../lib/instance");

var _logger = require("../lib/logger");

var _messageBus = require("../lib/message-bus");

var _moduleLoader = require("../lib/module-loader");

var _storage = require("../lib/storage");

var _object = require("../lib/util/object");

var _typeChecks = require("../lib/util/type-checks");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var _chumSyncCommon = require("./_chum-sync-common");

var StorageHelpers = require("./_helpers");

(0, _logger.start)({
  includeInstanceName: true,
  types: ['error']
});
const MessageBus = (0, _messageBus.createMessageBus)('test:chum-sync-bob');
let waitedForInit = false;

function send(obj) {
  if (!(0, _typeChecksBasic.isFunction)(process.send)) {
    throw new Error('process.send is not defined');
  }

  process.send(JSON.stringify(obj, _chumSyncCommon.errObjConverter));
}

async function init(dir = _chumSyncCommon.CONFIGURATION.bob.initialDataObj.directory) {
  MessageBus.send('log', 'init');
  await StorageHelpers.init({
    email: _chumSyncCommon.CONFIGURATION.bob.initialDataObj.email,
    name: _chumSyncCommon.CONFIGURATION.bob.initialDataObj.instanceName,
    dbKey: dir
  });
  await (0, _storage.createManyObjectsThroughPurePlan)({
    module: '@one/identity',
    versionMapPolicy: {
      '*': _storage.VERSION_UPDATES.NONE_IF_LATEST
    }
  }, _chumSyncCommon.CONFIGURATION.alice.person, _chumSyncCommon.CONFIGURATION.bob.person);
}

async function emptyChum() {
  MessageBus.send('log', 'Running "emptyChum"');

  if (!waitedForInit) {
    await init();
    waitedForInit = true;
  }

  const initialChumObj = {
    commServerUrl: `ws://${_chumSyncCommon.CONFIGURATION.testConnection.host}:${_chumSyncCommon.CONFIGURATION.testConnection.port}`,
    commServerGroupName: `${_chumSyncCommon.CONFIGURATION.alice.person.name}:${_chumSyncCommon.CONFIGURATION.bob.person.name}`,
    chumName: 'MochaTest',
    localInstanceName: _chumSyncCommon.CONFIGURATION.bob.instance.name,
    remoteInstanceName: _chumSyncCommon.CONFIGURATION.alice.instance.name,
    personForAuthAtRemote: await (0, _object.calculateIdHashOfObj)(_chumSyncCommon.CONFIGURATION.bob.person),
    secretForAuthAtRemote: 'fcfbfb1301e2cd426744d8d8f81794547f9225371b8c4e122ecea1596b441d81',
    getStopFunction: ignore => undefined,
    keepRunning: false
  };
  return (0, _storage.createSingleObjectThroughImpurePlan)({
    module: '@one/chum-sync'
  }, initialChumObj);
}

async function onGoingChum() {
  MessageBus.send('log', 'Running "onGoingChum"');
  return (0, _storage.createSingleObjectThroughImpurePlan)({
    module: '@one/chum-sync'
  }, {
    commServerUrl: `ws://${_chumSyncCommon.CONFIGURATION.testConnection.host}:${_chumSyncCommon.CONFIGURATION.testConnection.port}`,
    commServerGroupName: `${_chumSyncCommon.CONFIGURATION.alice.person.name}:${_chumSyncCommon.CONFIGURATION.bob.person.name}`,
    chumName: 'MochaTest',
    localInstanceName: _chumSyncCommon.CONFIGURATION.bob.instance.name,
    remoteInstanceName: _chumSyncCommon.CONFIGURATION.alice.instance.name,
    personForAuthAtRemote: await (0, _object.calculateIdHashOfObj)(_chumSyncCommon.CONFIGURATION.bob.person),
    secretForAuthAtRemote: 'fcfbfb1301e2cd426744d8d8f81794547f9225371b8c4e122ecea1596b441d81',
    getStopFunction: ignore => undefined,
    keepRunning: true,
    idObjectsLatestOnly: false,
    maxNotificationDelay: 20
  });
}

process.on('message', msg => {
  MessageBus.send('log', 'Received message ' + JSON.stringify(msg));

  try {
    switch (msg.type) {
      case _chumSyncCommon.FUNCTION.init:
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

      case _chumSyncCommon.FUNCTION.deleteTestDB:
        {
          (0, _instance.closeInstance)();
          StorageHelpers.deleteTestDB(_chumSyncCommon.CONFIGURATION.bob.initialDataObj.directory).then(result => send({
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

      case _chumSyncCommon.FUNCTION.emptyChum:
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

      case _chumSyncCommon.FUNCTION.checkExistence:
        {
          MessageBus.send('log', 'Running "checkExistence"');
          (0, _chumSyncCommon.checkExistence)((0, _typeChecks.ensureHash)(msg.data)).then(result => send({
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

      case _chumSyncCommon.FUNCTION.grantAccess:
        {
          MessageBus.send('log', 'Running "grantAccess"');
          (0, _storage.createManyObjectsThroughPurePlan)({
            module: '@one/access'
          }, [msg.data]).then(result => send({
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

      case _chumSyncCommon.FUNCTION.createObj:
        {
          MessageBus.send('log', 'Running "createObj"');
          (0, _chumSyncCommon.createObj)(msg.data.obj, msg.data.policy).then(result => send({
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

      case _chumSyncCommon.FUNCTION.getAllVersionMapEntries:
        {
          MessageBus.send('log', 'Running "getAllVersionMapEntries"');
          (0, _storage.getAllVersionMapEntries)(msg.data).then(result => send({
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

      case _chumSyncCommon.FUNCTION.onGoingChum:
        {
          onGoingChum().then(result => send({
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

      case _chumSyncCommon.FUNCTION.moduleTest:
        {
          const {
            moduleName,
            fnName
          } = msg.data;
          (0, _moduleLoader.load)(moduleName).then(() => {
            const module = (0, _moduleLoader.requireModule)(moduleName);
            return send({
              id: msg.id,
              data: Object.prototype.hasOwnProperty.call(module, fnName) && (0, _typeChecksBasic.isFunction)(module[fnName])
            });
          }).catch(err => {
            MessageBus.send('error', err);
            return send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case _chumSyncCommon.FUNCTION.reportMemoryUsage:
        {
          return send({
            id: msg.id,
            data: process.memoryUsage()
          });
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