/* eslint-disable no-console, arrow-parens, no-await-in-loop, @typescript-eslint/no-unsafe-call */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

import type {ChildProcess} from 'child_process';
import {fork} from 'child_process';

import {createChum} from '../lib/chum-sync.js';
import {closeInstance} from '../lib/instance.js';
import {start as startLogger} from '../lib/logger.js';
import {createMessageBus} from '../lib/message-bus.js';
import type {Chum} from '../lib/recipes.js';
import type {VersionedObjectResult} from '../lib/storage-versioned-objects.js';
import type {AnyFunction} from '../lib/util/function.js';
import type {AnyObject} from '../lib/util/object.js';
import {calculateIdHashOfObj} from '../lib/util/object.js';
import {isObject} from '../lib/util/type-checks-basic.js';

import {CONFIGURATION, FUNCTION} from './_chum-sync-common.js';
import {createWsPromiObj} from './_chum-test-create-ws.js';
import * as CommunicationServer from './_communication-server.js';
import {init, objWithNumberValuesToReadableStr} from './_helpers.js';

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

async function chumTest(name: string): Promise<void> {
    CommunicationServer.stop();
    CommunicationServer.start({silent: true});

    await Promise.all([
        sendToBob(FUNCTION.init),
        init({
            email: CONFIGURATION.alice.initialDataObj.email,
            name: CONFIGURATION.alice.initialDataObj.instanceName + name,
            deleteDb: false,
            initiallyEnabledReverseMapTypes: [],
            initiallyEnabledReverseMapTypesForIdObjects: []
        })
    ]);

    const chumStart = Date.now();

    const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

    bobPromise.catch(e => console.log('BOB ERROR:', e));

    console.log('\n\nALICE [START]: ', objWithNumberValuesToReadableStr(process.memoryUsage()));

    // const alice = await createChum(chumConf);
    const alicePromise = createChum({
        connection: await createWsPromiObj(),
        localPersonId: await calculateIdHashOfObj(CONFIGURATION.alice.person),
        remotePersonId: await calculateIdHashOfObj(CONFIGURATION.bob.person),
        chumName: 'MochaTest',
        localInstanceName: CONFIGURATION.alice.instance.name,
        remoteInstanceName: CONFIGURATION.bob.instance.name,
        keepRunning: false,
        maxNotificationDelay: 20
    }).promise;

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
    console.log('AtoBIdObjects (nr)', alice.obj.AtoBIdObjects.length);
    console.log('AtoBBlob (nr)', alice.obj.AtoBBlob.length);
    console.log('AtoBClob (nr)', alice.obj.AtoBClob.length);
    console.log('BtoAObjects (nr)', alice.obj.BtoAObjects.length);
    console.log('BtoAIdObjects (nr)', alice.obj.BtoAObjects.length);
    console.log('BtoABlob (nr)', alice.obj.BtoABlob.length);
    console.log('BtoAClob (nr)', alice.obj.BtoAClob.length);
    console.log('Statistics', alice.obj.statistics);
    console.log('Unacknowledged', alice.obj.unacknowledged);
    console.log('Alice errors: ', alice.obj.errors);

    console.log('\nBOB Chum object');
    console.log('Errors', bob.obj.errors);
    console.log('AtoBObjects (nr)', bob.obj.AtoBObjects.length);
    console.log('AtoBIdObjects (nr)', bob.obj.AtoBIdObjects.length);
    console.log('AtoBBlob (nr)', bob.obj.AtoBBlob.length);
    console.log('AtoBClob (nr)', bob.obj.AtoBClob.length);
    console.log('BtoAObjects (nr)', bob.obj.BtoAObjects.length);
    console.log('BtoAIdObjects (nr)', bob.obj.BtoAIdObjects.length);
    console.log('BtoABlob (nr)', bob.obj.BtoABlob.length);
    console.log('BtoAClob (nr)', bob.obj.BtoAClob.length);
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

    // await chumTest('-large-deep');
    await chumTest('-large-shallow');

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
