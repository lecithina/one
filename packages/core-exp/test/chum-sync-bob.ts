/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */

import {createAccess} from '../lib/access.js';
import type {ChumSyncOptions} from '../lib/chum-sync.js';
import {closeAndDeleteCurrentInstance} from '../lib/instance.js';
import {start} from '../lib/logger.js';
import {createMessageBus} from '../lib/message-bus.js';
import type {Chum} from '../lib/recipes.js';
import type {VersionedObjectResult} from '../lib/storage-versioned-objects.js';
import {storeVersionedObject} from '../lib/storage-versioned-objects.js';
import {exists} from '../lib/system/storage-base.js';
import type {AnyObject} from '../lib/util/object.js';
import {calculateIdHashOfObj} from '../lib/util/object.js';
import {isFunction} from '../lib/util/type-checks-basic.js';
import {ensureHash} from '../lib/util/type-checks.js';
import {getAllVersionMapEntries} from '../lib/version-map-query.js';

import {CONFIGURATION, FUNCTION, startTestChum} from './_chum-sync-common.js';
import {createWsPromiObj} from './_chum-test-create-ws.js';
import * as StorageHelpers from './_helpers.js';
import {createObj, errObjConverter} from './_helpers.js';

const MessageBus = createMessageBus('test:chum-sync-bob');

// start({includeInstanceName: true, types: ['log', 'alert', 'error']});
// start({includeInstanceName: true, types: ['log', 'alert', 'error', 'debug']});
start({includeInstanceName: true, types: ['error']});

// setProtocolVersion(3);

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

    await StorageHelpers.init({
        email: CONFIGURATION.bob.initialDataObj.email,
        name: CONFIGURATION.bob.initialDataObj.instanceName
    });

    // need to store both users for the authentication to work
    await Promise.all([
        storeVersionedObject(CONFIGURATION.alice.person),
        storeVersionedObject(CONFIGURATION.bob.person)
    ]);
}

/**
 * @returns {Promise<VersionedObjectResult<Chum>>}
 */
async function emptyChum(): Promise<VersionedObjectResult<Chum>> {
    MessageBus.send('log', 'Running "emptyChum"');

    const initialChumObj = {
        connection: await createWsPromiObj(),
        localPersonId: await calculateIdHashOfObj(CONFIGURATION.bob.person),
        remotePersonId: await calculateIdHashOfObj(CONFIGURATION.alice.person),
        chumName: 'MochaTest',
        localInstanceName: CONFIGURATION.bob.instance.name,
        remoteInstanceName: CONFIGURATION.alice.instance.name,
        keepRunning: false
    } as ChumSyncOptions;

    return startTestChum(initialChumObj).promise;
}

/**
 * @returns {Promise<VersionedObjectResult<Chum>>}
 */
async function onGoingChum(): Promise<VersionedObjectResult<Chum>> {
    MessageBus.send('log', 'Running "onGoingChum"');

    return startTestChum({
        connection: await createWsPromiObj(),
        localPersonId: await calculateIdHashOfObj(CONFIGURATION.bob.person),
        remotePersonId: await calculateIdHashOfObj(CONFIGURATION.alice.person),
        chumName: 'MochaTest',
        localInstanceName: CONFIGURATION.bob.instance.name,
        remoteInstanceName: CONFIGURATION.alice.instance.name,
        keepRunning: true,
        maxNotificationDelay: 20
    }).promise;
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
                closeAndDeleteCurrentInstance()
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
                const hash = ensureHash(msg.data);

                MessageBus.send('log', `Running "checkExistence" for ${hash}`);

                exists(hash)
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.grantAccess: {
                MessageBus.send('log', 'Running "grantAccess"');

                createAccess([msg.data])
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

send({spawned: true});
