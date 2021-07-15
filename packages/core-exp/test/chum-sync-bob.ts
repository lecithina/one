/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */

import {closeInstance} from '../lib/instance';
import {start} from '../lib/logger';
import {createMessageBus} from '../lib/message-bus';
import {load, requireModule} from '../lib/module-loader';
import type {Chum} from '../lib/recipes';
import type {VersionedObjectResult} from '../lib/storage';
import {
    createManyObjectsThroughPurePlan,
    createSingleObjectThroughImpurePlan,
    getAllVersionMapEntries,
    VERSION_UPDATES
} from '../lib/storage';
import type {AnyObject} from '../lib/util/object';
import {calculateIdHashOfObj} from '../lib/util/object';
import type {SHA256Hash} from '../lib/util/type-checks';
import {ensureHash} from '../lib/util/type-checks';
import {isFunction} from '../lib/util/type-checks-basic';

import {
    checkExistence,
    CONFIGURATION,
    createObj,
    errObjConverter,
    FUNCTION
} from './_chum-sync-common';
import * as StorageHelpers from './_helpers';

// start({includeInstanceName: true, types: ['log', 'alert', 'error']});
start({includeInstanceName: true, types: ['error']});

const MessageBus = createMessageBus('test:chum-sync-bob');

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
 * @param {string} [dir]
 * @returns {Promise<void>}
 */
async function init(dir: string = CONFIGURATION.bob.initialDataObj.directory): Promise<void> {
    MessageBus.send('log', 'init');

    await StorageHelpers.init({
        email: CONFIGURATION.bob.initialDataObj.email,
        name: CONFIGURATION.bob.initialDataObj.instanceName,
        dbKey: dir
    });

    // need to store both users for the authentication to work
    await createManyObjectsThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        CONFIGURATION.alice.person,
        CONFIGURATION.bob.person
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
        commServerUrl: `ws://${CONFIGURATION.testConnection.host}:${CONFIGURATION.testConnection.port}`,
        commServerGroupName: `${CONFIGURATION.alice.person.name}:${CONFIGURATION.bob.person.name}`,
        chumName: 'MochaTest',
        localInstanceName: CONFIGURATION.bob.instance.name,
        remoteInstanceName: CONFIGURATION.alice.instance.name,
        personForAuthAtRemote: await calculateIdHashOfObj(CONFIGURATION.bob.person),
        secretForAuthAtRemote:
            'fcfbfb1301e2cd426744d8d8f81794547f9225371b8c4e122ecea1596b441d81' as SHA256Hash,
        getStopFunction: (ignore: any) => undefined,
        keepRunning: false
    };

    return createSingleObjectThroughImpurePlan({module: '@one/chum-sync'}, initialChumObj);
}

/**
 * @returns {Promise<VersionedObjectResult<Chum>>}
 */
async function onGoingChum(): Promise<VersionedObjectResult<Chum>> {
    MessageBus.send('log', 'Running "onGoingChum"');

    return createSingleObjectThroughImpurePlan(
        {module: '@one/chum-sync'},
        {
            commServerUrl: `ws://${CONFIGURATION.testConnection.host}:${CONFIGURATION.testConnection.port}`,
            commServerGroupName: `${CONFIGURATION.alice.person.name}:${CONFIGURATION.bob.person.name}`,
            chumName: 'MochaTest',
            localInstanceName: CONFIGURATION.bob.instance.name,
            remoteInstanceName: CONFIGURATION.alice.instance.name,
            personForAuthAtRemote: await calculateIdHashOfObj(CONFIGURATION.bob.person),
            secretForAuthAtRemote:
                'fcfbfb1301e2cd426744d8d8f81794547f9225371b8c4e122ecea1596b441d81' as SHA256Hash,
            getStopFunction: (ignore: any) => undefined,
            keepRunning: true,
            idObjectsLatestOnly: false,
            maxNotificationDelay: 20
        }
    );
}

process.on('message', (msg: {type: string; id: number; data: any}) => {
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
                closeInstance();
                StorageHelpers.deleteTestDB()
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
                            data:
                                Object.prototype.hasOwnProperty.call(module, fnName) &&
                                isFunction(module[fnName])
                        });
                    })
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.reportMemoryUsage: {
                return send({id: msg.id, data: process.memoryUsage()});
            }

            default: {
                console.error(`Unknown function ${msg.type}`);
            }
        }
    } catch (err) {
        MessageBus.send('error', err);
    }
});
