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
    IdReferenceObj,
    PersonObj,
    ReferenceObjUnion,
    VersionedReferenceObj
} from '../src/object-recipes';
import type {SetAccessMode, SetAccessParam, VersionedObjectCreation} from '../src/storage';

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

const MessageBus = require('../lib/message-bus.js').create('test:chum-sync-alice');
const PromiseHelpers = require('../lib/promise-helpers.js');
const Storage = require('../lib/storage.js');
const StorageBaseCommon = require('../lib/storage-base-common.js');
const StorageHelpers = require('./_storage-helpers.js');
const TypeChecks = require('../lib/type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isObject = TypeChecks.isObject;

// require('../lib/logger.js').start({includeInstanceName: true});

const ChumSyncCommon = require('./_chum-sync-common.js');

let Conf;

const grantAccess = require('./_chum-sync-common.js').grantAccess;

describe('Storage and Chum performance test', () => {
    let defaultInitialChumObj;
    let BobsProcess;
    let bobIdRef/*: IdReferenceObj*/;
    // let aliceIdRef/*: IdReferenceObj*/;

    const requests: Map<number, [Function, Function]> = new Map();
    let requestId: number = 0;
    const iterations = 100;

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

        await StorageHelpers.init(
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
            type: 'Reference',
            id: bob.idHash
        };

        // aliceIdRef = {
        //     type: 'Reference',
        //     id: alice.idHash
        // };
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

    it('check objects storage time', async () => {

        const promises = [];
        const start2 = Date.now();

        for (let i = 0; i < iterations; i++) {
            const data = {
                type: 'TestVersioned',
                start: i,
                date: Date.now(),
                value: Math.floor(Math.random() * 21) - 10  // [-10, 10]
            };
            promises.push(
                Storage.createSingleObjectThroughPlan(
                    {
                        module: 'lib/identity',
                        versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                    },
                    data
                )
            );
        }
        await Promise.all(promises);

        const stop2 = Date.now();
        console.log(`Storag time for ${iterations} objects: ${stop2 - start2}ms`);

        /**
         * ### reluts from 2018/05/31 ###
         * # 100 objects take between 100-140ms
         */

    });

    it('check objects storage + access time', async function () {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const promises = [];
        const start2 = Date.now();

        for (let i = 0; i < iterations; i++) {
            const data = {
                type: 'TestVersioned',
                start: i,
                date: Date.now(),
                value: Math.floor(Math.random() * 21) - 10  // [-10, 10]
            };
            promises.push(
                Storage.createSingleObjectThroughPlan(
                    {
                        module: 'lib/identity',
                        versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                    },
                    data
                ).then(res => {
                    grantAccess({
                        object: {
                            type: 'Reference',
                            hash: res.objHash,
                            id: res.idHash
                        },
                        person: [bobIdRef],
                        group: [],
                        mode: StorageBaseCommon.SET_ACCESS_MODE.REPLACE
                    });
                })
            );
        }
        await Promise.all(promises);

        const stop2 = Date.now();
        console.log(`Store & access time for ${iterations} objects: ${stop2 - start2}ms`);

        await PromiseHelpers.wait(4000);

        /**
         * ### reluts from 2018/05/31 ###
         * # 100 objects take between 170-200ms
         */

    });

    it(
        'check objects storage + access + chum time',
        async function () {
            // eslint-disable-next-line no-invalid-this
            this.timeout(100000);

            let stopChum/*: ?Function*/;
            const promises = [];
            let lastObj = null;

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

            sendToBob(
                FUNCTION.performanceInfo,
                iterations
            );

            const bobPromise/*: Promise<VersionedObjectCreation<ChumObj>>*/ = sendToBob(
                FUNCTION.onGoingChum
            );

            // In case there is a process-stopping error between bob-promise creation and the
            // "await" of that promise further down below
            bobPromise.catch(console.log);

            // ##################################################################################
            // Create initial objects on Alice
            // ##################################################################################


            for (let i = 0; i < iterations; i++) {
                const data = {
                    type: 'TestVersioned',
                    start: i,
                    date: Date.now(),
                    value: Math.floor(Math.random() * 21) - 10  // [-10, 10]
                };


                promises.push(
                    Storage.createSingleObjectThroughPlan(
                        {
                            module: 'lib/identity',
                            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                        },
                        data
                    )
                    .then(res => {
                        if (i === iterations - 1) {
                            lastObj = res;
                        }

                        return grantAccess({
                            object: {
                                type: 'Reference',
                                hash: res.objHash,
                                id: res.idHash
                            },
                            person: [bobIdRef],
                            group: [],
                            mode: StorageBaseCommon.SET_ACCESS_MODE.REPLACE
                        });
                    })
                );
            }


            // ##################################################################################
            // Give the chum sync some time to find and transfer them
            // ##################################################################################
            await PromiseHelpers.wait(iterations * 5);

            if (!isObject(lastObj)) {
                throw new Error('lastObj is not an object');
            }

            const result/*: boolean*/ = await sendToBob(
                FUNCTION.checkExistence, lastObj.objHash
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
                expect(alice.obj.errors.length).to.equal(0);
                expect(bob.obj.errors.length).to.equal(0);
                console.log('BOB', JSON.stringify(bob, ChumSyncCommon.errObjConverter, 4));
                console.log('ALICE', JSON.stringify(alice, ChumSyncCommon.errObjConverter, 4));
            } catch (err) {
                MessageBus.send('error', err);
                expect(false, err).to.be.true;
            }

            expect(result).to.equal(true);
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
