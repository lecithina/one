'use strict';

/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens, @typescript-eslint/no-var-requires */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

import * as chai from 'chai';

const expect = chai.expect;

import {ChildProcess, fork} from 'child_process';
import {AnyFunction, AnyObject, ChumObj, PersonObj, ReferenceToIdObj} from '../lib/core-types';
import {VersionedObjectResult} from '../lib/storage';

import {FUNCTION} from './_chum-sync-common';

// Just requiring the module starts the server at it's default values so that it can run as a
// standalone script as well.
import * as CommunicationServer from '../lib/tools/communication-server';

import * as CryptoHelpers from '../lib/system/crypto-helpers';
import {createMessageBus} from '../lib/message-bus';
import * as PromiseUtils from '../lib/util/promise';
import * as Storage from '../lib/storage';
import * as StorageBaseCommon from '../lib/storage-base-common';
import * as StorageBase from '../lib/system/storage-base';
import * as StorageStreams from '../lib/system/storage-streams';
import {OneTest$EmailObj} from './_register-types';
import * as StorageHelpers from './_storage-helpers';
// import * as ObjectUtils from '../lib/object';
// import * as Instance from '../lib/instance';
import {isObject} from '../lib/util/type-checks';
import * as ModuleLoader from '../lib/module-loader';

const SET_ACCESS_MODE = StorageBaseCommon.SET_ACCESS_MODE;

const MessageBus = createMessageBus('test:chum-sync-alice');

// require('../lib/logger.js').start({includeInstanceName: true, types: ['error', 'alert']});

import * as fs from 'fs';
import * as util from 'util';

const readFile = util.promisify(fs.readFile);

import {
    checkExistence,
    createObj,
    getConfiguration,
    grantAccess,
    errObjConverter
} from './_chum-sync-common';

let Conf: any;

describe('ChumSync Alice tests', () => {
    let defaultInitialChumObj: AnyObject;
    let BobsProcess: ChildProcess;
    let bobIdRef: ReferenceToIdObj;
    let aliceIdRef: ReferenceToIdObj;
    // let instance;

    const requests: Map<number, [Function, Function]> = new Map();
    let requestId = 0;

    function sendToBob (type: string, data?: any): any {
        return new Promise((resolve, reject) => {
            MessageBus.send(
                'log', 'sendToBob ' + type + (data === undefined ? '' : ', ' + JSON.stringify(data))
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

    beforeEach(async () => {
        MessageBus.send('log', 'TEST SETUP "BEFORE EACH"');

        CommunicationServer.stop();
        CommunicationServer.start({silent: true});

        try {
            await sendToBob(FUNCTION.init);
        } catch (err) {
            MessageBus.send('error', err);
        }

        // instance =
        await StorageHelpers.init(
            Conf.alice.initialDataObj.email,
            Conf.alice.initialDataObj.instanceName,
            Conf.alice.initialDataObj.directory
        );

        // need to store both users for the authentication to work
        const [alice, bob] = await Storage.createManyObjectsThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            Conf.alice.person,
            Conf.bob.person
        );

        defaultInitialChumObj = {
            commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
            commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
            chumName: 'MochaTest',
            localInstanceName: Conf.alice.instance.name,
            remoteInstanceName: Conf.bob.instance.name,
            personIdForAuthAtRemote: alice.idHash,
            secretForAuthAtRemote: Conf.alice.person.secret,
            getStopFunction: (wsClose: any) => wsClose,
            keepRunning: false,
            idObjectLatestOnly: false,
            maxNotificationDelay: 20
        } as const;

        bobIdRef = {
            type: 'ReferenceToId',
            idHash: bob.idHash
        };

        aliceIdRef = {
            type: 'ReferenceToId',
            idHash: alice.idHash
        };
    });

    before(async () => {
        MessageBus.send('log', 'TEST SETUP "BEFORE" (forks Bob)');

        Conf = await getConfiguration();

        BobsProcess = fork(
            './test/chum-sync-bob',
            undefined,
            {stdio: ['pipe', 'pipe', 'pipe', 'ipc']}
        );

        if (!isObject(BobsProcess.stdout)) {
            throw new Error('No stdout on Bob');
        }

        // get Bobs logs
        BobsProcess.stdout.on('data', data => {
            const buff = Buffer.from(data);
            // It already is console.log() output when we receive it, so just dump it to stdout
            process.stdout.write(buff.toString('utf8'));
            // If we used yet another console.log we'd have to remove the trailing newline.
            // console.log(buff.toString('utf8').replace(/\n$/, ''));
        });

        BobsProcess.on('message', (json: string): void => {
            const msg = JSON.parse(json);

            MessageBus.send('log', 'onMessage Bob ' + JSON.stringify(msg));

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
    });

    it('should run a full sync of no accessible objects', async function () {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const bobPromise = sendToBob(FUNCTION.emptyChum);

        try {
            await Storage.createSingleObjectThroughImpurePlan(
                {module: '@one/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name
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

    it(
        'should run a full sync of no accessible objects with delayed start of Bob',
        async function () {
            // eslint-disable-next-line no-invalid-this
            this.timeout(10000);

            const bobPromise = PromiseUtils.wait(1000)
            .then(() => sendToBob(FUNCTION.emptyChum))
            .catch(err => MessageBus.send('error', err));

            try {
                await Storage.createSingleObjectThroughImpurePlan(
                    {module: '@one/chum-sync'},
                    defaultInitialChumObj,
                    Conf.alice.instance.name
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
        }
    );

    it('should run a full sync with object access', async function () {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const testRes = await createObj({
            type: 'Person',
            email: 'testperson@mail.com',
            name: 'Tester',
            secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        }) as VersionedObjectResult<PersonObj>;

        await grantAccess({
            object: {
                type: 'Reference',
                hash: testRes.hash
            },
            person: [bobIdRef],
            group: [],
            mode: StorageBaseCommon.SET_ACCESS_MODE.REPLACE
        });

        const bobPromise: Promise<VersionedObjectResult<ChumObj>> = sendToBob(
            FUNCTION.emptyChum
        );

        bobPromise.catch(e => console.log('BOB:', e));

        const alice: VersionedObjectResult<ChumObj> =
            await Storage.createSingleObjectThroughImpurePlan(
                {module: '@one/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name
            );

        // tell bob to check fore the testPersonObj it should have arrived after the chum sync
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

    it('should run a full sync with id access', async function () {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const testRes = await createObj({
            type: 'Person',
            email: 'testperson@mail.com',
            name: 'Tester',
            secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        }) as VersionedObjectResult<PersonObj>;

        await grantAccess({
            id: {
                type: 'ReferenceToId',
                idHash: testRes.idHash
            },
            person: [bobIdRef],
            group: [],
            mode: StorageBaseCommon.SET_ACCESS_MODE.REPLACE
        });

        const bobPromise: Promise<VersionedObjectResult<ChumObj>> = sendToBob(
            FUNCTION.emptyChum
        );

        bobPromise.catch((e: any) => console.log('BOB:', e));

        const alice: VersionedObjectResult<ChumObj> =
            await Storage.createSingleObjectThroughImpurePlan(
                {module: '@one/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name
            );

        // tell bob to check fore the testPersonObj it should have arrived after the chum sync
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

    it(
        'should run a full sync and then remain connected and send new accessible objects',
        async function () {
            // eslint-disable-next-line no-invalid-this
            this.timeout(10000);

            let stopChum: AnyFunction | undefined;

            // ##################################################################################
            // Create initial objects on Alice (for the full sync. part)
            // ##################################################################################

            const testPersonObjResult = await createObj({
                type: 'Person',
                email: 'onGoingChumtestperson@mail.com',
                name: 'Tester',
                secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
            }) as VersionedObjectResult<PersonObj>;

            // Create new Access object for the person ID "Bob" is logged in on "Alice"
            // NOTE: ID hash link so that "new version" updates can be tested
            await grantAccess({
                id: {
                    type: 'ReferenceToId',
                    idHash: testPersonObjResult.idHash
                },
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            });

            // ##################################################################################
            // Create initial objects on Bob (for the full sync. part)
            // ##################################################################################

            const person1Result: VersionedObjectResult<PersonObj> = await sendToBob(
                FUNCTION.createObj, {type: 'Person', email: 'demo1@demo.org'}
            );
            expect(person1Result.status).to.equal('new');
            expect(person1Result.obj.type).to.equal('Person');

            // "OneTest$Email" is versioned (makes no sense but it's just for the tests) - create
            // one version now, one version later
            const email1Result: VersionedObjectResult<OneTest$EmailObj> = await sendToBob(
                FUNCTION.createObj,
                {
                    type: 'OneTest$Email',
                    messageID: '1-dummy-123.123@dummy.com',
                    from: [
                        {
                            type: 'ReferenceToId',
                            idHash: person1Result.idHash
                        }
                    ],
                    to: [
                        {
                            type: 'ReferenceToId',
                            idHash: person1Result.idHash
                        }
                    ],
                    cc: [],
                    date: 1438418318010,
                    subject: 'Nothing'
                }
            );
            expect(email1Result.status).to.equal('new');
            expect(email1Result.obj.type).to.equal('OneTest$Email');

            // Create new Access object for the person ID "Alice" is logged in on "Bob"
            // NOTE: ID hash link so that "new version" updates can be tested
            // GRANTS ACCESS TO THREE OBJECTS: OneTest$Email (direct), Person, Person (through
            // OneTest$Email) Type: Array<VersionedObjectResult<AccessObj>>
            await sendToBob(FUNCTION.grantAccess, {
                id: {
                    type: 'ReferenceToId',
                    idHash: email1Result.idHash
                },
                person: [aliceIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            });

            // ##################################################################################
            // START CHUMS on both Alice and Bob
            // ##################################################################################

            const alicePromise: Promise<VersionedObjectResult<ChumObj>> = Storage.createSingleObjectThroughImpurePlan(
                {module: '@one/chum-sync'},
                Object.assign(
                    {},
                    defaultInitialChumObj,
                    {
                        keepRunning: true,
                        getStopFunction: (closeFn: AnyFunction) => {
                            stopChum = closeFn;
                        },
                        idObjectsLatestOnly: false,
                        maxNotificationDelay: 20
                    }
                ),
                Conf.alice.instance.name
            );

            // In case there is a process-stopping error between promise creation and the
            // "await" of that promise further down below
            alicePromise.catch(e => console.log('ALICE:', e));

            const bobPromise: Promise<VersionedObjectResult<ChumObj>> = sendToBob(
                FUNCTION.onGoingChum
            );

            // In case there is a process-stopping error between bob-promise creation and the
            // "await" of that promise further down below
            bobPromise.catch((e: any) => console.log('BOB:', e));

            // ##################################################################################
            // Give the chum sync some time to find and transfer the testObj
            // ##################################################################################

            await PromiseUtils.wait(500);

            const result1: boolean = await sendToBob(
                FUNCTION.checkExistence, testPersonObjResult.hash
            );

            expect(result1).to.equal(true);

            // ##################################################################################
            // CREATE NEW VERSION ON ALICE
            // ##################################################################################

            // ACCESS ALREADY GRANTED TO ID HASH
            const altVersionObjRes = await createObj({
                type: 'Person',
                email: 'onGoingChumtestperson@mail.com',
                name: 'Alternative Name',
                secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
            }) as VersionedObjectResult<PersonObj>;

            // ##################################################################################
            // CREATE NEW OBJECTS ON BOB
            // ##################################################################################

            // NO ACCESS TO THIS OBJECT YET
            const person2Result: VersionedObjectResult<PersonObj> = await sendToBob(
                FUNCTION.createObj, {type: 'Person', email: 'other@gigi.org'}
            );
            expect(person2Result.status).to.equal('new');
            expect(person2Result.obj.type).to.equal('Person');

            // NO ACCESS TO THIS OBJECT YET
            const email2Result: VersionedObjectResult<OneTest$EmailObj> = await sendToBob(
                FUNCTION.createObj,
                {
                    type: 'OneTest$Email',
                    messageID: '2-dummy-123.123@dummy.com',
                    from: [
                        {type: 'ReferenceToId', idHash: person1Result.idHash}
                    ],
                    to: [
                        {type: 'ReferenceToId', idHash: person1Result.idHash},
                        {type: 'ReferenceToId', idHash: person2Result.idHash}
                    ],
                    cc: [],
                    date: 1438418318011,
                    subject: 'Zwei Anhänge'
                }
            );
            expect(email2Result.status).to.equal('new');
            expect(email2Result.obj.type).to.equal('OneTest$Email');

            // ##################################################################################
            // Give the chum sync some time to find and transfer the new objects
            // ##################################################################################

            await PromiseUtils.wait(500);

            // CHECK ON BOB

            const result2: boolean = await sendToBob(
                FUNCTION.checkExistence, altVersionObjRes.hash
            );

            expect(result2).to.equal(true);

            // CHECK ON ALICE

            const result3: boolean = await checkExistence(person2Result.hash);
            expect(result3).to.equal(false);

            const result4: boolean = await checkExistence(email2Result.hash);
            expect(result4).to.equal(false);

            // ##################################################################################
            // Give access to the Email and through it *indirectly* tp person2
            // ##################################################################################

            await sendToBob(
                FUNCTION.grantAccess, {
                    object: {
                        type: 'Reference',
                        hash: email2Result.hash
                    },
                    person: [bobIdRef, aliceIdRef],
                    group: [],
                    mode: SET_ACCESS_MODE.REPLACE
                }
            );

            // ##################################################################################
            // Give the chum sync some time to find and transfer the new objects
            // ##################################################################################

            await PromiseUtils.wait(500);

            // CHECK ON ALICE

            const result5: boolean = await checkExistence(person2Result.hash);
            expect(result5).to.equal(true);

            const result6: boolean = await checkExistence(email2Result.hash);
            expect(result6).to.equal(true);


            // ##################################################################################
            // THE END - Stop the synchronization
            // ##################################################################################

            if (stopChum === undefined) {
                throw new Error('No stopChum function');
            }

            stopChum();

            try {
                const [bob, alice] = await Promise.all([bobPromise, alicePromise]);

                if (alice.obj.errors.length > 0) {
                    console.log('ALICE ERRORS:');
                    alice.obj.errors.forEach((err: any) => console.log(err));
                }

                if (bob.obj.errors.length > 0) {
                    console.log('BOB ERRORS:');
                    bob.obj.errors.forEach((err: any) => console.log(err));
                }

                // console.log('BOB', JSON.stringify(bob, ChumSyncCommon.errObjConverter, 4));
                // console.log('ALICE', JSON.stringify(alice, ChumSyncCommon.errObjConverter, 4));

                expect(alice.obj.errors.length).to.equal(0);
                expect(bob.obj.errors.length).to.equal(0);
            } catch (err) {
                MessageBus.send('error', err);
                expect(false, err).to.be.true;
            }
        }
    );

    it(
        'should transfer blobs and clobs', async function () {
            // eslint-disable-next-line no-invalid-this
            this.timeout(10000);

            let stopChum: AnyFunction | undefined;

            // ##################################################################################
            // Create initial objects on Alice (for the full sync. part)
            // ##################################################################################

            const testPersonObjResult = await createObj({
                type: 'Person',
                email: 'onGoingChumtestperson@mail.com',
                name: 'Tester',
                secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
            }) as VersionedObjectResult<PersonObj>;

            // Create new Access object for the person ID "Bob" is logged in on "Alice"
            // NOTE: ID hash link so that "new version" updates can be tested
            await grantAccess({
                id: {
                    type: 'ReferenceToId',
                    idHash: testPersonObjResult.idHash
                },
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            });

            // ##################################################################################
            // Create initial objects on Bob (for the full sync. part)
            // ##################################################################################

            const person1Result: VersionedObjectResult<PersonObj> = await sendToBob(
                FUNCTION.createObj, {type: 'Person', email: 'demo1@demo.org'}
            );
            expect(person1Result.status).to.equal('new');
            expect(person1Result.obj.type).to.equal('Person');

            // ##################################################################################
            // START CHUMS on both Alice and Bob
            // ##################################################################################

            const alicePromise: Promise<VersionedObjectResult<ChumObj>> =
                Storage.createSingleObjectThroughImpurePlan(
                    {module: '@one/chum-sync'},
                    Object.assign(
                        {},
                        defaultInitialChumObj,
                        {
                            keepRunning: true,
                            getStopFunction: (closeFn: AnyFunction) => {
                                stopChum = closeFn;
                            },
                            idObjectsLatestOnly: false,
                            maxNotificationDelay: 20
                        }
                    ),
                    Conf.alice.instance.name
                );

            // In case there is a process-stopping error between promise creation and the
            // "await" of that promise further down below
            alicePromise.catch(console.log);

            const bobPromise: Promise<VersionedObjectResult<ChumObj>> = sendToBob(
                FUNCTION.onGoingChum
            );

            // In case there is a process-stopping error between bob-promise creation and the
            // "await" of that promise further down below
            bobPromise.catch(console.log);


            // ##################################################################################
            // Give the chum sync some time to find and transfer the testObj
            // ##################################################################################
            await PromiseUtils.wait(500);

            const result1: boolean = await sendToBob(
                FUNCTION.checkExistence, testPersonObjResult.hash
            );


            // ##################################################################################
            // CREATE CLOB
            // ##################################################################################

            // eslint-disable-next-line
            const clob = await readFile(__dirname + '/indexedbTest.html', 'utf8');
            const clobRes = await StorageBase.storeUTF8Clob(clob);

            const clobAttachmentRes = await createObj({
                type: 'OneTest$ClobAttachment',
                dataType: 'utf8',
                data: {
                    type: 'ReferenceToClob',
                    hash: clobRes.hash
                }
            });

            await grantAccess({
                object: {
                    type: 'Reference',
                    hash: clobAttachmentRes.hash
                },
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            });

            // ##################################################################################
            // CREATE BLOB
            // ##################################################################################

            // eslint-disable-next-line no-path-concat
            const blobBuffer = await readFile(__dirname + '/index.html');

            /**
             * This method (createFileWriteStream) should not be called directly except for
             * through the Plan, which wraps it to intercept the result (error or success)
             * to put it into the PlanEnd object logging the Plan's file-creating actions.
             */
            const rStream = StorageStreams.createFileWriteStream();
            rStream.write(blobBuffer);

            const blobRes = await rStream.end();

            const blobAttachment = {
                type: 'OneTest$BlobAttachment',
                dataType: 'html',
                data: {
                    type: 'ReferenceToBlob',
                    hash: blobRes.hash
                }
            };

            const blobAttachmentRes = await createObj(blobAttachment);

            await grantAccess({
                object: {
                    type: 'Reference',
                    hash: blobAttachmentRes.hash
                },
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            });

            // ##################################################################################
            // CREATE BIG (13.9MB) BLOB
            // ##################################################################################

            // eslint-disable-next-line no-path-concat
            const bigBlobBuffer = await readFile(__dirname + '/heic1501a.jpg');

            /**
             * This method (createFileWriteStream) should not be called directly except for
             * through the Plan, which wraps it to intercept the result (error or success)
             * to put it into the PlanEnd object logging the Plan's file-creating actions.
             */
            const bigBlobStream = StorageStreams.createFileWriteStream();
            bigBlobStream.write(bigBlobBuffer);

            const bigBlobRes = await bigBlobStream.end();

            const bigBlobAttachment = {
                type: 'OneTest$BlobAttachment',
                dataType: 'image',
                data: {
                    type: 'ReferenceToBlob',
                    hash: bigBlobRes.hash
                }
            };

            const bigBlobAttachmentRes = await createObj(bigBlobAttachment);

            await grantAccess({
                object: {
                    type: 'Reference',
                    hash: bigBlobAttachmentRes.hash
                },
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            });


            // ##################################################################################
            // Give the chum sync some time to find and transfer the altVersionObjRes
            // ##################################################################################
            await PromiseUtils.wait(1500);

            const result2: boolean = await sendToBob(
                FUNCTION.checkExistence, clobAttachmentRes.hash
            );

            const result3: boolean = await sendToBob(
                FUNCTION.checkExistence, blobAttachmentRes.hash
            );

            const result4: boolean = await sendToBob(
                FUNCTION.checkExistence, bigBlobAttachmentRes.hash
            );


            // ##################################################################################
            // THE END - Stop the synchronization
            // ##################################################################################

            if (stopChum === undefined) {
                throw new Error('No stopChum function');
            }

            stopChum();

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
        }
    );

    it(
        'should not transfer data without access',
        async function () {
            // eslint-disable-next-line no-invalid-this
            this.timeout(10000);

            // Start on going chum sync from bobs side
            const bobPromise = sendToBob(FUNCTION.onGoingChum);

            // In case there is a process-stopping error between bob-promise creation and the
            // "await" of that promise further down below
            bobPromise.catch(console.log);

            let stopChum: AnyFunction | undefined;

            const alicePromise = Storage.createSingleObjectThroughImpurePlan(
                {module: '@one/chum-sync'},
                Object.assign(
                    {},
                    defaultInitialChumObj,
                    {
                        keepRunning: true,
                        getStopFunction: (closeFn: AnyFunction) => {
                            stopChum = closeFn;
                        },
                        idObjectsLatestOnly: false,
                        maxNotificationDelay: 20
                    }
                ),
                Conf.alice.instance.name
            );

            // In case there is a process-stopping error between promise creation and the
            // "await" of that promise further down below
            alicePromise.catch(console.log);

            // ##################################################################################
            // Give the chum sync some time to finish the initial full sync
            // ##################################################################################
            await PromiseUtils.wait(1000);

            const testObjResult = await createObj({
                type: 'Person',
                email: 'onGoingChumtestperson@mail.com',
                name: 'Tester',
                secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
            }) as VersionedObjectResult<PersonObj>;

            // ##################################################################################
            // Give the chum sync some time to find and transfer the testObj which it shouldn't.
            // ##################################################################################
            await PromiseUtils.wait(1000);

            const result1 = await sendToBob(FUNCTION.checkExistence, testObjResult.hash);

            expect(result1).to.equal(false);

            // ##################################################################################
            // THE END - Stop the synchronization
            // ##################################################################################

            if (stopChum === undefined) {
                throw new Error('No stopChum function');
            }

            // noinspection JSUnusedAssignment
            stopChum();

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
        }
    );

    it(
        'should handle premature connection closing',
        async function () {
            // eslint-disable-next-line no-invalid-this
            this.timeout(10000);

            const errors: string[] = [];
            MessageBus.on('error', (src, err) => void errors.push(src + ': ' + String(err)));

            // Start on going chum sync from bobs side
            const bobPromise = sendToBob(FUNCTION.onGoingChum);

            // In case there is a process-stopping error between bob-promise creation and the
            // "await" of that promise further down below
            bobPromise.catch(console.log);

            // ##################################################################################
            // Start full sync
            // ##################################################################################

            let stopChum: AnyFunction | undefined;

            const alicePromise = Storage.createSingleObjectThroughImpurePlan(
                {module: '@one/chum-sync'},
                Object.assign(
                    {},
                    defaultInitialChumObj,
                    {
                        keepRunning: true,
                        getStopFunction: (closeFn: AnyFunction) => {
                            stopChum = closeFn;
                        },
                        idObjectsLatestOnly: false,
                        maxNotificationDelay: 20
                    }
                ),
                Conf.alice.instance.name
            );

            // In case there is a process-stopping error between promise creation and the
            // "await" of that promise further down below
            alicePromise.catch(console.log);

            // ##################################################################################
            // Give the chum sync some time to finish the initial full sync
            // ##################################################################################

            await PromiseUtils.wait(1000);

            // ##################################################################################
            // Create objects and give access
            // ##################################################################################

            const testPersonObjResult = await createObj({
                type: 'Person',
                email: 'onGoingChumtestperson@mail.com',
                name: 'Tester',
                secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
            }) as VersionedObjectResult<PersonObj>;

            await grantAccess({
                id: {
                    type: 'ReferenceToId',
                    idHash: testPersonObjResult.idHash
                },
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            });

            // ##################################################################################
            // Do NOT allow any time to pass before closing the connection!
            // ##################################################################################

            if (stopChum === undefined) {
                throw new Error('No stopChum function');
            }

            stopChum();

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
                console.log('ALICE', JSON.stringify(alice.obj.errors, errObjConverter, 4));
            }

            if (bob.obj.errors.length > 0) {
                console.log('BOB', JSON.stringify(bob.obj.errors, errObjConverter, 4));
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

            await PromiseUtils.wait(1000);

            expect(errors.length, errors.join('\n')).to.equal(0);
        }
    );

    it(
        'should send the module to bob, load it there and check some of the content',
        async function () {
            // eslint-disable-next-line no-invalid-this
            this.timeout(5000);

            // create module
            const fnName = 'someFunction';
            const code = `module.exports.${fnName} = msg => console.log(msg);`;
            const moduleName = 'test';
            const moduleRef = `@module/${moduleName}`;

            // store it and grant access
            const moduleRes = await Storage.createSingleObjectThroughImpurePlan(
                {module: '@one/module-importer'},
                {moduleName, code}
            );
            await grantAccess({
                id: {
                    type: 'ReferenceToId',
                    idHash: moduleRes.idHash
                },
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            });

            // load it
            await ModuleLoader.load(moduleRef);

            // retrieve it
            const requiredModule: any = ModuleLoader.requireModule(moduleRef);

            expect(requiredModule.hasOwnProperty(fnName)).to.be.true;

            // share it with bob
            await grantAccess({
                object: {
                    type: 'Reference',
                    hash: moduleRes.hash
                },
                person: [bobIdRef],
                group: [],
                mode: StorageBaseCommon.SET_ACCESS_MODE.REPLACE
            });

            // Run a chum sync
            const bobPromise: Promise<VersionedObjectResult<ChumObj>> = sendToBob(
                FUNCTION.emptyChum
            );

            bobPromise.catch((e: any) => console.log('BOB:', e));

            const alice: VersionedObjectResult<ChumObj> =
                await Storage.createSingleObjectThroughImpurePlan(
                    {module: '@one/chum-sync'},
                    defaultInitialChumObj,
                    Conf.alice.instance.name
                );

            // tell bob to check fore the module hash
            const result = await sendToBob(FUNCTION.checkExistence, moduleRes.hash);
            expect(result).to.equal(true);

            // bob will try to load the module and test if it has the same function as the send one.
            const hasSameFunction = await sendToBob(
                FUNCTION.moduleTest,
                {moduleName: moduleRef, fnName}
            );
            expect(hasSameFunction).to.be.true;

            try {
                const bob = await bobPromise;
                expect(alice.obj.errors.length).to.equal(0);
                expect(bob.obj.errors.length).to.equal(0);
            } catch (err) {
                MessageBus.send('error', err);
                expect(false, err).to.be.true;
            }

        }
    );

    after(async () => {
        MessageBus.send('log', 'END OF CHUM TESTS - Cleaning up');
        await sendToBob(FUNCTION.deleteTestDB);
        await StorageHelpers.deleteTestDB(Conf.alice.initialDataObj.directory);
        BobsProcess.disconnect();
        CommunicationServer.stop();
    });
});
