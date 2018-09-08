// @flow
'use strict';

/* eslint-disable no-console, arrow-parens, require-jsdoc */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

/*::
import type {
    AccessObj,
    ChumObj,
    ReferenceToIdObj,
    PersonObj,
    ReferenceObj
} from '../lib/core-types.js.flow';
import type {SetAccessMode, SetAccessParam, VersionedObjectCreation} from '../lib/storage.js.flow';

export type ProcessComRequest = {|
    type: number,
    id: number,
    data?: mixed
|};

export type ProcessComResponse = {|
    id: number,
    data?: mixed,
    error?: Error
|};
*/

const chai = require('chai');
const expect = chai.expect;
const fork = require('child_process').fork;

const FUNCTION = require('./_chum-sync-common.js').FUNCTION;

// Just requiring the module starts the server at it's default values so that it can run as a
// standalone script as well.
const CommunicationServer = require('../tools/communication-server.js');

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const MessageBus = require('../lib/message-bus.js').create('test:chum-sync-alice');
const PromiseUtils = require('../lib/util/promise.js');
const Storage = require('../lib/storage.js');
const StorageBaseCommon = require('../lib/storage-base-common.js');
const StorageBase = require('../lib/system/storage-base.js');
const StorageStreams = require('../lib/system/storage-streams.js');
const StorageHelpers = require('./_storage-helpers.js');
// const ObjectUtils = require('../lib/object.js');
const Instance = require('../lib/instance.js');

const SET_ACCESS_MODE = require('../lib/storage-base-common.js').SET_ACCESS_MODE;

// require('../lib/logger.js').start({includeInstanceName: true});

const fs = require('fs');
const util = require('util');
const readFile = util.promisify(fs.readFile);

const ChumSyncCommon = require('./_chum-sync-common.js');

let Conf;

const grantAccess = require('./_chum-sync-common.js').grantAccess;

describe('ChumSync Alice tests', () => {
    let defaultInitialChumObj;
    let BobsProcess;
    let bobIdRef/*: ReferenceToIdObj*/;
    let aliceIdRef/*: ReferenceToIdObj*/;
    let instance;

    const requests: Map<number, [Function, Function]> = new Map();
    let requestId: number = 0;

    const sendToBob = (type/*: string*/, data/*: mixed*/) => {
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
    };

    beforeEach(async () => {
        MessageBus.send('log', 'TEST SETUP "BEFORE EACH"');

        CommunicationServer.stop();
        CommunicationServer.start({silent: true});

        try {
            await sendToBob(FUNCTION.init);
        } catch (err) {
            MessageBus.send('error', err);
        }

        instance = await StorageHelpers.init(
            Conf.alice.initialDataObj.email,
            Conf.alice.initialDataObj.instanceName,
            Conf.alice.initialDataObj.directory
        );

        // need to store both users for the authentication to work
        const [alice, bob] = await Storage.createManyObjectsThroughPlan(
            {
                module: 'lib/identity',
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
            getStopFunction: wsClose => wsClose,
            keepRunning: false,
            idObjectLatestOnly: false,
            maxNotificationDelay: 20
        };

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

        Conf = await ChumSyncCommon.getConfiguration();

        BobsProcess = fork('./test/chum-sync-bob', {stdio: ['pipe', 'pipe', 'pipe', 'ipc']});
        // BobsProcess = fork('./test/chum-sync-bob', {stdio: ['pipe','inherit','inherit','ipc']});

        // get Bobs logs
        BobsProcess.stdout.on('data', data => {
            const buff = Buffer.from(data);
            // It already is console.log() output when we receive it, so just dump it to stdout
            process.stdout.write(buff.toString('utf8'));
            // If we used yet another console.log we'd have to remove the trailing newline.
            // console.log(buff.toString('utf8').replace(/\n$/, ''));
        });

        BobsProcess.on('message', (json/*: string*/) => {
            const msg/*: ProcessComResponse*/ = JSON.parse(json);

            MessageBus.send('log', 'onMessage Bob ' + JSON.stringify(msg));

            const [resolve, reject] = requests.get(msg.id) || [];

            if (typeof msg.error === 'object') {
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
            await Storage.createSingleObjectThroughPlan(
                {module: 'lib/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name,
                // Dummy: We want a new object being written each time because a Chum object
                // has an implicit dependency on the time when it is run.
                Date.now()
            );
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }

        try {
            const bob = await bobPromise;
            // console.log('BOB', JSON.stringify(bob, ChumSyncCommon.errObjConverter, 4));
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

            const bobPromise = PromiseUtils.wait(1742)
            .then(() => sendToBob(FUNCTION.emptyChum))
            .catch(err => MessageBus.send('error', err));

            try {
                await Storage.createSingleObjectThroughPlan(
                    {module: 'lib/chum-sync'},
                    defaultInitialChumObj,
                    Conf.alice.instance.name,
                    // Dummy: We want a new object being written each time because a Chum object
                    // has an implicit dependency on the time when it is run.
                    Date.now()
                );
            } catch (err) {
                MessageBus.send('error', err);
                expect(false, err).to.be.true;
            }

            try {
                const bob = await bobPromise;
                // console.log('BOB', JSON.stringify(bob, ChumSyncCommon.errObjConverter, 4));
            } catch (err) {
                MessageBus.send('error', err);
                expect(false, err).to.be.true;
            }
        }
    );

    it('should run a full sync', async function () {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const testPersonObj/*: PersonObj*/ = {
            type: 'Person',
            email: 'testperson@mail.com',
            name: 'Tester',
            secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        };

        // save testObj
        const testRes/*: VersionedObjectCreation<PersonObj>*/ =
            await Storage.createSingleObjectThroughPlan(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                },
                testPersonObj
            );

        // grant bob access
        await grantAccess({
            object: {
                type: 'Reference',
                hash: testRes.objHash
            },
            person: [bobIdRef],
            group: [],
            mode: StorageBaseCommon.SET_ACCESS_MODE.REPLACE
        });

        // Start chum sync from bobs side
        const bobEmptyChumPromise/*: Promise<VersionedObjectCreation<ChumObj>>*/ = sendToBob(
            FUNCTION.emptyChum
        );

        const alicePromise/*: Promise<VersionedObjectCreation<ChumObj>>*/ =
            await Storage.createSingleObjectThroughPlan(
                {module: 'lib/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name,
                // Dummy: We want a new testPersonObj being written each time because a Chum
                // testPersonObj has an implicit dependency on the time when it is run.a
                Date.now()
            );

        // tell bob to check fore the testPersonObj it should have arrived after the chum sync
        const result = await sendToBob(FUNCTION.checkExistence, testRes.objHash);

        try {
            const [bob, alice] = await Promise.all([bobEmptyChumPromise, alicePromise]);
            expect(alice.obj.errors.length).to.equal(0);
            expect(bob.obj.errors.length).to.equal(0);
            // console.log('BOB', JSON.stringify(bob, ChumSyncCommon.errObjConverter, 4));
            // console.log('ALICE', JSON.stringify(alice, ChumSyncCommon.errObjConverter, 4));
        } catch (err) {
            MessageBus.send('error', err);
            expect(false, err).to.be.true;
        }

        expect(result).to.equal(true);
    });

    it(
        'should run a full sync and then remain connected and send new accessible objects',
        async function () {
            // eslint-disable-next-line no-invalid-this
            this.timeout(10000);

            let stopChum/*: ?Function*/;

            // ##################################################################################
            // Create initial objects on Alice (for the full sync. part)
            // ##################################################################################

            const testPersonObjResult/*: VersionedObjectCreation<PersonObj>*/ = await
                Storage.createSingleObjectThroughPlan(
                    {
                        module: 'lib/identity',
                        versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                    },
                    {
                        type: 'Person',
                        email: 'onGoingChumtestperson@mail.com',
                        name: 'Tester',
                        secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
                    }
                );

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

            const person1Result/*: VersionedObjectCreation<PersonObj>*/ = await sendToBob(
                FUNCTION.createObj, {type: 'Person', email: 'demo1@demo.org'}
            );
            expect(person1Result.status).to.equal('new');
            expect(person1Result.obj.type).to.equal('Person');

            // "OneTest$Email" is versioned (makes no sense but it's just for the tests) - create one
            // version now, one version later
            const email1Result/*: VersionedObjectCreation<OneTest$EmailObj>*/ = await sendToBob(
                FUNCTION.createObj,
                {
                    type: 'OneTest$Email',
                    messageID: 'dummy-123.123@dummy.com',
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
            // GRANTS ACCESS TO THREE OBJECTS: OneTest$Email (direct), Person, Person (through OneTest$Email)
            // Type: Array<VersionedObjectCreation<AccessObj>>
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

            const alicePromise/*: Promise<VersionedObjectCreation<ChumObj>>*/ =
                Storage.createSingleObjectThroughPlan(
                    {module: 'lib/chum-sync'},
                    Object.assign(
                        {},
                        defaultInitialChumObj,
                        {
                            keepRunning: true,
                            getStopFunction: closeFn => {
                                stopChum = closeFn;
                            },
                            idObjectsLatestOnly: false,
                            maxNotificationDelay: 20
                        }
                    ),
                    Conf.alice.instance.name,
                    // Dummy: We want a new object being written each time because a Chum object
                    // has an implicit dependency on the time when it is run.a
                    Date.now()
                );

            // In case there is a process-stopping error between promise creation and the
            // "await" of that promise further down below
            alicePromise.catch(console.log);

            const bobPromise/*: Promise<VersionedObjectCreation<ChumObj>>*/ = sendToBob(
                FUNCTION.onGoingChum
            );

            // In case there is a process-stopping error between bob-promise creation and the
            // "await" of that promise further down below
            bobPromise.catch(console.log);


            // ##################################################################################
            // Give the chum sync some time to find and transfer the testObj
            // ##################################################################################
            await PromiseUtils.wait(1000);

            const result1/*: boolean*/ = await sendToBob(
                FUNCTION.checkExistence, testPersonObjResult.objHash
            );


            // ##################################################################################
            // CREATE NEW VERSION ON ALICE
            // ##################################################################################

            const altVersionObjRes/*: VersionedObjectCreation<PersonObj>*/ = await
                Storage.createSingleObjectThroughPlan(
                    {
                        module: 'lib/identity',
                        versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                    },
                    {
                        type: 'Person',
                        email: 'onGoingChumtestperson@mail.com',
                        name: 'Alternative Name',
                        secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
                    }
                );

            // ##################################################################################
            // CREATE NEW VERSION ON BOB
            // ##################################################################################

            // New Person object for new OneTest$Email object version
            const person2Result/*: VersionedObjectCreation<PersonObj>*/ = await sendToBob(
                FUNCTION.createObj, {type: 'Person', email: 'other@gigi.org'}
            );
            expect(person2Result.status).to.equal('new');
            expect(person2Result.obj.type).to.equal('Person');

            const email2Result/*: VersionedObjectCreation<OneTest$EmailObj>*/ = await sendToBob(
                FUNCTION.createObj,
                {
                    type: 'OneTest$Email',
                    messageID: 'dummy-123.123@dummy.com',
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

            // ##################################################################################
            // Give the chum sync some time to find and transfer the altVersionObjRes
            // ##################################################################################
            await PromiseUtils.wait(1000);

            const result2/*: boolean*/ = await sendToBob(
                FUNCTION.checkExistence, altVersionObjRes.objHash
            );
            const result3/*: boolean*/ = await sendToBob(
                FUNCTION.checkExistence, email2Result.objHash
            );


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

                if (alice.obj.errors.length > 0) {
                    console.log('ALICE ERRORS:');
                    alice.obj.errors.forEach(err => console.log(err));
                }

                if (bob.obj.errors.length > 0) {
                    console.log('BOB ERRORS:');
                    bob.obj.errors.forEach(err => console.log(err));
                }

                // console.log('BOB', JSON.stringify(bob, ChumSyncCommon.errObjConverter, 4));
                // console.log('ALICE', JSON.stringify(alice, ChumSyncCommon.errObjConverter, 4));

                expect(alice.obj.errors.length).to.equal(0);
                expect(bob.obj.errors.length).to.equal(0);
            } catch (err) {
                MessageBus.send('error', err);
                expect(false, err).to.be.true;
            }

            expect(result1).to.equal(true);
            expect(result2).to.equal(true);
            expect(result3).to.equal(true);
        }
    );

    it(
        'should transfer blobs and clobs', async function () {
            // eslint-disable-next-line no-invalid-this
            this.timeout(10000);

            let stopChum/*: ?Function*/;

            // ##################################################################################
            // Create initial objects on Alice (for the full sync. part)
            // ##################################################################################

            const testPersonObjResult/*: VersionedObjectCreation<PersonObj>*/ = await
                Storage.createSingleObjectThroughPlan(
                    {
                        module: 'lib/identity',
                        versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                    },
                    {
                        type: 'Person',
                        email: 'onGoingChumtestperson@mail.com',
                        name: 'Tester',
                        secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
                    }
                );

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

            const person1Result/*: VersionedObjectCreation<PersonObj>*/ = await sendToBob(
                FUNCTION.createObj, {type: 'Person', email: 'demo1@demo.org'}
            );
            expect(person1Result.status).to.equal('new');
            expect(person1Result.obj.type).to.equal('Person');

            // ##################################################################################
            // START CHUMS on both Alice and Bob
            // ##################################################################################

            const alicePromise/*: Promise<VersionedObjectCreation<ChumObj>>*/ =
                Storage.createSingleObjectThroughPlan(
                    {module: 'lib/chum-sync'},
                    Object.assign(
                        {},
                        defaultInitialChumObj,
                        {
                            keepRunning: true,
                            getStopFunction: closeFn => {
                                stopChum = closeFn;
                            },
                            idObjectsLatestOnly: false,
                            maxNotificationDelay: 20
                        }
                    ),
                    Conf.alice.instance.name,
                    // Dummy: We want a new object being written each time because a Chum object
                    // has an implicit dependency on the time when it is run.a
                    Date.now()
                );

            // In case there is a process-stopping error between promise creation and the
            // "await" of that promise further down below
            alicePromise.catch(console.log);

            const bobPromise/*: Promise<VersionedObjectCreation<ChumObj>>*/ = sendToBob(
                FUNCTION.onGoingChum
            );

            // In case there is a process-stopping error between bob-promise creation and the
            // "await" of that promise further down below
            bobPromise.catch(console.log);


            // ##################################################################################
            // Give the chum sync some time to find and transfer the testObj
            // ##################################################################################
            await PromiseUtils.wait(1000);

            const result1/*: boolean*/ = await sendToBob(
                FUNCTION.checkExistence, testPersonObjResult.objHash
            );


            // ##################################################################################
            // CREATE CLOB
            // ##################################################################################

            // eslint-disable-next-line
            const clob/*: string*/ = await readFile(__dirname + '/indexedbTest.html', 'utf8');
            const clobRes = await StorageBase.storeUTF8Clob(clob);

            const clobAttachment = {
                type: 'OneTest$ClobAttachment',
                dataType: 'utf8',
                data: clobRes.objHash
            };

            const clobAttachmentRes = await Storage.createSingleObjectThroughPlan(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                },
                clobAttachment
            );

            await grantAccess({
                object: {
                    type: 'Reference',
                    hash: clobAttachmentRes.objHash
                },
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            });

            // ##################################################################################
            // CREATE BLOB
            // ##################################################################################

            // ArrayBuffer is a lie it's a normal Buffer but then Flow is happy and it
            // works anyway xD
            // eslint-disable-next-line
            const blobBuffer/*: ArrayBuffer*/ = await readFile(__dirname + '/index.html');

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
                data: blobRes.objHash
            };

            const blobAttachmentRes = await Storage.createSingleObjectThroughPlan(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                },
                blobAttachment
            );

            await grantAccess({
                object: {
                    type: 'Reference',
                    hash: blobAttachmentRes.objHash
                },
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            });

            // ##################################################################################
            // CREATE BIG (13.9MB) BLOB
            // ##################################################################################

            // ArrayBuffer is a lie it's a normal Buffer but then Flow is happy and it
            // works anyway xD
            // eslint-disable-next-line
            const bigBlobBuffer/*: ArrayBuffer*/ = await readFile(__dirname + '/heic1501a.jpg');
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
                data: bigBlobRes.objHash
            };

            const bigBlobAttachmentRes = await Storage.createSingleObjectThroughPlan(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                },
                bigBlobAttachment
            );

            await grantAccess({
                object: {
                    type: 'Reference',
                    hash: bigBlobAttachmentRes.objHash
                },
                person: [bobIdRef],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            });


            // ##################################################################################
            // Give the chum sync some time to find and transfer the altVersionObjRes
            // ##################################################################################
            await PromiseUtils.wait(5000);

            const result2/*: boolean*/ = await sendToBob(
                FUNCTION.checkExistence, clobAttachmentRes.objHash
            );

            const result3/*: boolean*/ = await sendToBob(
                FUNCTION.checkExistence, blobAttachmentRes.objHash
            );

            const result4/*: boolean*/ = await sendToBob(
                FUNCTION.checkExistence, bigBlobAttachmentRes.objHash
            );


            // ##################################################################################
            // THE END - Stop the synchronization
            // ##################################################################################

            if (stopChum === undefined) {
                throw new Error('No stopChum function');
            }

            // noinspection JSUnusedAssignment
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
                'Alice: ' + alice.obj.errors.map(o => o.message).join('\n')
            ).to.equal(0);
            expect(
                bob.obj.errors.length,
                'Bob: ' + bob.obj.errors.map(o => o.message).join('\n')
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

            let stopChum/*: ?Function*/;

            const alicePromise = Storage.createSingleObjectThroughPlan(
                {module: 'lib/chum-sync'},
                Object.assign(
                    {},
                    defaultInitialChumObj,
                    {
                        keepRunning: true,
                        getStopFunction: closeFn => {
                            stopChum = closeFn;
                        },
                        idObjectsLatestOnly: false,
                        maxNotificationDelay: 20
                    }
                ),
                Conf.alice.instance.name,
                // Dummy: We want a new object being written each time because a Chum object has an
                // implicit dependency on the time when it is run.a
                Date.now()
            );

            // In case there is a process-stopping error between promise creation and the
            // "await" of that promise further down below
            alicePromise.catch(console.log);

            // ##################################################################################
            // Give the chum sync some time to finish the initial full sync
            // ##################################################################################
            await PromiseUtils.wait(1000);

            // Write any object to Storage
            const testObjResult/*: VersionedObjectCreation<PersonObj>*/ = await
                Storage.createSingleObjectThroughPlan(
                    {
                        module: 'lib/identity',
                        versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                    },
                    {
                        type: 'Person',
                        email: 'onGoingChumtestperson@mail.com',
                        name: 'Tester',
                        secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
                    }
                );

            // ##################################################################################
            // Give the chum sync some time to find and transfer the testObj which it shouldn't.
            // ##################################################################################
            await PromiseUtils.wait(1000);

            const result1 = await sendToBob(FUNCTION.checkExistence, testObjResult.objHash);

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

            expect(result1).to.equal(false);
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
