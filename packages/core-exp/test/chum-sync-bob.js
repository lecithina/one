"use strict";

var _messageBus = require("../lib/message-bus");

var _moduleLoader = require("../lib/module-loader");

var _storage = require("../lib/storage");

var _object = require("../lib/util/object");

var _typeChecks = require("../lib/util/type-checks");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var _chumSyncCommon = require("./_chum-sync-common");

var StorageHelpers = require("./_storage-helpers");

var _logger = require("../lib/logger");

(0, _logger.start)({
  includeInstanceName: true,
  types: ['error']
});
const MessageBus = (0, _messageBus.createMessageBus)('test:chum-sync-bob');
let Conf;
let waitedForInit = false;

function send(obj) {
  if (!(0, _typeChecksBasic.isFunction)(process.send)) {
    throw new Error('process.send is not defined');
  }

  process.send(JSON.stringify(obj, _chumSyncCommon.errObjConverter));
}

async function init() {
  MessageBus.send('log', 'init');
  Conf = (0, _chumSyncCommon.getConfiguration)();
  await StorageHelpers.init({
    email: Conf.bob.initialDataObj.email,
    name: Conf.bob.initialDataObj.instanceName,
    dbKey: Conf.bob.initialDataObj.directory
  });
  await (0, _storage.createManyObjectsThroughPurePlan)({
    module: '@one/identity',
    versionMapPolicy: {
      '*': _storage.VERSION_UPDATES.NONE_IF_LATEST
    }
  }, Conf.alice.person, Conf.bob.person);
}

async function emptyChum() {
  MessageBus.send('log', 'Running "emptyChum"');

  if (!waitedForInit) {
    await init();
    waitedForInit = true;
  }

  const initialChumObj = {
    commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
    commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
    chumName: 'MochaTest',
    localInstanceName: Conf.bob.instance.name,
    remoteInstanceName: Conf.alice.instance.name,
    personForAuthAtRemote: await (0, _object.calculateIdHashOfObj)(Conf.bob.person),
    secretForAuthAtRemote: Conf.bob.person.secret,
    getStopFunction: ignore => undefined,
    keepRunning: false
  };
  return (0, _storage.createSingleObjectThroughImpurePlan)({
    module: '@one/chum-sync'
  }, initialChumObj, Conf.bob.instance.name);
}

async function onGoingChum() {
  MessageBus.send('log', 'Running "onGoingChum"');
  return (0, _storage.createSingleObjectThroughImpurePlan)({
    module: '@one/chum-sync'
  }, {
    commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
    commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
    chumName: 'MochaTest',
    localInstanceName: Conf.bob.instance.name,
    remoteInstanceName: Conf.alice.instance.name,
    personForAuthAtRemote: await (0, _object.calculateIdHashOfObj)(Conf.bob.person),
    secretForAuthAtRemote: Conf.bob.person.secret,
    getStopFunction: ignore => undefined,
    keepRunning: true,
    idObjectsLatestOnly: false,
    maxNotificationDelay: 20
  }, Conf.bob.instance.name);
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
          StorageHelpers.deleteTestDB(Conf.bob.initialDataObj.directory).then(result => send({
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
              data: Object.prototype.hasOwnProperty.call(module, fnName)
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

      default:
        {
          MessageBus.send('log', msg);
        }
    }
  } catch (err) {
    MessageBus.send('error', err);
  }
});