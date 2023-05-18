/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */

/**
 * @file The node.js side of an Alice-Bob chum connection. Alice, the other part, can run on
 * node.js too, or in a browser.
 */

import {createAccess} from '../lib/access';
import type {ChumSyncOptions} from '../lib/chum-sync';
import {closeAndDeleteCurrentInstance} from '../lib/instance';
import {start} from '../lib/logger';
import {createMessageBus} from '../lib/message-bus';
import type {Chum, Instance, Person} from '../lib/recipes';
import type {VersionedObjectResult} from '../lib/storage-versioned-objects';
import {storeVersionedObject} from '../lib/storage-versioned-objects';
import {exists} from '../lib/system/storage-base';
import type {AnyFunction} from '../lib/util/function';
import {calculateIdHashOfObj} from '../lib/util/object';
import type {SHA256IdHash} from '../lib/util/type-checks';
import {ensureHash, ensureIdHash} from '../lib/util/type-checks';
import {isObject, isString} from '../lib/util/type-checks-basic';
import {getAllVersionMapEntries} from '../lib/version-map-query';
import type {WebsocketPromisifierAPI} from '../lib/websocket-promisifier';

import {CONFIGURATION, SERVICE, startTestChum} from './_chum-sync-common';
import {createWsPromiObj} from './_chum-test-create-ws';
import * as StorageHelpers from './_helpers';
import {createObj} from './_helpers';

const MessageBus = createMessageBus('test:chum-sync-bob');

// start({includeInstanceName: true, types: ['log', 'alert', 'error']});
// start({includeInstanceName: true, types: ['log', 'alert', 'error', 'debug']});
start({includeInstanceName: true, types: ['error']});

// setProtocolVersion(3);

async function init(): Promise<Instance> {
    MessageBus.send('log', 'init');

    const instance = await StorageHelpers.init({
        email: CONFIGURATION.bob.initialDataObj.email,
        name: CONFIGURATION.bob.initialDataObj.instanceName
    });

    // need to store both users for the authentication to work
    await Promise.all([
        storeVersionedObject(CONFIGURATION.alice.person),
        storeVersionedObject(CONFIGURATION.bob.person)
    ]);

    return instance;
}

export interface BobChumOptions {
    bobPersonId?: SHA256IdHash<Person>;
    alicePersonId?: SHA256IdHash<Person>;
    bobInstanceName?: string;
    aliceInstanceName?: string;
    keepRunning?: boolean;
}

function ensureBobChumOptionsOrUndefined(opts: unknown): BobChumOptions {
    if (opts === undefined) {
        return {};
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

async function emptyChum(opts: BobChumOptions = {}): Promise<VersionedObjectResult<Chum>> {
    MessageBus.send('log', 'Running "emptyChum"');

    const {bobPersonId, alicePersonId, bobInstanceName, aliceInstanceName, keepRunning} =
        ensureBobChumOptionsOrUndefined(opts);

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

function reportErrorAndRethrow(fn: AnyFunction): (...args: any[]) => Promise<any> {
    return async function reportAndRethrow(...args: any[]): Promise<any> {
        try {
            return await fn(...args);
        } catch (err) {
            await aliceConnection.send(SERVICE.error, err);
        }
    };
}

let aliceConnection: WebsocketPromisifierAPI;

async function startBob(): Promise<void> {
    aliceConnection = await createWsPromiObj('AliceControl', 'BobControl');

    aliceConnection.addService(SERVICE.init, reportErrorAndRethrow(init));
    aliceConnection.addService(
        SERVICE.deleteTestDB,
        reportErrorAndRethrow(closeAndDeleteCurrentInstance)
    );
    aliceConnection.addService(SERVICE.emptyChum, reportErrorAndRethrow(emptyChum));
    aliceConnection.addService(SERVICE.onGoingChum, reportErrorAndRethrow(onGoingChum));
    aliceConnection.addService(SERVICE.grantAccess, reportErrorAndRethrow(createAccess));
    aliceConnection.addService(
        SERVICE.checkExistence,
        reportErrorAndRethrow((data: unknown) => exists(ensureHash(data)))
    );
    aliceConnection.addService(SERVICE.createObj, reportErrorAndRethrow(createObj));
    aliceConnection.addService(
        SERVICE.getAllVersionMapEntries,
        reportErrorAndRethrow(getAllVersionMapEntries)
    );
    aliceConnection.addService(SERVICE.reportMemoryUsage, process.memoryUsage);

    aliceConnection.promise.finally(() => aliceConnection.clearServices());

    await aliceConnection.promise;
}

// https://stackoverflow.com/q/14031763/544779
// https://stackoverflow.com/a/31562361/544779
function cleanExit(): void {
    process.exit();
}

process.on('SIGINT', cleanExit);
process.on('SIGTERM', cleanExit);
process.on('SIGUSR1', cleanExit);
process.on('SIGUSR2', cleanExit);
process.on('uncaughtException', cleanExit);
process.on('unhandledRejection', cleanExit);

process.on('exit', () => {
    if (aliceConnection !== undefined) {
        aliceConnection.close();
    }
});

startBob().catch(err => console.error(err));
