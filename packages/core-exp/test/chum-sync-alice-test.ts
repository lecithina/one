/* eslint-disable no-await-in-loop */
/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens,
   @typescript-eslint/no-var-requires, @typescript-eslint/no-unsafe-call */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

import {expect} from 'chai';
import type {ChildProcess} from 'child_process';
import {fork} from 'child_process';
import {readFile} from 'fs/promises';

import {createAccess} from '../lib/access.js';
import type {ChumSyncOptions} from '../lib/chum-sync.js';
import {closeAndDeleteCurrentInstance} from '../lib/instance.js';
import {start} from '../lib/logger.js';
import {createMessageBus} from '../lib/message-bus.js';
import {iterateGraphFromObjectDFS} from '../lib/object-graph-dfs-iterator.js';
import {HashLinkType} from '../lib/object-to-microdata.js';
import type {BLOB, Chum, CLOB, Person} from '../lib/recipes.js';
import {SET_ACCESS_MODE} from '../lib/storage-base-common.js';
import {storeArrayBufferAsBlob, storeUTF8Clob} from '../lib/storage-blob.js';
import type {VersionedObjectResult} from '../lib/storage-versioned-objects.js';
import {storeVersionedObject} from '../lib/storage-versioned-objects.js';
import {exists} from '../lib/system/storage-base.js';
import {createFileWriteStream} from '../lib/system/storage-streams.js';
import {clone} from '../lib/util/clone-object.js';
import type {AnyFunction} from '../lib/util/function.js';
import {calculateHashOfObj, calculateIdHashOfObj} from '../lib/util/object.js';
import {wait} from '../lib/util/promise.js';
import {isObject} from '../lib/util/type-checks-basic.js';
import type {SHA256Hash, SHA256IdHash} from '../lib/util/type-checks.js';
import {CONFIGURATION, FUNCTION, startTestChum} from './_chum-sync-common.js';
import {createWsPromiObj} from './_chum-test-create-ws.js';
import * as CommunicationServer from './_communication-server.js';
import {createObj, errObjConverter, init} from './_helpers.js';
import type {
    OneTest$BlobAttachment,
    OneTest$ClobAttachment,
    OneTest$Email,
    OneTest$VersionedReferenceTest
} from './_register-types.js';

// start({includeInstanceName: true, types: ['log', 'alert', 'error']});
// start({includeInstanceName: true, types: ['log', 'alert', 'error', 'debug']});
start({includeInstanceName: true, types: ['error']});

const MessageBus = createMessageBus('test:chum-sync-alice');

/**
 * INCOMPLETE PICTURE: The actual graph below has several cross-links, it is NOT A TREE.
 *
 *                                    root
 *     o1                   o2                             o3
 *  o11  o12       o21  o22  o23  o24                     o31
 * o111           o211                          o311 (2 versions)         o312
 *                o2111                 o3111  o3112  [o3113-semiOrphan]
 *                o21111
 *
 * PARENT => CHILD
 * ===============
 *
 *   root => o1, o2, o3
 *
 *   o1 => o11, o12
 *   o2 => o21, o22, o23, o24
 *   o3 => o31
 *
 *   o11 => o111, o1 (ID), blob0, blob1
 *   o12 => -
 *   o21 => o211
 *   o22 => -
 *   o23 => o21111 (ID)
 *   o24 => o1, o1 (ID)
 *   o31 => o312, o2111 (ID), o311 (ID)
 *
 *   o111 => -
 *   o211 => o2111
 *   o311[0] => o3113-semiOrphan, o3111, o3112
 *   o311[1] => o3111, o3112
 *   o312 => -
 *
 *   o2111 => o21111, o2111 (ID), blob0, clob0, clob1
 *   o3111 => clob0, clob1
 *   o3112 => -
 *   o3113-semiOrphan => -
 *
 *   o21111 => o1 (ID)
 *
 * @param {string} prefix
 * @returns {Promise<*>}
 */
async function createSubTree(
    prefix: string
): Promise<VersionedObjectResult<OneTest$VersionedReferenceTest>> {
    // TEMPLATE
    const o: OneTest$VersionedReferenceTest = {
        $type$: 'OneTest$VersionedReferenceTest',
        name: '',
        versionedRef: [],
        unversionedRef: [],
        idRef: []
    };

    // Some BLOBs and CLOBs to sprinkle them in as true leaf nodes
    const uint8Array1 = new Uint8Array(Math.round(Math.random() * 20000) + 10000);

    for (let j = 0; j < uint8Array1.byteLength; j++) {
        uint8Array1[j] = 255 - (j % 256);
    }

    const blobResult1 = await storeArrayBufferAsBlob(uint8Array1);

    const uint8Array2 = new Uint8Array(Math.round(Math.random() * 5000) + 4000);

    for (let j = 0; j < uint8Array2.byteLength; j++) {
        uint8Array2[j] = j % 256;
    }

    const blobResult2 = await storeArrayBufferAsBlob(uint8Array2);

    const clobResult1 = await storeUTF8Clob<CLOB>(
        await readFile(__dirname + '/indexedbTest.html', 'utf8')
    );

    const clobResult2 = await storeUTF8Clob<CLOB>(
        await readFile(__dirname + '/index.html', 'utf8')
    );

    // Start with the leaf nodes - we need their hashes to construct the parent

    // o1

    const o111: OneTest$VersionedReferenceTest = clone(o);
    o111.name = prefix + 'o111';

    const o11: OneTest$VersionedReferenceTest = clone(o);
    o11.name = prefix + 'o11';
    o11.versionedRef = [await calculateHashOfObj(o111)];
    o11.idRef = [
        // LOOP
        // o1 is not yet defined, let's do it manually - we just need the ID hash
        await calculateIdHashOfObj({
            $type$: 'OneTest$VersionedReferenceTest',
            name: prefix + 'o1'
        })
    ];
    o11.blob = [blobResult1.hash, blobResult2.hash];

    const o12: OneTest$VersionedReferenceTest = clone(o);
    o12.name = prefix + 'o12';

    const o1: OneTest$VersionedReferenceTest = clone(o);
    o1.name = prefix + 'o1';
    o1.versionedRef = [await calculateHashOfObj(o11), await calculateHashOfObj(o12)];

    // o2

    const o21111: OneTest$VersionedReferenceTest = clone(o);
    o21111.name = prefix + 'o21111';
    o21111.idRef = [await calculateIdHashOfObj(o1)];

    const o2111: OneTest$VersionedReferenceTest = clone(o);
    o2111.name = prefix + 'o2111';
    o2111.versionedRef = [await calculateHashOfObj(o21111)];
    o2111.idRef = [
        // ID hash LOOP (to self)
        await calculateIdHashOfObj(o2111)
    ];
    o2111.blob = [blobResult1.hash];
    o2111.clob = [clobResult1.hash, clobResult2.hash];

    const o211: OneTest$VersionedReferenceTest = clone(o);
    o211.name = prefix + 'o211';
    o211.versionedRef = [await calculateHashOfObj(o2111)];

    const o21: OneTest$VersionedReferenceTest = clone(o);
    o21.name = prefix + 'o21';
    o21.versionedRef = [await calculateHashOfObj(o211)];

    const o22: OneTest$VersionedReferenceTest = clone(o);
    o22.name = prefix + 'o22';

    const o23: OneTest$VersionedReferenceTest = clone(o);
    o23.name = prefix + 'o23';
    o23.idRef = [await calculateIdHashOfObj(o21111)];

    const o24: OneTest$VersionedReferenceTest = clone(o);
    o24.name = prefix + 'o24';
    o24.versionedRef = [await calculateHashOfObj(o1)];
    o24.idRef = [await calculateIdHashOfObj(o1)];

    const o2: OneTest$VersionedReferenceTest = clone(o);
    o2.name = prefix + 'o2';
    o2.versionedRef = [
        await calculateHashOfObj(o21),
        await calculateHashOfObj(o22),
        await calculateHashOfObj(o23),
        await calculateHashOfObj(o24)
    ];

    // o3

    const o3111: OneTest$VersionedReferenceTest = clone(o);
    o3111.name = prefix + 'o3111';
    o3111.clob = [clobResult1.hash, clobResult2.hash];

    const o3112: OneTest$VersionedReferenceTest = clone(o);
    o3112.name = prefix + 'o3112';

    // EXTRA: This will be connected to the graph only by an old version of node o311
    const o3113SemiOrphan: OneTest$VersionedReferenceTest = clone(o);
    o3113SemiOrphan.name = prefix + 'o3113-semiOrphan';

    const o311v1: OneTest$VersionedReferenceTest = clone(o);
    o311v1.name = prefix + 'o311';
    // VERSION #1
    o311v1.versionedRef = [
        await calculateHashOfObj(o3113SemiOrphan),
        await calculateHashOfObj(o3111),
        await calculateHashOfObj(o3112)
    ];

    // VERSION #2
    const o311v2: OneTest$VersionedReferenceTest = clone(o311v1);
    o311v2.versionedRef = [await calculateHashOfObj(o3111), await calculateHashOfObj(o3112)];

    const o312: OneTest$VersionedReferenceTest = clone(o);
    o312.name = prefix + 'o312';

    const o31: OneTest$VersionedReferenceTest = clone(o);
    o31.name = prefix + 'o31';
    o31.versionedRef = [await calculateHashOfObj(o312)];
    o31.idRef = [await calculateIdHashOfObj(o2111), await calculateIdHashOfObj(o311v1)];

    const o3: OneTest$VersionedReferenceTest = clone(o);
    o3.name = prefix + 'o3';
    o3.versionedRef = [await calculateHashOfObj(o31)];

    // ROOT

    const root: OneTest$VersionedReferenceTest = clone(o);
    root.name = prefix + 'root';
    root.versionedRef = [
        await calculateHashOfObj(o1),
        await calculateHashOfObj(o2),
        await calculateHashOfObj(o3)
    ];

    // SERIALIZED TO GUARANTEE FIXED SEQUENCE (for version map entries specifically)
    for (const oo of [
        o3113SemiOrphan,
        o3111,
        o3112,
        o312,
        o22,
        o111,
        o12,
        o311v1,
        o311v2,
        o21111,
        o2111,
        o211,
        o21,
        o23,
        o11,
        o1,
        o24,
        o2,
        o31,
        o3
    ]) {
        await storeVersionedObject(oo);
    }

    return await storeVersionedObject(root);
}

async function createTestRoot(
    name: string,
    iterations: number
): Promise<VersionedObjectResult<OneTest$VersionedReferenceTest>> {
    const o: OneTest$VersionedReferenceTest = {
        $type$: 'OneTest$VersionedReferenceTest',
        name,
        versionedRef: []
    };

    for (let i = 1; i <= iterations; i++) {
        const root = await createSubTree(`t-${i}-`);
        o.versionedRef?.push(root.hash);
    }

    return await storeVersionedObject(o);
}

// setProtocolVersion(4);

describe('ChumSync Alice tests', () => {
    const defaultInitialChumObj: ChumSyncOptions = {
        connection: undefined as any, // TO BE FILLED AT POINT OF USE
        localPersonId: '' as any, // PLACEHOLDER filled in before() function
        remotePersonId: '' as any, // PLACEHOLDER filled in before() function
        chumName: 'MochaTest',
        localInstanceName: CONFIGURATION.alice.instance.name,
        remoteInstanceName: CONFIGURATION.bob.instance.name,
        keepRunning: false,
        maxNotificationDelay: 10
        // initialRequestRetryDelay?: number;
        // nrOfInitialRequestRetries?: number;
    };

    let BobsProcess: ChildProcess;
    let bobIdRef: SHA256IdHash<Person>;
    let aliceIdRef: SHA256IdHash<Person>;

    // let instance;

    const requests: Map<number, [AnyFunction, AnyFunction]> = new Map();
    let requestId = 0;

    function sendToBob(type: string, data?: any): Promise<any> {
        return new Promise((resolve, reject) => {
            if (!BobsProcess.connected) {
                throw new Error('Bob is not connected');
            }

            // MessageBus.send(
            //     'log',
            //     'sendToBob ' + type + (data === undefined ? '' : ', ' + JSON.stringify(data))
            // );

            BobsProcess.send({
                type,
                id: requestId,
                data
            });

            requests.set(requestId, [resolve, reject]);
            requestId += 1;
        });
    }

    before(() => {
        return new Promise<void>((resolve, reject) => {
            MessageBus.send('log', 'TEST SETUP "BEFORE" (forks Bob)');

            BobsProcess = fork('./test/chum-sync-bob.js', undefined, {
                stdio: ['pipe', 'pipe', 'pipe', 'ipc']
            });

            if (!isObject(BobsProcess.stdout) || !isObject(BobsProcess.stderr)) {
                throw new Error('No stdout and/or stderr on Bob');
            }

            BobsProcess.stderr.on('data', data => {
                const buff = Buffer.from(data);
                process.stdout.write('BOB ERROR: ' + buff.toString('utf8'));
            });

            BobsProcess.stdout.on('data', data => {
                const buff = Buffer.from(data);
                // It already is console.log() output when we receive it, so just dump it to stdout
                process.stdout.write(buff.toString('utf8'));
                // If we used yet another console.log we'd have to remove the trailing newline.
                // console.log(buff.toString('utf8').replace(/\n$/, ''));
            });

            BobsProcess.on('message', (json: string): void => {
                const msg = JSON.parse(json);

                if (msg.spawned) {
                    MessageBus.send('log', 'BOB IS READY');
                    return resolve();
                }

                MessageBus.send('debug', 'Reply from Bob: ' + JSON.stringify(msg));

                const [msgResolve, msgReject] = requests.get(msg.id) || [undefined, undefined];

                if (!msgResolve || !msgReject) {
                    throw new Error('No resolve or reject (undefined), id: ' + msg.id);
                }

                if (isObject(msg.error)) {
                    msgReject(msg.error);
                } else {
                    msgResolve(msg.data);
                }

                requests.delete(msg.id);
            });

            BobsProcess.on('spawn', () => {
                MessageBus.send('log', 'BOB SPAWNED');
            });

            BobsProcess.on('error', err => {
                MessageBus.send('error', err);
            });

            BobsProcess.on('disconnect', () => {
                MessageBus.send('log', 'BOB DISCONNECTED');
            });

            BobsProcess.on('exit', (code: number, signal: string) => {
                MessageBus.send('log', `BOB EXITED, code: ${code}, signal: ${signal}`);
            });

            BobsProcess.on('close', (code: number, signal: string) => {
                MessageBus.send('log', `BOB CLOSED, code: ${code}, signal: ${signal}`);
            });

            wait(500)
                .then(() => reject(new Error('Spawining Bob: Timeout exceeded')))
                .catch(() => null);
        });
    });

    beforeEach(async () => {
        MessageBus.send('log', 'TEST SETUP "BEFORE EACH"');

        CommunicationServer.start({silent: true});

        await wait(100);

        try {
            await Promise.all([
                sendToBob(FUNCTION.init),
                init({
                    email: CONFIGURATION.alice.initialDataObj.email,
                    name: CONFIGURATION.alice.initialDataObj.instanceName
                })
            ]);
        } catch (err) {
            return MessageBus.send('error', err);
        }

        const [alice, bob] = await Promise.all([
            storeVersionedObject(CONFIGURATION.alice.person),
            storeVersionedObject(CONFIGURATION.bob.person)
        ]);

        defaultInitialChumObj.localPersonId = await calculateIdHashOfObj(
            CONFIGURATION.alice.person
        );
        defaultInitialChumObj.remotePersonId = await calculateIdHashOfObj(CONFIGURATION.bob.person);

        bobIdRef = bob.idHash;
        aliceIdRef = alice.idHash;
    });

    it('should run a full sync of no accessible objects', async function test12() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const bobPromise = sendToBob(FUNCTION.emptyChum);

        try {
            const chum = startTestChum(
                Object.assign(defaultInitialChumObj, {
                    connection: await createWsPromiObj()
                })
            );
            await chum.promise;
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }

        await bobPromise;
    });

    it('should run a full sync of no accessible objects with delayed start of Bob', async function test13() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const bobPromise = wait(1000)
            .then(() => sendToBob(FUNCTION.emptyChum))
            .catch(err => MessageBus.send('error', err));

        try {
            const chum = startTestChum(
                Object.assign(defaultInitialChumObj, {
                    connection: await createWsPromiObj()
                })
            );
            await chum.promise;
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }

        await bobPromise;
    });

    it('should run a full sync with object access', async function test14() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const testRes = await createObj({
            $type$: 'Person',
            email: 'testperson@mail.com'
        } as Person);

        await createAccess([
            {
                object: testRes.hash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

        bobPromise
            .then(_chumObj => MessageBus.send('log', 'BOB FINISHED'))
            .catch(e => MessageBus.send('error', 'BOB ERROR:', e));

        const alicePromise = startTestChum(
            Object.assign(defaultInitialChumObj, {
                connection: await createWsPromiObj()
            })
        ).promise;

        alicePromise
            .then(() => MessageBus.send('log', 'ALICE FINISHED'))
            .catch(e => MessageBus.send('error', 'ALICE ERROR:', e));

        const alice = await alicePromise;

        // Tell bob to check for the testPersonObj it should have arrived after the chum sync
        const result = await sendToBob(FUNCTION.checkExistence, testRes.hash);

        expect(result).to.equal(true);

        const bob = await bobPromise;

        expect(alice.obj.errors.length).to.equal(0);
        expect(bob.obj.errors.length).to.equal(0);

        // console.log('BOB', JSON.stringify(bob, errObjConverter, 4));
        // console.log('ALICE', JSON.stringify(alice, ChumSyncCommon.errObjConverter, 4));
    });

    it('should run a full sync with ID object access', async function test14() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const testRes1 = await createObj({
            $type$: 'Person',
            email: 'testperson@mail.com'
        } as Person);

        const testRes2 = await createObj({
            $type$: 'Person',
            email: 'testperson@mail.com',
            name: 'Franz'
        } as Person);

        const testRes3 = await createObj({
            $type$: 'Person',
            email: 'testperson@mail.com',
            name: 'Franz Müller'
        } as Person);

        await createAccess([
            {
                id: testRes1.idHash as SHA256IdHash<Person>,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

        bobPromise.catch(e => MessageBus.send('error', 'BOB ERROR:', e));

        const alice = await startTestChum(
            Object.assign(defaultInitialChumObj, {
                connection: await createWsPromiObj()
            })
        ).promise;

        const result = await Promise.all([
            sendToBob(FUNCTION.checkExistence, testRes1.hash),
            sendToBob(FUNCTION.checkExistence, testRes2.hash),
            sendToBob(FUNCTION.checkExistence, testRes3.hash)
        ]);

        expect(result).to.deep.equal([true, true, true]);

        const bob = await bobPromise;

        expect(alice.obj.errors.length).to.equal(0);
        expect(bob.obj.errors.length).to.equal(0);

        // console.log('BOB', JSON.stringify(bob, ChumSyncCommon.errObjConverter, 4));
        // console.log('ALICE', JSON.stringify(alice, ChumSyncCommon.errObjConverter, 4));
    });

    it('should run a full sync and then remain connected and send new accessible objects', async function test15() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        // ##################################################################################
        // Create initial objects on Alice (for the full sync. part)
        // ##################################################################################

        const testPersonObjResult = await createObj({
            $type$: 'Person',
            email: 'onGoingChumtestperson@mail.com'
        } as Person);

        // Create new Access object for the person ID "Bob" is logged in on "Alice"
        // NOTE: ID hash link so that "new version" updates can be tested
        await createAccess([
            {
                object: testPersonObjResult.hash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        // ##################################################################################
        // Create initial objects on Bob (for the full sync. part)
        // ##################################################################################

        const person1Result: VersionedObjectResult<Person> = await sendToBob(FUNCTION.createObj, {
            obj: {$type$: 'Person', email: 'demo1@demo.org'} as Person
        });
        expect(person1Result.status).to.equal('new');
        expect(person1Result.obj.$type$).to.equal('Person');

        // "OneTest$Email" is versioned (makes no sense, but it's just for the tests) - create
        // one version now, one version later
        const email1Result: VersionedObjectResult<OneTest$Email> = await sendToBob(
            FUNCTION.createObj,
            {
                obj: {
                    $type$: 'OneTest$Email',
                    messageID: '1-dummy-123.123@dummy.com',
                    from: [person1Result.idHash],
                    to: [person1Result.idHash],
                    cc: [],
                    date: 1438418318010,
                    subject: 'Nothing'
                } as OneTest$Email
            }
        );
        expect(email1Result.status).to.equal('new');
        expect(email1Result.obj.$type$).to.equal('OneTest$Email');

        // Create new Access object for the person ID "Alice" is logged in on "Bob"
        // NOTE: ID hash link so that "new version" updates can be tested
        // GRANTS ACCESS TO THREE OBJECTS: OneTest$Email (direct), Person, Person (through
        // OneTest$Email) Type: Array<VersionedObjectResult<Access>>
        await sendToBob(FUNCTION.grantAccess, {
            id: email1Result.idHash,
            person: [aliceIdRef],
            group: [],
            mode: SET_ACCESS_MODE.REPLACE
        });

        // ##################################################################################
        // START CHUMS on both Alice and Bob
        // ##################################################################################

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.onGoingChum);

        // In case there is a process-stopping error between bob-promise creation and the
        // "await" of that promise further down below
        bobPromise.catch((e: any) => MessageBus.send('error', 'BOB ERROR:', e));

        const connection = await createWsPromiObj();

        const alicePromise = startTestChum(
            Object.assign(
                {},
                Object.assign(defaultInitialChumObj, {
                    connection
                }),
                {
                    keepRunning: true,
                    maxNotificationDelay: 10
                }
            )
        ).promise;

        // In case there is a process-stopping error between promise creation and the
        // "await" of that promise further down below
        alicePromise.catch(e => MessageBus.send('error', 'ALICE:', e));

        // ##################################################################################
        // Give the chum sync some time to find and transfer the testObj
        // ##################################################################################

        await wait(500);

        const result1: boolean = await sendToBob(FUNCTION.checkExistence, testPersonObjResult.hash);

        expect(result1).to.equal(true);

        // ##################################################################################
        // CREATE A NEW VERSION ON ALICE
        // ##################################################################################

        // ACCESS ALREADY GRANTED TO ID HASH
        const altVersionObjRes = await createObj({
            $type$: 'Person',
            email: 'onGoingChumtestperson@mail.com'
        } as Person);

        // ##################################################################################
        // CREATE NEW OBJECTS ON BOB
        // ##################################################################################

        // NO ACCESS TO THIS OBJECT YET
        const person2Result: VersionedObjectResult<Person> = await sendToBob(FUNCTION.createObj, {
            obj: {
                $type$: 'Person',
                email: 'other@gigi.org'
            } as Person
        });
        expect(person2Result.status).to.equal('new');
        expect(person2Result.obj.$type$).to.equal('Person');

        // NO ACCESS TO THIS OBJECT YET
        const email2Result: VersionedObjectResult<OneTest$Email> = await sendToBob(
            FUNCTION.createObj,
            {
                obj: {
                    $type$: 'OneTest$Email',
                    messageID: '2-dummy-123.123@dummy.com',
                    from: [person1Result.idHash],
                    to: [person1Result.idHash, person2Result.idHash],
                    cc: [],
                    date: 1438418318011,
                    subject: 'Zwei Anhänge'
                } as OneTest$Email
            }
        );
        expect(email2Result.status).to.equal('new');
        expect(email2Result.obj.$type$).to.equal('OneTest$Email');

        // ##################################################################################
        // Give the chum sync some time to find and transfer the new objects
        // ##################################################################################

        await wait(500);

        // CHECK ON BOB

        const result2: boolean = await sendToBob(FUNCTION.checkExistence, altVersionObjRes.hash);

        expect(result2).to.equal(true);

        // CHECK ON ALICE

        expect(await exists(person1Result.idHash)).to.equal(true);
        expect(await exists(person1Result.hash)).to.equal(false);
        expect(await exists(person2Result.idHash)).to.equal(false);
        expect(await exists(person2Result.hash)).to.equal(false);
        expect(await exists(email2Result.idHash)).to.equal(false);
        expect(await exists(email2Result.hash)).to.equal(false);

        // ##################################################################################
        // Give access to the Email and through it *indirectly* tp person2
        // ##################################################################################

        await sendToBob(FUNCTION.grantAccess, {
            object: email2Result.hash,
            person: [bobIdRef, aliceIdRef],
            group: [],
            mode: SET_ACCESS_MODE.REPLACE
        });

        // ##################################################################################
        // Give the chum sync some time to find and transfer the new objects
        // ##################################################################################

        await wait(500);

        // CHECK ON ALICE

        const result5_1 = await exists(person1Result.idHash);
        expect(result5_1).to.equal(true);

        const result5 = await exists(person2Result.idHash);
        expect(result5).to.equal(true);

        const result6 = await exists(email2Result.hash);
        expect(result6).to.equal(true);

        // ##################################################################################
        // Check what happens when a versioned object is created that already exists
        // ##################################################################################
        // const aliceVersionMapEntriesBefore = await
        // getAllVersionMapEntries(person2Result.idHash); const bobVersionMapEntriesBefore =
        // await sendToBob( FUNCTION.getAllVersionMapEntries, person2Result.idHash );
        // expect(bobVersionMapEntriesBefore.length).to.equal(aliceVersionMapEntriesBefore.length);
        // const person3Result: VersionedObjectResult<Person> = await
        // sendToBob(FUNCTION.createObj, { obj: person2Result.obj, policy:
        // VERSION_UPDATES.ALWAYS }); expect(person3Result.status).to.equal('exists');  await
        // wait(500);  const aliceVersionMapEntriesAfter = await
        // getAllVersionMapEntries(person2Result.idHash); const bobVersionMapEntriesAfter =
        // await sendToBob( FUNCTION.getAllVersionMapEntries, person2Result.idHash );
        // expect(bobVersionMapEntriesAfter.length).to.equal(aliceVersionMapEntriesAfter.length
        // + 1);

        await wait(500);

        // ##################################################################################
        // THE END - Stop the synchronization
        // ##################################################################################

        connection.close();

        try {
            const [bob, alice] = await Promise.all([bobPromise, alicePromise]);

            if (alice.obj.errors.length > 0) {
                MessageBus.send('error', 'ALICE ERRORS:');
                alice.obj.errors.forEach((err: any) => MessageBus.send('error', err));
            }

            if (bob.obj.errors.length > 0) {
                MessageBus.send('error', 'BOB ERRORS:');
                bob.obj.errors.forEach((err: any) => MessageBus.send('error', err));
            }

            // console.log('BOB', JSON.stringify(bob, ChumSyncCommon.errObjConverter, 4));
            // console.log('ALICE', JSON.stringify(alice, ChumSyncCommon.errObjConverter, 4));

            expect(alice.obj.errors.length).to.equal(0);
            expect(bob.obj.errors.length).to.equal(0);
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }
    });

    it('should transfer blobs and clobs', async function test30() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        // ##################################################################################
        // Create initial objects on Alice (for the full sync. part)
        // ##################################################################################

        const testPersonObjResult = await createObj({
            $type$: 'Person',
            email: 'onGoingChumtestperson@mail.com'
        } as Person);

        // Create new Access object for the person ID "Bob" is logged in on "Alice"
        // NOTE: ID hash link so that "new version" updates can be tested
        await createAccess([
            {
                object: testPersonObjResult.hash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        // ##################################################################################
        // Create initial objects on Bob (for the full sync. part)
        // ##################################################################################

        const person1Result: VersionedObjectResult<Person> = await sendToBob(FUNCTION.createObj, {
            obj: {
                $type$: 'Person',
                email: 'demo1@demo.org'
            } as Person
        });
        expect(person1Result.status).to.equal('new');
        expect(person1Result.obj.$type$).to.equal('Person');

        // ##################################################################################
        // START CHUMS on both Alice and Bob
        // ##################################################################################

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.onGoingChum);

        // In case there is a process-stopping error between bob-promise creation and the
        // "await" of that promise further down below
        bobPromise.catch(err => MessageBus.send('error', err));

        const connection = await createWsPromiObj();

        const alicePromise = startTestChum(
            Object.assign(
                {},
                Object.assign(defaultInitialChumObj, {
                    connection
                }),
                {
                    keepRunning: true,
                    maxNotificationDelay: 10
                }
            )
        ).promise;

        // In case there is a process-stopping error between promise creation and the
        // "await" of that promise further down below
        alicePromise.catch(err => MessageBus.send('error', err));

        // ##################################################################################
        // Give the chum sync some time to find and transfer the testObj
        // ##################################################################################
        await wait(500);

        const result1: boolean = await sendToBob(FUNCTION.checkExistence, testPersonObjResult.hash);

        // ##################################################################################
        // CREATE CLOB
        // ##################################################################################

        // eslint-disable-next-line
        const clob = await readFile(__dirname + '/indexedbTest.html', 'utf8');
        const clobRes = await storeUTF8Clob<CLOB>(clob);

        const clobAttachmentRes = await createObj({
            $type$: 'OneTest$ClobAttachment',
            dataType: 'utf8',
            data: clobRes.hash
        } as OneTest$ClobAttachment);

        await createAccess([
            {
                object: clobAttachmentRes.hash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        // ##################################################################################
        // CREATE A BLOB
        // ##################################################################################

        const blobBuffer = await readFile(__dirname + '/index.html');

        const rStream = createFileWriteStream();
        rStream.write(blobBuffer);

        const blobRes = await rStream.end();

        const blobAttachment = {
            $type$: 'OneTest$BlobAttachment',
            dataType: 'html',
            data: blobRes.hash
        } as OneTest$BlobAttachment;

        const blobAttachmentRes = await createObj(blobAttachment);

        await createAccess([
            {
                object: blobAttachmentRes.hash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        // ##################################################################################
        // CREATE BIG (13.9 MB) BLOB
        // ##################################################################################

        const bigBlobBuffer = await readFile(__dirname + '/heic1501a.jpg');

        const bigBlobStream = createFileWriteStream();
        bigBlobStream.write(bigBlobBuffer);

        const bigBlobRes = await bigBlobStream.end();

        const bigBlobAttachment = {
            $type$: 'OneTest$BlobAttachment',
            dataType: 'image',
            data: bigBlobRes.hash
        } as OneTest$BlobAttachment;

        const bigBlobAttachmentRes = await createObj(bigBlobAttachment);

        await createAccess([
            {
                object: bigBlobAttachmentRes.hash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        // ##################################################################################
        // Give the chum sync some time to find and transfer the altVersionObjRes
        // ##################################################################################
        await wait(1500);

        const result2: boolean = await sendToBob(FUNCTION.checkExistence, clobAttachmentRes.hash);

        const result3: boolean = await sendToBob(FUNCTION.checkExistence, blobAttachmentRes.hash);

        const result4: boolean = await sendToBob(
            FUNCTION.checkExistence,
            bigBlobAttachmentRes.hash
        );

        // ##################################################################################
        // THE END - Stop the synchronization
        // ##################################################################################

        connection.close();

        let bob, alice;

        try {
            [bob, alice] = await Promise.all([bobPromise, alicePromise]);
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
            return;
        }

        expect(
            alice.obj.errors.length,
            'Alice: ' + alice.obj.errors.map((o: any) => o.message).join('\n')
        ).to.equal(0);
        expect(
            bob.obj.errors.length,
            'Bob: ' + bob.obj.errors.map((o: any) => o.message).join('\n')
        ).to.equal(0);

        // console.log('BOB', JSON.stringify(bob, ChumSyncCommon.errObjConverter, 4));
        // console.log('ALICE', JSON.stringify(alice, ChumSyncCommon.errObjConverter, 4));

        expect(result1).to.equal(true);
        expect(result2).to.equal(true);
        expect(result3).to.equal(true);
        expect(result4).to.equal(true);
    });

    it('should not transfer data without access', async function test31() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        // Start ongoing chum sync from bobs side
        const bobPromise = sendToBob(FUNCTION.onGoingChum);

        // In case there is a process-stopping error between bob-promise creation and the
        // "await" of that promise further down below
        bobPromise.catch(err => MessageBus.send('error', err));

        const connection = await createWsPromiObj();

        const alicePromise = startTestChum(
            Object.assign(
                {},
                Object.assign(defaultInitialChumObj, {
                    connection
                }),
                {
                    keepRunning: true,
                    maxNotificationDelay: 10
                }
            )
        ).promise;

        // In case there is a process-stopping error between promise creation and the
        // "await" of that promise further down below
        alicePromise.catch(err => MessageBus.send('error', err));

        // ##################################################################################
        // Give the chum sync some time to finish the initial full sync
        // ##################################################################################
        await wait(1000);

        const testObjResult = await createObj({
            $type$: 'Person',
            email: 'onGoingChumtestperson@mail.com'
        } as Person);

        // ##################################################################################
        // Give the chum sync some time to find and transfer the testObj which it shouldn't.
        // ##################################################################################
        await wait(1000);

        const result1 = await sendToBob(FUNCTION.checkExistence, testObjResult.hash);

        expect(result1).to.equal(false);

        // ##################################################################################
        // THE END - Stop the synchronization
        // ##################################################################################

        connection.close();

        try {
            const [bob, alice] = await Promise.all([bobPromise, alicePromise]);
            expect(alice.obj.errors.length).to.equal(0);
            expect(bob.obj.errors.length).to.equal(0);
            // console.log('BOB', JSON.stringify(bob, ChumSyncCommon.errObjConverter, 4));
            // console.log('ALICE', JSON.stringify(alice, ChumSyncCommon.errObjConverter, 4));
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }
    });

    // TODO Add "IdAccess" and newGroup and newAccess object and new version of "IdAccess" ID hash
    //  tests

    it('should run a full sync with many objects (Access)', async function test14() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(20000);

        const N = 2;

        const testResInitial: Array<VersionedObjectResult<OneTest$VersionedReferenceTest>> = [];

        for (let i = 1; i <= N; i++) {
            testResInitial.push(await createTestRoot(`tree-${i}`, i + 5));

            await createAccess([
                {
                    object: testResInitial[i - 1].hash,
                    person: [bobIdRef],
                    group: [],
                    mode: SET_ACCESS_MODE.REPLACE
                }
            ]);
        }

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

        bobPromise.catch(e => MessageBus.send('error', 'BOB ERROR:', e));

        const alice = await startTestChum(
            Object.assign(defaultInitialChumObj, {
                connection: await createWsPromiObj()
            })
        ).promise;

        for (let i = 1; i <= N; i++) {
            expect(await sendToBob(FUNCTION.checkExistence, testResInitial[i - 1].hash)).to.equal(
                true
            );
        }

        const bob = await bobPromise;

        const expectedObjHashes = new Set<SHA256Hash>();
        const expectedIdHashes = new Set<SHA256IdHash>();
        const expectedBlobHashes = new Set<SHA256Hash<BLOB>>();
        const expectedClobHashes = new Set<SHA256Hash<CLOB>>();

        for (let i = 1; i <= N; i++) {
            await iterateGraphFromObjectDFS(testResInitial[i - 1].hash, data => {
                switch (data.type) {
                    case HashLinkType.OBJ:
                        expectedObjHashes.add(data.hash);
                        break;
                    case HashLinkType.ID:
                        expectedIdHashes.add(data.hash);
                        break;
                    case HashLinkType.BLOB:
                        expectedBlobHashes.add(data.hash);
                        break;
                    case HashLinkType.CLOB:
                        expectedClobHashes.add(data.hash);
                        break;
                }
            });
        }

        expect(alice.obj.errors.length).to.equal(0);
        expect(bob.obj.errors.length).to.equal(0);

        for (const collection of [
            expectedObjHashes,
            expectedIdHashes,
            expectedBlobHashes,
            expectedClobHashes
        ]) {
            for await (const hash of collection) {
                expect(await sendToBob(FUNCTION.checkExistence, hash)).to.equal(true);
            }
        }

        // for await (const hash of expectedIdHashes) {
        //     if (!alice.obj.AtoBIdObjects.includes(hash)) {
        //         console.log(await getIdObject(hash));
        //     }
        // }

        expect(alice.obj.AtoBObjects.length).to.equal(expectedObjHashes.size);
        // o21111 is referenced as ID but also as an object, and when the object is created
        // first then the ID object is too, and then it already exists when the ID hash link is
        // reached
        // expect(alice.obj.AtoBIdObjects.length).to.equal(expectedIdHashes.size - (N + 5));
        expect(alice.obj.AtoBBlob.length).to.equal(expectedBlobHashes.size);
        expect(alice.obj.AtoBClob.length).to.equal(expectedClobHashes.size);

        expect(alice.obj.BtoAObjects.length).to.equal(0);
        expect(alice.obj.BtoAIdObjects.length).to.equal(0);
        expect(alice.obj.BtoABlob.length).to.equal(0);
        expect(alice.obj.BtoAClob.length).to.equal(0);

        expect(bob.obj.BtoAObjects.length).to.equal(expectedObjHashes.size);
        // o21111 is referenced as ID but also as an object, and when the object is created
        // first then the ID object is too, and then it already exists when the ID hash link is
        // reached
        // expect(bob.obj.BtoAIdObjects.length).to.equal(expectedIdHashes.size - (N + 5));
        expect(bob.obj.BtoABlob.length).to.equal(expectedBlobHashes.size);
        expect(bob.obj.BtoAClob.length).to.equal(expectedClobHashes.size);

        expect(bob.obj.AtoBObjects.length).to.equal(0);
        expect(bob.obj.AtoBIdObjects.length).to.equal(0);
        expect(bob.obj.AtoBBlob.length).to.equal(0);
        expect(bob.obj.AtoBClob.length).to.equal(0);

        // console.log('BOB', JSON.stringify(bob, errObjConverter, 4));
        // console.log('ALICE', JSON.stringify(alice, errObjConverter, 4));
    });

    it('should run a full sync with many objects (IdAccess)', async function test14() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(20000);

        const N = 2;

        const testResInitial: Array<VersionedObjectResult<OneTest$VersionedReferenceTest>> = [];

        for (let i = 1; i <= N; i++) {
            testResInitial.push(await createTestRoot('tree-root', i + 5));
        }

        await createAccess([
            {
                id: testResInitial[0].idHash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

        bobPromise.catch(e => MessageBus.send('error', 'BOB ERROR:', e));

        const alice = await startTestChum(
            Object.assign(defaultInitialChumObj, {
                connection: await createWsPromiObj()
            })
        ).promise;

        for (let i = 1; i < 1; i++) {
            expect(await sendToBob(FUNCTION.checkExistence, testResInitial[i].hash)).to.equal(true);
        }

        const bob = await bobPromise;

        expect(alice.obj.errors.length).to.equal(0);
        expect(bob.obj.errors.length).to.equal(0);

        // console.log('BOB', JSON.stringify(bob, errObjConverter, 4));
        // console.log('ALICE', JSON.stringify(alice, errObjConverter, 4));
    });

    it.skip('should run a full sync with many objects (keepRunning)', async function test14() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(20000);

        const testResInitial = await createTestRoot('tree-root', 1);

        await createAccess([
            {
                id: testResInitial.idHash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

        bobPromise.catch(e => MessageBus.send('error', 'BOB ERROR:', e));

        const alicePromise = startTestChum(
            Object.assign(defaultInitialChumObj, {
                connection: await createWsPromiObj(),
                keepRunning: true,
                maxNotificationDelay: 10
            })
        ).promise;

        await wait(500);

        for (let i = 1; i < 1; i++) {
            expect(await sendToBob(FUNCTION.checkExistence, testResInitial.hash)).to.equal(true);
        }

        const alice = await alicePromise;
        const bob = await bobPromise;

        expect(alice.obj.errors.length).to.equal(0);
        expect(bob.obj.errors.length).to.equal(0);

        // console.log('BOB', JSON.stringify(bob, errObjConverter, 4));
        // console.log('ALICE', JSON.stringify(alice, errObjConverter, 4));
    });

    it('should handle premature connection closing', async function test32() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const errors: string[] = [];
        MessageBus.on('error', (src, err) => {
            errors.push(src + ': ' + String(err));
        });

        // Start ongoing chum sync from bobs side
        const bobPromise = sendToBob(FUNCTION.onGoingChum);

        // In case there is a process-stopping error between bob-promise creation and the
        // "await" of that promise further down below
        bobPromise.catch(err => MessageBus.send('error', err));

        // ##################################################################################
        // Start full sync
        // ##################################################################################

        const connection = await createWsPromiObj();

        const alicePromise = startTestChum(
            Object.assign(
                defaultInitialChumObj,
                {
                    connection
                },
                {
                    keepRunning: true,
                    maxNotificationDelay: 10
                }
            )
        ).promise;

        // In case there is a process-stopping error between promise creation and the
        // "await" of that promise further down below
        alicePromise.catch(err => MessageBus.send('error', err));

        // ##################################################################################
        // Give the chum sync some time to finish the initial full sync
        // ##################################################################################

        await wait(1000);

        // ##################################################################################
        // Create objects and give access
        // ##################################################################################

        const testPersonObjResult = await createObj({
            $type$: 'Person',
            email: 'onGoingChumtestperson@mail.com'
        } as Person);

        await createAccess([
            {
                object: testPersonObjResult.hash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        // ##################################################################################
        // Do NOT allow any time to pass before closing the connection!
        // ##################################################################################

        connection.close();

        let bob: VersionedObjectResult<Chum>;
        let alice: VersionedObjectResult<Chum>;

        try {
            [bob, alice] = await Promise.all([bobPromise, alicePromise]);
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
            return;
        }

        if (alice.obj.errors.length > 0) {
            MessageBus.send('error', 'ALICE', JSON.stringify(alice.obj.errors, errObjConverter, 4));
        }

        if (bob.obj.errors.length > 0) {
            MessageBus.send('error', 'BOB', JSON.stringify(bob.obj.errors, errObjConverter, 4));
        }

        expect(
            alice.obj.errors.length,
            JSON.stringify(alice.obj.errors, errObjConverter, 4)
        ).to.equal(0);
        expect(bob.obj.errors.length, JSON.stringify(bob.obj.errors, errObjConverter, 4)).to.equal(
            0
        );

        // ##################################################################################
        // Bob should not have received the object yet
        // ##################################################################################

        const result1 = await sendToBob(FUNCTION.checkExistence, testPersonObjResult.hash);

        expect(result1).to.equal(false);

        // ##################################################################################
        // Wait a bit and see if there are any errors reported after the chum already ended
        // ##################################################################################

        await wait(1000);

        expect(errors.length, errors.join('\n')).to.equal(1);
        expect(errors[0]).to.includes('Chum exporter iterator FAILED to complete');
    });

    afterEach(async () => {
        MessageBus.send('log', 'TEST SETUP "AFTER EACH"');
        CommunicationServer.stop();
        await sendToBob(FUNCTION.deleteTestDB);
        await closeAndDeleteCurrentInstance();
    });

    after(async () => {
        MessageBus.send('log', 'END OF CHUM TESTS - Cleaning up');
        BobsProcess.disconnect();
    });
});
