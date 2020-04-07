import {Chum, Person, SHA256Hash, VersionedObjectResult} from '@OneCoreTypes';
import {expect} from 'chai';
import {ChildProcess, fork} from 'child_process';
import {createMessageBus} from '../lib/message-bus';
import {ChumSyncOptions} from '../lib/chum-sync';
import {createCommunicationManager} from '../lib/communication-manager';
import {initInstance, closeInstance} from '../lib/instance';
import {createManyObjectsThroughPurePlan, createSingleObjectThroughImpurePlan} from '../lib/plan';
import {SET_ACCESS_MODE} from '../lib/storage';
import {calculateIdHashOfObj} from '../lib/util/object';
import {isObject} from '../lib/util/type-checks-basic';
import {createObj} from './_chum-sync-common';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import * as CommunicationServer from '../lib/tools/communication-server';
import * as Logger from '../lib/logger';
import {deleteTestDB} from './_helpers';

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('communication-manager-alice-chum-test');

describe('Establish a connection between Alice and Bob using and start chums.', function () {
    let BobsProcess: ChildProcess;

    const requests: Map<number, [Function, Function]> = new Map();
    let requestId = 0;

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
        BobsProcess = fork('./test/communication-manager-bob-chum.js');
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

        await sendToBob(FUNCTION.init);
    });

    it('connect and authenticate when the public keys need to be exchanged', async function () {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const aliceIdHash = await calculateIdHashOfObj({
            type: 'Person',
            email: CONFIGURATION.alice.instanceOptions.email
        });

        const bobIdHash = await calculateIdHashOfObj({
            type: 'Person',
            email: CONFIGURATION.bob.instanceOptions.email
        });

        const communicationManager = createCommunicationManager();

        const generatedPairingInformation = await sendToBob(
            FUNCTION.generateFirstPairingInformation
        );

        // exchange public key information so that bob's public key will be the remote public key
        const bobPubKey = generatedPairingInformation.publicKeyLocal;
        generatedPairingInformation.publicKeyLocal = generatedPairingInformation.publicKeyRemote;
        generatedPairingInformation.publicKeyRemote = bobPubKey;

        // connect Alice and Bob to web socket server
        await Promise.all([
            sendToBob(FUNCTION.connectFirstTime),
            communicationManager.connectFirstTime(
                CONFIGURATION.commServerUrl,
                generatedPairingInformation,
                true
            )
        ]);

        const connection = communicationManager.getWebSocketPromisifier();
        const defaultInitialChumObj: ChumSyncOptions = {
            connection,
            chumName: 'MochaTest',
            localInstanceName: CONFIGURATION.alice.instanceOptions.name,
            remoteInstanceName: CONFIGURATION.bob.instanceOptions.name,
            personForAuthAtRemote: aliceIdHash,
            secretForAuthAtRemote: 'password' as SHA256Hash,
            getStopFunction: (wsClose: any) => wsClose,
            keepRunning: false,
            maxNotificationDelay: 20
        };

        const testRes = await createObj({
            type: 'Person',
            email: 'testperson@mail.com'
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
        bobPromise.catch((e) => console.log('BOB:', e));

        const alicePromise = createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            defaultInitialChumObj
        );

        const alice = await alicePromise;
        const bob = await bobPromise;

        // tell bob to check fore the testPersonObj it should have arrived after the chum sync
        const result = await sendToBob(FUNCTION.checkExistence, testRes.hash);

        expect(result).to.equal(true);

        expect(alice.obj.errors.length).to.equal(0);
        expect(bob.obj.errors.length).to.equal(0);

        communicationManager.closeConnection();
    });

    after(async () => {
        await deleteTestDB(CONFIGURATION.alice.instanceOptions.directory);
        await sendToBob(FUNCTION.closeAllConnections);
        closeInstance();
        BobsProcess.disconnect();
        CommunicationServer.stop();
    });
});
