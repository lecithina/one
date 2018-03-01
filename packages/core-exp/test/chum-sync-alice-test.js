// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

/*::
import type {
    ChumObj,
    PersonObj,
    AccessObj,
    IdReferenceObj,
    ReferenceObjUnion,
    VersionedCreationResultObj,
    VersionedReferenceObj
} from '../src/object-recipes';
import type {SetAccessMode, SetAccessParam, VersionedObjectCreation} from '../src/storage';

export type ProcessComRequest = {|
    type: number,
    id: number,
    data?: *
|};

export type ProcessComResponse = {|
    id: number,
    data?: *,
    error?: Error
|};
*/

const chai = require('chai');
const expect = chai.expect;
const fork = require('child_process').fork;
const FUNCTION = require('./_chum-sync-common.js').FUNCTION;

// Just requiring the module starts the server at it's default values so that it can run as a
// standalone script as well.
const CommunicationServer = require('../tools/communication-server');

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const MessageBus = require('../lib/message-bus.js').create('test:chum-sync-alice');
const PromiseHelpers = require('../lib/promise-helpers.js');
const Storage = require('../lib/storage.js');
const StorageAccess = require('../lib/storage-access.js');
const StorageHelpers = require('./_storage-helpers');
// const ObjectHelpers = require('../lib/object-helpers.js');

require('../lib/logger.js').start({includeInstanceName: true});

const grantAccess = async (
    object/*: ReferenceObjUnion*/,
    person/*: Array<IdReferenceObj>*/,
    group/*: Array<IdReferenceObj>*/,
    mode/*: SetAccessMode*/
) => {
    MessageBus.send('log', 'grantAccess ' + JSON.stringify(object));

    const accessArray/*: Array<SetAccessParam>*/ = [
        {
            object,
            person,
            group,
            mode
        }
    ];

    try {
        // const result/*: Array<VersionedObjectCreation<AccessObj>>*/ =
        return await Storage.createManyObjectsThroughPlan(
            {module: 'lib/access'},
            accessArray
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

const Conf = {
    testConnection: {
        host: '127.0.0.1',
        port: 8000
    },
    alice: {
        person: {
            type: 'Person',
            email: 'alice@mail.com',
            name: 'Alice',
            // SHA 256 of password!
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        },
        instance: {
            type: 'Instance',
            name: 'MainAlice'
        },
        initialDataObj: {
            email: 'alice@mail.com',
            instanceName: 'MainAlice',
            directory: 'Alice',
            createIfMissing: true
        }
    },
    bob: {
        person: {
            type: 'Person',
            email: 'bob@mail.com',
            name: 'Bob',
            // SHA 256 of password "hashedAndSaltedPassword"!
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        },
        instance: {
            type: 'Instance',
            name: 'MainBob'
        },
        initialDataObj: {
            email: 'bob@mail.com',
            instanceName: 'MainBob',
            directory: 'Bob',
            createIfMissing: true
        }
    }
};

describe('ChumSync Alice tests', () => {
    let defaultInitialChumObj;
    let BobsProcess;
    let bobIdRef/*: IdReferenceObj*/;

    const requests: Map<number, [Function, Function]> = new Map();
    let requestId: number = 0;

    const sendToBob = (type/*: number*/, data/*: **/)/*: Promise<*>*/ => {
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
        CommunicationServer.resetGroups();
        CommunicationServer.start();
        await sendToBob(FUNCTION.init)
        .catch(err => MessageBus.send('error', err));
    });

    before(async () => {
        MessageBus.send('log', 'TEST SETUP "BEFORE" (forks Bob)');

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

        BobsProcess.on('message', (msg/*: ProcessComResponse*/) => {
            MessageBus.send('log', 'onMessage Bob ' + JSON.stringify(msg));

            const [resolve, reject] = requests.get(msg.id) || [];

            if (typeof msg.error === 'object') {
                reject(msg.error);
            } else {
                resolve(msg.data);
            }

            requests.delete(msg.id);
        });

        await StorageHelpers.init(
            Conf.alice.initialDataObj.email,
            Conf.alice.initialDataObj.instanceName,
            Conf.alice.initialDataObj.directory
        );

        // need to store both users for the authentication to work
        const alicePersonCreationResult = await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            Conf.alice.person
        );

        const bobPersonCreationResult = await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            Conf.bob.person
        );

        defaultInitialChumObj = {
            commServerUrl: `ws://${Conf.testConnection.host}:${Conf.testConnection.port}`,
            commServerGroupName: `${Conf.alice.person.name}:${Conf.bob.person.name}`,
            chumName: 'MochaTest',
            localInstanceName: Conf.alice.instance.name,
            remoteInstanceName: Conf.bob.instance.name,
            personIdForAuthAtRemote: alicePersonCreationResult.idHash,
            secretForAuthAtRemote: Conf.alice.person.secret,
            getStopFunction: wsClose => wsClose,
            keepRunning: false
        };

        bobIdRef = {
            type: 'Reference',
            id: bobPersonCreationResult.idHash
        };
    });

    it('should run a full sync of no accessible objects', async () => {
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
            expect(false).to.be.true;
        }

        try {
            await bobPromise;
        } catch (err) {
            MessageBus.send('error', err);
            expect(false).to.be.true;
        }
    });

    it.skip(
        'should run a full sync of no accessible objects with delayed start of Bob',
        async () => {
            const bobPromise = PromiseHelpers.wait(1742)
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
                expect(false).to.be.true;
            }

            try {
                await bobPromise;
            } catch (err) {
                MessageBus.send('error', err);
                expect(false).to.be.true;
            }
        }
    );

    it.skip('should run a full sync', async () => {
        const testPersonObj/*: PersonObj*/ = {
            type: 'Person',
            email: 'testperson@mail.com',
            name: 'Tester',
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        };

        const person/*: Array<IdReferenceObj>*/ = [bobIdRef];
        const group/*: Array<IdReferenceObj>*/ = [bobIdRef];
        const mode/*: SetAccessMode*/ = StorageAccess.SET_ACCESS_MODE.REPLACE;

        // save testObj
        const testRes/*: VersionedObjectCreation<PersonObj>*/ = await
            Storage.createSingleObjectThroughPlan(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                },
                testPersonObj
            );

        // grant bob access
        await grantAccess(
            {
                type: 'Reference',
                hash: testRes.objHash,
                id: testRes.idHash
            },
            person,
            group,
            mode
        );

        // Start chum sync from bobs side
        const bobEmptyChumPromise = sendToBob(FUNCTION.emptyChum);

        // Start chum sync from our side
        // const syncResult/*: VersionedObjectCreation<ChumObj>*/ =
        await Storage.createSingleObjectThroughPlan(
            {module: 'lib/chum-sync'},
            defaultInitialChumObj,
            Conf.alice.instance.name,
            // Dummy: We want a new testPersonObj being written each time because a Chum
            // testPersonObj has an implicit dependency on the time when it is run.a
            Date.now()
        );

        // Define what we do on a message from bob.
        // const result = new Promise((resolve, reject) => {
        //     BobsProcess.on('message', data => {
        //         const bobMsg/*: ProcessCom*/ = data.message;
        //
        //         MessageBus.send('log', 'checkExistence result ' + JSON.stringify(bobMsg));
        //
        //         if (bobMsg.type === FUNCTION.checkExistence) {
        //             expect(bobMsg.data).to.equal(true);
        //             resolve();
        //         }
        //
        //     });
        // });

        // just to test bob: must succeed because the following testPersonObj was requested.
        // await sendToBob({type: FUNCTION.createObj, data: testPersonObj});

        // tell bob to check fore the testPersonObj it should have arrived after the chum sync
        const result = await sendToBob(FUNCTION.checkExistence, testRes.objHash);

        expect(result).to.equal(true);

        try {
            await bobEmptyChumPromise;
        } catch (err) {
            MessageBus.send('error', err);
            expect(false).to.be.true;
        }
    });

    it.skip(
        'should run a full sync and then remain connected and send new accessible objects',
        async () => {
            const ongoingTestPersonObj/*: PersonObj*/ = {
                type: 'Person',
                email: 'onGoingChumtestperson@mail.com',
                name: 'Tester',
                secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
            };

            const person/*: Array<IdReferenceObj>*/ = [bobIdRef];
            const group/*: Array<IdReferenceObj>*/ = [bobIdRef];
            const mode/*: SetAccessMode*/ = StorageAccess.SET_ACCESS_MODE.REPLACE;

            // save testObj
            const ongoingTestPersonObjRes: VersionedObjectCreation<PersonObj> = await Storage.createSingleObjectThroughPlan(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
                },
                ongoingTestPersonObj
            );

            // Start on going chum sync from bobs side
            const bobPromise = sendToBob(FUNCTION.onGoingChum);

            defaultInitialChumObj.keepRunning = true;

            // Start on going chum sync from alice side
            // const syncResult/*: VersionedObjectCreation<ChumObj>*/ =
            await Storage.createSingleObjectThroughPlan(
                {module: 'lib/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name,
                // Dummy: We want a new object being written each time because a Chum object has an
                // implicit dependency on the time when it is run.a
                Date.now()
            );

            // grant access after the first sync is finished
            await grantAccess(
                {
                    type: 'Reference',
                    hash: ongoingTestPersonObjRes.objHash,
                    id: ongoingTestPersonObjRes.idHash
                },
                person,
                group,
                mode
            );

            // Define what we do on a message from bob.
            // const result = new Promise((resolve, reject) => {
            //     BobsProcess.on('message', data => {
            //         const bobMsg/*: ProcessCom*/ = data.message;
            //
            //         if (bobMsg.type === FUNCTION.checkExistence) {
            //             expect(bobMsg.data).to.equal(true);
            //             resolve();
            //         }
            //
            //     });
            // });

            // give the chum sync 500ms to find and transfer the ongoingTestPersonObj
            const result = await sendToBob(FUNCTION.checkExistence, ongoingTestPersonObjRes.objHash);
            expect(result).to.equal(true);

            try {
                await bobPromise;
            } catch (err) {
                MessageBus.send('error', err);
                expect(false).to.be.true;
            }
        }
    );

    it.skip('should stop a chum', async function () {
        // eslint-disable-next-line no-invalid-this
        this.timeout(7000);

        // Start on going chum sync from bobs side
        const bobPromise = sendToBob(FUNCTION.onGoingChum);

        let stopChum;

        defaultInitialChumObj.keepRunning = true;

        defaultInitialChumObj.getStopFunction = closeFn => {
            stopChum = closeFn;
        };

        if (typeof stopChum !== 'function') {
            throw new Error('stopChum not a function');
        }

        // noinspection JSUnusedAssignment
        setTimeout(stopChum, 5000);

        // Start on going chum sync from alice side
        // const syncResult/*: VersionedObjectCreation<ChumObj>*/ =
        await Storage.createSingleObjectThroughPlan(
            {module: 'lib/chum-sync'},
            defaultInitialChumObj,
            Conf.alice.instance.name,
            // Dummy: We want a new object being written each time because a Chum object has an
            // implicit dependency on the time when it is run.a
            Date.now()
        );

        try {
            await bobPromise;
        } catch (err) {
            MessageBus.send('error', err);
            expect(false).to.be.true;
        }
    });

    after(async () => {
        MessageBus.send('log', 'END OF CHUM TESTS - Cleaning up');
        await sendToBob(FUNCTION.deleteTestDB);
        await StorageHelpers.deleteTestDB(Conf.alice.initialDataObj.directory);
        BobsProcess.disconnect();
        CommunicationServer.stop();
    });
});
