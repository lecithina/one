/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */

import * as ObjectUtils from '../lib/util/object';
import {createMessageBus} from '../lib/message-bus';
import {
    createManyObjectsThroughPurePlan,
    createSingleObjectThroughImpurePlan,
    VERSION_UPDATES
} from '../lib/storage';
import * as StorageHelpers from './_storage-helpers';
import * as TypeChecks from '../lib/util/type-checks';

import {
    checkExistence,
    createObj,
    errObjConverter,
    FUNCTION,
    getConfiguration,
    grantAccess
} from './_chum-sync-common';

// import {start} from '../lib/logger';
// start({includeInstanceName: true, types: ['error']});

import * as ModuleLoader from '../lib/module-loader';
import {AnyObject} from '@OneCoreTypes';

const MessageBus = createMessageBus('test:chum-sync-bob');

let Conf: any;
let waitedForInit = false;

/**
 * @param {ProcessComResponse} obj
 * @returns {boolean}
 */
function send(obj: AnyObject) {
    return (<any>process).send(JSON.stringify(obj, errObjConverter));
}

/**
 * @returns {Promise<void>}
 */
async function init() {
    MessageBus.send('log', 'init');

    Conf = await getConfiguration();

    await StorageHelpers.init(
        Conf.bob.initialDataObj.email,
        Conf.bob.initialDataObj.instanceName,
        Conf.bob.initialDataObj.directory
    );

    // need to store both users for the authentication to work
    await createManyObjectsThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        Conf.alice.person,
        Conf.bob.person
    );
}

/**
 * @returns {Promise<VersionedObjectResult<Chum>>}
 */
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
        getStopFunction: (ignore: any) => undefined,
        keepRunning: false
    };

    try {
        return createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            initialChumObj,
            Conf.bob.instance.name
        );
    } catch (err) {
        err.stack += new Error().stack;
        throw err;
    }
}

/**
 * @returns {Promise<VersionedObjectResult<Chum>>}
 */
async function onGoingChum() {
    MessageBus.send('log', 'Running "onGoingChum"');

    return createSingleObjectThroughImpurePlan(
        {module: '@one/chum-sync'},
        {
            commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
            commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
            chumName: 'MochaTest',
            localInstanceName: Conf.bob.instance.name,
            remoteInstanceName: Conf.alice.instance.name,
            personIdForAuthAtRemote: await ObjectUtils.calculateIdHashOfObj(Conf.bob.person),
            secretForAuthAtRemote: Conf.bob.person.secret,
            getStopFunction: (ignore: any) => undefined,
            keepRunning: true,
            idObjectsLatestOnly: false,
            maxNotificationDelay: 20
        },
        Conf.bob.instance.name
    );
}

process.on('message', msg => {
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
                StorageHelpers.deleteTestDB(Conf.bob.initialDataObj.directory)
                    .then(result => send({id: msg.id, data: result}))
                    .catch((err: any) => {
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
                if (!TypeChecks.isNumber(msg.data)) {
                    return MessageBus.send('error', new Error('msg.data is not a number'));
                }
                break;
            }

            case FUNCTION.moduleTest: {
                const {moduleName, fnName} = msg.data;

                ModuleLoader.load(moduleName).then(() => {
                    const module = ModuleLoader.requireModule(moduleName) as AnyObject;
                    // module[fnName]('blob');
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
