'use strict';

import * as ObjectUtils from '../lib/util/object';
import { createMessageBus } from '../lib/message-bus';
import { createManyObjectsThroughPurePlan, createSingleObjectThroughImpurePlan, VERSION_UPDATES } from '../lib/storage';
import * as StorageHelpers from './_storage-helpers';
import * as TypeChecks from '../lib/util/type-checks';
import { checkExistence, createObj, errObjConverter, FUNCTION, getConfiguration, grantAccess } from './_chum-sync-common';
import * as ModuleLoader from '../lib/module-loader';
const MessageBus = createMessageBus('test:chum-sync-bob');
let Conf;
let waitedForInit = false;

function send(obj) {
  return process.send(JSON.stringify(obj, errObjConverter));
}

async function init() {
  MessageBus.send('log', 'init');
  Conf = await getConfiguration();
  await StorageHelpers.init(Conf.bob.initialDataObj.email, Conf.bob.initialDataObj.instanceName, Conf.bob.initialDataObj.directory);
  await createManyObjectsThroughPurePlan({
    module: '@one/identity',
    versionMapPolicy: {
      '*': VERSION_UPDATES.NONE_IF_LATEST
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
    personIdForAuthAtRemote: await ObjectUtils.calculateIdHashOfObj(Conf.bob.person),
    secretForAuthAtRemote: Conf.bob.person.secret,
    getStopFunction: ignore => undefined,
    keepRunning: false
  };

  try {
    return createSingleObjectThroughImpurePlan({
      module: '@one/chum-sync'
    }, initialChumObj, Conf.bob.instance.name);
  } catch (err) {
    err.stack += new Error().stack;
    throw err;
  }
}

async function onGoingChum() {
  MessageBus.send('log', 'Running "onGoingChum"');
  return createSingleObjectThroughImpurePlan({
    module: '@one/chum-sync'
  }, {
    commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
    commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
    chumName: 'MochaTest',
    localInstanceName: Conf.bob.instance.name,
    remoteInstanceName: Conf.alice.instance.name,
    personIdForAuthAtRemote: await ObjectUtils.calculateIdHashOfObj(Conf.bob.person),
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
      case FUNCTION.init:
        {
          init().then(() => send({
            id: msg.id
          })).catch(err => {
            MessageBus.send('error', err);
            send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case FUNCTION.deleteTestDB:
        {
          StorageHelpers.deleteTestDB(Conf.bob.initialDataObj.directory).then(result => send({
            id: msg.id,
            data: result
          })).catch(err => {
            MessageBus.send('error', err);
            send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case FUNCTION.emptyChum:
        {
          emptyChum().then(result => send({
            id: msg.id,
            data: result
          })).catch(err => {
            MessageBus.send('error', err);
            send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case FUNCTION.checkExistence:
        {
          MessageBus.send('log', 'Running "checkExistence"');
          checkExistence(TypeChecks.ensureHash(msg.data)).then(result => send({
            id: msg.id,
            data: result
          })).catch(err => {
            MessageBus.send('error', err);
            send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case FUNCTION.grantAccess:
        {
          MessageBus.send('log', 'Running "grantAccess"');
          grantAccess(msg.data).then(result => send({
            id: msg.id,
            data: result
          })).catch(err => {
            MessageBus.send('error', err);
            send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case FUNCTION.createObj:
        {
          MessageBus.send('log', 'Running "createObj"');
          createObj(msg.data).then(result => send({
            id: msg.id,
            data: result
          })).catch(err => {
            MessageBus.send('error', err);
            send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case FUNCTION.onGoingChum:
        {
          onGoingChum().then(result => send({
            id: msg.id,
            data: result
          })).catch(err => {
            MessageBus.send('error', err);
            send({
              id: msg.id,
              error: err
            });
          });
          break;
        }

      case FUNCTION.performanceInfo:
        {
          if (!TypeChecks.isNumber(msg.data)) {
            return MessageBus.send('error', new Error('msg.data is not a number'));
          }

          break;
        }

      case FUNCTION.moduleTest:
        {
          const {
            moduleName,
            fnName
          } = msg.data;
          ModuleLoader.load(moduleName).then(() => {
            const module = ModuleLoader.requireModule(moduleName);
            send({
              id: msg.id,
              data: module.hasOwnProperty(fnName)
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