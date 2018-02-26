// @flow
'use strict';

/* eslint-disable no-console */

/**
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
    SHA256Hash,
    VersionedReferenceObj
} from '../src/object-recipes';
import type {SetAccessMode, SetAccessParam, VersionedObjectCreation} from '../src/storage';

type ProcessCom = {|
    type: number,
    data: string
|};
*/

const chai = require('chai');
const expect = chai.expect;
const fork = require('child_process').fork;
const FUNCTION = require('./chum-sync-bob').FUNCTION;

// Just requiring the module starts the server at it's default values so that it can run as a
// standalone script as well.
const CommunicationServer = require('../tools/communication-server');

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const Storage = require('../lib/storage.js');
const StorageAccess = require('../lib/storage-access.js');
const StorageHelpers = require('./_storage-helpers');
const ObjectHelpers = require('../lib/object-helpers.js');
// const logger = require('../lib/logger.js').start();

const grantAccess = async (
    object/*: ReferenceObjUnion*/,
    person/*: Array<IdReferenceObj>*/,
    group/*: Array<IdReferenceObj>*/,
    mode/*: SetAccessMode*/
) => {
    const accessArray/*: Array<SetAccessParam>*/ = [
        {
            object,
            person,
            group,
            mode
        }
    ];

    const result/*: Array<VersionedObjectCreation<AccessObj>>*/ =
        await Storage.createManyObjectsThroughPlan(
            {module: 'lib/access'},
            accessArray
        );

    return result;
};

/**
 * Takes any VersionedObjectCreation object and returns a VersionedReferenceObj.
 * @param object
 * @returns {VersionedReferenceObj}
 */
 function createVersionedReference (object: VersionedObjectCreation<any>): VersionedReferenceObj {
    const {objHash, idHash} = object;

    const ref: VersionedReferenceObj = {
        type: 'Reference',
        hash: objHash,
        id: idHash
    };

    return ref;
}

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
    let BobsProcces;
    let bobIdRef/*: IdReferenceObj*/;

    const sendToBob = (msg/*: ProcessCom*/)/*: Promise<*>*/ => {
        return new Promise((resolve, reject) => {
            if (msg.data !== undefined && typeof msg.type === 'number') {
                BobsProcces.send({message: msg});
                setTimeout(() => {
                    resolve();
                }, 250);
            } else {
                reject(Error('Wrong msg strukture'));
            }
        });
    };

    beforeEach(() => {
        CommunicationServer.stop();
        CommunicationServer.resetGroups();
        CommunicationServer.start();
    });

    before(async () => {

        BobsProcces = fork('./test/chum-sync-bob', {stdio: ['pipe', 'pipe', 'pipe', 'ipc']});

        // get Bobs console.logs
        BobsProcces.stdout.on('data', data => {
            const buff = Buffer.from(data);
            console.log('Bob: ' + buff.toString('utf8'));
        });
        await StorageHelpers.init(
            Conf.alice.initialDataObj.email,
            Conf.alice.initialDataObj.instanceName,
            Conf.alice.initialDataObj.directory
        );

        // need to store both users for the authentication to work
        await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            Conf.alice.person
        );

        await Storage.createSingleObjectThroughPlan(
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
            personIdForAuthAtRemote: ObjectHelpers.calculateIdHashOfObj(Conf.alice.person),
            secretForAuthAtRemote: Conf.alice.person.secret,
            getStopFunction: wsClose => {
                return wsClose;
            },
            keepRunning: false
        };

        bobIdRef = {
            type: 'Reference',
            // $FlowIssue Opaque type aliases test fails.
            id: ObjectHelpers.calculateIdHashOfObj(Conf.bob.person)
        };
    });

    it('Empty full sync', async () => {

        sendToBob({type: FUNCTION.emptyChum, data: ''});

        const syncResult/*: VersionedObjectCreation<ChumObj>*/ = await
            Storage.createSingleObjectThroughPlan(
                {module: 'lib/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name,
                // Dummy: We want a new object being written each time because a Chum object has an
                // implicit dependency on the time when it is run.
                Date.now()
            );

    });

    it('Delayed start of Bob', async () => {
        setTimeout(() => {
            sendToBob({type: FUNCTION.emptyChum, data: ''});
        }, 1742);

        const syncResult/*: VersionedObjectCreation<ChumObj>*/ = await
            Storage.createSingleObjectThroughPlan(
                {module: 'lib/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name,
                // Dummy: We want a new object being written each time because a Chum object has an
                // implicit dependency on the time when it is run.
                Date.now()
            );
    });

    it('One accessible Object full sync', async () => {
        const testPersonObj/*: PersonObj*/ = {
            type: 'Person',
            email: 'testperson@mail.com',
            name: 'Tester',
            // $FlowIssue Opaque type aliases test fails.
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        };
        const person/*: Array<IdReferenceObj>*/ = [bobIdRef];
        const group/*: Array<IdReferenceObj>*/ = [bobIdRef];
        const mode/*: SetAccessMode*/ = StorageAccess.SET_ACCESS_MODE.REPLACE;
        // $FlowIssue Opaque type aliases test fails.
        const idHash/* SHA256Hash*/ = ObjectHelpers.calculateIdHashOfObj(testPersonObj);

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
        await grantAccess(await createVersionedReference(testRes), person, group, mode);

        // Start chum sync from bobs side
        sendToBob({type: FUNCTION.emptyChum, data: ''});

        // Start chum sync from our side
        const syncResult/*: VersionedObjectCreation<ChumObj>*/ = await
         Storage.createSingleObjectThroughPlan(
            {module: 'lib/chum-sync'},
            defaultInitialChumObj,
            Conf.alice.instance.name,
            // Dummy: We want a new testPersonObj being written each time because a Chum testPersonObj has an
            // implicit dependency on the time when it is run.a
            Date.now()
        );

        // Define what we do on a message from bob.
        const result = new Promise((resolve, reject) => {
            BobsProcces.on('message', data => {
                const bobMsg/*: ProcessCom*/ = data.message;

                if (bobMsg.type === FUNCTION.checkExsistence) {
                    expect(bobMsg.data).to.equal(true);
                    resolve();
                }

            });
        });

        // just to test bob: must succeed because the following testPersonObj was requested.
        // await sendToBob({type: FUNCTION.createObj, data: testPersonObj});

        // tell bob to check fore the testPersonObj it should have arived after the chum sync
        await sendToBob({type: FUNCTION.checkExsistence, data: idHash});

        return result;
    });

    it('One accessible Object on going chum', async () => {
        const ongoingTestPersonObj/*: PersonObj*/ = {
            type: 'Person',
            email: 'onGoingChumtestperson@mail.com',
            name: 'Tester',
            // $FlowIssue Opaque type aliases test fails.
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        };
        const person/*: Array<IdReferenceObj>*/ = [bobIdRef];
        const group/*: Array<IdReferenceObj>*/ = [bobIdRef];
        const mode/*: SetAccessMode*/ = StorageAccess.SET_ACCESS_MODE.REPLACE;
        // $FlowIssue Opaque type aliases test fails.
        const idHash/*: SHA256Hash*/ = ObjectHelpers.calculateIdHashOfObj(ongoingTestPersonObj);

        // save testObj
        const ongoingTestPersonObjRes: VersionedObjectCreation<PersonObj> = await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            ongoingTestPersonObj
        );

        // Start on going chum sync from bobs side
        sendToBob({type: FUNCTION.onGoingChum, data: ''});

        defaultInitialChumObj.keepRunning = true;

        // Start on going chum sync from alice side
        const syncResult/*: VersionedObjectCreation<ChumObj>*/ = await
         Storage.createSingleObjectThroughPlan(
            {module: 'lib/chum-sync'},
            defaultInitialChumObj,
            Conf.alice.instance.name,
            // Dummy: We want a new object being written each time because a Chum object has an
            // implicit dependency on the time when it is run.a
            Date.now()
        );

        // grant access after the first sync is finished
        await grantAccess(await createVersionedReference(ongoingTestPersonObjRes), person, group, mode);

        // Define what we do on a message from bob.
        const result = new Promise((resolve, reject) => {
            BobsProcces.on('message', data => {
                const bobMsg/*: ProcessCom*/ = data.message;

                if (bobMsg.type === FUNCTION.checkExsistence) {
                    expect(bobMsg.data).to.equal(true);
                    resolve();
                }

            });
        });

        // give the chum sync 500ms to find and transfer the ongoingTestPersonObj
        setTimeout(
            () => {
                sendToBob({type: FUNCTION.checkExsistence, data: idHash});
            },
            500
        );

        return result;
    });

    it.skip('Stop ongoing chum', async () => {
        // Start on going chum sync from bobs side
        sendToBob({type: FUNCTION.onGoingChum, data: ''});

        let WsCloseObj;

        // TODO figure the closeFn/getStopFunction out.
        /**
         * Function to try and get the WebSocketObj.close function outside of the closeFn scope.
         * @param wsClose
         */
        function closeFn (wsClose) {
            // TODO figure out how i can save the context of the first call.
            // immediately closes the ws connection
            // wsClose()
            // if I return wsClose and call it later it doesn't do a thing.
            WsCloseObj = wsClose;
        }

        defaultInitialChumObj.keepRunning = true;
        defaultInitialChumObj.getStopFunction = closeFn;

        // Start on going chum sync from alice side
        const syncResult/*: VersionedObjectCreation<ChumObj>*/ = await
            Storage.createSingleObjectThroughPlan(
                {module: 'lib/chum-sync'},
                defaultInitialChumObj,
                Conf.alice.instance.name,
                // Dummy: We want a new object being written each time because a Chum object has an
                // implicit dependency on the time when it is run.a
                Date.now()
            );
    });

    after(() => {
        sendToBob({type: FUNCTION.deleteTestDB, data: ''});
        StorageHelpers.deleteTestDB(Conf.alice.initialDataObj.directory);
        BobsProcces.disconnect();
        CommunicationServer.stop();
    });
});
