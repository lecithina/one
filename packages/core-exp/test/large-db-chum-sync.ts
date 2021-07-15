/* eslint-disable no-console, arrow-parens, no-await-in-loop, @typescript-eslint/no-unsafe-call */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

import type {ChildProcess} from 'child_process';
import {fork} from 'child_process';

import type {ChumSyncOptions} from '../lib/chum-sync';
import {createObjects as performChumSync} from '../lib/chum-sync';
import {closeInstance} from '../lib/instance';
import {start as startLogger} from '../lib/logger';
import {createMessageBus} from '../lib/message-bus';
import type {Chum, Plan} from '../lib/recipes';
import type {PlanOptions, VersionedObjectResult, WriteStorageApi} from '../lib/storage';
import {createManyObjectsThroughPurePlan} from '../lib/storage';
import {storeUnversionedObject} from '../lib/storage-unversioned-objects';
import {storeVersionedObject} from '../lib/storage-versioned-objects';
import {storeUTF8Clob} from '../lib/system/storage-base';
import {createFileWriteStream} from '../lib/system/storage-streams';
import * as CommunicationServer from '../lib/tools/communication-server';
import type {AnyFunction} from '../lib/util/function';
import type {AnyObject} from '../lib/util/object';
import {calculateIdHashOfObj} from '../lib/util/object';
import type {SHA256Hash} from '../lib/util/type-checks';
import {isObject} from '../lib/util/type-checks-basic';
import {CONFIGURATION, FUNCTION} from './_chum-sync-common';
import {init, objWithNumberValuesToReadableStr} from './_helpers';

const FAKE_STORAGE_WRITE_API = {
    storeUnversionedObject,
    createFileWriteStream,
    storeVersionedObject: obj => storeVersionedObject(obj, '0'.repeat(64) as SHA256Hash<Plan>),
    storeUTF8Clob,
    // createManyObjectsThroughPureSubPlan<M extends string>(
    //     planOptions: PlanOptions<M>,
    //     ...args: readonly any[]
    // ): Promise<PlanReturnTypeMany<M>>;
    createManyObjectsThroughPureSubPlan: <M extends string>(
        planOptions: PlanOptions<M>,
        ...args: readonly any[]
    ) => createManyObjectsThroughPurePlan(planOptions, args)
} as WriteStorageApi;

const MessageBus = createMessageBus('test:chum-sync-alice');

// startLogger({includeInstanceName: true, types: ['log', 'alert', 'error']});
startLogger({includeInstanceName: true, types: ['alert', 'error']});

let bobsProcess: ChildProcess;
let reportInterval: undefined | NodeJS.Timeout;

// For requests sent to Bob
const requests: Map<number, [AnyFunction, AnyFunction]> = new Map();
let requestId = 0;

function sendToBob(type: string, data?: any): any {
    return new Promise((resolve, reject) => {
        MessageBus.send(
            'log',
            'sendToBob ' + type + (data === undefined ? '' : ', ' + JSON.stringify(data))
        );

        bobsProcess.send({
            type,
            id: requestId,
            data
        });

        requests.set(requestId, [resolve, reject]);
        requestId += 1;
    });
}

function forkBob(): void {
    MessageBus.send('log', 'TEST SETUP "BEFORE" (forks Bob)');

    bobsProcess = fork('./test/chum-sync-bob', undefined, {
        stdio: ['pipe', 'pipe', 'pipe', 'ipc']
    });

    if (!isObject(bobsProcess.stdout) || !isObject(bobsProcess.stderr)) {
        throw new Error('No stdout or stderr on Bob');
    }

    // Get Bobs logs and errors
    bobsProcess.stdout.on('data', data => {
        const buff = Buffer.from(data);
        // It already is console.log() output when we receive it, so just dump it to stdout
        process.stdout.write('[BOB] ' + buff.toString('utf8'));
        // If we used yet another console.log we'd have to remove the trailing newline.
        // console.log(buff.toString('utf8').replace(/\n$/, ''));
    });

    bobsProcess.stderr.on('data', data => {
        const buff = Buffer.from(data);
        process.stdout.write('[BOB] ERROR: ' + buff.toString('utf8'));
    });

    bobsProcess.on('message', (json: string): void => {
        const msg = JSON.parse(json);

        // MessageBus.send('log', 'Reply from Bob: ' + JSON.stringify(msg));

        const [resolve, reject] = requests.get(msg.id) || [undefined, undefined];

        if (!resolve || !reject) {
            throw new Error('No resolve or reject (undefined), id: ' + msg.id);
        }

        if (isObject(msg.error)) {
            reject(msg.error);
        } else {
            resolve(msg.data);
        }

        requests.delete(msg.id);
    });
}

async function chumTest(dir: string): Promise<void> {
    CommunicationServer.stop();
    CommunicationServer.start({silent: true});

    await Promise.all([
        sendToBob(FUNCTION.init),
        init({
            email: CONFIGURATION.alice.initialDataObj.email,
            name: CONFIGURATION.alice.initialDataObj.instanceName,
            dbKey: dir,
            deleteDb: false,
            initiallyEnabledReverseMapTypes: []
        })
    ]);

    const chumStart = Date.now();

    const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

    bobPromise.catch(e => console.log('BOB:', e));

    console.log('\n\nALICE [START]: ', objWithNumberValuesToReadableStr(process.memoryUsage()));

    // const alice = await createSingleObjectThroughImpurePlan(
    //     {module: '@one/chum-sync'},
    //     chumConf
    // );

    const alicePromise = performChumSync(FAKE_STORAGE_WRITE_API, {
        commServerUrl: `ws://${CONFIGURATION.testConnection.host}:${CONFIGURATION.testConnection.port}`,
        commServerGroupName: `${CONFIGURATION.alice.person.name}:${CONFIGURATION.bob.person.name}`,
        chumName: 'MochaTest',
        localInstanceName: CONFIGURATION.alice.instance.name,
        remoteInstanceName: CONFIGURATION.bob.instance.name,
        personForAuthAtRemote: await calculateIdHashOfObj(CONFIGURATION.alice.person),
        secretForAuthAtRemote:
            'fcfbfb1301e2cd426744d8d8f81794547f9225371b8c4e122ecea1596b441d81' as SHA256Hash,
        getStopFunction: (wsClose: any) => wsClose,
        keepRunning: false,
        idObjectLatestOnly: false,
        maxNotificationDelay: 20
    } as ChumSyncOptions);

    reportInterval = setInterval(() => {
        console.log('ALICE: ', objWithNumberValuesToReadableStr(process.memoryUsage()));
        sendToBob('report memory usage').then((data: AnyObject) =>
            console.log('BOB: ', objWithNumberValuesToReadableStr(data))
        );
    }, 1000);

    const alice = await alicePromise;

    clearInterval(reportInterval);

    console.log(`CHUM - DONE ${Math.round((Date.now() - chumStart) / 1000)} s`);

    // await Promise.all(
    //     // TODO The roots
    //     [].map(async root => {
    //         const result = await sendToBob(FUNCTION.checkExistence, root.hash);
    //         // expect(result).to.equal(true);
    //     })
    // );

    const bob = await bobPromise;

    // Chum object
    // console.log(JSON.stringify(alice, null, 4));
    console.log('\nALICE Chum object');
    console.log('Errors', alice.obj.errors);
    console.log('AtoBObjects (nr)', alice.obj.AtoBObjects.length);
    console.log('BtoAObjects (nr)', alice.obj.BtoAObjects.length);
    console.log('AtoBOther (nr)', alice.obj.AtoBOther.length);
    console.log('BtoAOther (nr)', alice.obj.BtoAOther.length);
    console.log('Statistics', alice.obj.statistics);
    console.log('Unacknowledged', alice.obj.unacknowledged);
    console.log('Alice errors: ', alice.obj.errors);

    console.log('\nBOB Chum object');
    console.log('Errors', bob.obj.errors);
    console.log('AtoBObjects (nr)', bob.obj.AtoBObjects.length);
    console.log('BtoAObjects (nr)', bob.obj.BtoAObjects.length);
    console.log('AtoBOther (nr)', bob.obj.AtoBOther.length);
    console.log('BtoAOther (nr)', bob.obj.BtoAOther.length);
    console.log('Statistics', bob.obj.statistics);
    console.log('Unacknowledged', bob.obj.unacknowledged);
    console.log('Bob errors: ', bob.obj.errors);

    // console.log('BOB', JSON.stringify(bob, errObjConverter, 4));
    // console.log('ALICE', JSON.stringify(alice, errObjConverter, 4));

    await sendToBob(FUNCTION.deleteTestDB);

    closeInstance();

    CommunicationServer.stop();
}

async function run(): Promise<void> {
    forkBob();

    // await chumTest(CONFIGURATION.alice.initialDataObj.directory + '-large-deep');
    await chumTest(CONFIGURATION.alice.initialDataObj.directory + '-large-shallow');

    bobsProcess.disconnect();
}

run()
    .then(console.log)
    .catch(err => {
        if (reportInterval !== undefined) {
            clearInterval(reportInterval);
        }

        console.error(err);
    });
