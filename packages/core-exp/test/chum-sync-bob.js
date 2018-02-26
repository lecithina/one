// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {
    ChumObj, PersonObj, AccessObj, IdReferenceObj, ReferenceObjUnion, SHA256Hash
} from '../lib/object-recipes.js.flow';
import type {SetAccessMode, SetAccessParam, VersionedObjectCreation} from '../lib/storage.js.flow';

type ProcessCom = {|
    type: number,
    data: string
|};
 */

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const Storage = require('../lib/storage.js');
const StorageHelpers = require('./_storage-helpers');
const ObjectHelpers = require('../lib/object-helpers.js');
// const logger = require('../lib/logger.js');
// $FlowFixMe
const secret/*: SHA256Hash*/ = '758bd5e2130612dd53ac46ab56cd2b8340fe7c9f25b6d5c219d2a0b0e59b7ddf';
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
        // progressReport: function (sent, received) {console.log(sent, received);}
        getStopFunction: wsClose => {
            return wsClose;
        },
        keepRunning: false
    };

    await Storage.createSingleObjectThroughPlan(
        {module: 'lib/chum-sync'},
        initialChumObj,
        Conf.bob.instance.name,
        // Dummy: We want a new object being written each time because a Chum object has an
        // implicit dependency on the time when it is run.
        Date.now()
    );
};

let onGoingChumObj;

const onGoingChum = async () => {
    if (!waitedForInit) {
        await init();
    }
    onGoingChumObj = {
        commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
        commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
        chumName: 'MochaTest',
        localInstanceName: Conf.bob.instance.name,
        remoteInstanceName: Conf.alice.instance.name,
        localPersonIdHash: await ObjectHelpers.calculateIdHashOfObj(Conf.bob.person),
        localPersonSecret: Conf.bob.person.secret,
        remotePersonIdHash: await ObjectHelpers.calculateIdHashOfObj(Conf.alice.person),
        remotePersonSecret: Conf.alice.person.secret,
        // progressReport: function (sent, received) {console.log(sent, received);}
        getStopFunction: wsClose => {
            return wsClose;
        },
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
    // Make Flow happy
    if (typeof process.send !== 'function') {
        throw Error('process.send is undefined');
    }

    const send = process.send;

    try {
        // sends an error if it doesn't work
        await Storage.getHashByIdHash(idHash);
        send({message: {
                type: FUNCTION.checkExsistence,
                data: true
            }
        });
    } catch (err) {
        send({message: {
                type: FUNCTION.checkExsistence,
                data: err.toString()
            }
        });
    }
};

const createObj = async object => {
    // Make Flow happy
    if (typeof process.send !== 'function') {
        throw Error('process.send is undefined');
    }

    const send = process.send;

    try {
        // sends an error if it doesn't work
        await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            object
        );
        send({message: {
                type: FUNCTION.createObj,
                data: true
            }
        });

    } catch (err) {
        send({message: {
                type: FUNCTION.createObj,
                data: err.toString()
            }
        });
    }
};

const FUNCTION = {
    init: 0,
    deleteTestDB: 1,
    emptyChum: 2,
    checkExsistence: 3,
    createObj: 4,
    onGoingChum: 5
};

module.exports.FUNCTION = FUNCTION;

process.on('message', msg => {
    try {
        const msgObj/*: ProcessCom*/ = msg.message;

        switch (msgObj.type) {
            case FUNCTION.init:
                init().catch(console.log);
                break;

            case FUNCTION.deleteTestDB:
                StorageHelpers.deleteTestDB(Conf.bob.initialDataObj.directory);
                break;

            case FUNCTION.emptyChum:
                emptyChum().catch(console.log);
                break;
            case FUNCTION.checkExsistence:
                checkExsistence(TypeChecks.ensureHash(msgObj.data)).catch(console.log);
                break;

            case FUNCTION.createObj:
                createObj(msgObj.data).catch(console.log);
                break;

            case FUNCTION.onGoingChum:
                onGoingChum().catch(console.log);
                break;

            default:
                console.log(msg);
        }
    } catch (err) {
        console.log(err);
    }

});
