import {expect} from 'chai';
import type {ChildProcess} from 'child_process';
import {fork} from 'child_process';

import type {ChumSyncOptions} from '../lib/chum-sync';
import type {AuthenticatedContact} from '../lib/communication-creator';
import {createCommunicationManager} from '../lib/communication-manager';
import {closeInstance, getInstanceIdHash, initInstance} from '../lib/instance';
import {loadPersonAndInstanceKeys} from '../lib/instance-crypto';
// import * as Logger from '../lib/logger';
import {createMessageBus} from '../lib/message-bus';
import {createManyObjectsThroughPurePlan, createSingleObjectThroughImpurePlan} from '../lib/plan';
import type {Chum, Instance, Person} from '../lib/recipes';
import type {VersionedObjectResult} from '../lib/storage';
import {SET_ACCESS_MODE} from '../lib/storage';
import * as CommunicationServer from '../lib/tools/communication-server';
import type {AnyFunction} from '../lib/util/function';
import {calculateIdHashOfObj} from '../lib/util/object';
import type {SHA256IdHash} from '../lib/util/type-checks';
import {isObject} from '../lib/util/type-checks-basic';
import {createObj} from './_chum-sync-common';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import {deleteTestDB} from './_helpers';

// Logger.start({includeInstanceName: true, types: ['error']});

const MessageBus = createMessageBus('communication-manager-alice-dummy-instance-test');

describe('Establish a connection between Alice and Bob using and start chums.', () => {
    return;

    let BobsProcess: ChildProcess;

    const requests: Map<number, [AnyFunction, AnyFunction]> = new Map();
    let requestId = 0;

    let authenticatedContact: AuthenticatedContact;
    let authenticatedContactDummy: AuthenticatedContact;
    let aliceInstanceIdHash: SHA256IdHash<Instance>;

    function sendToBob(type: string, data?: any): any {
        return new Promise((resolve, reject) => {
            MessageBus.send('log', 'sendToBob ' + type);
            BobsProcess.send({
                type,
                id: requestId,
                data
            });
            requests.set(requestId, [resolve, reject]);
            requestId += 1;
        });
    }

    function forkBob(): void {
        MessageBus.send('log', 'forks Bob');
        BobsProcess = fork('./test/communication-manager-bob-dummy-instance.js');
        BobsProcess.on('message', (json: string): void => {
            const msg = JSON.parse(json);
            MessageBus.send('log', 'Reply from Bob: ' + JSON.stringify(msg.id));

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

    before(async () => {
        CommunicationServer.stop();
        CommunicationServer.start({silent: true});

        forkBob();

        await initInstance(CONFIGURATION.alice.instanceOptions);

        const instanceIdHash = getInstanceIdHash();

        if (instanceIdHash) {
            aliceInstanceIdHash = instanceIdHash;
        }

        await sendToBob(FUNCTION.init);
    });

    it('connect with Bob from two instances', async function test() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        // create the dummy instance
        const dummyInstnce = await createSingleObjectThroughImpurePlan(
            {module: '@one/instance-creator'},
            CONFIGURATION.dummy.instanceOptions
        );

        await loadPersonAndInstanceKeys(
            CONFIGURATION.dummy.instanceOptions.secret,
            dummyInstnce.obj.owner,
            dummyInstnce.idHash
        );

        const communicationManagerDummy = createCommunicationManager(dummyInstnce.idHash);

        const generatedPairingInformationDummy = await sendToBob(
            FUNCTION.generateFirstPairingInformationDummy
        );

        // exchange public key information so that bob's public key will be the remote public key
        let bobPubKey = generatedPairingInformationDummy.publicKeyLocal;
        generatedPairingInformationDummy.publicKeyLocal =
            generatedPairingInformationDummy.publicKeyRemote;
        generatedPairingInformationDummy.publicKeyRemote = bobPubKey;

        // connect dummy instance and Bob to web socket server
        const connectResponseDummy = await Promise.all([
            sendToBob(FUNCTION.connectFirstTimeDummy),
            communicationManagerDummy.connectFirstTime(
                CONFIGURATION.commServerUrl,
                generatedPairingInformationDummy,
                true
            )
        ]);

        if (connectResponseDummy[1]) {
            authenticatedContactDummy = connectResponseDummy[1];
        }

        const connectionDummy = communicationManagerDummy.getWebSocketPromisifier();

        const defaultInitialChumObjDummy: ChumSyncOptions = {
            connection: connectionDummy,
            chumName: 'MochaTest',
            localInstanceName: CONFIGURATION.alice.instanceOptions.name,
            remoteInstanceName: CONFIGURATION.bob.instanceOptions.name,
            keepRunning: false,
            maxNotificationDelay: 20
        };

        const testResDummy = await createObj({
            $type$: 'Person',
            email: 'testpersonDummy@mail.com'
        } as Person);

        const bobIdHash = await calculateIdHashOfObj({
            $type$: 'Person',
            email: CONFIGURATION.bob.instanceOptions.email
        });

        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
            {
                object: testResDummy.hash,
                person: [bobIdHash],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        const bobPromiseDummy: Promise<VersionedObjectResult<Chum>> = sendToBob(
            FUNCTION.emptyChumDummy
        );

        // eslint-disable-next-line no-console
        bobPromiseDummy.catch(e => console.log('BOB:', e));

        const dummyPromise = createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            defaultInitialChumObjDummy
        );

        const dummy = await dummyPromise;
        const dummyBob = await bobPromiseDummy;
        const resultDummy = await sendToBob(FUNCTION.checkExistence, testResDummy.hash);

        communicationManagerDummy.closeConnection();

        expect(resultDummy).to.equal(true);
        expect(dummy.obj.errors.length).to.equal(0);
        expect(dummyBob.obj.errors.length).to.equal(0);
        expect(connectionDummy.remotePersonIdHash).to.be.equal(
            authenticatedContactDummy.personIdHash
        );

        // connect Alice and Bob
        const communicationManager = createCommunicationManager(aliceInstanceIdHash);
        const generatedPairingInformation = await sendToBob(
            FUNCTION.generateFirstPairingInformation
        );

        bobPubKey = generatedPairingInformation.publicKeyLocal;
        generatedPairingInformation.publicKeyLocal = generatedPairingInformation.publicKeyRemote;
        generatedPairingInformation.publicKeyRemote = bobPubKey;

        const connectResponse = await Promise.all([
            sendToBob(FUNCTION.connectFirstTime),
            communicationManager.connectFirstTime(
                CONFIGURATION.commServerUrl,
                generatedPairingInformation,
                true
            )
        ]);

        if (connectResponse[1]) {
            authenticatedContact = connectResponse[1];
        }

        const connection = communicationManager.getWebSocketPromisifier();

        const defaultInitialChumObj: ChumSyncOptions = {
            connection,
            chumName: 'MochaTest',
            localInstanceName: CONFIGURATION.alice.instanceOptions.name,
            remoteInstanceName: CONFIGURATION.bob.instanceOptions.name,
            keepRunning: false,
            maxNotificationDelay: 20
        };

        const testRes = await createObj({
            $type$: 'Person',
            email: 'testpersonA@mail.com'
        } as Person);

        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
            {
                object: testRes.hash,
                person: [bobIdHash],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

        // eslint-disable-next-line no-console
        bobPromise.catch(e => console.log('BOB:', e));

        const alicePromise = createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            defaultInitialChumObj
        );

        const alice = await alicePromise;
        const bob = await bobPromise;
        // tell bob to check fore the testPersonObj it should have arrived after the chum sync
        const result = await sendToBob(FUNCTION.checkExistence, testRes.hash);

        communicationManager.closeConnection();
        expect(result).to.equal(true);
        expect(alice.obj.errors.length).to.equal(0);
        expect(bob.obj.errors.length).to.equal(0);
        expect(connection.remotePersonIdHash).to.be.equal(authenticatedContact.personIdHash);
    });

    after(async () => {
        await deleteTestDB();
        await sendToBob(FUNCTION.closeAllConnections);
        closeInstance();
        BobsProcess.disconnect();
        CommunicationServer.stop();
    });
});
