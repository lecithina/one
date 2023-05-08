/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */

export interface BobChumOptions {
    bobPersonId?: SHA256IdHash<Person>;
    alicePersonId?: SHA256IdHash<Person>;
    bobInstanceName?: string;
    aliceInstanceName?: string;
    keepRunning?: boolean;
}

import {createAccess} from '../lib/access';
import type {ChumSyncOptions} from '../lib/chum-sync';
import {closeAndDeleteCurrentInstance} from '../lib/instance';
import {start} from '../lib/logger';
import {createMessageBus} from '../lib/message-bus';
import type {Chum, Person} from '../lib/recipes';
import type {VersionedObjectResult} from '../lib/storage-versioned-objects';
import {storeVersionedObject} from '../lib/storage-versioned-objects';
import {exists} from '../lib/system/storage-base';
import type {AnyObject} from '../lib/util/object';
import {calculateIdHashOfObj} from '../lib/util/object';
import type {SHA256IdHash} from '../lib/util/type-checks';
import {ensureHash, ensureIdHash} from '../lib/util/type-checks';
import {isFunction, isObject, isString} from '../lib/util/type-checks-basic';
import {getAllVersionMapEntries} from '../lib/version-map-query';

import {CONFIGURATION, FUNCTION, startTestChum} from './_chum-sync-common';
import {createWsPromiObj} from './_chum-test-create-ws';
import * as StorageHelpers from './_helpers';
import {createObj, errObjConverter} from './_helpers';

const MessageBus = createMessageBus('test:chum-sync-bob');

// start({includeInstanceName: true, types: ['log', 'alert', 'error']});
// start({includeInstanceName: true, types: ['log', 'alert', 'error', 'debug']});
start({includeInstanceName: true, types: ['error']});

// setProtocolVersion(3);

function send(obj: AnyObject): void {
    if (!isFunction(process.send)) {
        throw new Error('process.send is not defined');
    }

    process.send(JSON.stringify(obj, errObjConverter));
}

function ensureBobChumOptionsOrUndefined(opts: undefined | unknown): undefined | BobChumOptions {
    if (opts === undefined) {
        return opts;
    }

    if (!isObject(opts)) {
        throw new Error('Data not an object');
    }

    if (opts.bobPersonId !== undefined) {
        ensureIdHash(opts.bobPersonId);
    }

    if (opts.alicePersonId !== undefined) {
        ensureIdHash(opts.alicePersonId);
    }

    if (opts.bobInstanceName !== undefined && !isString(opts.bobInstanceName)) {
        throw new Error('opts.bobInstanceName is not a string');
    }

    if (opts.aliceInstanceName !== undefined && !isString(opts.aliceInstanceName)) {
        throw new Error('opts.aliceInstanceName is not a string');
    }

    if (opts.keepRunning !== undefined && typeof opts.keepRunning !== 'boolean') {
        throw new Error('keepRunning is not boolean');
    }

    return opts as BobChumOptions;
}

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

async function emptyChum({
    bobPersonId,
    alicePersonId,
    bobInstanceName,
    aliceInstanceName,
    keepRunning
}: BobChumOptions = {}): Promise<VersionedObjectResult<Chum>> {
    MessageBus.send('log', 'Running "emptyChum"');

    const initialChumObj = {
        connection: await createWsPromiObj(),
        localPersonId:
            bobPersonId === undefined
                ? await calculateIdHashOfObj(CONFIGURATION.bob.person)
                : bobPersonId,
        remotePersonId:
            alicePersonId === undefined
                ? await calculateIdHashOfObj(CONFIGURATION.alice.person)
                : alicePersonId,
        chumName: 'MochaTest',
        localInstanceName:
            bobInstanceName === undefined ? CONFIGURATION.bob.instance.name : bobInstanceName,
        remoteInstanceName:
            aliceInstanceName === undefined ? CONFIGURATION.alice.instance.name : aliceInstanceName,
        keepRunning: keepRunning === undefined ? false : keepRunning
    } as ChumSyncOptions;

    return startTestChum(initialChumObj).promise;
}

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
                emptyChum(ensureBobChumOptionsOrUndefined(msg.data))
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
