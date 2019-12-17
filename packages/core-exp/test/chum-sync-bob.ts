/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */

import {AnyObject, Chum} from '@OneCoreTypes';
import {createMessageBus} from '../lib/message-bus';
import {load, requireModule} from '../lib/module-loader';
import {
    createManyObjectsThroughPurePlan,
    createSingleObjectThroughImpurePlan,
    getAllVersionMapEntries,
    VERSION_UPDATES,
    VersionedObjectResult
} from '../lib/storage';
import {calculateIdHashOfObj} from '../lib/util/object';
import {ensureHash} from '../lib/util/type-checks';
import {isFunction} from '../lib/util/type-checks-basic';

import {
    checkExistence,
    createObj,
    errObjConverter,
    FUNCTION,
    getConfiguration
} from './_chum-sync-common';
import * as StorageHelpers from './_storage-helpers';

import {start} from '../lib/logger';

// start({includeInstanceName: true, types: ['log', 'alert', 'error']});
start({includeInstanceName: true, types: ['error']});

const MessageBus = createMessageBus('test:chum-sync-bob');

let Conf: any;
let waitedForInit = false;

/**
 * @param {ProcessComResponse} obj
 * @returns {undefined}
 */
function send(obj: AnyObject): void {
    if (!isFunction(process.send)) {
        throw new Error('process.send is not defined');
    }

    process.send(JSON.stringify(obj, errObjConverter));
}

/**
 * @returns {Promise<void>}
 */
async function init(): Promise<void> {
    MessageBus.send('log', 'init');

    Conf = getConfiguration();

    await StorageHelpers.init({
        email: Conf.bob.initialDataObj.email,
        name: Conf.bob.initialDataObj.instanceName,
        dbKey: Conf.bob.initialDataObj.directory
    });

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
async function emptyChum(): Promise<VersionedObjectResult<Chum>> {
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
        personForAuthAtRemote: await calculateIdHashOfObj(Conf.bob.person),
        secretForAuthAtRemote: Conf.bob.person.secret,
        getStopFunction: (ignore: any) => undefined,
        keepRunning: false
    };

    return createSingleObjectThroughImpurePlan(
        {module: '@one/chum-sync'},
        initialChumObj,
        Conf.bob.instance.name
    );
}

/**
 * @returns {Promise<VersionedObjectResult<Chum>>}
 */
async function onGoingChum(): Promise<VersionedObjectResult<Chum>> {
    MessageBus.send('log', 'Running "onGoingChum"');

    return createSingleObjectThroughImpurePlan(
        {module: '@one/chum-sync'},
        {
            commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
            commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
            chumName: 'MochaTest',
            localInstanceName: Conf.bob.instance.name,
            remoteInstanceName: Conf.alice.instance.name,
            personForAuthAtRemote: await calculateIdHashOfObj(Conf.bob.person),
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
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.deleteTestDB: {
                StorageHelpers.deleteTestDB(Conf.bob.initialDataObj.directory)
                    .then(result => send({id: msg.id, data: result}))
                    .catch((err: any) => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.emptyChum: {
                emptyChum()
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.checkExistence: {
                MessageBus.send('log', 'Running "checkExistence"');

                checkExistence(ensureHash(msg.data))
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.grantAccess: {
                MessageBus.send('log', 'Running "grantAccess"');

                createManyObjectsThroughPurePlan({module: '@one/access'}, [msg.data])
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.createObj: {
                MessageBus.send('log', 'Running "createObj"');

                createObj(msg.data.obj, msg.data.policy)
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.getAllVersionMapEntries: {
                MessageBus.send('log', 'Running "getAllVersionMapEntries"');

                getAllVersionMapEntries(msg.data)
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.onGoingChum: {
                onGoingChum()
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.moduleTest: {
                const {moduleName, fnName} = msg.data;

                load(moduleName)
                    .then(() => {
                        const module = requireModule(moduleName) as AnyObject;
                        // module[fnName]('blob');
                        return send({
                            id: msg.id,
                            data: Object.prototype.hasOwnProperty.call(module, fnName)
                        });
                    })
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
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
