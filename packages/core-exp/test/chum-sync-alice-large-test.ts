/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens, @typescript-eslint/no-var-requires,no-await-in-loop */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

import {
    AnyObject,
    BLOB,
    Chum,
    CLOB,
    OneTest$Email,
    OneTest$KeyValueMap,
    OneTest$ReferenceTest,
    Person,
    Plan,
    SHA256Hash,
    SHA256IdHash
} from '@OneCoreTypes';

import {expect} from 'chai';

import {ChildProcess, fork} from 'child_process';

import {createObjects as createAccessObjects} from '../lib/access';
import {ChumSyncOptions, createObjects as performCumSync} from '../lib/chum-sync';

import {start} from '../lib/logger';
import {createMessageBus} from '../lib/message-bus';
import {
    createManyObjectsThroughPurePlan,
    FileCreation,
    PlanOptions,
    UnversionedObjectResult,
    VERSION_UPDATES,
    VersionedObjectResult,
    WriteStorageApi
} from '../lib/storage';
import {SET_ACCESS_MODE} from '../lib/storage-base-common';
import {storeUnversionedObject} from '../lib/storage-unversioned-objects';
import {storeVersionedObject} from '../lib/storage-versioned-objects';
import {createCryptoHash, createRandomString} from '../lib/system/crypto-helpers';
import {listAllIdHashes, storeUTF8Clob} from '../lib/system/storage-base';
import {createFileWriteStream} from '../lib/system/storage-streams';
// import {createCryptoHash} from '../lib/system/crypto-helpers';
import * as CommunicationServer from '../lib/tools/communication-server';
import {isObject, isNumber} from '../lib/util/type-checks-basic';
import {CONFIGURATION, FUNCTION} from './_chum-sync-common';
import {createCodeModule, init} from './_storage-helpers';

// start({includeInstanceName: true, types: ['log', 'alert', 'error']});
start({includeInstanceName: true, types: ['error']});

const MessageBus = createMessageBus('test:chum-sync-alice');

const TIMEOUT = 1000000;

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

/**
 * Converts a raw byte count number to an easily human readable string.
 * Thanks to {@link https://stackoverflow.com/a/20732091/544779}
 * @param {number} size
 * @returns {string}
 */
function humanReadablyByteCount(size: number): string {
    const i = size === 0 ? 0 : Math.floor(Math.log(size) / Math.log(1024));
    return Number(size / Math.pow(1024, i)).toFixed(2) + ' ' + ['B', 'kB', 'MB', 'GB', 'TB'][i];
}

/**
 * Convert an object one level deep and with numeric values to a string for debugging output
 * with human readable numbers.
 * @param {AnyObject} obj
 * @returns {string}
 */
function objWithNumberValuesToReadableStr(obj: AnyObject): string {
    return Object.keys(obj)
        .map(key =>
            isNumber(obj[key])
                ? `${key}: ${humanReadablyByteCount(obj[key])}`
                : JSON.stringify(obj[key])
        )
        .join(', ');
}

/* ========================================================================================
 * LEAF NODE OBJECTS
 * ======================================================================================== */

async function createTestFiles(
    WriteStorage: WriteStorageApi,
    moduleCreateRandomString: typeof createRandomString,
    depth: number = 1000,
    previousLastRoot?: UnversionedObjectResult<OneTest$ReferenceTest>
): Promise<UnversionedObjectResult<OneTest$ReferenceTest>> {
    function createRandKVMapObj(): Promise<UnversionedObjectResult<OneTest$KeyValueMap>> {
        return WriteStorage.storeUnversionedObject({
            type: 'OneTest$KeyValueMap',
            name: `Demo Map ${Math.floor(Math.random() * 10000)}`,
            keyJsType: 'string',
            valueJsType: 'string',
            item: Array.from({length: Math.floor(Math.random() * 26) + 2}, (_x, i) => ({
                key: String(i * 10),
                value: [String(i * 100)]
            }))
        });
    }

    async function createRandEmailObj(
        versionCount: number = 1
    ): Promise<VersionedObjectResult<OneTest$Email>> {
        const messageId = await moduleCreateRandomString(64);

        // To create "many" for ID references; will not run when creating only 1 email object
        for (let i = 0; i < versionCount - 1; i++) {
            // eslint-disable-next-line no-await-in-loop
            await WriteStorage.storeVersionedObject({
                type: 'OneTest$Email',
                messageID: messageId,
                date: Date.now() - Math.floor(Math.random() * 10000),
                // eslint-disable-next-line no-await-in-loop
                subject: await moduleCreateRandomString(100)
            });
        }

        // The only object created when versionCount is 1. When creating many, any of them can
        // be returned, because the ID hash is the same.
        return await WriteStorage.storeVersionedObject({
            type: 'OneTest$Email',
            messageID: messageId,
            date: Date.now() - Math.floor(Math.random() * 10000),
            subject: await moduleCreateRandomString(100)
        });
    }

    async function createRandomBlob(): Promise<FileCreation<BLOB>> {
        const blob1Stream = WriteStorage.createFileWriteStream();
        blob1Stream.promise.catch(err => console.log(err));

        for (let i = 1; i < Math.floor(Math.random() * 32) + 2; i++) {
            const uint8Array = new Uint8Array(256);

            for (let j = 0; j < uint8Array.byteLength; j++) {
                uint8Array[j] = (i * j) % 255;
            }

            blob1Stream.write(uint8Array.buffer);
        }

        return await blob1Stream.end();
    }

    async function createRandomClob(): Promise<FileCreation<CLOB>> {
        return await WriteStorage.storeUTF8Clob(
            await moduleCreateRandomString(Math.floor(Math.random() * 2049) + 100)
        );
    }

    let lastRoot: UnversionedObjectResult<OneTest$ReferenceTest> | undefined = previousLastRoot;

    for (let i = 0; i < depth; i++) {
        lastRoot = await WriteStorage.storeUnversionedObject({
            type: 'OneTest$ReferenceTest',
            versionedRef: Math.random() < 0.6 ? [(await createRandEmailObj()).hash] : undefined,
            unversionedRef: lastRoot ? [lastRoot.hash] : [(await createRandKVMapObj()).hash],
            idRef:
                Math.random() < 0.01
                    ? [(await createRandEmailObj(Math.floor(Math.random() * 100))).idHash]
                    : undefined,
            blob: Math.random() < 0.1 ? [(await createRandomBlob()).hash] : undefined,
            clob: Math.random() < 0.1 ? [(await createRandomClob()).hash] : undefined
        });
    }

    if (lastRoot === undefined) {
        throw new Error('lastRoot is undefined, "depth": ' + depth);
    }

    return lastRoot;
}

describe('ChumSync Alice Deep Graph tests', () => {
    let defaultInitialChumObj: ChumSyncOptions;
    let BobsProcess: ChildProcess;
    let bobIdRef: SHA256IdHash<Person>;
    // let aliceIdRef: SHA256IdHash<Person>;
    // let instance;

    const requests: Map<number, [Function, Function]> = new Map();
    let requestId = 0;

    const roots = [] as Array<UnversionedObjectResult<OneTest$ReferenceTest>>;

    function sendToBob(type: string, data?: any): any {
        return new Promise((resolve, reject) => {
            MessageBus.send(
                'log',
                'sendToBob ' + type + (data === undefined ? '' : ', ' + JSON.stringify(data))
            );

            BobsProcess.send({
                type,
                id: requestId,
                data
            });

            requests.set(requestId, [resolve, reject]);
            requestId += 1;
        });
    }

    before(async function runBefore() {
        MessageBus.send('log', 'TEST SETUP "BEFORE" (forks Bob)');

        BobsProcess = fork('./test/chum-sync-bob', undefined, {
            stdio: ['pipe', 'pipe', 'pipe', 'ipc']
        });

        if (!isObject(BobsProcess.stdout) || !isObject(BobsProcess.stderr)) {
            throw new Error('No stdout or stderr on Bob');
        }

        // Get Bobs logs and errors
        BobsProcess.stdout.on('data', data => {
            const buff = Buffer.from(data);
            // It already is console.log() output when we receive it, so just dump it to stdout
            process.stdout.write('[BOB] ' + buff.toString('utf8'));
            // If we used yet another console.log we'd have to remove the trailing newline.
            // console.log(buff.toString('utf8').replace(/\n$/, ''));
        });
        BobsProcess.stderr.on('data', data => {
            const buff = Buffer.from(data);
            process.stdout.write('[BOB] ERROR: ' + buff.toString('utf8'));
        });

        BobsProcess.on('message', (json: string): void => {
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

        CommunicationServer.stop();
        CommunicationServer.start({silent: true});

        await Promise.all([
            sendToBob(FUNCTION.init),
            init({
                email: CONFIGURATION.alice.initialDataObj.email,
                name: CONFIGURATION.alice.initialDataObj.instanceName,
                dbKey: CONFIGURATION.alice.initialDataObj.directory + '-large',
                deleteDb: false
            })
        ]);

        // need to store both users for the authentication to work
        const [alice, bob] = await createManyObjectsThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            CONFIGURATION.alice.person,
            CONFIGURATION.bob.person
        );

        bobIdRef = bob.idHash;

        defaultInitialChumObj = {
            commServerUrl: `ws://${CONFIGURATION.testConnection.host}:${CONFIGURATION.testConnection.port}`,
            commServerGroupName: `${CONFIGURATION.alice.person.name}:${CONFIGURATION.bob.person.name}`,
            chumName: 'MochaTest',
            localInstanceName: CONFIGURATION.alice.instance.name,
            remoteInstanceName: CONFIGURATION.bob.instance.name,
            personForAuthAtRemote: alice.idHash,
            secretForAuthAtRemote: 'fcfbfb1301e2cd426744d8d8f81794547f9225371b8c4e122ecea1596b441d81' as SHA256Hash,
            getStopFunction: (wsClose: any) => wsClose,
            keepRunning: false,
            idObjectLatestOnly: false,
            maxNotificationDelay: 20
        } as ChumSyncOptions;
    });

    after(async function runAfter() {
        await sendToBob(FUNCTION.deleteTestDB);
        // await deleteTestDB(Conf.alice.initialDataObj.directory);

        BobsProcess.disconnect();
        CommunicationServer.stop();
    });

    it('should create a lot of test files', async function() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(TIMEOUT);

        // Crude method to prevent recreating already existing files - to spare SSDs from
        // getting many useless writes
        if ((await listAllIdHashes()).length > 20) {
            console.log('Test files already exist');
            return;
        }

        const chumTestPlan = `'use strict;'
            module.exports.createObjects = ${createTestFiles.toString()}`;

        const codeCreationResult = await createCodeModule('LargeChumTestPlan', chumTestPlan);

        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/LargeChumTestPlan');
        expect((codeCreationResult.obj.requires as any).length).to.equal(0);
        expect(codeCreationResult.obj.code).to.equal(await createCryptoHash(chumTestPlan));

        console.log('TEST FILE CREATION - START');

        const testFileCreationStart = Date.now();

        /* ===================================================================
         * Each iteration creates a new deep graph that has to be iterated
         * over by the chum-exporter: EDIT NR OF ITERATIONS
         * =================================================================== */
        for (let nrAccessibleGraphs = 0; nrAccessibleGraphs < 20; nrAccessibleGraphs++) {
            // const root = await createSingleObjectThroughPurePlan(
            //     {
            //         module: '@module/LargeChumTestPlan',
            //         versionMapPolicy: {'*': VERSION_UPDATES.ALWAYS}
            //     },
            //     createRandomString,
            //     /* ===================================================================
            //      * EDIT GRAPH DEPTH HERE
            //      * =================================================================== */
            //     15000
            // );

            // await createSingleObjectThroughPurePlan({module: '@one/access'}, [
            //     {
            //         object: root.hash,
            //         person: [bobIdRef],
            //         group: [],
            //         mode: SET_ACCESS_MODE.REPLACE
            //     }
            // ]);
            // WriteStorage: WriteStorageApi, accessRequests: SetAccessParam[]
            const root = await createTestFiles(FAKE_STORAGE_WRITE_API, createRandomString, 10000);

            roots.push(root);

            await createAccessObjects(FAKE_STORAGE_WRITE_API, [
                {
                    object: root.hash,
                    person: [bobIdRef],
                    group: [],
                    mode: SET_ACCESS_MODE.REPLACE
                }
            ]);
        }

        console.log(
            `TEST FILE CREATION - DONE ${Math.round((Date.now() - testFileCreationStart) / 1000)} s`
        );
    });

    it('should run a full sync using previously created objects', async function() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(TIMEOUT);

        const chumStart = Date.now();

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

        bobPromise.catch(e => console.log('BOB:', e));

        // const alice = await createSingleObjectThroughImpurePlan(
        //     {module: '@one/chum-sync'},
        //     defaultInitialChumObj
        // );

        console.log('ALICE [START]: ', objWithNumberValuesToReadableStr(process.memoryUsage()));

        const alicePromise = performCumSync(FAKE_STORAGE_WRITE_API, defaultInitialChumObj);

        const reportInterval = setInterval(() => {
            console.log('ALICE: ', objWithNumberValuesToReadableStr(process.memoryUsage()));
            sendToBob('report memory usage').then((data: AnyObject) =>
                console.log('BOB: ', objWithNumberValuesToReadableStr(data))
            );
        }, 1000);

        const alice = await alicePromise;

        clearInterval(reportInterval);

        // Chum object
        // console.log(JSON.stringify(alice, null, 4));
        console.log('ALICE Chum object');
        console.log('Errors', alice.obj.errors);
        console.log('AtoBObjects (nr)', alice.obj.AtoBObjects.length);
        console.log('BtoAObjects (nr)', alice.obj.BtoAObjects.length);
        console.log('AtoBOther (nr)', alice.obj.AtoBOther.length);
        console.log('BtoAOther (nr)', alice.obj.BtoAOther.length);
        console.log('Statistics', alice.obj.statistics);
        console.log('Unacknowledged', alice.obj.unacknowledged);

        console.log(`CHUM - DONE ${Math.round((Date.now() - chumStart) / 1000)} s`);

        // tell bob to check fore the testPersonObj it should have arrived after the chum sync
        await Promise.all(
            roots.map(async root => {
                const result = await sendToBob(FUNCTION.checkExistence, root.hash);
                expect(result).to.equal(true);
            })
        );

        try {
            const bob = await bobPromise;
            expect(alice.obj.errors.length).to.equal(0);
            expect(bob.obj.errors.length).to.equal(0);
            // console.log('BOB', JSON.stringify(bob, ChumSyncCommon.errObjConverter, 4));
            // console.log('ALICE', JSON.stringify(alice, ChumSyncCommon.errObjConverter, 4));
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }
    });
});
