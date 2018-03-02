// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {
    ChumObj, PersonObj, AccessObj, IdReferenceObj, ReferenceObjUnion
} from '../lib/object-recipes.js.flow';
import type {
    ObjectCreation, SetAccessMode, SetAccessParam, VersionedObjectCreation
} from '../lib/storage.js.flow';
import type {ProcessComRequest, ProcessComResponse} from './chum-sync-alice-test.js';
 */

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const ObjectHelpers = require('../lib/object-helpers.js');
const MessageBus = require('../lib/message-bus.js').create('test:chum-sync-bob');
const PromiseHelpers = require('../lib/promise-helpers.js');
const Storage = require('../lib/storage.js');
const StorageHelpers = require('./_storage-helpers');
const TypeChecks = require('../lib/type-checks');

const FUNCTION = require('./_chum-sync-common.js').FUNCTION;

const TIMEOUT = 2000;

require('../lib/logger.js').start({includeInstanceName: true});

const Conf = {
    testConnection: {
        host: '127.0.0.1',
        port: 8000
    },
    alice: {
        person: {
            type: 'Person',
            email: 'alice@mail.com',
            name: 'Alice',
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        },
        instance: {
            type: 'Instance',
            name: 'MainAlice'
        },
        initialDataObj: {
            email: 'alice@mail.com',
            instanceName: 'MainAlice',
            directory: 'Alice',
            createIfMissing: true
        }
    },
    bob: {
        person: {
            type: 'Person',
            email: 'bob@mail.com',
            name: 'Bob',
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        },
        instance: {
            type: 'Instance',
            name: 'MainBob'
        },
        initialDataObj: {
            email: 'bob@mail.com',
            instanceName: 'MainBob',
            directory: 'Bob',
            createIfMissing: true
        }
    }
};

const send = (obj/*: ProcessComResponse*/)/*: void*/ => {
    // Make Flow happy
    if (typeof process.send !== 'function') {
        throw Error('process.send is not a function');
    }

    return process.send(obj);
};

const init = async ()/*: Promise<void>*/ => {
    MessageBus.send('log', 'init');

    await StorageHelpers.init(
        Conf.bob.initialDataObj.email,
        Conf.bob.initialDataObj.instanceName,
        Conf.bob.initialDataObj.directory
    );

    // need to store both users for the authentication to work
    await Storage.createSingleObjectThroughPlan(
        {
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
        },
        Conf.alice.person
    );

    await Storage.createSingleObjectThroughPlan(
        {
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
        },
        Conf.bob.person
    );
};

let waitedForInit = false;

const emptyChum = async ()/*: Promise<void>*/ => {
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
        getStopFunction: wsClose => wsClose,
        keepRunning: false
    };

    try {
        const result = await Storage.createSingleObjectThroughPlan(
            {module: 'lib/chum-sync'},
            initialChumObj,
            Conf.bob.instance.name,
            // Dummy: We want a new object being written each time because a Chum object has an
            // implicit dependency on the time when it is run.
            Date.now()
        );

        MessageBus.send('log', 'emptyChum SUCCESS: ' + JSON.stringify(result));
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

const onGoingChum = async ()/*: Promise<void>*/ => {
    MessageBus.send('log', 'Running "onGoingChum"');

    await Storage.createSingleObjectThroughPlan(
        {module: 'lib/chum-sync'},
        {
            commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
            commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
            chumName: 'MochaTest',
            localInstanceName: Conf.bob.instance.name,
            remoteInstanceName: Conf.alice.instance.name,
            personIdForAuthAtRemote: await ObjectHelpers.calculateIdHashOfObj(Conf.bob.person),
            secretForAuthAtRemote: Conf.bob.person.secret,
            getStopFunction: wsClose => wsClose,
            keepRunning: true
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

const createObj = async (object)/*: Promise<ObjectCreation<*,*>>*/ => {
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

process.on('message', (msg/*: ProcessComRequest*/)/*: void*/ => {
    MessageBus.send('log', 'Received message ' + JSON.stringify(msg));

    try {
        switch (msg.type) {
            case FUNCTION.init: {
                PromiseHelpers.serializeWithType('BOB', () =>
                    PromiseHelpers.timeout(
                        TIMEOUT,
                        init()
                        .then(() => send({id: msg.id}))
                        .catch(err => {
                            MessageBus.send('error', err);
                            send({id: msg.id, error: err});
                        })
                    )
                );
                break;
            }

            case FUNCTION.deleteTestDB: {
                PromiseHelpers.serializeWithType('BOB', () =>
                    PromiseHelpers.timeout(
                        TIMEOUT,
                        StorageHelpers.deleteTestDB(Conf.bob.initialDataObj.directory)
                        .then(result => send({id: msg.id, data: result}))
                        .catch(err => {
                            MessageBus.send('error', err);
                            send({id: msg.id, error: err});
                        })
                    )
                );
                break;
            }

            case FUNCTION.emptyChum: {
                PromiseHelpers.serializeWithType('BOB', () =>
                    PromiseHelpers.timeout(
                        TIMEOUT,
                        emptyChum()
                        .then(result => send({id: msg.id, data: result}))
                        .catch(err => {
                            MessageBus.send('error', err);
                            send({id: msg.id, error: err});
                        })
                    )
                );
                break;
            }

            case FUNCTION.checkExistence: {
                PromiseHelpers.serializeWithType('BOB', () =>
                    PromiseHelpers.timeout(
                        TIMEOUT,
                        checkExistence(TypeChecks.ensureHash(msg.data))
                        .then(result => send({id: msg.id, data: result}))
                        .catch(err => {
                            MessageBus.send('error', err);
                            send({id: msg.id, error: err});
                        })
                    )
                );
                break;
            }

            case FUNCTION.createObj: {
                PromiseHelpers.serializeWithType('BOB', () =>
                    PromiseHelpers.timeout(
                        TIMEOUT,
                        createObj(msg.data)
                        .then(result => send({id: msg.id, data: result}))
                        .catch(err => {
                            MessageBus.send('error', err);
                            send({id: msg.id, error: err});
                        })
                    )
                );
                break;
            }

            case FUNCTION.onGoingChum: {
                PromiseHelpers.serializeWithType('BOB', () =>
                    PromiseHelpers.timeout(
                        TIMEOUT,
                        onGoingChum()
                        .then(result => send({id: msg.id, data: result}))
                        .catch(err => {
                            MessageBus.send('error', err);
                            send({id: msg.id, error: err});
                        })
                    )
                );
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
