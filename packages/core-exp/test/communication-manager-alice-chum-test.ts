import {expect} from 'chai';
import type {ChildProcess} from 'child_process';
import {fork} from 'child_process';
import type {ChumSyncOptions} from '../lib/chum-sync';
import {createCommunicationManager} from '../lib/communication-manager';
import {closeInstance, getInstanceIdHash, initInstance} from '../lib/instance';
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
// import * as Logger from '../lib/logger';
import {deleteTestDB} from './_helpers';

// Logger.start({includeInstanceName: true, types: ['error']});

const MessageBus = createMessageBus('communication-manager-alice-chum-test');

describe('Establish a connection between Alice and Bob using and start chums.', () => {
    return;

    let BobsProcess: ChildProcess;

    const requests: Map<number, [AnyFunction, AnyFunction]> = new Map();
    let requestId = 0;

    let instanceIdHash: SHA256IdHash<Instance>;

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

        const instance = getInstanceIdHash();

        if (instance !== undefined) {
            instanceIdHash = instance;
        }

        await sendToBob(FUNCTION.init);
    });

    it('connect and authenticate when the public keys need to be exchanged', async function test() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const communicationManager = createCommunicationManager(instanceIdHash);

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
            keepRunning: false,
            maxNotificationDelay: 20
        };

        const testRes = await createObj({
            $type$: 'Person',
            email: 'testperson@mail.com'
        } as Person);

        const bobIdHash = await calculateIdHashOfObj({
            $type$: 'Person',
            email: CONFIGURATION.bob.instanceOptions.email
        });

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

        expect(result).to.equal(true);

        expect(alice.obj.errors.length).to.equal(0);
        expect(bob.obj.errors.length).to.equal(0);

        communicationManager.closeConnection();
    });

    after(async () => {
        await deleteTestDB();
        await sendToBob(FUNCTION.closeAllConnections);
        closeInstance();
        BobsProcess.disconnect();
        CommunicationServer.stop();
    });
});
