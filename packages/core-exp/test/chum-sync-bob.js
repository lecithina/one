// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {
    ChumObj, PersonObj, AccessObj, ReferenceToIdObj, ReferenceObj,
    OneUnversionedObjectTypes, OneVersionedObjectTypes
} from '../lib/core-types.js.flow';
import type {
    AnyObjectCreation, SetAccessMode, SetAccessParam, VersionedObjectResult
} from '../lib/storage.js.flow';
import type {ProcessComRequest, ProcessComResponse} from './chum-sync-alice-test.js';
 */

const ObjectUtils = require('../lib/util/object.js');
const MessageBus = require('../lib/message-bus.js').createMessageBus('test:chum-sync-bob');
const Storage = require('../lib/storage.js');
const StorageHelpers = require('./_storage-helpers.js');
const TypeChecks = require('../lib/util/type-checks.js');
const {
    checkExistence,
    createObj,
    errObjConverter,
    FUNCTION,
    getConfiguration,
    grantAccess
} = require('./_chum-sync-common.js');

// require('../lib/logger.js').start({includeInstanceName: true, types: ['error']});

const ModuleLoader = require('../lib/module-loader.js');

let Conf;
let waitedForInit = false;
let start;
let stop;
let iterations;

function send (obj/*: ProcessComResponse*/)/*: void*/ {
    const json = JSON.stringify(obj, errObjConverter);

    // Make Flow happy
    if (typeof process.send !== 'function') {
        throw Error('process.send is not a function');
    }

    return process.send(json);
}

async function init ()/*: Promise<void>*/ {
    MessageBus.send('log', 'init');

    Conf = await getConfiguration();

    await StorageHelpers.init(
        Conf.bob.initialDataObj.email,
        Conf.bob.initialDataObj.instanceName,
        Conf.bob.initialDataObj.directory
    );

    // need to store both users for the authentication to work
    await Storage.createManyObjectsThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
        },
        Conf.alice.person,
        Conf.bob.person
    );
}

async function emptyChum ()/*: Promise<VersionedObjectResult<ChumObj>>*/ {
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
        return Storage.createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            initialChumObj,
            Conf.bob.instance.name
        );
        } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

async function onGoingChum ()/*: Promise<VersionedObjectResult<ChumObj>>*/ {
    MessageBus.send('log', 'Running "onGoingChum"');

    return Storage.createSingleObjectThroughImpurePlan(
        {module: '@one/chum-sync'},
        {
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
        },
        Conf.bob.instance.name
    );
}

function installStorageEventHandler ()/*: void*/ {
    MessageBus.on('StoredOneObjects', filterStorageEvents);
    MessageBus.send('info', 'Started storage listener');
}

function removeStorageEventHandler ()/*: void*/ {
    MessageBus.remove('StoredOneObjects', filterStorageEvents);
    MessageBus.send('info', 'Stopped storage listener');
}

function filterStorageEvents (_, msg/*: any*/)/*: void*/ {
    if (msg.type === 'OneTest$TestVersioned') {
        if (msg.start === 0) {
            start = msg.date;
        }

        if (msg.start === iterations - 1) {
            stop = Date.now();
            console.log(`Chum time for ${iterations} objects: ${stop - start}ms`);
        }

        /* const now = Date.now();
        console.log(`sendTime: ${msg.date}ms`);
        console.log(`receivedTime: ${now}ms`);
        console.log(`time diff: ${now - msg.date}ms`);*/
    }
}

process.on('message', (msg/*: ProcessComRequest*/)/*: void*/ => {
    MessageBus.send('log', 'Received message ' + JSON.stringify(msg));

    try {
        switch (msg.type) {
            case FUNCTION.init: {
                init()
                .then(() => send({id: msg.id}))
                .catch(err => {
                    MessageBus.send('error', err);
                    send({id: msg.id, error: err});
                });
                break;
            }

            case FUNCTION.deleteTestDB: {
                // stop storage event listener
                removeStorageEventHandler();

                StorageHelpers.deleteTestDB(Conf.bob.initialDataObj.directory)
                .then(result => send({id: msg.id, data: result}))
                .catch(err => {
                    MessageBus.send('error', err);
                    send({id: msg.id, error: err});
                });
                break;
            }

            case FUNCTION.emptyChum: {
                emptyChum()
                .then(result => send({id: msg.id, data: result}))
                .catch(err => {
                    MessageBus.send('error', err);
                    send({id: msg.id, error: err});
                });
                break;
            }

            case FUNCTION.checkExistence: {
                MessageBus.send('log', 'Running "checkExistence"');

                checkExistence(TypeChecks.ensureHash(msg.data))
                .then(result => send({id: msg.id, data: result}))
                .catch(err => {
                    MessageBus.send('error', err);
                    send({id: msg.id, error: err});
                });
                break;
            }

            case FUNCTION.grantAccess: {
                MessageBus.send('log', 'Running "grantAccess"');

                grantAccess(msg.data)
                .then(result => send({id: msg.id, data: result}))
                .catch(err => {
                    MessageBus.send('error', err);
                    send({id: msg.id, error: err});
                });
                break;
            }

            case FUNCTION.createObj: {
                MessageBus.send('log', 'Running "createObj"');

                createObj(msg.data)
                .then(result => send({id: msg.id, data: result}))
                .catch(err => {
                    MessageBus.send('error', err);
                    send({id: msg.id, error: err});
                });
                break;
            }

            case FUNCTION.onGoingChum: {
                onGoingChum()
                .then(result => send({id: msg.id, data: result}))
                .catch(err => {
                    MessageBus.send('error', err);
                    send({id: msg.id, error: err});
                });
                break;
            }

            case FUNCTION.performanceInfo: {
                // set iterations
                iterations = msg.data;
                // start storage event listener
                installStorageEventHandler();
                break;
            }

            case FUNCTION.moduleTest: {
                const {moduleName, fnName} = msg.data;

                ModuleLoader.load(moduleName).then(() => {
                    const module = ModuleLoader.requireModule(moduleName);
                    // module[fnName]('blub');
                    send({id: msg.id, data: module.hasOwnProperty(fnName)});
                });
                break;
            }

            default: {
                MessageBus.send('log', msg);
            }
        }
    } catch (err) {
        MessageBus.send('error', err);
    }
});
