// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {
    ChumObj, PersonObj, AccessObj, IdReferenceObj, ReferenceObjUnion,
    OneUnversionedObjectTypes, OneVersionedObjectTypes
} from '../lib/core-types.js.flow';
import type {
    AnyObjectCreation, SetAccessMode, SetAccessParam, VersionedObjectCreation
} from '../lib/storage.js.flow';
import type {ProcessComRequest, ProcessComResponse} from './chum-sync-alice-test.js';
 */

const ObjectHelpers = require('../lib/object-helpers.js');
const MessageBus = require('../lib/message-bus.js').create('test:chum-sync-bob');
const Storage = require('../lib/storage.js');
const StorageHelpers = require('./_storage-helpers.js');
const TypeChecks = require('../lib/type-checks.js');

const FUNCTION = require('./_chum-sync-common.js').FUNCTION;
const grantAccess = require('./_chum-sync-common.js').grantAccess;

// require('../lib/logger.js').start({includeInstanceName: true});
const Instance = require('../lib/instance.js');


const ChumSyncCommon = require('./_chum-sync-common.js');

let Conf;

const send = (obj/*: ProcessComResponse*/)/*: void*/ => {
    const json = JSON.stringify(obj, ChumSyncCommon.errObjConverter);

    // Make Flow happy
    if (typeof process.send !== 'function') {
        throw Error('process.send is not a function');
    }

    return process.send(json);
};

const init = async ()/*: Promise<void>*/ => {
    MessageBus.send('log', 'init');

    Conf = await ChumSyncCommon.getConfiguration();

    await StorageHelpers.init(
        Conf.bob.initialDataObj.email,
        Conf.bob.initialDataObj.instanceName,
        Conf.bob.initialDataObj.directory
    );

    // need to store both users for the authentication to work
    await Storage.createManyObjectsThroughPlan(
        {
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
        },
        Conf.alice.person,
        Conf.bob.person
    );

    const recipe = {
        type: 'Recipe',
        name: 'Attachment',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'dataType',
                valueType: 'string'
            },
            {
                type: 'RecipeRule',
                itemprop: 'data',
                clobLink: true
            }
        ]};
    Instance.registerRecipes([recipe]);
};

let waitedForInit = false;

const emptyChum = async ()/*: Promise<VersionedObjectCreation<ChumObj>>*/ => {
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
        personIdForAuthAtRemote: await ObjectHelpers.calculateIdHashOfObj(Conf.bob.person),
        secretForAuthAtRemote: Conf.bob.person.secret,
        getStopFunction: ignore => undefined,
        keepRunning: false
    };

    try {
        return Storage.createSingleObjectThroughPlan(
            {module: 'lib/chum-sync'},
            initialChumObj,
            Conf.bob.instance.name,
            // Dummy: We want a new object being written each time because a Chum object has an
            // implicit dependency on the time when it is run.
            Date.now()
        );
        } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

const onGoingChum = async ()/*: Promise<VersionedObjectCreation<ChumObj>>*/ => {
    MessageBus.send('log', 'Running "onGoingChum"');

    return Storage.createSingleObjectThroughPlan(
        {module: 'lib/chum-sync'},
        {
            commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
            commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
            chumName: 'MochaTest',
            localInstanceName: Conf.bob.instance.name,
            remoteInstanceName: Conf.alice.instance.name,
            personIdForAuthAtRemote: await ObjectHelpers.calculateIdHashOfObj(Conf.bob.person),
            secretForAuthAtRemote: Conf.bob.person.secret,
            getStopFunction: ignore => undefined,
            keepRunning: true,
            idObjectsLatestOnly: false,
            maxNotificationDelay: 20
        },
        Conf.bob.instance.name,
        // Dummy: We want a new object being written each time because a Chum object has an
        // implicit dependency on the time when it is run.
        Date.now()
    );
};

const checkExistence = async (hash/*: SHA256Hash*/)/*: Promise<boolean>*/ => {
    MessageBus.send('log', 'Running "checkExistence" for ' + hash);

    try {
        await Storage.getObject(hash);

        return true;
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            return false;
        }

        err.stack += (new Error()).stack;
        throw err;
    }
};

const createObj = async (object)/*: Promise<AnyObjectCreation>*/ => {
    MessageBus.send('log', 'Running "createObj" for ' + JSON.stringify(object));

    try {
        return await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            object
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

const installStorageEventHandler = ()/*: void*/ => {
    MessageBus.on('StoredOneObjects', filterStorageEvents);
    MessageBus.send('info', 'Started storage listener');
};

const removeStorageEventHandler = ()/*: void*/ => {
    MessageBus.remove('StoredOneObjects', filterStorageEvents);
    MessageBus.send('info', 'Stopped storage listener');
};

let start;
let stop;
let iterations;

const filterStorageEvents = (_, msg/*: any*/)/*: void*/ => {
    if (msg.type === 'TestVersioned') {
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
};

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
                checkExistence(TypeChecks.ensureHash(msg.data))
                .then(result => send({id: msg.id, data: result}))
                .catch(err => {
                    MessageBus.send('error', err);
                    send({id: msg.id, error: err});
                });
                break;
            }

            case FUNCTION.grantAccess: {
                grantAccess(msg.data)
                .then(result => send({id: msg.id, data: result}))
                .catch(err => {
                    MessageBus.send('error', err);
                    send({id: msg.id, error: err});
                });
                break;
            }

            case FUNCTION.createObj: {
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

            default: {
                MessageBus.send('log', msg);
            }
        }
    } catch (err) {
        MessageBus.send('error', err);
    }
});
