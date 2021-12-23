/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens,
   @typescript-eslint/no-var-requires, @typescript-eslint/no-unsafe-call */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

import {expect} from 'chai';
import type {ChildProcess} from 'child_process';
import {fork} from 'child_process';
import {promises} from 'fs';

import type {ChumSyncOptions} from '../lib/chum-sync';
import {closeAndDeleteCurrentInstance} from '../lib/instance';
import {start} from '../lib/logger';
import {createMessageBus} from '../lib/message-bus';
import {load, requireModule} from '../lib/module-loader';
import type {Chum, CLOB, Person} from '../lib/recipes';
import type {VersionedObjectResult} from '../lib/storage';
import {
    createManyObjectsThroughPurePlan,
    createSingleObjectThroughImpurePlan,
    exists,
    VERSION_UPDATES
} from '../lib/storage';
import {SET_ACCESS_MODE} from '../lib/storage-base-common';
import {storeUTF8Clob} from '../lib/system/storage-base';
import {createFileWriteStream} from '../lib/system/storage-streams';
import type {AnyFunction} from '../lib/util/function';
import type {AnyObject} from '../lib/util/object';
import {wait} from '../lib/util/promise';
import type {SHA256IdHash} from '../lib/util/type-checks';
import {isObject} from '../lib/util/type-checks-basic';
import {CONFIGURATION, createObj, errObjConverter, FUNCTION} from './_chum-sync-common';
import {createWsPromiObj} from './_chum-test-create-ws';
import * as CommunicationServer from './_communication-server';
import {createCodeModule, init} from './_helpers';
import type {
    OneTest$BlobAttachment,
    OneTest$ClobAttachment,
    OneTest$Email
} from './_register-types';

// start({includeInstanceName: true, types: ['log', 'alert', 'error', 'debug']});
start({includeInstanceName: true, types: ['error']});

const MessageBus = createMessageBus('test:chum-sync-alice');

const readFile = promises.readFile;

describe('ChumSync Alice tests', () => {
    let defaultInitialChumObj: AnyObject;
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

                MessageBus.send('log', 'Reply from Bob: ' + JSON.stringify(msg));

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

        const [alice, bob] = await createManyObjectsThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            CONFIGURATION.alice.person,
            CONFIGURATION.bob.person
        );

        defaultInitialChumObj = {
            connection: undefined as any, // TO BE FILLED AT POINT OF USE
            chumName: 'MochaTest',
            localInstanceName: CONFIGURATION.alice.instance.name,
            remoteInstanceName: CONFIGURATION.bob.instance.name,
            keepRunning: false,
            maxNotificationDelay: 20
            // initialRequestRetryDelay?: number;
            // nrOfInitialRequestRetries?: number;
            // eventNotifier?: (data: object) => void;
        } as ChumSyncOptions;

        bobIdRef = bob.idHash;
        aliceIdRef = alice.idHash;
    });

    it('should run a full sync of no accessible objects', async function test12() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const bobPromise = sendToBob(FUNCTION.emptyChum);

        try {
            await createSingleObjectThroughImpurePlan(
                {module: '@one/chum-sync'},
                Object.assign(defaultInitialChumObj, {
                    connection: await createWsPromiObj(aliceIdRef, bobIdRef)
                })
            );
        } catch (err) {
            MessageBus.send('error', err);
            console.log(4);
            expect(false, err).to.be.true;
        }

        try {
            // console.log('BOB', JSON.stringify(
            await bobPromise;
            // , ChumSyncCommon.errObjConverter, 4));
        } catch (err) {
            console.log(2);
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }
    });

    it('should run a full sync of no accessible objects with delayed start of Bob', async function test13() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const bobPromise = wait(1000)
            .then(() => sendToBob(FUNCTION.emptyChum))
            .catch(err => MessageBus.send('error', err));

        try {
            await createSingleObjectThroughImpurePlan(
                {module: '@one/chum-sync'},
                Object.assign(defaultInitialChumObj, {
                    connection: await createWsPromiObj(aliceIdRef, bobIdRef)
                })
            );
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }

        try {
            // console.log('BOB', JSON.stringify(
            await bobPromise;
            // , ChumSyncCommon.errObjConverter, 4));
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }
    });

    it('should run a full sync with object access', async function test14() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const testRes = await createObj({
            $type$: 'Person',
            email: 'testperson@mail.com'
        } as Person);

        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
            {
                object: testRes.hash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

        bobPromise.catch(e => MessageBus.send('error', 'BOB ERROR:', e));

        const alice = await createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            Object.assign(defaultInitialChumObj, {
                connection: await createWsPromiObj(aliceIdRef, bobIdRef)
            })
        );

        // Tell bob to check for the testPersonObj it should have arrived after the chum sync
        const result = await sendToBob(FUNCTION.checkExistence, testRes.hash);

        expect(result).to.equal(true);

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

        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
            {
                id: testRes1.idHash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

        bobPromise.catch(e => MessageBus.send('error', 'BOB ERROR:', e));

        const alice = await createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            Object.assign(defaultInitialChumObj, {
                connection: await createWsPromiObj(aliceIdRef, bobIdRef)
            })
        );

        const result = await Promise.all([
            sendToBob(FUNCTION.checkExistence, testRes1.hash),
            sendToBob(FUNCTION.checkExistence, testRes2.hash),
            sendToBob(FUNCTION.checkExistence, testRes3.hash)
        ]);

        expect(result).to.deep.equal([true, true, true]);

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
        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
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

        const connection = await createWsPromiObj(aliceIdRef, bobIdRef);

        const alicePromise = createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            Object.assign(
                {},
                Object.assign(defaultInitialChumObj, {
                    connection
                }),
                {
                    keepRunning: true,
                    maxNotificationDelay: 20
                }
            )
        );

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
        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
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

        const connection = await createWsPromiObj(aliceIdRef, bobIdRef);

        const alicePromise = createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            Object.assign(
                {},
                Object.assign(defaultInitialChumObj, {
                    connection
                }),
                {
                    keepRunning: true,
                    maxNotificationDelay: 20
                }
            )
        );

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

        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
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

        // eslint-disable-next-line no-path-concat
        const blobBuffer = await readFile(__dirname + '/index.html');

        /**
         * This method (createFileWriteStream) should not be called directly except for
         * through the Plan, which wraps it to intercept the result (error or success)
         * to put it into the PlanEnd object logging the Plan's file-creating actions.
         */
        const rStream = createFileWriteStream();
        rStream.write(blobBuffer);

        const blobRes = await rStream.end();

        const blobAttachment = {
            $type$: 'OneTest$BlobAttachment',
            dataType: 'html',
            data: blobRes.hash
        } as OneTest$BlobAttachment;

        const blobAttachmentRes = await createObj(blobAttachment);

        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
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

        // eslint-disable-next-line no-path-concat
        const bigBlobBuffer = await readFile(__dirname + '/heic1501a.jpg');

        /**
         * This method (createFileWriteStream) should not be called directly except for
         * through the Plan, which wraps it to intercept the result (error or success)
         * to put it into the PlanEnd object logging the Plan's file-creating actions.
         */
        const bigBlobStream = createFileWriteStream();
        bigBlobStream.write(bigBlobBuffer);

        const bigBlobRes = await bigBlobStream.end();

        const bigBlobAttachment = {
            $type$: 'OneTest$BlobAttachment',
            dataType: 'image',
            data: bigBlobRes.hash
        } as OneTest$BlobAttachment;

        const bigBlobAttachmentRes = await createObj(bigBlobAttachment);

        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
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

        const connection = await createWsPromiObj(aliceIdRef, bobIdRef);

        const alicePromise = createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            Object.assign(
                {},
                Object.assign(defaultInitialChumObj, {
                    connection
                }),
                {
                    keepRunning: true,
                    maxNotificationDelay: 20
                }
            )
        );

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

    it('should handle premature connection closing', async function test32() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const errors: string[] = [];
        MessageBus.on('error', (src, err) => void errors.push(src + ': ' + String(err)));

        // Start ongoing chum sync from bobs side
        const bobPromise = sendToBob(FUNCTION.onGoingChum);

        // In case there is a process-stopping error between bob-promise creation and the
        // "await" of that promise further down below
        bobPromise.catch(err => MessageBus.send('error', err));

        // ##################################################################################
        // Start full sync
        // ##################################################################################

        const connection = await createWsPromiObj(aliceIdRef, bobIdRef);

        const alicePromise = createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            Object.assign(
                {},
                Object.assign(defaultInitialChumObj, {
                    connection
                }),
                {
                    keepRunning: true,
                    maxNotificationDelay: 20
                }
            )
        );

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

        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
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

        // Assign something default for Flow
        let bob: any = {obj: {errors: ['WRONG TURN']}};
        let alice = bob;

        try {
            [bob, alice] = await Promise.all([bobPromise, alicePromise]);
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }

        if (alice.obj.errors.length > 0) {
            MessageBus.send('error', 'ALICE', JSON.stringify(alice.obj.errors, errObjConverter, 4));
        }

        if (bob.obj.errors.length > 0) {
            MessageBus.send('error', 'BOB', JSON.stringify(bob.obj.errors, errObjConverter, 4));
        }

        expect(alice.obj.errors.length, alice.obj.errors).to.equal(0);
        expect(bob.obj.errors.length, bob.obj.errors).to.equal(0);

        // ##################################################################################
        // Bob should not have received the object yet
        // ##################################################################################

        const result1 = await sendToBob(FUNCTION.checkExistence, testPersonObjResult.hash);

        expect(result1).to.equal(false);

        // ##################################################################################
        // Wait a bit and see if there are any errors reported after the chum already ended
        // ##################################################################################

        await wait(1000);

        expect(errors.length, errors.join('\n')).to.equal(0);
    });

    it.skip('should send the module to bob, load it there and check some of the content', async function test34() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const fnName = 'someFunction';
        const code = `module.exports.${fnName} = msg => console.log(msg);`;
        const moduleName = 'ChumSyncAliceTest';
        const moduleRef = `@module/${moduleName}`;

        const moduleRes = await createCodeModule(moduleName, code);

        await load(moduleRef);

        const requiredModule = requireModule(moduleRef);

        expect(Object.prototype.hasOwnProperty.call(requiredModule, fnName)).to.be.true;

        // share it with bob
        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
            {
                object: moduleRes.hash,
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        // Run a chum sync
        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

        bobPromise.catch((e: any) => MessageBus.send('error', 'BOB ERROR:', e));

        const alice = await createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            Object.assign(defaultInitialChumObj, {
                connection: await createWsPromiObj(aliceIdRef, bobIdRef)
            })
        );

        await wait(500);

        // Tell bob to check for the module hash
        const existenceCheckResult = await sendToBob(FUNCTION.checkExistence, moduleRes.hash);
        expect(existenceCheckResult).to.equal(true);

        // Bob will try to load the module and test if it has the same function as the one we
        // sent
        const hasSameFunction = await sendToBob(FUNCTION.moduleTest, {
            moduleName: moduleRef,
            fnName
        });
        expect(hasSameFunction).to.be.true;

        try {
            const bob = await bobPromise;
            expect(alice.obj.errors.length).to.equal(0);
            expect(bob.obj.errors.length).to.equal(0);
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }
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
