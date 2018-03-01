// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {
    ChumObj, PersonObj, AccessObj, IdReferenceObj, ReferenceObjUnion
} from '../lib/object-recipes.js.flow';
import type {SetAccessMode, SetAccessParam, VersionedObjectCreation} from '../lib/storage.js.flow';

type ProcessCom = {|
    type: number,
    data: string
|};
 */

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const ObjectHelpers = require('../lib/object-helpers.js');
const MessageBus = require('../lib/message-bus.js').create('test:chum-sync-bob');
const Storage = require('../lib/storage.js');
const StorageHelpers = require('./_storage-helpers');
const TypeChecks = require('../lib/type-checks');

const FUNCTION = require('./_chum-sync-common.js').FUNCTION;

require('../lib/logger.js').start();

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

const init = async () => {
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

const emptyChum = async () => {
    MessageBus.send('log', 'emptyChum');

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
        await Storage.createSingleObjectThroughPlan(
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

let onGoingChumObj;

const onGoingChum = async () => {
    MessageBus.send('log', 'onGoingChum');

    if (!waitedForInit) {
        await init();
    }
    onGoingChumObj = {
        commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
        commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
        chumName: 'MochaTest',
        localInstanceName: Conf.bob.instance.name,
        remoteInstanceName: Conf.alice.instance.name,
        personIdForAuthAtRemote: await ObjectHelpers.calculateIdHashOfObj(Conf.bob.person),
        secretForAuthAtRemote: Conf.bob.person.secret,
        getStopFunction: wsClose => wsClose,
        keepRunning: true
    };

    await Storage.createSingleObjectThroughPlan(
        {module: 'lib/chum-sync'},
        onGoingChumObj,
        Conf.bob.instance.name,
        // Dummy: We want a new object being written each time because a Chum object has an
        // implicit dependency on the time when it is run.
        Date.now()
    );
};

const checkExsistence = async (idHash/*: SHA256Hash*/) => {
    MessageBus.send('log', 'checkExsistence ' + idHash);

    // Make Flow happy
    const send = (msg) => {
        if (typeof process.send !== 'function') {
            throw Error('process.send is undefined');
        }

        return process.send(msg);
    };

    try {
        // sends an error if it doesn't work
        await Storage.getHashByIdHash(idHash);
        send({
            message: {
                type: FUNCTION.checkExsistence,
                data: true
            }
        });
    } catch (err) {
        send({
            message: {
                type: FUNCTION.checkExsistence,
                data: err.toString()
            }
        });
    }
};

const createObj = async object => {
    MessageBus.send('log', 'createObj ' + JSON.stringify(object));

    // Make Flow happy
    const send = (msg) => {
        if (typeof process.send !== 'function') {
            throw Error('process.send is undefined');
        }

        return process.send(msg);
    };

    try {
        // sends an error if it doesn't work
        await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            object
        );
        send({
            message: {
                type: FUNCTION.createObj,
                data: true
            }
        });

    } catch (err) {
        send({
            message: {
                type: FUNCTION.createObj,
                data: err.toString()
            }
        });
    }
};

process.on('message', msg => {
    MessageBus.send('log', 'Messages received: ' + JSON.stringify(msg));

    try {
        const msgObj/*: ProcessCom*/ = msg.message;

        switch (msgObj.type) {
            case FUNCTION.init:
                init().catch(err => MessageBus.send('error', err));
                break;

            case FUNCTION.deleteTestDB:
                StorageHelpers.deleteTestDB(Conf.bob.initialDataObj.directory)
                .catch(err => MessageBus.send('error', err));
                break;

            case FUNCTION.emptyChum:
                emptyChum().catch(err => MessageBus.send('error', err));
                break;
            case FUNCTION.checkExsistence:
                checkExsistence(
                    TypeChecks.ensureHash(msgObj.data)
                ).catch(err => MessageBus.send('error', err));
                break;

            case FUNCTION.createObj:
                createObj(msgObj.data).catch(err => MessageBus.send('error', err));
                break;

            case FUNCTION.onGoingChum:
                onGoingChum().catch(err => MessageBus.send('error', err));
                break;

            default:
                MessageBus.send('log', msg);
        }
    } catch (err) {
        MessageBus.send('error', err);
    }
});
